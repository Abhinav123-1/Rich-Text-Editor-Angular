/*
 * Public API Surface of rich-text-editor
 */

export * from './lib/rich-text-editor';
export * from './lib/config';
export * from './lib/labels';
export * from './lib/models';
export {
  countCharacters,
  countWords,
  documentToHtml,
  documentToJson,
  documentToText,
  emptyDocument,
  getDocumentCounts,
  htmlToDocument,
  isDocumentEmpty,
  plainTextToDocument,
} from './lib/serialization';
