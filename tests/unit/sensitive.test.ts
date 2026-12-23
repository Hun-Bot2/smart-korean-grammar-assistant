import * as assert from 'assert';
import { segmentMarkdown } from '../../src/core/markdown';
import { maskText, sensitiveSpans } from '../../src/core/sensitive';

const hiddenIn = (text: string) =>
  sensitiveSpans(text)
    .sort((a, b) => a.start - b.start)
    .map((s) => text.slice(s.start, s.end));

/** A document as it would be sent. */
const masked = (text: string) => maskText(text, { start: 0, end: text.length }, segmentMarkdown(text).hidden);

describe('sensitiveSpans', () => {
  const secret: [string, string][] = [
    ['메일은 hong.gildong+a@mail.example.co.kr로', 'hong.gildong+a@mail.example.co.kr'],
    ['전화 010-1234-5678로', '010-1234-5678'],
    ['전화 010 1234 5678로', '010 1234 5678'],
    ['전화 02.123.4567 입니다', '02.123.4567'],
    ['전화 01012345678입니다', '01012345678'],
    ['전화 02)123-4567 로', '02)123-4567'],
    ['전화 (031) 123-4567 로', '031) 123-4567'],
    ['전화 +82 10-1234-5678로', '+82 10-1234-5678'],
    ['주민번호 900101-1234567 은', '900101-1234567'],
    ['면허 11-12-345678-90 은', '11-12-345678-90'],
    ['여권 M12345678 과', 'M12345678'],
    ['여권 M123A4567과', 'M123A4567'],
    ['카드 1234-5678-9012-3456 과', '1234-5678-9012-3456'],
    ['카드 1234 5678 9012 3456 과', '1234 5678 9012 3456'],
    ['계좌 110-123-456789 로', '110-123-456789'],
    ['서버 192.168.0.12에서', '192.168.0.12'],
    ['키 koba-ABCDEFG-1234567-HIJKLMN-7654321 을', 'koba-ABCDEFG-1234567-HIJKLMN-7654321'],
    ['토큰 ghp_16C7e42F292c6912E7710c838347Ae178B4a 이', 'ghp_16C7e42F292c6912E7710c838347Ae178B4a'],
    ['password: hunter2!', 'hunter2!'],
    ['비밀번호 = "p@ss w', 'p@ss'],
    ['비밀번호는 abcd1234입니다', 'abcd1234'],
    ['ID: hong_gd / PW: qwer!!', 'hong_gd'],
    ['ID: hong_gd / PW: qwer!!', 'qwer!!'],
    ['secret key: abcdEFGH', 'abcdEFGH'],
    ['인증번호: 482913', '482913'],
    ['쿠폰 ABCD-1234-EFGH-5678 을', 'ABCD-1234-EFGH-5678'],
    ['로그는 /Users/hong/work/app.log 에', '/Users/hong/work/app.log'],
    ['파일은 C:\\Users\\홍길동\\a.txt 에', 'C:\\Users\\홍길동\\a.txt'],
    ['키는 ~/.ssh/id_rsa 에', '~/.ssh/id_rsa'],
  ];
  for (const [text, expected] of secret) {
    it(`hides ${expected}`, () => {
      assert.ok(hiddenIn(text).includes(expected), JSON.stringify(hiddenIn(text)));
    });
  }

  it('leaves ordinary text, dates, prices and versions alone', () => {
    for (const text of [
      '2026-12-23에 3,000,000원을 냈다',
      'VS Code 1.85.0 버전에서 12시 30분에',
      '비밀번호는 길게 정하세요',
      '토큰은 JSON 형식이다',
      'internationalization 같은 긴 단어',
      '월/화/수요일에 및/또는 24/7 운영, 2026/12/23 에 1/2/3 단계',
      '아이디는 8자 이상, 인증 코드는 문자로',
    ]) {
      assert.deepStrictEqual(hiddenIn(text), [], text);
    }
  });
});

describe('maskText', () => {
  it('keeps length and punctuation, so offsets in the answer still fit', () => {
    const text = '`npm 설치😀` 후 [링크](https://a.b/c?d=1) 로 가면 되요. 문의 a1@b.co';
    const out = masked(text);
    assert.strictEqual(out.length, text.length);
    assert.strictEqual(out, '`xxxxxx😀` 후 [링크](xxxxx://x.x/x?x=0) 로 가면 되요. 문의 x0@x.xx');
    assert.strictEqual(out.indexOf('되요'), text.indexOf('되요'));
  });

  it('leaves the marks of a quote out, so they are not billed as words', () => {
    assert.strictEqual(masked('인용문이\n> > 이어집니다 > 끝'), '인용문이\n    이어집니다 > 끝');
  });

  it('masks only the part of a hidden span that is inside the piece', () => {
    assert.strictEqual(maskText('abcdef 가나', { start: 2, end: 8 }, [{ start: 0, end: 4 }]), 'xxef 가');
  });
});
