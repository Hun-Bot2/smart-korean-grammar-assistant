import * as assert from 'assert';
import * as net from 'net';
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
  sentDuring,
} from './helpers';

/** A port nobody listens on. */
function closedPort(): Promise<number> {
  const server = net.createServer();
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    })
  );
}

describe('when Bareun is in trouble', () => {
  it('shows the rest when one sentence gets no answer, and asks for it again next time', async () => {
    const doc = await openMarkdown('이 문단은 되요.\n\n서버오류 문단이다.\n\n다른 문단도 되요.');
    let sent: string[] = [];
    const shown = await messagesDuring(async () => {
      sent = await sentDuring(check);
    });
    assert.deepStrictEqual(flagged(doc), ['되요', '되요']);
    assert.ok(shown.some((m) => m.includes('문장 1개')), shown.join('\n'));
    assert.strictEqual(sent.length, 5, 'all three, two and one of them, one and one');

    // Fixing the others must not mark the unanswered one as checked.
    await messagesDuring(fixAll);
    assert.ok(doc.getText().startsWith('이 문단은 돼요.'), doc.getText());
    assert.deepStrictEqual(await sentDuring(() => messagesDuring(check)), ['서버오류 문단이다.']);
  });

  it('gives up on a server that is down instead of splitting for ever', async () => {
    const doc = await openMarkdown(
      [...Array(120).keys()].map((n) => `${n}번 서버오류 문단을 여기에 조금 길게 적어 둔다.`).join('\n\n')
    );
    let sent: string[] = [];
    const shown = await messagesDuring(async () => {
      sent = await sentDuring(check);
    });
    assert.ok(sent.length < 30, `${sent.length} requests`);
    assert.ok(shown.some((m) => m.includes('HTTP 500')), shown.join('\n'));
    assert.deepStrictEqual(flagged(doc), []);
  });

  it('waits as long as a 429 asks for, then goes on', async () => {
    const doc = await openMarkdown('한도초과 문단도 되요.');
    const started = Date.now();
    const sent = await sentDuring(check);
    assert.strictEqual(sent.length, 2);
    assert.ok(Date.now() - started >= 1000);
    assert.deepStrictEqual(flagged(doc), ['되요']);
  });

  it('checks to the end what Bareun cuts off', async () => {
    await fetch(`${mockUrl}/__cut?100`);
    try {
      const said = [...Array(30).keys()].map((n) => `${n}번 잘리는 문장을 여기에 적으면 되요.`);
      const long = `끝이 잘리는 ${'아주 '.repeat(35)}긴 문장도 되요.`;
      const doc = await openMarkdown([...said, long].join('\n\n'));
      const shown = await messagesDuring(check);
      assert.strictEqual(flagged(doc).length, said.length);
      assert.ok(shown.length === 1 && shown[0].includes('문장 1개'), shown.join('\n'));
      // What was not read must not be remembered as free of mistakes.
      await fetch(`${mockUrl}/__cut?0`);
      assert.deepStrictEqual(await sentDuring(check), [long]);
      assert.strictEqual(flagged(doc).length, said.length + 1);
    } finally {
      await fetch(`${mockUrl}/__cut?0`);
    }
  });

  it('reports a failure every time, with a code and no address', async () => {
    const config = vscode.workspace.getConfiguration('bkga');
    const original = config.get('bareun.endpoint');
    const dead = `http://127.0.0.1:${await closedPort()}/private-name`;
    await config.update('bareun.endpoint', dead, vscode.ConfigurationTarget.Global);
    try {
      await openMarkdown('연결할 수 없는 서버로 보내는 문단이다.');
      for (let i = 0; i < 2; i++) {
        const shown = await messagesDuring(check);
        assert.strictEqual(shown.length, 1);
        assert.ok(/연결하지 못했습니다\. .* \([A-Z_]+\)/.test(shown[0]), shown[0]);
        assert.ok(!shown[0].includes('127.0.0.1') && !shown[0].includes('private-name'), shown[0]);
      }
    } finally {
      await config.update('bareun.endpoint', original, vscode.ConfigurationTarget.Global);
    }
    assert.ok(String(original).startsWith(mockUrl));
  });

  it('gets a document through a plan of one request a second, with nothing billed twice', async () => {
    const sentences = [...Array(40).keys()].map((n) => `${n}번째 문장은 조금 천천히 보내도 되요.`);
    const doc = await openMarkdown(sentences.join(' '));
    const before = (await requests()).length;
    await fetch(`${mockUrl}/__limit?1000`);
    try {
      assert.deepStrictEqual(await messagesDuring(check), []);
    } finally {
      await fetch(`${mockUrl}/__limit?0`);
    }
    const taken = (await requests()).slice(before).filter((r) => !r.refused);
    assert.deepStrictEqual(piecesOf(taken.map((r) => r.body.document.content)), [...sentences].sort());
    assert.strictEqual(flagged(doc).length, sentences.length);
  });

  it('says why nothing happened when BKGA is off or the document is too long', async () => {
    const config = vscode.workspace.getConfiguration('bkga');
    await openMarkdown('꺼져 있을 때의 문단.\n\n' + '긴 문서. '.repeat(300));
    await config.update('enabled', false, vscode.ConfigurationTarget.Global);
    assert.ok((await messagesDuring(fixAll)).some((m) => m.includes('꺼져 있습니다')));
    await config.update('enabled', undefined, vscode.ConfigurationTarget.Global);
    await config.update('maxDocumentLength', 1000, vscode.ConfigurationTarget.Global);
    assert.ok((await messagesDuring(fixAll)).some((m) => m.includes('한도는 1,000자')));
    await config.update('maxDocumentLength', undefined, vscode.ConfigurationTarget.Global);
  });
});
