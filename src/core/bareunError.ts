export type BareunErrorKind =
  | 'auth'
  | 'rateLimit'
  | 'quota'
  | 'http'
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'parse'
  | 'truncated'
  | 'endpoint'
  | 'internal';

/** Messages are shown to the user: Korean, and never with a key, URL or document text in them. */
export class BareunError extends Error {
  constructor(
    message: string,
    readonly kind: BareunErrorKind,
    readonly status?: number,
    readonly retryAfterMs?: number
  ) {
    super(message);
    this.name = 'BareunError';
  }
}

/** Bareun did nothing with the request, so it bills nothing. */
export function wasTurnedAway(err: unknown): err is BareunError {
  const { kind, status = 0 } = err instanceof BareunError ? err : { kind: undefined };
  return kind === 'network' || (status >= 400 && status < 500);
}

/**
 * An error as it may appear in the log, which people paste into public issues.
 * Only codes: messages can carry file paths, host names, header values (the API
 * key) or a piece of the text being parsed.
 */
export function describeError(err: unknown): string {
  if (err instanceof BareunError) {
    return `${err.name} ${err.kind}${err.status ? ` ${err.status}` : ''}`;
  }
  if (!(err instanceof Error)) {
    return typeof err;
  }
  const frames = (err.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line)).join('\n');
  const frame = /[\\/]out[\\/]([\w\\/.-]+:\d+)/.exec(frames)?.[1];
  return [err.name, errorCode(err), frame && `at ${frame}`].filter(Boolean).join(' ');
}

/** ECONNREFUSED, ENOTFOUND, CERT_HAS_EXPIRED…, from the error or what caused it. */
export function errorCode(err: unknown): string | undefined {
  for (let e = err, depth = 0; e instanceof Error && depth < 4; e = e.cause, depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Za-z][A-Za-z0-9_]{2,60}$/.test(code)) {
      return code;
    }
  }
  return undefined;
}
