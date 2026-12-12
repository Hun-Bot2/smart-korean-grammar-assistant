export type EndpointResult = { ok: true; url: string } | { ok: false; reason: string };

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Only https endpoints may receive the API key. Plain http is accepted for a
 * Bareun server on the local machine and nothing else.
 */
export function validateEndpoint(raw: string | undefined, fallback: string): EndpointResult {
  const value = (raw ?? '').trim() || fallback;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: `엔드포인트 URL 형식이 올바르지 않습니다: ${value}` };
  }
  if (url.username || url.password) {
    return { ok: false, reason: '엔드포인트 URL에 사용자 정보(user:pass@)를 넣을 수 없습니다.' };
  }
  if (url.protocol === 'https:') {
    return { ok: true, url: url.toString() };
  }
  if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) {
    return { ok: true, url: url.toString() };
  }
  return {
    ok: false,
    reason: 'API 키 보호를 위해 엔드포인트는 https만 허용됩니다 (로컬 서버는 http://localhost 허용).',
  };
}

export function isDefaultEndpoint(raw: string | undefined): boolean {
  return !(raw ?? '').trim();
}
