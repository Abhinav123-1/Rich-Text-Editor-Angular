import {
  DOMParser as ProseMirrorDOMParser,
  DOMSerializer,
  Node as PMNode,
  type Node as PMNodeType,
} from 'prosemirror-model';
import {
  SCHEMA_VERSION,
  type EditorOutputFormat,
  type EditorValue,
  type RteDocument,
  type RteNodeJson,
} from './models';
import { editorSchema } from './schema';
import { sanitizeHtml, sanitizeHtmlToFragment } from './sanitize';

export type { PMNodeType };

function cloneEmptyDocument(): PMNode {
  const paragraph = editorSchema.nodes['paragraph'].create();
  return editorSchema.nodes['doc'].create(null, paragraph);
}

export function emptyDocumentNode(): PMNode {
  return cloneEmptyDocument();
}

/** Return an empty, versioned document envelope. */
export function emptyDocument(): RteDocument {
  return documentNodeToJson(cloneEmptyDocument());
}

/** Convert a ProseMirror document node into the public versioned JSON shape. */
export function documentNodeToJson(doc: PMNode): RteDocument {
  return {
    version: SCHEMA_VERSION,
    doc: doc.toJSON() as RteNodeJson,
  };
}

/** Convert a versioned envelope (or a bare ProseMirror JSON node) to a node. */
export function documentJsonToNode(input: RteDocument | RteNodeJson): PMNode {
  const candidate = input as RteDocument;
  if (candidate && typeof candidate === 'object' && 'doc' in candidate) {
    if (candidate.version !== SCHEMA_VERSION) {
      throw new Error(`Unsupported document version: ${String(candidate.version)}`);
    }
    return PMNode.fromJSON(editorSchema, candidate.doc);
  }
  return PMNode.fromJSON(editorSchema, input as RteNodeJson);
}

/**
 * Serialize a ProseMirror document node to HTML. The result is sanitized
 * against the editor allow-list, so attributes cannot smuggle scripts or
 * unsafe URLs into the output.
 */
export function documentNodeToHtml(doc: PMNode): string {
  if (typeof document === 'undefined') {
    throw new Error('HTML serialization requires a browser DOM environment.');
  }
  const serializer = DOMSerializer.fromSchema(editorSchema);
  const container = document.createElement('div');
  container.appendChild(serializer.serializeFragment(doc.content));
  return sanitizeHtml(container.innerHTML);
}

function parseSanitizedHtml(html: string): PMNode {
  try {
    const fragment = sanitizeHtmlToFragment(html);
    const parsed = ProseMirrorDOMParser.fromSchema(editorSchema).parse(fragment);
    return parsed.childCount === 0 ? cloneEmptyDocument() : parsed;
  } catch {
    return cloneEmptyDocument();
  }
}

/** Parse untrusted HTML into a schema-valid, sanitized document node. */
export function htmlToDocumentNode(html: string): PMNode {
  if (typeof document === 'undefined') return cloneEmptyDocument();
  if (!html || !html.trim()) return cloneEmptyDocument();
  return parseSanitizedHtml(html);
}

/** Parse multi-line plain text into a document with one paragraph per line. */
export function plainTextToDocumentNode(text: string): PMNode {
  const normalized = text.replace(/\r\n?/g, '\n');
  const paragraphType = editorSchema.nodes['paragraph'];
  const lines = normalized.split('\n');
  const paragraphs = lines.map((line) =>
    paragraphType.create(null, line ? editorSchema.text(line) : undefined),
  );
  return editorSchema.nodes['doc'].create(null, paragraphs.length ? paragraphs : [paragraphType.create()]);
}

/**
 * Convert any accepted input value into a sanitized ProseMirror document.
 * - HTML strings are sanitized and parsed through the schema.
 * - JSON documents are serialized, sanitized, and parsed again so malformed
 *   attributes or unsafe URLs cannot bypass the schema.
 * - Text input (including everything in plain mode) becomes paragraphs.
 */
export function valueToDocumentNode(
  value: EditorValue | null | undefined,
  format: EditorOutputFormat,
): PMNode {
  if (value === null || value === undefined) return cloneEmptyDocument();

  if (typeof value === 'string') {
    if (!value) return cloneEmptyDocument();
    if (format === 'text') return plainTextToDocumentNode(value);
    if (format === 'json') {
      try {
        const parsed = JSON.parse(value) as RteDocument | RteNodeJson;
        return sanitizedNodeFromJson(parsed);
      } catch {
        return cloneEmptyDocument();
      }
    }
    return htmlToDocumentNode(value);
  }

  if (typeof value === 'object') {
    return sanitizedNodeFromJson(value);
  }

  return cloneEmptyDocument();
}

