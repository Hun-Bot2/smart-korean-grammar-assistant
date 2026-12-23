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
    return { ok: false, reason: '설정에 적힌 서버 주소가 올바르지 않습니다.' };
  }
  if (url.username || url.password) {
    return { ok: false, reason: '서버 주소에 아이디와 비밀번호(user:pass@)를 넣을 수 없습니다.' };
  }
  if (url.protocol === 'https:') {
    return { ok: true, url: url.toString() };
  }
  if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) {
    return { ok: true, url: url.toString() };
  }
  return {
    ok: false,
    reason: 'API 키를 보호하기 위해 https 주소로만 보냅니다. 이 컴퓨터의 서버만 http를 쓸 수 있습니다.',
  };
}
