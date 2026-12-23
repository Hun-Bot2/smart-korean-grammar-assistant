import * as vscode from 'vscode';
import { DictKey, DICT_KEYS } from './core/dictionaryWords';

export type SeveritySetting = 'auto' | 'error' | 'warning' | 'information' | 'hint';

export interface BkgaConfig {
  enabled: boolean;
  endpoint: string;
  includePaths: string[];
  ignoreEnglish: boolean;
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
  return {
    enabled: c.get<boolean>('enabled', true),
    endpoint: c.get<string>('bareun.endpoint', '') ?? '',
    includePaths: stringArray(c.get('includePaths', [])),
    ignoreEnglish: c.get<boolean>('ignoreEnglishInMarkdown', true),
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
 * Write a bkga setting where it is already set, else to the user settings: words
 * the user ignores or adds are often names, and workspace settings get committed.
 */
export async function updateSetting(key: string, value: unknown): Promise<void> {
  const config = vscode.workspace.getConfiguration('bkga');
  const at = config.inspect(key);
  const target =
    at?.workspaceFolderValue !== undefined
      ? vscode.ConfigurationTarget.WorkspaceFolder
      : at?.workspaceValue !== undefined
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.Global;
  await config.update(key, value, target);
}
