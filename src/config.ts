import * as vscode from 'vscode';
import { DictKey, DICT_KEYS } from './core/dictionaryWords';

export type SeveritySetting = 'auto' | 'error' | 'warning' | 'information' | 'hint';

/** What Bareun can be told to leave alone, by its own names (docs/bareun-api.md). */
export type RevisionOption = 'disable_caret_spacing' | 'disable_vx_spacing';

export interface BkgaConfig {
  enabled: boolean;
  endpoint: string;
  includePaths: string[];
  ignoreEnglish: boolean;
  options: RevisionOption[];
  severity: SeveritySetting;
  ignoreWords: string[];
  maxDocumentLength: number;
  highlightCategories: boolean;
  inlineSuggestions: boolean;
  rememberResults: boolean;
}

export interface CustomDictionaryConfig {
  enabled: boolean;
  endpoint: string;
  domainName: string;
  sets: Record<DictKey, string[]>;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export function getConfig(scope?: vscode.Uri): BkgaConfig {
  const c = vscode.workspace.getConfiguration('bkga', scope);
  const severity = c.get<string>('severity', 'auto');
  const options: RevisionOption[] = [];
  if (c.get<boolean>('allowJoinedTerms', false)) {
    options.push('disable_caret_spacing');
  }
  if (c.get<boolean>('allowJoinedAuxiliaryVerbs', false)) {
    options.push('disable_vx_spacing');
  }
  return {
    enabled: c.get<boolean>('enabled', true),
    endpoint: c.get<string>('bareun.endpoint', '') ?? '',
    includePaths: stringArray(c.get('includePaths', [])),
    ignoreEnglish: c.get<boolean>('ignoreEnglishInMarkdown', true),
    options,
    severity: (['auto', 'error', 'warning', 'information', 'hint'].includes(severity)
      ? severity
      : 'auto') as SeveritySetting,
    ignoreWords: stringArray(c.get('ignoreWords', [])),
    maxDocumentLength: Math.max(1000, c.get<number>('maxDocumentLength', 200000)),
    highlightCategories: c.get<boolean>('highlightCategories', true),
    inlineSuggestions: c.get<boolean>('inlineSuggestions', true),
    rememberResults: c.get<boolean>('rememberResults', true),
  };
}

export function getCustomDictionaryConfig(): CustomDictionaryConfig {
  const c = vscode.workspace.getConfiguration('bkga');
  const sets = {} as Record<DictKey, string[]>;
  for (const key of DICT_KEYS) {
    sets[key] = stringArray(c.get(`customDictionary.${key}`, []));
  }
  return {
    enabled: c.get<boolean>('customDictionary.enabled', false),
    endpoint: c.get<string>('customDictionary.endpoint', '') ?? '',
    domainName: (c.get<string>('customDictionary.domainName', '') ?? '').trim(),
    sets,
  };
}

/**
 * The words that stay as they are, at once and without Bareun. Not those of
 * cpCaretSet: they say where a word is to be split, which only Bareun can do.
 */
export function ownWords(): string[] {
  const { enabled, sets } = getCustomDictionaryConfig();
  return enabled ? [...sets.npSet, ...sets.cpSet, ...sets.vvSet, ...sets.vaSet].filter((word) => word.trim()) : [];
}

/**
 * Write a bkga setting where it is already set, else to the user settings. Words
 * only ever go there (scope `application`): they are often names, and workspace
 * settings get committed. `scope`: a document of the folder it is for.
 */
export async function updateSetting(key: string, value: unknown, scope?: vscode.Uri): Promise<void> {
  const config = vscode.workspace.getConfiguration('bkga', scope);
  const at = config.inspect(key);
  const target =
    at?.workspaceFolderValue !== undefined
      ? vscode.ConfigurationTarget.WorkspaceFolder
      : at?.workspaceValue !== undefined
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.Global;
  await config.update(key, value, target);
}
