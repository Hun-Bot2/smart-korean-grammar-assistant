import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { Issue } from './bareunResponse';

/** 132 bits: enough to tell any two sentences apart, and half the file. */
const ID_LENGTH = 22;

/**
 * Bareun's answer for a piece of text, kept so that nobody can read it without
 * having that text: an answer quotes the mistakes, which are bits of the
 * document. The text itself is the key, so there is no key to store or lose.
 *
 * `scope` is everything else the answer depends on (endpoint, dictionary).
 */
export function resultId(scope: string, text: string): string {
  const hash = createHash('sha256').update(scope).update('\u0000').update(text).digest('base64url');
  return hash.slice(0, ID_LENGTH);
}

/** To know an ignored sentence again, however its line is wrapped. */
export const sentenceId = (text: string): string => resultId('ignored sentence', text.trim().replace(/\s+/g, ' '));

const secretFor = (scope: string, text: string): Buffer =>
  createHash('sha256').update('bkga result key\u0000').update(scope).update('\u0000').update(text).digest();

/** Empty for "nothing to correct", which most sentences get and which quotes nothing. */
export function sealIssues(scope: string, text: string, issues: readonly Issue[]): string {
  if (issues.length === 0) {
    return '';
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secretFor(scope, text), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(issues), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

/** Undefined if the entry is damaged. */
export function openIssues(scope: string, text: string, sealed: string): Issue[] | undefined {
  if (!sealed) {
    return [];
  }
  try {
    const raw = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', secretFor(scope, text), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')) as Issue[];
  } catch {
    return undefined;
  }
}

export interface ResultsFile {
  /** When the user last cleared the results: windows drop what they remember from before. */
  clearedAt: number;
  /** Oldest first: result id → sealed issues. */
  entries: [string, string][];
}

export function parseResultsFile(raw: string): ResultsFile {
  try {
    const json = JSON.parse(raw) as { clearedAt?: unknown; entries?: unknown };
    return {
      clearedAt: typeof json.clearedAt === 'number' ? json.clearedAt : 0,
      entries: (Array.isArray(json.entries) ? json.entries : []).filter(
        (e): e is [string, string] =>
          Array.isArray(e) && /^[\w-]{22}$/.test(String(e[0])) && typeof e[1] === 'string'
      ),
    };
  } catch {
    return { clearedAt: 0, entries: [] }; // first run, or a damaged file
  }
}
