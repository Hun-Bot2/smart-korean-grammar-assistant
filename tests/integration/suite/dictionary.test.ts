import * as assert from 'assert';
import * as vscode from 'vscode';
import {
  answering,
  check,
  flagged,
  messagesDuring,
  mockUrl,
  openMarkdown,
  requests,
  sentDuring,
  setGlobal,
  waitFor,
  withDictionary,
} from './helpers';

const settings = () => vscode.workspace.getConfiguration('bkga');
const first = (items: any[]) => items[0];
const add = (word: string) =>
  answering({ pick: first }, () =>
    vscode.commands.executeCommand('bkga.addWordToCustomDictionary', { word, suggestedDictKey: 'cpSet' })
  );
const dictionariesSent = async () =>
  (await requests()).filter((r) => r.path.includes('CustomDictionary')).map((r) => r.body);

describe('the custom dictionary', () => {
  afterEach(async () => {
    for (const key of ['enabled', 'cpSet', 'npSet', 'domainName', 'endpoint']) {
      await setGlobal(`customDictionary.${key}`, undefined);
    }
    await setGlobal('ignoreWords', undefined);
  });

  it('adding and removing a word sends nothing, asks for nothing, and shows at once', async () => {
    const doc = await openMarkdown('오늘도 글다듬이로 원고를 손보고 나서 보냈습니다.');
    await check();
    assert.deepStrictEqual(flagged(doc), ['글다듬이로']);

    let shown: string[] = [];
    const sent = await sentDuring(async () => {
      shown = await messagesDuring(() => add('글다듬이'));
      await waitFor(() => flagged(doc).length === 0 || undefined);
      await check();
    });
    assert.deepStrictEqual(sent, []);
    assert.ok(shown.length === 1 && shown[0].includes('동기화할 때 보냅니다'), shown.join('\n'));
    assert.deepStrictEqual(settings().inspect('customDictionary.cpSet')?.globalValue, ['글다듬이']);
    assert.strictEqual(settings().inspect('customDictionary.enabled')?.globalValue, true);

    const sentByRemoving = await sentDuring(async () => {
      shown = await messagesDuring(() =>
        vscode.commands.executeCommand('bkga.removeWordFromCustomDictionary', { word: '글다듬이', dictKey: 'cpSet' })
      );
      await waitFor(() => flagged(doc).length === 1 || undefined);
      await check();
    });
    assert.deepStrictEqual(sentByRemoving, []);
    assert.deepStrictEqual(shown, [], 'nothing is left to sync');
  });

  it('says that a word to be split has to be synced first', async () => {
    const split = (items: any[]) => items.find((i) => i.key === 'cpCaretSet');
    const sent = await sentDuring(async () => {
      const shown = await messagesDuring(() =>
        answering({ pick: split }, () => vscode.commands.executeCommand('bkga.addWordToCustomDictionary', { word: '낱말^지기' }))
      );
      assert.ok(shown.length === 1 && shown[0].includes('동기화해야'), shown.join('\n'));
    });
    assert.deepStrictEqual(sent, []);
    await setGlobal('customDictionary.cpCaretSet', undefined);
  });

  it('the first sync asks for a name and sends every word at once', async () => {
    await setGlobal('customDictionary.endpoint', `${mockUrl}/bareun.CustomDictionaryService/UpdateCustomDictionary`);
    const before = (await dictionariesSent()).length;
    await messagesDuring(async () => {
      await add('글다듬이');
      await add('낱말지기');
    });
    assert.strictEqual((await dictionariesSent()).length, before);
    await answering({ input: 'named-later' }, () => vscode.commands.executeCommand('bkga.syncCustomDictionary'));
    const sent = (await dictionariesSent()).slice(before);
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0].domain_name, 'named-later');
    assert.deepStrictEqual(sent[0].dict.cp_set.items, { 글다듬이: 1, 낱말지기: 1 });
  });

  it('지금 동기화 in the notice sends it', async () => {
    await withDictionary(['글다듬이'], async () => {
      const before = (await dictionariesSent()).length;
      await messagesDuring(async () => {
        await add('낱말지기');
        await waitFor(async () => (await dictionariesSent()).length > before || undefined);
      }, '지금 동기화');
      assert.strictEqual((await dictionariesSent()).length, before + 1);
    });
  });

  it('a word added where the dictionary was never synced costs nothing either', async () => {
    await withDictionary(
      ['글다듬이'],
      async () => {
        await openMarkdown('다른 컴퓨터에서 글다듬이를 먼저 넣어 두었습니다.\n\n여기에서는 낱말지기를 새로 넣어 보겠습니다.');
        await check();
        const sent = await sentDuring(async () => {
          await messagesDuring(() => add('낱말지기'));
          await check();
        });
        assert.deepStrictEqual(sent, []);
        await vscode.commands.executeCommand('bkga.syncCustomDictionary');
        assert.strictEqual((await sentDuring(check)).join('\n').match(/낱말지기/g)?.length, 1, 'the sync is what changes answers');
      },
      'from-elsewhere'
    );
  });

  it('asks before it empties the dictionary on the server', async () => {
    await withDictionary([], async () => {
      const sync = () => vscode.commands.executeCommand('bkga.syncCustomDictionary');
      let shown: string[] = [];
      assert.deepStrictEqual(await sentDuring(async () => (shown = await messagesDuring(sync))), []);
      assert.ok(shown.length === 1 && shown[0].includes('비울까요'), shown.join('\n'));
      assert.strictEqual((await sentDuring(() => messagesDuring(sync, '비우기'))).length, 1);
    });
  });

  it('takes back ignored words and words of the dictionary in one list, and sends nothing', async () => {
    await setGlobal('ignoreWords', ['김아무개', '되요']);
    await setGlobal('customDictionary.cpSet', ['글다듬이', '낱말지기']);
    await setGlobal('customDictionary.npSet', ['글다듬이']);
    const chosen = (items: any[]) =>
      items.filter((i) => i.label === '되요' || (i.label === '글다듬이' && i.description.includes('복합명사')));
    const sent = await sentDuring(() =>
      messagesDuring(() => answering({ pick: chosen }, () => vscode.commands.executeCommand('bkga.removeWords')))
    );
    assert.deepStrictEqual(sent, []);
    assert.deepStrictEqual(settings().get('ignoreWords'), ['김아무개']);
    assert.deepStrictEqual(settings().get('customDictionary.cpSet'), ['낱말지기']);
    assert.deepStrictEqual(settings().get('customDictionary.npSet'), ['글다듬이']);
  });

  it('the hover of a word that is in it can take it out', async () => {
    await setGlobal('customDictionary.cpSet', ['글다듬이']); // but the dictionary is off
    const doc = await openMarkdown('호버에서도 글다듬이로 지울 수 있는지 봅니다.');
    await check();
    const at = doc.positionAt(doc.getText().indexOf('글다듬이로') + 1);
    const hovers = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', doc.uri, at);
    const text = hovers.flatMap((h) => h.contents).map((c) => (c as vscode.MarkdownString).value).join('\n');
    assert.ok(text.includes('command:bkga.removeWordFromCustomDictionary'), text);
    assert.ok(text.includes('꺼져 있습니다'), text);
  });
});
