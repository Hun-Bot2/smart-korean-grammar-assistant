import * as assert from 'assert';
import { BareunError, describeError, errorCode, wasTurnedAway } from '../../src/core/bareunError';

describe('describeError', () => {
  it('names our own errors by kind, not by message', () => {
    assert.strictEqual(describeError(new BareunError('바른AI 서버 오류', 'http', 502)), 'BareunError http 502');
  });

  it('never repeats a message: it can hold a key, a path or text', async () => {
    const errors = [
      new Error('ENOENT: no such file, open /Users/hong/diary.md'),
      (() => {
        try {
          JSON.parse('비밀 문서');
        } catch (e) {
          return e;
        }
      })(),
      await fetch('https://localhost', { headers: { 'api-key': 'koba-SECRET\nX' } }).catch((e) => e),
      'koba-SECRET',
    ];
    for (const e of errors) {
      assert.ok(!/Users|hong|비밀|koba|SECRET/.test(describeError(e)), describeError(e));
    }
  });

  it('keeps the code, also from the cause', () => {
    const cause = Object.assign(new Error('getaddrinfo ENOTFOUND internal.example'), { code: 'ENOTFOUND' });
    const error = Object.assign(new TypeError('fetch failed'), { cause });
    assert.strictEqual(errorCode(error), 'ENOTFOUND');
    assert.ok(describeError(error).startsWith('TypeError ENOTFOUND'));
    assert.strictEqual(errorCode(Object.assign(new Error(), { code: 'a b/c' })), undefined);
  });
});

describe('wasTurnedAway', () => {
  it('is true if Bareun cannot have worked on the text', () => {
    for (const [kind, status] of [['network', undefined], ['auth', 401], ['rateLimit', 429], ['http', 400]] as const) {
      assert.ok(wasTurnedAway(new BareunError('x', kind, status)), kind);
    }
  });

  it('is false if it may have', () => {
    for (const [kind, status] of [['timeout', undefined], ['http', 500], ['parse', 200]] as const) {
      assert.ok(!wasTurnedAway(new BareunError('x', kind, status)), kind);
    }
    assert.ok(!wasTurnedAway(new TypeError('bug')));
  });
});
