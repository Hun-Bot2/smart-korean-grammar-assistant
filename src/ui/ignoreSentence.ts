import * as vscode from 'vscode';
import { DocumentIssues } from '../check/documentIssues';
import { IgnoredSentences, Sentence, sentencesOf } from '../check/ignoredSentences';
import { kindOf, read } from '../check/source';
import { count } from '../core/numbers';
import { flashStatus, notify } from '../notify';
import { preview } from './labels';

/** The sentence a link or quick fix was offered for. `start` is the offset of something in it. */
function sentenceOf(arg: Record<string, unknown>): { doc: vscode.TextDocument; sentence: Sentence } | undefined {
  const { uri, start } = arg;
  const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri);
  const sentence =
    doc && kindOf(doc) && typeof start === 'number'
      ? sentencesOf(read(doc)).find((s) => s.start <= start && start < s.end)
      : undefined;
  return doc && sentence && { doc, sentence };
}

/** Also shows what is ignored in a document that was never checked. */
async function ignore(
  ignored: IgnoredSentences,
  documents: DocumentIssues,
  doc: vscode.TextDocument,
  sentences: readonly Sentence[]
): Promise<void> {
  if (!documents.get(doc.uri)) {
    documents.set(doc, { status: 'idle' });
  }
  await ignored.add(sentences);
  const what = sentences.length > 1 ? `문장 ${count(sentences.length)}개를` : '문장을';
  flashStatus(`$(circle-slash) BKGA: ${what} 무시합니다. 문장을 고치면 다시 검사합니다.`);
}

export async function ignoreSentence(
  ignored: IgnoredSentences,
  documents: DocumentIssues,
  arg: Record<string, unknown>
): Promise<void> {
  const found = sentenceOf(arg);
  if (found) {
    await ignore(ignored, documents, found.doc, [found.sentence]);
  }
}

export async function restoreSentence(ignored: IgnoredSentences, arg: Record<string, unknown>): Promise<void> {
  const found = sentenceOf(arg);
  if (found) {
    await restore(ignored, [found.sentence]);
  }
}

async function restore(ignored: IgnoredSentences, sentences: readonly Sentence[]): Promise<void> {
  await ignored.remove(sentences);
  flashStatus('BKGA: 무시를 해제했습니다. 다음 검사부터 다시 검사합니다.');
}

/** Needs no underline, so a sentence can be kept from ever being sent. */
export async function ignoreSentenceAtCursor(
  ignored: IgnoredSentences,
  documents: DocumentIssues,
  { document: doc, selections }: vscode.TextEditor
): Promise<void> {
  const chosen = selections.map((s) => ({ start: doc.offsetAt(s.start), end: doc.offsetAt(s.end) }));
  const sentences = kindOf(doc)
    ? sentencesOf(read(doc)).filter((s) =>
        chosen.some((c) => (c.start === c.end ? s.start <= c.start && c.start <= s.end : s.start < c.end && c.start < s.end))
      )
    : [];
  if (sentences.length === 0) {
    flashStatus('BKGA: 무시할 문장에 커서를 두거나 문장을 선택해 주세요.');
    return;
  }
  await ignore(ignored, documents, doc, sentences);
}

/** The ignored sentences of the document, to take some back. */
export async function showIgnoredSentences(ignored: IgnoredSentences, doc: vscode.TextDocument): Promise<void> {
  const byId = new Map<string, { label: string; lines: number[]; sentence: Sentence }>();
  for (const sentence of ignored.in(doc)) {
    const line = doc.positionAt(sentence.start).line + 1;
    const item = byId.get(sentence.id);
    if (item) {
      item.lines.push(line);
    } else {
      byId.set(sentence.id, { label: preview(sentence.text, 80), lines: [line], sentence });
    }
  }
  if (byId.size === 0) {
    const elsewhere = ignored.size > 0 ? ` 다른 곳에서 무시한 문장은 ${count(ignored.size)}개입니다.` : '';
    notify('info', `이 문서에는 무시한 문장이 없습니다.${elsewhere}`, ignored.size > 0 ? { '모두 해제': () => ignored.clear() } : {});
    return;
  }
  const items = [...byId.values()].map((item) => ({ ...item, description: `${item.lines.join(', ')}행` }));
  const picked = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: `BKGA: 이 문서에서 무시한 문장 ${count(items.length)}개`,
    placeHolder: '다시 검사할 문장을 Space로 고르고 Enter를 누르세요',
  });
  if (picked?.length) {
    await restore(ignored, picked.map((item) => item.sentence));
  }
}
