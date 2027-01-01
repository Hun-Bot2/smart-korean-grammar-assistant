import * as vscode from 'vscode';
import { DocumentKind, documentKind } from '../core/documentKind';
import { composeHangul } from '../core/hangul';
import { Segmentation, segmentMarkdown } from '../core/markdown';
import { OffsetMapper } from '../core/offsets';

/** A document as it is read: with its Hangul composed, and the way back to its own offsets. */
export interface Source {
  text: string;
  toOriginal: OffsetMapper;
  seg: Segmentation;
}

/** How to read a document, or undefined if BKGA does not check such documents. */
export function kindOf(doc: vscode.TextDocument): DocumentKind | undefined {
  switch (doc.uri.scheme) {
    case 'file':
      return documentKind(doc.languageId, doc.uri.path);
    case 'untitled':
      return documentKind(doc.languageId, undefined);
    default:
      return undefined;
  }
}

export function read(doc: vscode.TextDocument): Source {
  const composed = composeHangul(doc.getText());
  return { ...composed, seg: segmentMarkdown(composed.text, kindOf(doc)) };
}
