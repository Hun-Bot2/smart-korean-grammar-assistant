import * as assert from 'assert';
import * as vscode from 'vscode';
import {
  check,
  fixAll,
  flagged,
  messagesDuring,
  mockUrl,
  openMarkdown,
  piecesOf,
  requests,
  setGlobal,
  waitFor,
  withDictionary,
} from './helpers';

/**
 * Bareun's own server as far as the extension can tell: nothing here reaches
 * the internet. Texts go to the mock server, the usage is made up.
 */
class Bareun {
  /** When each text was sent, and what. */
  readonly sent: { at: number; content: string }[] = [];
  /** The headers and body of each question about the usage. */
  readonly asked: { apiKey: string; appId: string; body: unknown }[] = [];
  private static opened = 0;
  private readonly realFetch = globalThis.fetch;
  private readonly mockEndpoint = vscode.workspace.getConfiguration('bkga').get('bareun.endpoint');

  /** `refuse`: the status for every request, except with `goodKey`. */
  constructor(private readonly plan: { left: number | null; perSecond: number; refuse?: number; goodKey?: string }) {}

  async open(): Promise<void> {
    let ours = false;
    globalThis.fetch = (async (url: string, init: any) => {
      if (url.startsWith(mockUrl)) {
        ours = true;
        return this.realFetch(url, init);
      }
      if (url === 'https://bareun.ai/api/v1/usage') {
        this.asked.push({ apiKey: init.headers['api-key'], appId: init.headers['X-Bareun-App-Id'], body: init.body });
        const { left, perSecond } = this.plan;
        return new Response(
          JSON.stringify({
            quota: { limit: left === null ? null : 20_000, remaining: left, onetime_balance: 0 },
            limits: { max_text_length: 5000, rate_limit_per_sec: perSecond },
          })
        );
      }
      assert.strictEqual(url, 'https://api.bareun.ai/bareun.RevisionService/CorrectError');
      this.sent.push({ at: Date.now(), content: JSON.parse(init.body).document.content });
      return this.plan.refuse && init.headers['api-key'] !== this.plan.goodKey
        ? new Response('', { status: this.plan.refuse })
        : this.realFetch(`${mockUrl}/bareun.RevisionService/CorrectError`, init);
    }) as typeof fetch;
    // Only once it is certain that nothing the extension sends gets past this.
    await openMarkdown(`가짜 서버로 가는지 ${++Bareun.opened}번째로 확인하는 문장이다.`);
    await check();
    assert.ok(ours, 'the extension does not use this fetch');
    await setGlobal('bareun.endpoint', undefined);
  }

  async close(): Promise<void> {
    globalThis.fetch = this.realFetch;
    await setGlobal('bareun.endpoint', this.mockEndpoint);
  }
}

const sentences = (n: number, what: string) =>
  [...Array(n).keys()].map((i) => `${i}번째 ${what} 문장을 여기에 적으면 되요.`);

const setKey = () => vscode.commands.executeCommand('bkga.setApiKey');

/** Run `action` with somebody at the input box who types `text`. How often they were asked. */
async function typing(text: string | undefined, action: () => unknown): Promise<number> {
  const window = vscode.window as any;
  const original = window.showInputBox;
  let opened = 0;
  window.showInputBox = async () => {
    opened++;
    return text;
  };
  try {
    await action();
  } finally {
    window.showInputBox = original;
  }
  return opened;
}

