import * as vscode from 'vscode';
import { DictKey, DICT_KEYS } from './customDictionaryMeta';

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
    includePaths: stringArray(c.get('includePaths', ['**/*.md'])),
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

/** Write to the same level the user already set the value at, else workspace/global. */
export function configTarget(section: string, key: string): vscode.ConfigurationTarget {
  const inspected = vscode.workspace.getConfiguration(section).inspect(key);
  if (inspected?.workspaceFolderValue !== undefined) {
    return vscode.ConfigurationTarget.WorkspaceFolder;
  }
  if (inspected?.workspaceValue !== undefined) {
    return vscode.ConfigurationTarget.Workspace;
  }
  if (inspected?.globalValue !== undefined) {
    return vscode.ConfigurationTarget.Global;
  }
  return vscode.workspace.workspaceFolders?.length
    ? vscode.ConfigurationTarget.Workspace
    : vscode.ConfigurationTarget.Global;
}
