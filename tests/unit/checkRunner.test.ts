import * as assert from 'assert';
import { MAX_BATCH_CHARS, PARALLEL_REQUESTS } from '../../src/constants';
import { BareunError, BareunErrorKind } from '../../src/core/bareunError';
import { runCheck } from '../../src/core/checkRunner';
import { Pace } from '../../src/core/pace';

const failure = (kind: BareunErrorKind, status?: number, retryAfterMs?: number) =>
  new BareunError('x', kind, status, retryAfterMs);

const sentences = (n: number) => [...Array(n).keys()].map((i) => `${i}번째 문장은 조금 길게 적는다.`);

/** `send` returns what was found, or how far a text was read that was cut off. */
function run(texts: string[], send: (content: string) => Promise<any[] | number>, signal = new AbortController().signal) {
  const answered: number[] = [];
  const progress: string[] = [];
  const outcome = runCheck({
    texts,
    signal,
    pace: new Pace(),
    send: async (content) => {
      const answer = await send(content);
      return typeof answer === 'number' ? { issues: [], readTo: answer } : { issues: answer, readTo: content.length };
    },
    onAnswer: (index) => answered.push(index),
    onProgress: (done, total) => progress.push(`${done}/${total}`),
  });
  return { outcome, answered, progress };
}

describe('runCheck', () => {
  it('answers every text in one small request', async () => {
    const { outcome, answered, progress } = run(['가 나', '다', '라'], async () => []);
    const { landed, ...rest } = await outcome;
    assert.deepStrictEqual(rest, { requests: 1, unanswered: [], error: undefined });
    assert.deepStrictEqual(answered, [0, 1, 2]);
    assert.deepStrictEqual(progress, ['0/3', '3/3']);
    await landed;
  });

  it('sends a long document as a few requests side by side, first things first', async () => {
    const sent: string[] = [];
    let flying = 0;
    let peak = 0;
    const texts = sentences(400);
    const { outcome, answered } = run(texts, async (content) => {
      sent.push(content);
      peak = Math.max(peak, ++flying);
      await new Promise((resolve) => setTimeout(resolve, 5));
      flying--;
      return [];
    });
    assert.deepStrictEqual((await outcome).unanswered, []);
    assert.strictEqual(peak, PARALLEL_REQUESTS);
    assert.ok(sent.every((content) => content.length <= MAX_BATCH_CHARS));
    assert.ok(sent[0].startsWith(texts[0]));
    assert.strictEqual(new Set(answered).size, 400);
    assert.deepStrictEqual(sent.join('\n\n').split('\n\n').sort(), [...texts].sort(), 'nothing sent twice');
  });

  it('sends a text longer than a request alone', async () => {
    const sent: string[] = [];
    await run(['가', '나'.repeat(1000), '다'], async (content) => {
      sent.push(content);
      return [];
    }).outcome;
    assert.deepStrictEqual(sent.map((s) => s.length), [1, 1000, 1]);
  });

  it('halves a request the server chokes on until only the hard text is left out', async () => {
    const texts = ['하나', '둘', '어려운 글', '넷'];
    const { outcome, answered } = run(texts, async (content) => {
      if (content.includes('어려운')) {
        throw failure('timeout');
      }
      return [];
    });
    assert.deepStrictEqual((await outcome).unanswered, [2]);
    assert.strictEqual((await outcome).error, undefined);
    assert.deepStrictEqual(answered.sort(), [0, 1, 3]);
  });

  it('sends again what was cut off, and never takes it for answered', async () => {
    const limit = 300;
    const texts = sentences(200);
    const read: string[] = [];
    const { outcome, answered } = run(texts, async (content) => {
      read.push(...content.slice(0, limit).split('\n\n'));
      return Math.min(content.length, limit);
    });
    const { unanswered, error, requests } = await outcome;
    assert.deepStrictEqual([unanswered, error], [[], undefined]);
    assert.strictEqual(answered.length, 200, 'each is answered once');
    assert.ok(texts.every((text) => read.includes(text)), 'each was read to its end');
    assert.ok(requests < 40, `${requests} requests`);
  });

  it('reports a text that is cut off even alone', async () => {
    const texts = ['하나', '아주 긴 글'.repeat(20), '셋'];
    const { outcome, answered } = run(texts, async (content) => Math.min(content.length, 50));
    assert.deepStrictEqual((await outcome).unanswered, [1]);
    assert.strictEqual((await outcome).error, undefined);
    assert.deepStrictEqual(answered.sort(), [0, 2]);
  });

  it('never sends a text that is too long twice, wherever in the request it stood', async () => {
    const long = `긴 문장 ${'아주 '.repeat(60)}끝`;
    const short = sentences(200); // enough for a request to hold many of them
    for (const at of [0, 3, 12, 200]) {
      const texts = [...short.slice(0, at), long, ...short.slice(at)];
      const sent: string[][] = [];
      const { outcome } = run(texts, async (content) => {
        sent.push(content.split('\n\n'));
        return Math.min(content.length, 150);
      });
      const { unanswered, error } = await outcome;
      assert.deepStrictEqual([unanswered, error], [[at], undefined]);
      assert.ok(sent.filter((request) => request.includes(long)).length <= 1, `at ${at}`);
    }
  });

  it('checks the short texts however many are too long', async () => {
    const limit = 100;
    const long = [...Array(40).keys()].map((i) => `${i} ${'아주 '.repeat(40)}긴 문장`);
    const texts = [...long, ...sentences(20)];
    const sent: string[] = [];
    const { outcome, answered } = run(texts, async (content) => {
      sent.push(...content.split('\n\n'));
      return Math.min(content.length, limit);
    });
    assert.strictEqual((await outcome).error, undefined);
    assert.deepStrictEqual(answered.sort((a, b) => a - b), [...Array(20).keys()].map((i) => 40 + i));
    const tooLong = sent.filter((text) => long.includes(text));
    assert.strictEqual(new Set(tooLong).size, tooLong.length, 'sent twice');
  });

  it('asks again for a text that was not begun: alone it may fit', async () => {
    // A server that reads whole texts only, 250 characters of them at most.
    const texts = [...Array(60).keys()].map((i) => `${i} `.padEnd(i % 2 ? 200 : 100, '가'));
    const { outcome, answered } = run(texts, async (content) => {
      let read = 0;
      for (const text of content.split('\n\n')) {
        if (read + text.length > 250) {
          return read;
        }
        read += text.length + 2;
      }
      return content.length;
    });
    assert.deepStrictEqual((await outcome).unanswered, []);
    assert.strictEqual(answered.length, 60);
  });

  it('stops asking a server that reads nothing', async () => {
    const { outcome, answered } = run(sentences(500), async () => 0);
    const { requests, error } = await outcome;
    assert.strictEqual(error?.kind, 'truncated');
    assert.ok(requests <= 2 * PARALLEL_REQUESTS, `${requests} requests`);
    assert.deepStrictEqual(answered, []);
  });

  it('stops asking a server that only fails', async () => {
    const { outcome, answered } = run(sentences(500), async () => {
      throw failure('http', 500);
    });
    const { requests, error, unanswered } = await outcome;
    assert.ok(requests <= 2 * PARALLEL_REQUESTS, `${requests} requests`);
    assert.strictEqual(error?.status, 500);
    assert.strictEqual(unanswered.length, 500);
    assert.deepStrictEqual(answered, []);
  });

  it('stops at once on a refused key, keeping what was answered', async () => {
    const texts = [...Array(40).keys()].map((n) => `${n} `.repeat(150));
    let calls = 0;
    const { outcome, answered } = run(texts, async () => {
      if (++calls > 3) {
        throw failure('auth', 401);
      }
      return [];
    });
    assert.strictEqual((await outcome).error?.kind, 'auth');
    assert.strictEqual(answered.length, 3);
    assert.ok(calls <= PARALLEL_REQUESTS + 3, `${calls} calls`);
  });

  it('lets a programming error through instead of hiding it', async () => {
    const { outcome } = run(['가'], async () => {
      throw new TypeError('bug');
    });
    await assert.rejects(outcome, TypeError);
  });
});

