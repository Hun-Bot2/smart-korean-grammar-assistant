import * as assert from 'assert';
import { findKeyInSettings, parseApiKey } from '../../src/core/apiKey';

describe('parseApiKey', () => {
  it('trims what a paste brings along', () => {
    assert.strictEqual(parseApiKey('  koba-ABCDEFG-1234567\n'), 'koba-ABCDEFG-1234567');
  });
  it('refuses what fetch() would choke on and quote', () => {
    for (const raw of ['koba-ABC\nDEF-123', 'koba-ABC\u0000DEF', 'koba ABC DEF', '한글키한글키한글키', 'short', '', undefined, 42]) {
      assert.strictEqual(parseApiKey(raw), undefined, JSON.stringify(raw));
    }
  });
});

describe('findKeyInSettings', () => {
  it('finds a key of either name, even commented out', () => {
    const json = '{\n  // "bkga.bareun.apiKey": "koba-1234567"\n}';
    assert.strictEqual(findKeyInSettings(json), json.indexOf('"bkga'));
    assert.strictEqual(findKeyInSettings('{"skga.bareun.apiKey" : "koba-1234567"}'), 1);
  });
  it('is quiet about an empty value or another setting', () => {
    assert.strictEqual(findKeyInSettings('{"bkga.bareun.apiKey": ""}'), undefined);
    assert.strictEqual(findKeyInSettings('{"bkga.bareun.endpoint": "https://example.com"}'), undefined);
  });
});
