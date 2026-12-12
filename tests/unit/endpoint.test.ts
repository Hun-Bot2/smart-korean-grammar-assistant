import * as assert from 'assert';
import { validateEndpoint } from '../../src/core/endpoint';

const DEFAULT = 'https://api.bareun.ai/bareun.RevisionService/CorrectError';

describe('validateEndpoint', () => {
  it('uses the default when empty', () => {
    assert.deepStrictEqual(validateEndpoint('  ', DEFAULT), { ok: true, url: DEFAULT });
  });
  it('accepts https', () => {
    assert.ok(validateEndpoint('https://example.com/x', DEFAULT).ok);
  });
  it('rejects plain http to remote hosts', () => {
    assert.strictEqual(validateEndpoint('http://evil.example/x', DEFAULT).ok, false);
  });
  it('allows http on loopback for a local Bareun server', () => {
    assert.ok(validateEndpoint('http://localhost:5757/x', DEFAULT).ok);
    assert.ok(validateEndpoint('http://127.0.0.1:5757/x', DEFAULT).ok);
  });
  it('rejects other schemes and embedded credentials', () => {
    assert.strictEqual(validateEndpoint('file:///etc/passwd', DEFAULT).ok, false);
    assert.strictEqual(validateEndpoint('https://u:p@example.com', DEFAULT).ok, false);
    assert.strictEqual(validateEndpoint('not a url', DEFAULT).ok, false);
  });
});