describe('runCheck, stopped', () => {
  it('returns at once, sends nothing more, and still delivers what was on its way', async () => {
    const controller = new AbortController();
    let calls = 0;
    const { outcome, answered } = run(
      sentences(400),
      async () => {
        calls++;
        await new Promise((resolve) => setTimeout(resolve, 60));
        return [];
      },
      controller.signal
    );
    setTimeout(() => controller.abort(), 10);
    const started = Date.now();
    const { error, unanswered, landed } = await outcome;
    assert.ok(Date.now() - started < 50);
    assert.strictEqual(error?.kind, 'aborted');
    assert.strictEqual(unanswered.length, 400);
    assert.deepStrictEqual(answered, []);
    await landed;
    assert.strictEqual(calls, PARALLEL_REQUESTS);
    assert.ok(answered.length >= PARALLEL_REQUESTS, 'answers that were paid for were dropped');
  });

  it('does not wait out a rate limit first', async () => {
    const controller = new AbortController();
    const started = Date.now();
    const { outcome } = run(
      ['가'],
      async () => {
        setTimeout(() => controller.abort(), 20);
        throw failure('rateLimit', 429, 20_000);
      },
      controller.signal
    );
    assert.strictEqual((await outcome).error?.kind, 'aborted');
    assert.ok(Date.now() - started < 1000);
  });
});

