import { PARALLEL_REQUESTS } from '../constants';
import { BareunError } from './bareunError';
import { Answer, Issue } from './bareunResponse';
import { BATCH_SEPARATOR, countChars, joinTexts, splitIssues } from './batch';
import { Pace } from './pace';

export interface CheckRun {
  /** What to send, most urgent first. */
  texts: readonly string[];
  /** Once it fires nothing more leaves, and the outcome comes at once. */
  signal: AbortSignal;
  pace: Pace;
  send(content: string): Promise<Answer>;
  /**
   * Bareun's answer for texts[index], as soon as it arrives. After a stop, what
   * was already on its way still arrives here: it is paid for.
   */
  onAnswer(index: number, issues: Issue[]): void;
  /** How many of the texts are answered. */
  onProgress(done: number, total: number): void;
}

export interface CheckOutcome {
  requests: number;
  /** Indexes of the texts Bareun gave no answer for. */
  unanswered: number[];
  /** Why the run stopped before the end, if it did. */
  error?: BareunError;
  /** Settles when nothing of this run is on its way any more. */
  landed: Promise<unknown>;
}

/** After this many failures in a row it is the server, not one hard sentence. */
const MAX_FAILURES_IN_ROW = PARALLEL_REQUESTS;

/**
 * Send texts to Bareun in small requests side by side.
 * - A request that times out, gets a 5xx or is not read at all is retried as two
 *   halves; a single text that still fails is reported as unanswered.
 * - A request that gets a 429 is sent again, at the pace that leads to.
 * - Texts Bareun cut off are sent again in smaller requests. They are never
 *   taken for answered: they would be remembered as free of mistakes.
 * - A text too long for Bareun is reported as unanswered and not sent again: it
 *   would be billed again and cut again.
 * - Whatever was answered before a failure or a stop counts.
 */
export async function runCheck(run: CheckRun): Promise<CheckOutcome> {
  const { texts, signal, pace } = run;
  const chars = countChars(texts);
  let waiting = [...texts.keys()];
  /** Halves of requests the server choked on: they leave as they are. */
  let halves: number[][] = [];
  const unanswered = new Set(waiting);
  const flying = new Set<Promise<void>>();
  let requests = 0;
  let failuresInRow = 0;
  /** As much as Bareun has read of a request that it cut. */
  let mostRead = Infinity;
  /** A longer text does not fit even alone: Bareun stopped in the middle of one. */
  let longest = Infinity;
  let failure: { error: unknown } | undefined;

  /** The next texts to travel together: at least one, however long it is. */
  const take = (): number[] => {
    const limit = Math.min(pace.sizeFor(chars), mostRead);
    let n = 1;
    let length = texts[waiting[0]].length;
    while (n < waiting.length && (length += BATCH_SEPARATOR.length + texts[waiting[n]].length) <= limit) {
      n++;
    }
    return waiting.splice(0, n);
  };

  const fly = async (indexes: number[], leftAt: number): Promise<void> => {
    const batch = joinTexts(indexes.map((i) => texts[i]));
    requests++;
    try {
      const { issues, readTo } = await run.send(batch.content);
      pace.answered(leftAt, batch.content.length);
      const cutOff = indexes.filter((_, n) => batch.parts[n].end > readTo);
      if (readTo <= 0) {
        throw new BareunError('바른AI가 글을 끝까지 검사하지 않았습니다.', 'truncated');
      }
      failuresInRow = 0;
      splitIssues(batch, issues).forEach((found, n) => {
        if (!cutOff.includes(indexes[n])) {
          unanswered.delete(indexes[n]);
          run.onAnswer(indexes[n], found);
        }
      });
      run.onProgress(texts.length - unanswered.size, texts.length);
      if (cutOff.length > 0) {
        mostRead = Math.min(mostRead, readTo);
        if (batch.parts.some((part) => part.start < readTo && readTo < part.end)) {
          longest = Math.min(longest, readTo);
        }
        const fits = (index: number) => texts[index].length <= longest;
        waiting = [...cutOff, ...waiting].filter(fits);
        halves = halves.map((half) => half.filter(fits)).filter((half) => half.length > 0);
      }
    } catch (error) {
      if (error instanceof BareunError && error.kind === 'timeout') {
        pace.answered(leftAt, batch.content.length);
      }
      if (error instanceof BareunError && error.kind === 'rateLimit' && pace.refused(leftAt, error.retryAfterMs)) {
        waiting.unshift(...indexes);
      } else if (!isOverload(error) || ++failuresInRow >= MAX_FAILURES_IN_ROW) {
        failure ??= { error };
      } else if (indexes.length > 1) {
        const middle = Math.ceil(indexes.length / 2);
        halves.push(indexes.slice(0, middle), indexes.slice(middle));
      }
    }
  };

  const stopped = new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
  run.onProgress(0, texts.length);
  while (!signal.aborted) {
    const idle = failure !== undefined || waiting.length + halves.length === 0;
    if (idle && flying.size === 0) {
      break;
    }
    if (idle || flying.size >= PARALLEL_REQUESTS) {
      await Promise.race([stopped, ...flying]);
    } else if (pace.waitMs() > 0) {
      let timer: NodeJS.Timeout | undefined;
      const turn = new Promise((resolve) => (timer = setTimeout(resolve, pace.waitMs())));
      await Promise.race([stopped, turn, ...flying]);
      clearTimeout(timer);
    } else {
      const flight: Promise<void> = fly(halves.shift() ?? take(), pace.leave()).finally(() => flying.delete(flight));
      flying.add(flight);
    }
  }

  let error = failure?.error;
  if (signal.aborted) {
    error = new BareunError('요청이 취소되었습니다.', 'aborted');
  } else if (failure && !(error instanceof BareunError)) {
    throw error;
  }
  return {
    requests,
    unanswered: [...unanswered],
    error: error as BareunError | undefined,
    landed: Promise.all(flying),
  };
}

const isOverload = (error: unknown): boolean =>
  error instanceof BareunError &&
  (['timeout', 'truncated'].includes(error.kind) || (error.kind === 'http' && (error.status ?? 0) >= 500));
