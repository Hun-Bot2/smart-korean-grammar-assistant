/**
 * A Bareun key as typed or pasted, without the white space around it, or
 * undefined if it cannot be one. A line break or a control character inside
 * would make fetch() fail with an error message that quotes the key.
 */
export function parseApiKey(raw: unknown): string | undefined {
  const key = typeof raw === 'string' ? raw.trim() : '';
  return /^[\x21-\x7e]{8,256}$/.test(key) ? key : undefined;
}

/**
 * Where a settings file (.vscode/settings.json, *.code-workspace) holds an API
 * key: v1.0 allowed that, and the file is usually committed. VS Code no longer
 * reports such a value, so the text itself is searched.
 */
export function findKeyInSettings(json: string): number | undefined {
  const match = /"(?:bkga|skga)\.bareun\.apiKey"\s*:\s*"[^"\n]*[^"\s]/.exec(json);
  return match?.index;
}