function sanitizedNodeFromJson(input: RteDocument | RteNodeJson): PMNode {
  if (typeof document === 'undefined') return cloneEmptyDocument();
  try {
    const node = documentJsonToNode(input);
    node.check();
    // Round-tripping through sanitized HTML guarantees that every attribute
    // and mark survives the same validation as pasted or loaded HTML.
    return parseSanitizedHtml(documentNodeToHtml(node));
  } catch {
    return cloneEmptyDocument();
  }
}

export function documentNodeToText(doc: PMNode): string {
  return doc.textBetween(0, doc.content.size, '\n', '');
}

/** Serialize a document to HTML, text, or the versioned JSON envelope. */
export function documentToFormat(
  doc: PMNode,
  format: EditorOutputFormat,
): EditorValue {
  switch (format) {
    case 'json':
      return documentNodeToJson(doc);
    case 'text':
      return documentNodeToText(doc);
    case 'html':
    default:
      return documentNodeToHtml(doc);
  }
}

/* -------------------------------------------------------------------------- */
/* Public convenience helpers                                                 */
/* -------------------------------------------------------------------------- */

export function documentToHtml(input: RteDocument | PMNode): string {
  if (isDocumentNode(input)) return documentNodeToHtml(input);
  return documentNodeToHtml(sanitizedNodeFromJson(input));
}

export function documentToText(input: RteDocument | PMNode): string {
  if (isDocumentNode(input)) return documentNodeToText(input);
  return documentNodeToText(sanitizedNodeFromJson(input));
}

export function documentToJson(input: RteDocument | PMNode): RteDocument {
  if (isDocumentNode(input)) return documentNodeToJson(input);
  return documentNodeToJson(sanitizedNodeFromJson(input));
}

export function htmlToDocument(html: string): RteDocument {
  return documentNodeToJson(htmlToDocumentNode(html));
}

export function plainTextToDocument(text: string): RteDocument {
  return documentNodeToJson(plainTextToDocumentNode(text));
}

function isDocumentNode(value: RteDocument | PMNode): value is PMNode {
  return typeof (value as PMNode).toJSON === 'function' && typeof (value as PMNode).nodeSize === 'number';
}

/* -------------------------------------------------------------------------- */
/* Counts and emptiness                                                       */
/* -------------------------------------------------------------------------- */

interface WordSegment {
  segment: string;
  isWordLike?: boolean;
}

interface WordSegmenter {
  segment(input: string): Iterable<WordSegment>;
}

let cachedSegmenter: WordSegmenter | null | undefined;

function getWordSegmenter(): WordSegmenter | null {
  if (cachedSegmenter !== undefined) return cachedSegmenter;
  const Segmenter = (Intl as unknown as { Segmenter?: new (locale?: string, options?: { granularity: string }) => WordSegmenter })
    .Segmenter;
  cachedSegmenter = Segmenter ? new Segmenter(undefined, { granularity: 'word' }) : null;
  return cachedSegmenter;
}

/**
 * Count words using `Intl.Segmenter` when available, with a whitespace
 * fallback. Punctuation-only tokens are not counted.
 */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const segmenter = getWordSegmenter();
  if (segmenter) {
    let count = 0;
    for (const segment of segmenter.segment(trimmed)) {
      if (segment.isWordLike) count++;
    }
    return count;
  }
  return trimmed.split(/\s+/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length;
}

/** Count Unicode code points, excluding line breaks. */
export function countCharacters(text: string): number {
  let count = 0;
  for (const char of text) {
    if (char !== '\n' && char !== '\r') count++;
  }
  return count;
}

export function getDocumentCounts(doc: PMNode): { words: number; characters: number; text: string } {
  const text = documentNodeToText(doc);
  return {
    text,
    words: countWords(text),
    characters: countCharacters(text),
  };
}

/** A document is empty when it has no text and no media/structural content. */
export function isDocumentEmpty(doc: PMNode): boolean {
  let hasContent = false;
  doc.descendants((node) => {
    if (hasContent) return false;
    if (node.isText && node.text && node.text.trim().length > 0) {
      hasContent = true;
      return false;
    }
    if (['image', 'horizontal_rule', 'table'].includes(node.type.name)) {
      hasContent = true;
      return false;
    }
    return true;
  });
  return !hasContent;
}
