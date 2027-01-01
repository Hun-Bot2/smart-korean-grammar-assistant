import * as vscode from 'vscode';
import { correctError, fetchUsage } from '../bareun/client';
import { RevisionOption } from '../config';
import { BareunError, describeError, wasTurnedAway } from '../core/bareunError';
import { Issue } from '../core/bareunResponse';
import { countChars, countWords } from '../core/batch';
import { CheckOutcome, CheckRun, runCheck } from '../core/checkRunner';
import { count } from '../core/numbers';
import { Pace } from '../core/pace';
import { Plan } from '../core/plan';
import { log } from '../logger';

/** A check that takes longer than this shows how far it is, and can be stopped. */
const LONG_MS = 3000;

export interface SendJob {
  endpoint: string;
  apiKey: string;
  /** Name of the user's dictionary at Bareun, if it is on. */
  dictionary?: string;
  options: readonly RevisionOption[];
  /** What to send, most urgent first. */
  texts: readonly string[];
  /** Fires when the user stops the check, here or elsewhere. */
  controller: AbortController;
  onAnswer(index: number, issues: Issue[]): void;
  onProgress(percent: number): void;
}

export interface SendOutcome extends CheckOutcome {
  /** Words Bareun bills for it, as far as one can tell from here. Of a stopped check, also those still on their way. */
  words: number;
}

/** Sends what a check needs to know, no faster than the plan allows, and asks before it sends a lot. */
export class Sender {
  // One each for all documents: the limits are those of the API key.
  private readonly pace = new Pace();
  readonly plan = new Plan(fetchUsage);

  /** A failure ends up in the outcome. */
  async send(job: SendJob): Promise<SendOutcome> {
    const { texts, controller } = job;
    const nothingSent = (error: BareunError): SendOutcome => ({
      requests: 0,
      words: 0,
      unanswered: [...texts.keys()],
      error,
      landed: Promise.resolve(),
    });
    let sent = 0;
    const run: CheckRun = {
      texts,
      signal: controller.signal,
      pace: this.pace,
      send: async (content) => {
        const words = countWords(content);
        let billed = words;
        sent += words;
        try {
          return await correctError(job.endpoint, job.apiKey, content, job);
        } catch (err) {
          if (wasTurnedAway(err)) {
            billed = 0;
            sent -= words;
          }
          throw this.usedUp(err, words) ?? err;
        } finally {
          this.plan.spent(billed);
        }
      },
      onAnswer: job.onAnswer,
      onProgress: (done, total) => job.onProgress(percentOf(done, total)),
    };
    try {
      const words = texts.reduce((n, t) => n + countWords(t), 0);
      if (words > 0) {
        await this.learnPlan(job, words);
      }
      if (!controller.signal.aborted && this.plan.needsYes(words)) {
        if (!(await askBeforeSending(words, this.plan.wordsLeft))) {
          return nothingSent(new BareunError('요청이 취소되었습니다.', 'aborted'));
        }
        this.plan.approved(words);
      }
      const chars = countChars(texts);
      const outcome = await (this.pace.estimateMs(chars) < LONG_MS ? runCheck(run) : this.runInView(run, controller, chars));
      return { ...outcome, words: sent };
    } catch (err) {
      log.error(`검사 중 오류가 났습니다: ${describeError(err)}`);
      return nothingSent(new BareunError('확장 프로그램 오류로 검사하지 못했습니다.', 'internal'));
    }
  }

  /** Bareun does not say which limit a refusal is about. The plan does, and then waiting does not help. */
  private usedUp(err: unknown, words: number): BareunError | undefined {
    const left = this.plan.wordsLeft ?? Infinity;
    return wasTurnedAway(err) && [402, 429].includes(err.status ?? 0) && words > left
      ? new BareunError(
          `바른AI 사용량이 모자랍니다. 이번 구독 기간에 ${count(left)}어절 남았습니다.`,
          'quota',
          err.status
        )
      : undefined;
  }

  /** A few sentences do not wait for the plan; it is known the next time then. */
  private async learnPlan(job: SendJob, words: number): Promise<void> {
    const learned = this.plan.refresh(job.endpoint, job.apiKey);
    const oneRequest = this.pace.sizeFor(countChars(job.texts)) >= countChars(job.texts);
    if ((!oneRequest && this.plan.requestsPerSecond === undefined) || this.plan.needsYes(words)) {
      await learned;
    }
    this.pace.allow(this.plan.requestsPerSecond);
  }

  private runInView(run: CheckRun, controller: AbortController, chars: number): Thenable<CheckOutcome> {
    return vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'BKGA 검사', cancellable: true },
      (notice, token) => {
        token.onCancellationRequested(() => controller.abort());
        let shown = 0;
        const onProgress = (done: number, total: number) => {
          run.onProgress(done, total);
          const percent = percentOf(done, total);
          const left = Math.ceil(this.pace.estimateMs((chars * (total - done)) / total) / 1000);
          const message = [percent > 0 && `${percent}%를 마쳤습니다.`, left > 0 && `약 ${count(left)}초 남았습니다.`];
          notice.report({ increment: percent - shown, message: message.filter(Boolean).join(' ') });
          shown = percent;
        };
        return runCheck({ ...run, onProgress });
      }
    );
  }
}

/** 100 only when all of it is done. */
const percentOf = (done: number, total: number): number => (total > 0 ? Math.floor((done / total) * 100) : 100);

async function askBeforeSending(words: number, left: number | undefined): Promise<boolean> {
  const detail =
    left === undefined
      ? '요금제에 따라 사용량이 줄거나 요금이 붙습니다.'
      : words > left
        ? `남은 사용량은 ${count(left)}어절입니다. 넘는 만큼은 거절되거나 추가 요금이 붙을 수 있습니다.`
        : `남은 사용량 ${count(left)}어절의 ${Math.round((words / left) * 100)}%입니다.`;
  const yes = '보내기';
  return (await vscode.window.showWarningMessage(`BKGA: ${count(words)}어절을 바른AI로 보낼까요?`, { modal: true, detail }, yes)) === yes;
}
