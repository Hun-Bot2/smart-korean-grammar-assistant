export const DEFAULT_BAREUN_REVISION_ENDPOINT =
  'https://api.bareun.ai/bareun.RevisionService/CorrectError';

export const DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT =
  'https://api.bareun.ai/bareun.CustomDictionaryService/UpdateCustomDictionary';

export const BAREUN_SIGNUP_URL = 'https://bareun.ai/';

/**
 * Max characters per CorrectError request. Bareun's time grows with how many
 * mistakes a text has (a 1.1k-character diary took 9s, a whole page timed
 * out), so a document goes out as several small requests at once instead of
 * one big one, and a long paragraph is cut between sentences.
 */
export const MAX_BATCH_CHARS = 400;
export const MIN_BATCH_CHARS = 120;

/** Paragraphs longer than this are cut between sentences before sending. */
export const MAX_UNIT_CHARS = 120;

/** Requests in flight at once for one check. Drops to 1 if Bareun answers 429. */
export const PARALLEL_REQUESTS = 8;

export const REQUEST_TIMEOUT_MS = 20000;

/** From this many characters to send, a check shows a notification with progress and 취소. */
export const LONG_SEND_CHARS = 2000;

