import { Usage } from './bareunResponse';

const ASK_AGAIN_MS = 10 * 60_000;
/** What to go by if Bareun does not say: the monthly words of its free plan. */
const FREE_PLAN_WORDS = 20_000;
/** The part of what is left that a check may use without asking. */
const FIRST_SHARE = 1 / 4;
/** A page or two: not worth a question as long as it is within the limit. */
const FEW_WORDS = 500;

/** What the user's plan still allows, and when to ask before using it. */
export class Plan {
  private usage: Usage | undefined;
  private askedFor = '';
  private askedAt = 0;
  private asking: Promise<void> = Promise.resolve();
  /** The largest part of what was left that the user has said yes to since the start. */
  private approvedShare = FIRST_SHARE;
  /** And the most words when it was more than all of it. */
  private approvedBeyond = 0;

  /** `ask` gets the usage from Bareun; undefined for a server without plans. */
  constructor(
    private readonly ask: (endpoint: string, apiKey: string) => Promise<Usage | undefined>,
    private readonly now: () => number = Date.now
  ) {}

  /** Undefined if Bareun has not said. */
  get wordsLeft(): number | undefined {
    return this.usage?.wordsLeft;
  }

  get requestsPerSecond(): number | undefined {
    return this.usage?.requestsPerSecond;
  }

  /** Ask Bareun, unless it was asked a moment ago. Without an answer a check goes on all the same. */
  refresh(endpoint: string, apiKey: string): Promise<void> {
    const account = `${endpoint}\u0000${apiKey}`;
    if (account !== this.askedFor || this.now() - this.askedAt > ASK_AGAIN_MS) {
      if (account !== this.askedFor) {
        this.usage = undefined;
        this.approvedShare = FIRST_SHARE;
        this.approvedBeyond = 0;
      }
      this.askedFor = account;
      this.askedAt = this.now();
      this.asking = this.ask(endpoint, apiKey).then(
        (usage) => void (account === this.askedFor && (this.usage = usage)),
        () => undefined // logged where it happened
      );
    }
    return this.asking;
  }

  spent(words: number): void {
    if (this.usage) {
      this.usage = { ...this.usage, wordsLeft: Math.max(0, this.usage.wordsLeft - words) };
    }
  }

  /**
   * Whether to ask before so many words are sent: if they are a large part of
   * what is left, or more than all of it. A yes holds for as much again.
   */
  needsYes(words: number): boolean {
    const left = this.wordsLeft ?? FREE_PLAN_WORDS;
    return words > left ? words > this.approvedBeyond : words > Math.max(left * this.approvedShare, FEW_WORDS);
  }

  approved(words: number): void {
    const left = this.wordsLeft ?? FREE_PLAN_WORDS;
    if (words > left) {
      this.approvedBeyond = Math.max(this.approvedBeyond, words, FREE_PLAN_WORDS * FIRST_SHARE);
    } else {
      this.approvedShare = Math.max(this.approvedShare, words / left);
    }
  }
}
