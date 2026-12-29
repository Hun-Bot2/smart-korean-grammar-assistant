import { RevisionOption } from '../config';
import { BAREUN_APP_ID, REQUEST_TIMEOUT_MS } from '../constants';
import { BareunError, errorCode } from '../core/bareunError';
import { Answer, parseCorrectErrorResponse, parseReadTo, parseUsage, Usage } from '../core/bareunResponse';
import { log } from '../logger';

/** The only file that talks to the network. */

export type DictSetPayload = {
  items: Record<string, number>;
  type: 'WORD_LIST' | 'WORD_LIST_COMPOUND';
  name?: string;
};

export type UpdateCustomDictionaryRequest = {
  domain_name: string;
  dict: {
    domain_name: string;
    np_set?: DictSetPayload;
    cp_set?: DictSetPayload;
    cp_caret_set?: DictSetPayload;
    vv_set?: DictSetPayload;
    va_set?: DictSetPayload;
  };
};

const API_ORIGIN = 'https://api.bareun.ai';
const USAGE_URL = 'https://bareun.ai/api/v1/usage';
const USAGE_TIMEOUT_MS = 3000;
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

let userAgent = 'BKGA-VSCode';
export function setUserAgentVersion(version: string): void {
  userAgent = `BKGA-VSCode/${version}`;
}

const isBareunCloud = (url: string): boolean => new URL(url).origin === API_ORIGIN;

/** What the log calls an endpoint. A custom one can name an internal server. */
function labelFor(url: string): string {
  return url === USAGE_URL || isBareunCloud(url) ? new URL(url).pathname.split('/').pop()! : '(직접 지정한 서버)';
}

/** Seconds or a date, as the header allows. */
function retryAfterMs(res: Response): number | undefined {
  const raw = res.headers.get('retry-after');
  const ms = raw ? (/^\d+$/.test(raw) ? Number(raw) * 1000 : Date.parse(raw) - Date.now()) : NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

function errorFor(res: Response): BareunError {
  switch (res.status) {
    case 401:
    case 403:
      return new BareunError('바른AI가 API 키를 받아들이지 않았습니다.', 'auth', res.status);
    case 429: {
      const ms = retryAfterMs(res);
      const when = ms ? `${Math.ceil(ms / 1000)}초 뒤에` : '잠시 뒤에';
      return new BareunError(`바른AI가 요청을 더 받지 않고 있습니다. ${when} 다시 검사해 주세요.`, 'rateLimit', res.status, ms);
    }
    default:
      return new BareunError(
        `${res.status >= 500 ? '바른AI 서버에 문제가 있습니다.' : '바른AI가 요청을 처리하지 못했습니다.'} (HTTP ${res.status})`,
        'http',
        res.status
      );
  }
}

/** For people who do not know the codes; the code is for those who are asked for help. */
function networkError(code: string | undefined): BareunError {
  const why = /CERT|SIGNED|SSL|TLS/.test(code ?? '')
    ? '보안 프로그램이나 회사 네트워크가 바른AI와의 연결을 막고 있습니다.'
    : '바른AI에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
  return new BareunError(code ? `${why} (${code})` : why, 'network');
}

async function readText(res: Response): Promise<string> {
  const tooBig = () => new BareunError('바른AI의 응답이 너무 커서 받지 않았습니다.', 'parse', res.status);
  if (Number(res.headers.get('content-length') ?? '0') > MAX_RESPONSE_BYTES) {
    throw tooBig();
  }
  // Content-Length is optional: count while reading instead of trusting it.
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (res.body ?? []) as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > MAX_RESPONSE_BYTES) {
      throw tooBig();
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * GET, or POST if there is a body. Ends with an answer or a timeout, never by a
 * cancel: what has left is billed, so its answer is worth keeping.
 */
async function requestJson(url: string, apiKey: string, body?: object, timeoutMs = REQUEST_TIMEOUT_MS): Promise<unknown> {
  const payload = body && JSON.stringify(body);
  const label = `${payload ? 'POST' : 'GET'} ${labelFor(url)}`;
  const timeout = AbortSignal.timeout(timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: payload ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
        'X-Bareun-App-Id': BAREUN_APP_ID,
        'User-Agent': userAgent,
      },
      body: payload,
      signal: timeout,
      // A redirect would forward the api-key header to wherever it points.
      redirect: 'error',
    });
    const text = await readText(res);
    const line = `${label} → ${res.status}, ${Date.now() - started}ms, ${payload?.length ?? 0}자 보냄, ${text.length}자 받음`;
    if (!res.ok) {
      log.warn(line);
      throw errorFor(res);
    }
    log.debug(line);
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      throw new BareunError('바른AI의 응답을 읽지 못했습니다.', 'parse', res.status);
    }
  } catch (err) {
    if (err instanceof BareunError) {
      throw err;
    }
    if (timeout.aborted) {
      log.warn(`${label} → ${timeoutMs / 1000}초 동안 응답 없음`);
      throw new BareunError('바른AI가 제때 응답하지 않았습니다.', 'timeout');
    }
    // Only the code (ENOTFOUND, CERT_HAS_EXPIRED…): the message of a fetch error
    // can quote host names and even header values, the API key among them.
    const code = errorCode(err);
    log.warn(`${label} → 연결 실패${code ? ` (${code})` : ''}`);
    throw networkError(code);
  }
}

export async function correctError(
  endpoint: string,
  apiKey: string,
  text: string,
  { dictionary, options = [] }: { dictionary?: string; options?: readonly RevisionOption[] } = {}
): Promise<Answer> {
  const json = await requestJson(endpoint, apiKey, {
    document: { content: text, language: 'ko-KR' },
    encoding_type: 'UTF32',
    ...(dictionary ? { custom_dict_names: [dictionary] } : {}),
    ...(options.length > 0 ? { config: Object.fromEntries(options.map((option) => [option, true])) } : {}),
  });
  const readTo = parseReadTo(json, text);
  if (readTo < text.length) {
    log.warn(`바른AI가 ${text.length}자 중 앞 ${readTo}자만 검사했습니다.`);
  }
  return { issues: parseCorrectErrorResponse(json, text), readTo };
}

/** What the plan still allows; costs no words. Undefined for a server of one's own, which has no plan. */
export async function fetchUsage(endpoint: string, apiKey: string): Promise<Usage | undefined> {
  return isBareunCloud(endpoint)
    ? parseUsage(await requestJson(USAGE_URL, apiKey, undefined, USAGE_TIMEOUT_MS))
    : undefined;
}

/** Replaces the whole dictionary of that name on the server. */
export async function updateCustomDictionary(
  endpoint: string,
  apiKey: string,
  payload: UpdateCustomDictionaryRequest
): Promise<void> {
  await requestJson(endpoint, apiKey, payload);
}