describe('runCheck at a rate limit', () => {
  // The types of Node 18 do not know them yet.
  const { timers } = (require('node:test') as { mock: { timers: any } }).mock;
  beforeEach(() => timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 }));
  afterEach(() => timers.reset());

  /** Let mocked time pass until the promise settles; returns how much did. */
  async function passTime(promise: Promise<unknown>): Promise<number> {
    let settled = false;
    promise.finally(() => (settled = true)).catch(() => undefined);
    const started = Date.now();
    while (!settled && Date.now() - started < 600_000) {
      timers.tick(10);
      await new Promise((resolve) => setImmediate(resolve));
    }
    return Date.now() - started;
  }

  /** Takes a request only if the last one it took is `everyMs` ago. */
  function limitedServer(everyMs: number) {
    const taken: string[] = [];
    let lastAt = -Infinity;
    let refused = 0;
    const send = async (content: string) => {
      const ok = Date.now() - lastAt >= everyMs;
      if (ok) {
        lastAt = Date.now();
        taken.push(content);
      }
      await new Promise((resolve) => setTimeout(resolve, ok ? 800 : 40));
      if (!ok) {
        refused++;
        throw failure('rateLimit', 429);
      }
      return [];
    };
    return { send, taken, refused: () => refused };
  }

  it('gets a document through a plan of one request a second', async () => {
    const server = limitedServer(1000);
    const texts = sentences(100);
    const { outcome, answered } = run(texts, server.send);
    const took = await passTime(outcome);
    assert.deepStrictEqual((await outcome).unanswered, []);
    assert.strictEqual((await outcome).error, undefined);
    assert.strictEqual(new Set(answered).size, texts.length);
    assert.strictEqual(server.taken.join('\n\n').split('\n\n').length, texts.length, 'nothing billed twice');
    assert.ok(server.refused() <= PARALLEL_REQUESTS + 4, `${server.refused()} refused`);
    assert.ok(took < 12_000, `${took}ms`);
  });

  it('joins refused requests into larger ones', async () => {
    const server = limitedServer(1000);
    const { outcome } = run(sentences(40), server.send); // ~800 characters: seven small requests at first
    await passTime(outcome);
    assert.strictEqual((await outcome).error, undefined);
    assert.ok(server.taken.length <= 4, `${server.taken.length} requests`);
  });

  it('gives up when nothing gets through, without trying for long', async () => {
    const { outcome } = run(sentences(400), async () => {
      throw failure('rateLimit', 429);
    });
    const took = await passTime(outcome);
    assert.strictEqual((await outcome).error?.kind, 'rateLimit');
    assert.ok((await outcome).requests <= PARALLEL_REQUESTS + 5, `${(await outcome).requests} requests`);
    assert.ok(took < 12_000, `${took}ms`);
  });

  it('stops at once when the plan is used up', async () => {
    const { outcome } = run(sentences(400), async () => {
      throw failure('quota', 429);
    });
    assert.ok((await passTime(outcome)) < 1000);
    assert.strictEqual((await outcome).error?.kind, 'quota');
    assert.ok((await outcome).requests <= PARALLEL_REQUESTS);
  });

  it('does not wait for a limit that lasts too long', async () => {
    const { outcome } = run(['가'], async () => {
      throw failure('rateLimit', 429, 3600_000);
    });
    assert.ok((await passTime(outcome)) < 1000);
    assert.strictEqual((await outcome).error?.kind, 'rateLimit');
  });
});
