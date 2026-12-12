import * as vscode from 'vscode';
import { categoryInfo, GROUP_COLOR_ID } from './core/categories';
import { inlineDiff } from './core/diff';
import { escapeMarkdown, htmlText, inlineCode } from './core/escape';
import { CustomDictionaryService } from './customDictionary';
import { DICT_CATEGORY_LABELS, dictionaryCandidate, stripPunctuation } from './customDictionaryMeta';
import { DIAGNOSTIC_SOURCE, DiagnosticsManager } from './diagnostics';

/** The only commands a hover link may run. Document text never becomes a link. */
export const HOVER_COMMANDS = [
  'bkga.applySuggestion',
  'bkga.ignoreWord',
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

/** '되요.' → '돼요.' with only 되 / 돼 highlighted, in theme-aware diff colours. */
function renderChange(original: string, suggestion: string): string {
  const d = inlineDiff(original, suggestion);
  const del = d.removed
    ? `<span style="background-color:${themeVar('bkga.removedBackground')};">${htmlText(visible(d.removed))}</span>`
    : '';
  const ins = d.added
    ? `<span style="background-color:${themeVar('bkga.insertedBackground')};">${htmlText(visible(d.added))}</span>`
    : '';
  const pre = htmlText(d.prefix);
  const suf = htmlText(d.suffix);
  return `**${pre}${del}${suf}** &nbsp;→&nbsp; **${pre}${ins}${suf}**`;
}

/**
 * Details on demand: the hover appears only over a flagged span, and carries the
 * category, the change, Bareun's explanation and one-click actions.
 */
export class BkgaHoverProvider implements vscode.HoverProvider {
  constructor(
    private readonly diagnostics: DiagnosticsManager,
    private readonly dictionary: CustomDictionaryService
  ) {}

  provideHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    const diag = this.diagnostics
      .getDiagnostics(document.uri)
      .find((d) => d.source === DIAGNOSTIC_SOURCE && d.range.contains(position));
    const issue = diag && this.diagnostics.getIssue(diag);
    if (!diag || !issue) {
      return undefined;
    }

    const md = new vscode.MarkdownString(undefined, true);
    md.isTrusted = { enabledCommands: HOVER_COMMANDS };
    // HTML is on only for coloured <span>s; all text goes through htmlText().
    md.supportHtml = true;

    const info = categoryInfo(issue.category);
    md.appendMarkdown(
      `<span style="color:${themeVar(GROUP_COLOR_ID[info.group])};">●</span> **${htmlText(info.label)}**\n\n`
    );

    const original = document.getText(diag.range);
    const links: string[] = [];
    issue.suggestions.slice(0, 3).forEach((s, i) => {
      md.appendMarkdown(`${i === 0 ? '' : '또는 '}${renderChange(original, s)}\n\n`);
      links.push(
        commandLink('check', i === 0 ? '수정' : `'${s.slice(0, 20)}'(으)로 수정`, 'bkga.applySuggestion', {
          uri: document.uri.toString(),
          version: document.version,
          start: document.offsetAt(diag.range.start),
          end: document.offsetAt(diag.range.end),
          original,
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
      links.push(commandLink('eye-closed', '무시', 'bkga.ignoreWord', { word: ignoreWord }));
    }

    const candidate = dictionaryCandidate(issue.lemma, issue.pos);
    if (candidate) {
      const dictWord = candidate.word;
      const registered = this.dictionary.lookup(dictWord);
      if (registered.length > 0) {
        md.appendMarkdown(
          `$(book) ${inlineCode(dictWord)}은(는) ${escapeMarkdown(
            registered.map((k) => DICT_CATEGORY_LABELS[k].title).join(', ')
          )}에 등록되어 있습니다. 사전이 서버에 반영되면 더 이상 지적되지 않습니다.\n\n`
        );
        links.push(commandLink('book', '사전 보기', 'bkga.showCustomDictionary', {}));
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
    return new vscode.Hover(md, diag.range);
  }
}
