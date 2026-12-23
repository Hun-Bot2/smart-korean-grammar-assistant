/** How a document is read. `text` is Markdown in which indented lines are not code. */
export type DocumentKind = 'markdown' | 'mdx' | 'text';

/**
 * What VS Code calls the documents BKGA checks. The `when` clauses in
 * package.json hold the same list. prompt, instructions, chatagent and skill
 * are Markdown: *.prompt.md, *.instructions.md, *.agent.md, SKILL.md.
 */
export const LANGUAGES = ['markdown', 'mdx', 'prompt', 'instructions', 'chatagent', 'skill', 'plaintext'];

/** Undefined for a document that is not checked. `path` is undefined for one that was never saved. */
export function documentKind(languageId: string, path: string | undefined): DocumentKind | undefined {
  if (!LANGUAGES.includes(languageId)) {
    return undefined;
  }
  const extension = /\.\w+$/.exec(path ?? '')?.[0].toLowerCase();
  // Without an MDX extension the file is plain text to VS Code, and many set it to Markdown.
  if (languageId === 'mdx' || extension === '.mdx') {
    return 'mdx';
  }
  if (languageId !== 'plaintext') {
    return 'markdown';
  }
  // Every file VS Code does not know is plain text, a key or a database dump as well.
  return path === undefined || extension === '.txt' ? 'text' : undefined;
}
