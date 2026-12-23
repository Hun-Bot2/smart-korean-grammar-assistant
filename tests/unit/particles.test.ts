import * as assert from 'assert';
import { correctParticles, findParticleSlips } from '../../src/core/particles';

/** Sentences of the kind Korean developers write, half English. */
const MIXED: [written: string, right: string][] = [
  // written apart
  ['API 를 호출한다.', 'API를 호출한다.'],
  ['Kubernetes 에서는 Pod 가 뜬다.', 'Kubernetes에서는 Pod가 뜬다.'],
  ['**React** 는 라이브러리입니다.', '**React**는 라이브러리입니다.'],
  ['"props" 의 값', '"props"의 값'],
  ['Node.js 로 만든 서버', 'Node.js로 만든 서버'],
  // the form for another ending
  ['HTML를 읽고 CSS을 적용한다.', 'HTML을 읽고 CSS를 적용한다.'],
  ['JSON로 저장한다.', 'JSON으로 저장한다.'],
  ['string와 number', 'string과 number'],
  // both
  ['JSON 로 저장한다.', 'JSON으로 저장한다.'],
];

const RIGHT = [
  'recursive한 code로서 작동한다.',
  'template하게 구성한 component를 render한다.',
  'HTML로 만들고 URL로 연다.',
  'JSON으로 저장하고 API를 호출한다.',
  'state가 바뀌면 React는 re-render한다.',
  'commit을 push하고 branch로 돌아간다.',
  // read in more than one way, so either form may be right
  'Pod를 만들고 Pod을 지운다.',
  'SET을 쓰고 SET를 읽는다.',
  'README를 고치고 README을 읽는다.',
  '5km를 달리고 3kg을 든다.',
  // 이, 만, 한, 보다 are words of their own
  'React 이 외에도 많다.',
  'server 한 대로 충분하다.',
  // quotations end in 라는 and 라고 whatever comes before
  '"Hello"라는 문장, "string"라고 적는다.',
  // the word is hidden or not a word
  '`item`s를 쓴다.',
  '$x$ 를 구한다.',
  '한글만 있는 문장 을 쓴다.',
];

describe('particles after English words', () => {
  for (const [written, right] of MIXED) {
    it(`${written} → ${right}`, () => {
      assert.strictEqual(correctParticles(written), right);
      assert.strictEqual(correctParticles(right), right, 'what is right now stays right');
    });
  }

  for (const sentence of RIGHT) {
    it(`leaves "${sentence}" alone`, () => {
      assert.deepStrictEqual(findParticleSlips(sentence), []);
    });
  }

  it('says where and why', () => {
    const [slip] = findParticleSlips('이 JSON 로 저장');
    assert.deepStrictEqual(slip, {
      start: 2,
      end: 8,
      original: 'JSON 로',
      text: 'JSON으로',
      kind: 'form',
      comment: "조사는 영어 단어 뒤에도 붙여 씁니다. 받침으로 끝나는 말 뒤의 조사는 '으로'입니다.",
    });
  });

  it('takes no time over text made to be slow', () => {
    const n = 200_000;
    const hostile = ['a.', 'a', 'a-', 'A1_', 'a ', 'a*', 'API 를 ', 'x.y**', "a'", 'ab/'].map((s) => s.repeat(n / s.length));
    for (const text of hostile) {
      const started = Date.now();
      findParticleSlips(text);
      assert.ok(Date.now() - started < 1000, `${text.slice(0, 10)}…: ${Date.now() - started}ms`);
    }
  });
});