describe('what the plan allows', () => {
  let bareun: Bareun;
  const withPlan = async (plan: ConstructorParameters<typeof Bareun>[0]) => {
    bareun = new Bareun(plan);
    await bareun.open();
    // The usage is asked for once in ten minutes and per key.
    await typing(`it-test-key-${Math.random().toString().slice(2, 10)}`, setKey);
  };
  afterEach(() => bareun.close());

  it('sends no faster than the plan allows, without being refused once', async () => {
    await withPlan({ left: 12_000, perSecond: 2 });
    const said = sentences(60, '요금제');
    const doc = await openMarkdown(said.join(' '));
    assert.deepStrictEqual(await messagesDuring(check), []);
    assert.strictEqual(bareun.asked.length, 1);
    assert.strictEqual(bareun.asked[0].body, undefined, 'the usage is asked for without any text');
    assert.match(bareun.asked[0].appId, /^app-/);
    assert.deepStrictEqual(piecesOf(bareun.sent.map((r) => r.content)), [...said].sort());
    assert.ok(bareun.sent.length > 1, `${bareun.sent.length} requests`);
    bareun.sent.slice(1).forEach((r, i) => {
      assert.ok(r.at - bareun.sent[i].at >= 490, `${r.at - bareun.sent[i].at}ms between two requests`);
    });
    assert.strictEqual(flagged(doc).length, said.length);
  });

  it('asks by what is left, and once more before it goes over that', async () => {
    await withPlan({ left: 2_000, perSecond: 50 });
    await openMarkdown(sentences(100, '남은').join(' ')); // 600 words
    const some = await messagesDuring(check);
    assert.ok(some.length === 1 && some[0].includes('600어절') && some[0].includes('2,000어절의 30%'), some.join('\n'));
    assert.strictEqual(bareun.sent.length, 0);
    await messagesDuring(check, '보내기');
    assert.ok(bareun.sent.length > 0);

    await openMarkdown(sentences(250, '넘치는').join(' ')); // 1,500 words, 1,400 left
    const beyond = await messagesDuring(check);
    assert.ok(beyond.length === 1 && beyond[0].includes('남은 사용량은 1,400어절입니다'), beyond.join('\n'));
    assert.ok(beyond[0].includes('추가 요금'), beyond[0]);
  });

  it('says so when nothing is left', async () => {
    await withPlan({ left: 0, perSecond: 50, refuse: 429 });
    await openMarkdown('사용량을 모두 쓴 뒤의 문장이다.');
    const shown = await messagesDuring(check, '보내기');
    assert.ok(shown.at(-1)!.includes('0어절 남았습니다'), shown.join('\n'));
    assert.strictEqual(bareun.sent.length, 1, 'trying again does not help');
  });

  it('goes on with the check once a refused key is replaced', async () => {
    await withPlan({ left: 2_000, perSecond: 50, refuse: 401, goodKey: 'it-test-key-0005' });
    const doc = await openMarkdown('거절된 키를 바꾸면 이어서 검사하면 되요.');
    let shown: string[] = [];
    await typing('it-test-key-0005', async () => {
      shown = await messagesDuring(async () => {
        await check();
        await waitFor(() => flagged(doc).length);
      }, 'API 키 다시 입력하고 검사하기');
    });
    assert.deepStrictEqual(flagged(doc), ['되요']);
    assert.strictEqual(shown.length, 1, shown.join('\n'));
  });

  it('can be stopped, and goes on from there', async () => {
    await withPlan({ left: null, perSecond: 1 });
    const said = sentences(120, '멈추는');
    const doc = await openMarkdown(said.join(' '));
    const window = vscode.window as any;
    const { withProgress } = window;
    const progress: string[] = [];
    window.withProgress = (_options: unknown, task: (notice: unknown, token: unknown) => unknown) => {
      const stop = new vscode.CancellationTokenSource();
      const report = ({ message }: { message: string }) => {
        progress.push(message);
        if (message.includes('%')) {
          stop.cancel();
        }
      };
      return task({ report }, stop.token);
    };
    try {
      assert.deepStrictEqual(await messagesDuring(check), []);
    } finally {
      window.withProgress = withProgress;
    }
    const first = bareun.sent.length;
    assert.ok(/^[1-9]\d?%를 마쳤습니다\. 약 \d+초 남았습니다\.$/.test(progress.at(-1)!), progress.join('\n'));
    const answered = flagged(doc).length;
    assert.ok(answered > 0 && answered < said.length, `${answered} sentences`);
    await check();
    assert.deepStrictEqual(piecesOf(bareun.sent.map((r) => r.content)), [...said].sort(), 'nothing twice');
    assert.ok(bareun.sent.length > first);
    assert.strictEqual(flagged(doc).length, said.length);
  });
});

describe('without an API key', () => {
  beforeEach(() => messagesDuring(() => vscode.commands.executeCommand('bkga.clearApiKey'), '삭제'));

  it('fixes what this computer finds and says what is missing', async () => {
    const doc = await openMarkdown('안녕gktpdy, JSON 로 저장하면 되요.');
    const shown = await messagesDuring(fixAll);
    assert.strictEqual(doc.getText(), '안녕하세요, JSON으로 저장하면 되요.');
    assert.ok(shown.some((m) => m.includes('API 키가 없어 문장 1개')), shown.join('\n'));
    assert.ok(shown.some((m) => m.includes('2곳을 고쳤습니다')), shown.join('\n'));
  });

  it('asks for the key and goes on with the check', async () => {
    const doc = await openMarkdown('키를 넣으면 이어서 검사하면 되요.');
    assert.strictEqual(await typing(undefined, check), 1);
    assert.deepStrictEqual(flagged(doc), []);
    assert.strictEqual(await typing('it-test-key-0004', check), 1);
    assert.deepStrictEqual(flagged(doc), ['되요']);
  });

  it('asks for the key and goes on with the sync of the dictionary', async () => {
    const synced = async () => (await requests()).filter((r) => r.path.includes('CustomDictionary')).length;
    const before = await synced();
    await withDictionary(['글다듬이'], () =>
      typing('it-test-key-0004', () =>
        messagesDuring(async () => {
          await vscode.commands.executeCommand('bkga.syncCustomDictionary');
          await waitFor(async () => (await synced()) > before);
        }, 'API 키 입력하고 동기화하기')
      )
    );
  });
});
