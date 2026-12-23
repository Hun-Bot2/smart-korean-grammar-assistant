import * as assert from 'assert';
import { Usage } from '../../src/core/bareunResponse';
import { Plan } from '../../src/core/plan';

describe('Plan', () => {
  let now: number;
  let asked: string[];
  let answer: Usage | undefined | Error;
  let plan: Plan;
  const refresh = (key = 'key-a') => plan.refresh('https://api.example.com', key);

  beforeEach(() => {
    now = 1_000_000;
    asked = [];
    answer = { wordsLeft: 12_000, requestsPerSecond: 1 };
    plan = new Plan(
      async (_endpoint, key) => {
        asked.push(key);
        if (answer instanceof Error) {
          throw answer;
        }
        return answer;
      },
      () => now
    );
  });

  it('asks Bareun at most every ten minutes, and again for another key', async () => {
    await Promise.all([refresh(), refresh()]);
    now += 5 * 60_000;
    await refresh();
    assert.deepStrictEqual(asked, ['key-a']);
    now += 6 * 60_000;
    await refresh();
    await refresh('key-b');
    assert.deepStrictEqual(asked, ['key-a', 'key-a', 'key-b']);
  });

  it('counts down what was sent in between', async () => {
    plan.spent(500); // before Bareun has said anything: part of its answer
    await refresh();
    assert.strictEqual(plan.wordsLeft, 12_000);
    plan.spent(2_000);
    assert.strictEqual(plan.wordsLeft, 10_000);
    plan.spent(50_000);
    assert.strictEqual(plan.wordsLeft, 0);
  });

  it('knows nothing of the old key once there is a new one', async () => {
    await refresh();
    answer = new Error('down');
    await refresh('key-b');
    assert.strictEqual(plan.wordsLeft, undefined);
    assert.strictEqual(plan.requestsPerSecond, undefined);
  });

  it('keeps what it knows when Bareun does not answer', async () => {
    await refresh();
    answer = new Error('down');
    now += 11 * 60_000;
    await refresh();
    assert.strictEqual(plan.wordsLeft, 12_000);
  });

  describe('asks the user', () => {
    it('before more than a quarter of what is left, and not again for as large a part', async () => {
      await refresh(); // 12,000
      assert.strictEqual(plan.needsYes(3_000), false);
      assert.strictEqual(plan.needsYes(4_000), true);
      plan.approved(4_000);
      assert.strictEqual(plan.needsYes(4_000), false);
      plan.spent(4_000);
      assert.strictEqual(plan.needsYes(4_000), true, 'now that is half of it');
      assert.strictEqual(plan.needsYes(2_600), false);
    });

    it('for more with a larger plan, and never with one without a limit', async () => {
      answer = { wordsLeft: 3_000_000 };
      await refresh();
      assert.strictEqual(plan.needsYes(700_000), false);
      answer = { wordsLeft: Infinity };
      await refresh('key-b');
      assert.strictEqual(plan.needsYes(10_000_000), false);
    });

    it('not about a page, but once before going over the limit, however little it is', async () => {
      answer = { wordsLeft: 600 };
      await refresh();
      assert.strictEqual(plan.needsYes(500), false);
      plan.spent(590);
      assert.strictEqual(plan.needsYes(20), true);
      plan.approved(20);
      assert.strictEqual(plan.needsYes(30), false);
      assert.strictEqual(plan.needsYes(5_001), true);
    });

    it('as with a free plan if Bareun does not say', () => {
      assert.strictEqual(plan.needsYes(5_000), false);
      assert.strictEqual(plan.needsYes(5_400), true);
      plan.approved(5_400);
      assert.strictEqual(plan.needsYes(5_400), false);
      assert.strictEqual(plan.needsYes(20_001), true);
    });

    it('anew for another key', async () => {
      await refresh();
      plan.approved(9_000);
      plan.approved(90_000);
      assert.ok(!plan.needsYes(9_000) && !plan.needsYes(90_000));
      await refresh('key-b');
      assert.ok(plan.needsYes(9_000) && plan.needsYes(90_000));
    });
  });
});
