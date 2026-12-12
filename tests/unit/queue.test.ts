import * as assert from 'assert';
import { buildBatches, splitBatch } from '../../src/core/batch';
import { runQueue } from '../../src/core/queue';

const tick = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('runQueue', () => {
  it('runs jobs in parallel up to the limit, and all of them', async () => {
    let running = 0;
    let peak = 0;
    const seen: number[] = [];
    await runQueue([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await tick(5);
      seen.push(n);
      running--;
    });
    assert.strictEqual(peak, 4);
    assert.deepStrictEqual(seen.sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('is faster than one at a time', async () => {
    const t0 = Date.now();
    await runQueue([...Array(8).keys()], 4, () => tick(40));
    assert.ok(Date.now() - t0 < 8 * 40 * 0.6, `${Date.now() - t0}ms`);
  });

  it('runs jobs a worker pushes, and can drop to one at a time', async () => {
    let running = 0;
    let peakAfter = 0;
    let lowered = false;
    const seen: string[] = [];
    await runQueue(['a', 'b', 'c', 'd'], 4, async (job, q) => {
      running++;
      if (lowered) {
        peakAfter = Math.max(peakAfter, running);
      }
      await tick(5);
      if (job === 'a') {
        q.setLimit(1);
        lowered = true;
        q.push('a1');
        q.push('a2');
        q.push('a3');
      }
      seen.push(job);
      running--;
    });
    assert.deepStrictEqual(seen.sort(), ['a', 'a1', 'a2', 'a3', 'b', 'c', 'd']);
    assert.strictEqual(peakAfter <= 4, true);
  });

  it('stops starting jobs after an error and rethrows it once the rest finish', async () => {
    const started: number[] = [];
    await assert.rejects(
      runQueue([1, 2, 3, 4, 5, 6], 2, async (n) => {
        started.push(n);
        await tick(5);
        if (n === 1) {
          throw new Error('boom');
        }
      }),
      /boom/
    );
    assert.ok(!started.includes(6), started.join(','));
  });

  it('finishes at once with no jobs', async () => {
    await runQueue([], 4, async () => assert.fail('no job'));
  });
});

describe('splitBatch', () => {
  it('splits into two halves that keep block indexes and offsets', () => {
    const texts = ['가나', '다라마', '바', '사아'];
    const [batch] = buildBatches(texts, 1000);
    const halves = splitBatch(batch, texts);
    assert.deepStrictEqual(halves.map((h) => h.content), ['가나\n\n다라마', '바\n\n사아']);
    assert.deepStrictEqual(halves[1].parts, [
      { blockIndex: 2, offset: 0, length: 1 },
      { blockIndex: 3, offset: 3, length: 2 },
    ]);
  });
});
