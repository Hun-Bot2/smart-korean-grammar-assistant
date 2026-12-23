import * as assert from 'assert';
import { MAX_BATCH_CHARS, MIN_BATCH_CHARS, PARALLEL_REQUESTS } from '../../src/constants';
import { Pace } from '../../src/core/pace';

describe('Pace', () => {
  let now: number;
  let pace: Pace;
  const refuse = (retryAfterMs?: number) => {
    const leftAt = pace.leave();
    now += 50;
    return pace.refused(leftAt, retryAfterMs);
  };
  /** One request of so many characters, answered after so many milliseconds. */
  const answer = (chars: number, ms: number) => {
    const leftAt = pace.leave();
    now += ms;
    pace.answered(leftAt, chars);
  };
  const requestsFor = (chars: number) => Math.ceil(chars / pace.sizeFor(chars));

  beforeEach(() => {
    now = 1_000_000;
    pace = new Pace(() => now);
  });

  describe('when requests may leave', () => {
    it('does not hold anything back as long as nobody asks it to', () => {
      for (let i = 0; i < 20; i++) {
        pace.leave();
        assert.strictEqual(pace.waitMs(), 0);
      }
    });

    it('keeps to what the plan allows from the start', () => {
      pace.allow(1);
      pace.leave();
      assert.ok(pace.waitMs() > 1000 && pace.waitMs() <= 1200, `${pace.waitMs()}ms`);
      now += pace.waitMs();
      pace.allow(20);
      pace.leave();
      assert.ok(pace.waitMs() <= 60, `${pace.waitMs()}ms`);
      now += pace.waitMs();
      pace.allow(undefined);
      pace.leave();
      assert.strictEqual(pace.waitMs(), 0);
    });

    it('keeps a distance after a refusal, at most a little over the one second of the free plan', () => {
      for (let i = 0; i < 10; i++) {
        refuse();
        now += pace.waitMs();
        answer(100, 0);
        now += pace.waitMs();
      }
      pace.leave();
      assert.ok(pace.waitMs() > 1000 && pace.waitMs() <= 1500, `${pace.waitMs()}ms`);
    });

    it('counts requests that were refused together as one refusal', () => {
      const together = [...Array(8)].map(() => pace.leave());
      now += 50;
      assert.ok(together.every((leftAt) => pace.refused(leftAt)));
      assert.ok(pace.waitMs() < 500, `${pace.waitMs()}ms`);
    });

    it('gives up when nothing gets through, within ten seconds or so', () => {
      const started = now;
      let tries = 1;
      while (refuse()) {
        now += pace.waitMs();
        tries++;
      }
      assert.ok(tries <= 5, `${tries} tries`);
      assert.ok(now - started < 12_000, `${now - started}ms`);
    });

    it('waits as long as Bareun asks, but not for minutes, and never blocks the next check', () => {
      assert.strictEqual(refuse(20_000), true);
      assert.strictEqual(pace.waitMs(), 20_000);
      now += 20_000;
      assert.strictEqual(refuse(3600_000), false);
      assert.ok(pace.waitMs() < 5000, `${pace.waitMs()}ms`);
    });

    it('forgets a refusal after an hour', () => {
      refuse();
      now += 61 * 60_000;
      pace.leave();
      assert.strictEqual(pace.waitMs(), 0);
    });
  });

  describe('how large they are', () => {
    it('one request for a sentence, all slots but a few for a page', () => {
      assert.strictEqual(requestsFor(100), 1);
      assert.ok(requestsFor(3000) >= PARALLEL_REQUESTS - 2 && requestsFor(3000) <= PARALLEL_REQUESTS);
      assert.ok(pace.sizeFor(200_000) >= MIN_BATCH_CHARS && pace.sizeFor(200_000) <= MAX_BATCH_CHARS);
    });

    it('larger once Bareun turns out to be fast, small again at the first slow answer', () => {
      const atFirst = pace.sizeFor(20_000);
      for (let i = 0; i < 20; i++) {
        answer(400, 400);
      }
      const fast = pace.sizeFor(20_000);
      assert.ok(fast > 1.5 * atFirst, `${atFirst} → ${fast}`);
      answer(1000, 20_000); // timed out
      assert.ok(pace.sizeFor(20_000) < fast / 2, `${fast} → ${pace.sizeFor(20_000)}`);
    });

    it('larger if they have to queue: fewer seconds in all', () => {
      const free = pace.sizeFor(20_000);
      const quick = pace.estimateMs(20_000);
      pace.allow(1);
      assert.ok(pace.sizeFor(20_000) > 2 * free);
      assert.ok(pace.estimateMs(20_000) > quick);
      assert.ok(pace.estimateMs(20_000) < 60_000, `${pace.estimateMs(20_000)}ms`);
    });
  });

  it('says how long a check will take', () => {
    assert.strictEqual(pace.estimateMs(0), 0);
    assert.ok(pace.estimateMs(100) < 1000);
    assert.ok(pace.estimateMs(3000) <= pace.estimateMs(20_000));
  });
});
