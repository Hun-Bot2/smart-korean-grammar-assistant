export const DEFAULT_BAREUN_REVISION_ENDPOINT =
  'https://api.bareun.ai/bareun.RevisionService/CorrectError';

export const DEFAULT_BAREUN_CUSTOM_DICTIONARY_ENDPOINT =
  'https://api.bareun.ai/bareun.CustomDictionaryService/UpdateCustomDictionary';

export const BAREUN_URL = 'https://bareun.ai/';

/**
 * Tells Bareun which app a request comes from; its terms ask for it (제11조).
 * Public and the same for everyone: access and billing go by the user's own key.
 * An extension built from this code needs its own, from https://bareun.ai/apps.
 */
export const BAREUN_APP_ID = 'app-7oyvkq7-h8k2jvn';

/**
 * Characters per CorrectError request; core/pace.ts picks a size in between.
 * Bareun's time grows with how many mistakes a text has (a 1,100-character
 * diary took 9s, a whole page timed out), and a request that is given up has to
 * be sent again. It bills words, not requests, so small ones cost nothing extra.
 */
export const MIN_BATCH_CHARS = 120;
export const MAX_BATCH_CHARS = 1000;

/** A sentence longer than this is cut at a line break, if it has one. */
export const MAX_UNIT_CHARS = 120;
/** And one longer than this between words. */
export const MAX_UNBROKEN_CHARS = 400;

/** A sentence shorter than this travels with its neighbour. */
export const MIN_UNIT_CHARS = 20;

/** Requests in flight at once for one check. */
export const PARALLEL_REQUESTS = 8;

export const REQUEST_TIMEOUT_MS = 20000;
