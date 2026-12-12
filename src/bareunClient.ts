import { Issue, parseCorrectErrorResponse } from './core/bareunResponse';
import { REQUEST_TIMEOUT_MS } from './constants';
import { log } from './logger';

export type BareunErrorKind = 'auth' | 'rateLimit' | 'http' | 'network' | 'timeout' | 'aborted' | 'parse';

export class BareunError extends Error {
  constructor(message: string, readonly kind: BareunErrorKind, readonly status?: number) {
    super(message);
    this.name = 'BareunError';
  }
}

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

const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

let userAgent = 'BKGA-VSCode';
export function setUserAgentVersion(version: string): void {
  userAgent = `BKGA-VSCode/${version}`;
}

function describe(url: string): string {
  const u = new URL(url);
  return `${u.host}${u.pathname}`;
}

/** Combine the caller's signal with a timeout (AbortSignal.any needs Node 20). */
function withTimeout(signal: AbortSignal | undefined, ms: number) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, ms);
  const onAbort = () => controller.abort();
  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

async function postJson(
  url: string,
  apiKey: string,
  body: unknown,
  signal?: AbortSignal
): Promise<unknown> {
  const payload = JSON.stringify(body);
  const t = withTimeout(signal, REQUEST_TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
        'User-Agent': userAgent,
      },
      body: payload,
      signal: t.signal,
      // A redirect would forward the api-key header to wherever it points.
      redirect: 'error',
    });

    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared > MAX_RESPONSE_BYTES) {
      throw new BareunError('응답이 너무 큽니다.', 'parse', res.status);
    }
    const text = await res.text();
    log.info(
      `POST ${describe(url)} → ${res.status} (${Date.now() - started}ms, req ${payload.length} chars, res ${text.length} chars)`
    );

    if (res.status === 401 || res.status === 403) {
      throw new BareunError('Bareun API 키가 거부되었습니다.', 'auth', res.status);
    }
    if (res.status === 429) {
      const retry = Number(res.headers.get('retry-after'));
      const when = Number.isFinite(retry) && retry > 0 ? `${Math.ceil(retry)}초 뒤에` : '잠시 뒤에';
      throw new BareunError(
        `바른AI API 요청 한도를 넘었습니다. ${when} 다시 시도하세요 (요금제 사용량도 확인해 보세요).`,
        'rateLimit',
        res.status
      );
    }
    if (!res.ok) {
      throw new BareunError(`Bareun 서버 오류 (HTTP ${res.status})`, 'http', res.status);
    }
    if (text.length > MAX_RESPONSE_BYTES) {
      throw new BareunError('응답이 너무 큽니다.', 'parse', res.status);
    }
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      throw new BareunError('Bareun 응답을 해석할 수 없습니다.', 'parse', res.status);
    }
  } catch (err) {
    if (err instanceof BareunError) {
      throw err;
    }
    if (t.timedOut()) {
      log.warn(`POST ${describe(url)} timed out after ${REQUEST_TIMEOUT_MS}ms`);
      throw new BareunError('Bareun 서버 응답 시간이 초과되었습니다.', 'timeout');
    }
    if (signal?.aborted) {
      throw new BareunError('요청이 취소되었습니다.', 'aborted');
    }
    // Includes TLS failures: certificates are always verified.
    const reason = err instanceof Error ? (err.cause instanceof Error ? err.cause.message : err.message) : String(err);
    log.warn(`POST ${describe(url)} failed: ${reason}`);
    throw new BareunError(`Bareun 서버에 연결할 수 없습니다: ${reason}`, 'network');
  } finally {
    t.done();
  }
}

export interface CorrectErrorOptions {
  customDictNames?: string[];
  signal?: AbortSignal;
}

export async function correctError(
  endpoint: string,
  apiKey: string,
  text: string,
  opts: CorrectErrorOptions = {}
): Promise<Issue[]> {
  const body: Record<string, unknown> = {
    document: { content: text, language: 'ko-KR' },
    encoding_type: 'UTF32',
  };
  if (opts.customDictNames?.length) {
    body.custom_dict_names = opts.customDictNames;
  }
  const json = await postJson(endpoint, apiKey, body, opts.signal);
  return parseCorrectErrorResponse(json, text);
}

export async function updateCustomDictionary(
  endpoint: string,
  apiKey: string,
  payload: UpdateCustomDictionaryRequest
): Promise<void> {
  await postJson(endpoint, apiKey, payload);
}
