import { MAX_BATCH_CHARS, MIN_BATCH_CHARS, PARALLEL_REQUESTS } from '../constants';

const FIRST_GAP_MS = 300;
/** The slowest limit Bareun documents, that of the free plan, is one request a second. */
const WIDEST_GAP_MS = 1200;
const MAX_REFUSALS_IN_ROW = 5;
const MAX_WAIT_MS = 30_000;
const FORGET_AFTER_MS = 60 * 60_000;

/** Until it is measured: 1,100 characters full of mistakes once took 9 seconds. */
const SLOW_MS_PER_CHAR = 8;
/** How long one answer may take: results come in bit by bit, so soon is better. */
const SOON_MS = 3000;
/** And if requests have to queue: half the time after which one is given up. */
const LATE_MS = 10_000;

/**
 * How fast requests may leave and how large they should be, for all checks
 * together. Both follow from what is known by now: how many requests a second
 * the plan allows, whether Bareun has refused any (429), and how fast it answers.
 */
export class Pace {
  /** From the plan; 0 if it is not known. */
  private planGapMs = 0;
  /** Learned from refusals, on top of that. */
  private gapMs = 0;
  private nextAt = 0;
  private refusedAt = 0;
  private refusalsInRow = 0;
  private msPerChar = SLOW_MS_PER_CHAR;

  constructor(private readonly now: () => number = Date.now) {}

  /** What the plan says. A tenth more than that, because requests do not all travel equally fast. */
  allow(requestsPerSecond: number | undefined): void {
    this.planGapMs = requestsPerSecond ? 1100 / requestsPerSecond : 0;
  }

  /** How long until the next request may leave. */
  waitMs(): number {
    return Math.max(0, this.nextAt - this.now());
  }

  /** A request leaves now; returns the time to give to refused() or answered(). */
  leave(): number {
    const now = this.now();
    this.nextAt = now + this.gap();
    return now;
  }

  /** Or given up after a timeout: that is a slow answer, too. */
  answered(leftAt: number, chars: number): void {
    this.refusalsInRow = 0;
    const measured = (this.now() - leftAt) / Math.max(chars, MIN_BATCH_CHARS);
    // Quick to believe that it is slow: too large a request may have to be sent twice.
    this.msPerChar += (measured - this.msPerChar) * (measured > this.msPerChar ? 0.5 : 0.2);
  }

  /** A 429 for the request that left at `leftAt`. False: it is not worth trying again now. */
  refused(leftAt: number, retryAfterMs = 0): boolean {
    const now = this.now();
    // Several that left together and were refused together are one refusal.
    if (leftAt > this.refusedAt) {
      this.refusalsInRow++;
      this.gapMs = Math.min(WIDEST_GAP_MS, Math.max(FIRST_GAP_MS, this.gap() * 2));
      this.refusedAt = now;
    }
    const wait = Math.max(retryAfterMs, this.gap() * this.refusalsInRow);
    if (this.refusalsInRow >= MAX_REFUSALS_IN_ROW || wait > MAX_WAIT_MS) {
      return false;
    }
    this.nextAt = Math.max(this.nextAt, now + wait);
    return true;
  }

  /** How many characters to send in one request, if there are `chars` in all. */
  sizeFor(chars: number): number {
    // All at once, a few slots kept free: then the whole takes as long as one request.
    const together = Math.min(chars / (PARALLEL_REQUESTS - 2), SOON_MS / this.msPerChar);
    // If they have to queue, the last one is answered soonest when an answer
    // takes as long as it takes for all requests to leave.
    const queued = Math.min(Math.sqrt((chars * this.gap()) / this.msPerChar), LATE_MS / this.msPerChar);
    const size = Math.max(together, queued, MIN_BATCH_CHARS);
    return Math.min(MAX_BATCH_CHARS, Math.ceil(chars / Math.max(1, Math.round(chars / size))));
  }

  /** About how long it takes to get answers for `chars`. */
  estimateMs(chars: number): number {
    if (chars <= 0) {
      return 0;
    }
    const size = this.sizeFor(chars);
    const requests = Math.ceil(chars / size);
    const answer = size * this.msPerChar;
    const rounds = Math.ceil(requests / PARALLEL_REQUESTS);
    return Math.max((requests - 1) * this.gap(), (rounds - 1) * answer) + answer;
  }

  private gap(): number {
    const learned = this.now() - this.refusedAt > FORGET_AFTER_MS ? 0 : this.gapMs;
    return Math.max(this.planGapMs, learned);
  }
}
