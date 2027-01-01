import * as vscode from 'vscode';
import { DocumentIssues } from '../check/documentIssues';
import { getCustomDictionaryConfig } from '../config';
import { categoryInfo, GROUP_COLOR_ID } from '../core/categories';
import { DICT_CATEGORY_LABELS, dictionaryCandidate, stripPunctuation } from '../core/dictionaryWords';
import { charDiff } from '../core/diff';
import { escapeMarkdown, htmlText, inlineCode } from '../core/escape';
import { composeHangul } from '../core/hangul';
import { CustomDictionaryService } from '../dictionary/service';
import { preview, suggested } from './labels';

/** The only commands a hover link may run. Document text never becomes a link. */
const HOVER_COMMANDS = [
  'bkga.applySuggestion',
  'bkga.ignoreWord',
  'bkga.ignoreSentence',
  'bkga.addWordToCustomDictionary',
  'bkga.removeWordFromCustomDictionary',
  'bkga.showCustomDictionary',
];

function commandLink(icon: string, label: string, command: string, args: unknown): string {
  return `[$(${icon}) ${escapeMarkdown(label)}](command:${command}?${encodeArgs(args)})`;
}

function encodeArgs(args: unknown): string {
  // encodeURIComponent leaves ()'!*~ alone; an unbalanced paren would end the link early.
  return encodeURIComponent(JSON.stringify([args])).replace(
    /[()'!*~]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** ThemeColor id → the CSS variable VS Code defines for it ('bkga.spelling' → var(--vscode-bkga-spelling)). */
function themeVar(colorId: string): string {
  return `var(--vscode-${colorId.replace(/\./g, '-')})`;
}

function visible(text: string): string {
  return text.length > 0 && text.trim() === '' ? '␣'.repeat(text.length) : text;
}

/** Original and suggestion side by side, with only the changed characters tinted. */
function renderChange(original: string, suggestion: string): string {
  const parts = charDiff(original, suggestion);
  const paint = (text: string, colorId: string) =>
    `<span style="background-color:${themeVar(colorId)};">${htmlText(visible(text))}</span>`;
  const from = parts
    .map((p) => (p.op === 'same' ? htmlText(p.text) : p.op === 'del' ? paint(p.text, 'bkga.removedBackground') : ''))
    .join('');
  const to = parts
    .map((p) => (p.op === 'same' ? htmlText(p.text) : p.op === 'ins' ? paint(p.text, 'bkga.insertedBackground') : ''))
    .join('');
  return `**${from}** &nbsp;→&nbsp; **${suggested(to)}**`;
}

/**
 * Details on demand: the hover appears only over a flagged span, and carries the
 * category, the change, Bareun's explanation and one-click actions.
 */
export class BkgaHoverProvider implements vscode.HoverProvider {
  constructor(
    private readonly documents: DocumentIssues,
    private readonly dictionary: CustomDictionaryService
  ) {}

  provideHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    const issue = this.documents.issueAt(document, position);
    if (!issue) {
      return undefined;
    }

    const md = new vscode.MarkdownString(undefined, true);
    md.isTrusted = { enabledCommands: HOVER_COMMANDS };
    // HTML is on only for coloured <span>s; all text goes through htmlText().
    md.supportHtml = true;

    const info = categoryInfo(issue.category);
    md.appendMarkdown(
      `<span style="color:${themeVar(GROUP_COLOR_ID[info.group])};">●</span> **${htmlText(info.label)}** <span style="color:var(--vscode-descriptionForeground);">— ${htmlText(info.what)}</span>\n\n`
    );

    const written = document.getText(issue.range);
    const original = composeHangul(written).text;
    const links: string[] = [];
    issue.suggestions.slice(0, 3).forEach((s, i) => {
      md.appendMarkdown(`${i === 0 ? '' : '또는 '}${renderChange(original, s)}\n\n`);
      links.push(
        commandLink('check', i === 0 ? '고치기' : `고치기: ${preview(suggested(s), 20)}`, 'bkga.applySuggestion', {
          uri: document.uri.toString(),
          start: issue.start,
          end: issue.end,
          original: written,
          replacement: s,
        })
      );
    });

    // Bareun's explanation is already the diagnostic message VS Code shows
    // right above this hover, so only the rule reference is added here.
    if (issue.help?.ruleArticle) {
      md.appendMarkdown(
        `<span style="color:var(--vscode-descriptionForeground);">근거: ${htmlText(issue.help.ruleArticle)}</span>\n\n`
      );
    }

    const ignoreWord = stripPunctuation(original);
    if (ignoreWord && !/\s/.test(ignoreWord)) {
      links.push(commandLink('eye-closed', '단어 무시', 'bkga.ignoreWord', { word: ignoreWord }));
    }
    links.push(
      commandLink('circle-slash', '문장 무시', 'bkga.ignoreSentence', { uri: document.uri.toString(), start: issue.start })
    );

    const candidate = dictionaryCandidate(issue.lemma, issue.pos);
    if (candidate) {
      const dictWord = candidate.word;
      const registered = this.dictionary.lookup(dictWord);
      if (registered.length > 0) {
        md.appendMarkdown(
          `$(book) ${inlineCode(dictWord)} 단어는 ${escapeMarkdown(
            registered.map((k) => DICT_CATEGORY_LABELS[k].title).join(', ')
          )}에 있습니다. ${
            !getCustomDictionaryConfig().enabled
              ? '지금은 사용자 사전이 꺼져 있습니다.'
              : this.dictionary.needsSync()
                ? '바른AI와 동기화하기 전입니다.'
                : '바른AI에 반영되면 표시하지 않습니다.'
          }\n\n`
        );
        links.push(commandLink('book', '사전 보기', 'bkga.showCustomDictionary', {}));
        for (const dictKey of registered) {
          links.push(
            commandLink('trash', `${DICT_CATEGORY_LABELS[dictKey].title}에서 삭제`, 'bkga.removeWordFromCustomDictionary', {
              word: dictWord,
              dictKey,
            })
          );
        }
      } else {
        links.push(
          commandLink('book', '사전에 추가', 'bkga.addWordToCustomDictionary', {
            word: dictWord,
            suggestedDictKey: candidate.dictKey,
          })
        );
      }
    }

    md.appendMarkdown('---\n\n' + links.join(' · '));
    return new vscode.Hover(md, issue.range);
  }
}
