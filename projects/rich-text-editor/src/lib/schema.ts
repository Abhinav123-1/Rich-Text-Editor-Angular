import type {
  DOMOutputSpec,
  MarkSpec,
  Node as ProseMirrorNode,
  NodeSpec,
  Schema,
} from 'prosemirror-model';
import { Schema as ProseMirrorSchema } from 'prosemirror-model';
import {
  bulletList as bulletListSpec,
  listItem as listItemSpec,
  orderedList as orderedListSpec,
} from 'prosemirror-schema-list';
import { tableNodes } from 'prosemirror-tables';
import { FONT_SIZES, LINE_HEIGHTS, type EditorAlignment, type ImageAlignment } from './models';
import {
  isValidColor,
  normalizeImageSrc,
  normalizeLinkUrl,
  sanitizeStyleAttribute,
} from './sanitize';

export const ALIGNMENTS: readonly EditorAlignment[] = ['left', 'center', 'right', 'justify'];
export const IMAGE_ALIGNMENTS: readonly ImageAlignment[] = ['left', 'center', 'right'];
export const PARAGRAPH_SPACING_VALUES = ['0px', '4px', '8px', '16px'] as const;
export const INDENT_STEP_PX = 24;
export const MAX_INDENT_LEVEL = 6;
export const DEFAULT_HIGHLIGHT_COLOR = '#fff59d';
export const MAX_IMAGE_WIDTH = 4000;
export const MIN_IMAGE_WIDTH = 40;

export function sanitizeAlignment(value: unknown): EditorAlignment | null {
  return typeof value === 'string' && (ALIGNMENTS as readonly string[]).includes(value)
    ? (value as EditorAlignment)
    : null;
}

export function sanitizeImageAlignment(value: unknown): ImageAlignment | null {
  return typeof value === 'string' && (IMAGE_ALIGNMENTS as readonly string[]).includes(value)
    ? (value as ImageAlignment)
    : null;
}

export function sanitizeLineHeight(value: unknown): string | null {
  return typeof value === 'string' && LINE_HEIGHTS.includes(value) ? value : null;
}

export function sanitizeParagraphSpacing(value: unknown): string | null {
  return typeof value === 'string' &&
    (PARAGRAPH_SPACING_VALUES as readonly string[]).includes(value)
    ? value
    : null;
}

export function sanitizeIndent(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(MAX_INDENT_LEVEL, Math.max(0, Math.round(value)));
}

export function sanitizeFontFamily(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = sanitizeStyleAttribute(`font-family: ${value}`);
  if (!cleaned) return null;
  return cleaned.slice(cleaned.indexOf(':') + 1).trim();
}

export function sanitizeFontSize(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = sanitizeStyleAttribute(`font-size: ${value}`);
  if (!cleaned) return null;
  return cleaned.slice(cleaned.indexOf(':') + 1).trim();
}

export function sanitizeColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return isValidColor(trimmed) ? trimmed.toLowerCase() : null;
}

export function sanitizeImageWidth(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number.parseFloat(value) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;
  return Math.round(Math.min(MAX_IMAGE_WIDTH, Math.max(MIN_IMAGE_WIDTH, numeric)));
}

export function sanitizeTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 500) : null;
}

/* -------------------------------------------------------------------------- */
/* Style helpers shared by DOM serialization and parsing                       */
/* -------------------------------------------------------------------------- */

export interface BlockAttrs {
  textAlign?: EditorAlignment | null;
  lineHeight?: string | null;
  marginTop?: string | null;
  marginBottom?: string | null;
  indent?: number;
}

export function blockAttrsToStyle(attrs: BlockAttrs): string {
  const parts: string[] = [];
  const align = sanitizeAlignment(attrs.textAlign);
  if (align) parts.push(`text-align: ${align}`);
  const lineHeight = sanitizeLineHeight(attrs.lineHeight);
  if (lineHeight) parts.push(`line-height: ${lineHeight}`);
  const marginTop = sanitizeParagraphSpacing(attrs.marginTop);
  if (marginTop) parts.push(`margin-top: ${marginTop}`);
  const marginBottom = sanitizeParagraphSpacing(attrs.marginBottom);
  if (marginBottom) parts.push(`margin-bottom: ${marginBottom}`);
  const indent = sanitizeIndent(attrs.indent ?? 0);
  if (indent > 0) parts.push(`margin-left: ${indent * INDENT_STEP_PX}px`);
  return sanitizeStyleAttribute(parts.join('; '));
}

function getBlockDOMAttrs(attrs: BlockAttrs): Record<string, string> {
  const style = blockAttrsToStyle(attrs);
  return style ? { style } : {};
}

function parseStyle(dom: HTMLElement): CSSStyleDeclaration | null {
  return dom.style ?? null;
}

function parseBlockAttrs(dom: HTMLElement): BlockAttrs {
  const style = parseStyle(dom);
  const textAlign = sanitizeAlignment(style?.textAlign || dom.getAttribute('align'));
  const lineHeight = sanitizeLineHeight(style?.lineHeight);
  const marginTop = sanitizeParagraphSpacing(style?.marginTop);
  const marginBottom = sanitizeParagraphSpacing(style?.marginBottom);
  const marginLeft = Number.parseFloat(style?.marginLeft ?? '');
  const indent =
    Number.isFinite(marginLeft) && marginLeft > 0 ? sanitizeIndent(marginLeft / INDENT_STEP_PX) : 0;
  return { textAlign, lineHeight, marginTop, marginBottom, indent };
}

const blockAttrSpec = {
  textAlign: { default: null, validate: 'string|null' },
  lineHeight: { default: null, validate: 'string|null' },
  marginTop: { default: null, validate: 'string|null' },
  marginBottom: { default: null, validate: 'string|null' },
  indent: { default: 0, validate: 'number' },
};

const blockNodeSpecBase = {
  group: 'block',
  attrs: blockAttrSpec,
  parseDOM: [
    {
      tag: 'p',
      getAttrs: (dom: HTMLElement) => parseBlockAttrs(dom),
    },
  ],
};

function headingParseRule(
  tag: string,
  level: number,
): {
  tag: string;
  getAttrs: (dom: HTMLElement) => BlockAttrs & { level: number };
} {
  return {
    tag,
    getAttrs: (dom: HTMLElement) => ({ ...parseBlockAttrs(dom), level }),
  };
}

/* -------------------------------------------------------------------------- */
/* Marks                                                                      */
/* -------------------------------------------------------------------------- */

function isBoldWeight(weight: string): boolean {
  if (!weight) return false;
  if (weight === 'bold' || weight === 'bolder') return true;
  const numeric = Number.parseInt(weight, 10);
  return Number.isFinite(numeric) && numeric >= 600;
}

function textDecorationOf(style: CSSStyleDeclaration | null): string {
  if (!style) return '';
  return `${style.textDecorationLine || ''} ${style.textDecoration || ''}`.toLowerCase();
}

const strongMark: MarkSpec = {
  parseDOM: [
    { tag: 'strong' },
    {
      tag: 'b',
      getAttrs: (dom) =>
        dom instanceof HTMLElement && dom.style.fontWeight === 'normal' ? false : null,
    },
    {
      tag: 'span',
      getAttrs: (dom) =>
        dom instanceof HTMLElement && isBoldWeight(dom.style.fontWeight) ? null : false,
    },
  ],
  toDOM: (): DOMOutputSpec => ['strong', 0],
};

const emMark: MarkSpec = {
  parseDOM: [
    { tag: 'em' },
    { tag: 'i' },
    {
      tag: 'span',
      getAttrs: (dom) => {
        if (!(dom instanceof HTMLElement)) return false;
        const value = dom.style.fontStyle.toLowerCase();
        return value === 'italic' || value === 'oblique' ? null : false;
      },
    },
  ],
  toDOM: (): DOMOutputSpec => ['em', 0],
};

const underlineMark: MarkSpec = {
  parseDOM: [
    { tag: 'u' },
    {
      tag: 'span',
      getAttrs: (dom) =>
        dom instanceof HTMLElement && textDecorationOf(dom.style).includes('underline')
          ? null
          : false,
    },
  ],
  toDOM: (): DOMOutputSpec => ['u', 0],
};

const strikeMark: MarkSpec = {
  parseDOM: [
    { tag: 's' },
    { tag: 'strike' },
    { tag: 'del' },
    {
      tag: 'span',
      getAttrs: (dom) =>
        dom instanceof HTMLElement && textDecorationOf(dom.style).includes('line-through')
          ? null
          : false,
    },
  ],
  toDOM: (): DOMOutputSpec => ['s', 0],
};

const superscriptMark: MarkSpec = {
  excludes: 'subscript',
  parseDOM: [
    { tag: 'sup' },
    {
      tag: 'span',
      getAttrs: (dom) =>
        dom instanceof HTMLElement && dom.style.verticalAlign.toLowerCase() === 'super'
          ? null
          : false,
    },
  ],
  toDOM: (): DOMOutputSpec => ['sup', 0],
};

const subscriptMark: MarkSpec = {
  excludes: 'superscript',
  parseDOM: [
    { tag: 'sub' },
    {
      tag: 'span',
      getAttrs: (dom) =>
        dom instanceof HTMLElement && dom.style.verticalAlign.toLowerCase() === 'sub'
          ? null
          : false,
    },
  ],
  toDOM: (): DOMOutputSpec => ['sub', 0],
};

const linkMark: MarkSpec = {
  attrs: {
    href: { default: '' },
    target: { default: null },
    rel: { default: 'noopener noreferrer' },
    title: { default: null },
  },
  inclusive: false,
  excludes: 'link',
  parseDOM: [
    {
      tag: 'a[href]',
      getAttrs: (dom) => {
        if (!(dom instanceof HTMLElement)) return false;
        const href = normalizeLinkUrl(dom.getAttribute('href') ?? '');
        if (!href) return false;
        const isBlank = dom.getAttribute('target') === '_blank';
        return {
          href,
          target: isBlank ? '_blank' : null,
          rel: isBlank ? 'noopener noreferrer' : null,
          title: sanitizeTitle(dom.getAttribute('title')),
        };
      },
    },
  ],
  toDOM: (mark): DOMOutputSpec => {
    const href = normalizeLinkUrl(String(mark.attrs['href'] ?? ''));
    if (!href) return ['span', 0];
    const attrs: Record<string, string> = { href };
    if (mark.attrs['target'] === '_blank') {
      attrs['target'] = '_blank';
      attrs['rel'] = 'noopener noreferrer';
    }
    const title = sanitizeTitle(mark.attrs['title']);
    if (title) attrs['title'] = title;
    return ['a', attrs, 0];
  },
};

const textStyleMark: MarkSpec = {
  attrs: {
    fontFamily: { default: null, validate: 'string|null' },
    fontSize: { default: null, validate: 'string|null' },
    color: { default: null, validate: 'string|null' },
  },
  parseDOM: [
    {
      tag: 'span',
      getAttrs: (dom) => {
        if (!(dom instanceof HTMLElement)) return false;
        const attrs = {
          fontFamily: sanitizeFontFamily(dom.style.fontFamily),
          fontSize: sanitizeFontSize(dom.style.fontSize),
          color: sanitizeColor(dom.style.color),
        };
        return attrs.fontFamily || attrs.fontSize || attrs.color ? attrs : false;
      },
    },
  ],
  toDOM: (mark): DOMOutputSpec => {
    const style: string[] = [];
    const fontFamily = sanitizeFontFamily(mark.attrs['fontFamily']);
    const fontSize = sanitizeFontSize(mark.attrs['fontSize']);
    const color = sanitizeColor(mark.attrs['color']);
    if (fontFamily) style.push(`font-family: ${fontFamily}`);
    if (fontSize) style.push(`font-size: ${fontSize}`);
    if (color) style.push(`color: ${color}`);
    return style.length ? ['span', { style: style.join('; ') }, 0] : ['span', 0];
  },
};

const highlightMark: MarkSpec = {
  attrs: {
    color: { default: DEFAULT_HIGHLIGHT_COLOR, validate: 'string' },
  },
  parseDOM: [
    {
      tag: 'mark',
      getAttrs: (dom) => {
        const color = dom instanceof HTMLElement ? sanitizeColor(dom.style.backgroundColor) : null;
        return { color: color ?? DEFAULT_HIGHLIGHT_COLOR };
      },
    },
    {
      tag: 'span',
      getAttrs: (dom) => {
        if (!(dom instanceof HTMLElement)) return false;
        const color = sanitizeColor(dom.style.backgroundColor);
        return color ? { color } : false;
      },
    },
  ],
  toDOM: (mark): DOMOutputSpec => {
    const color = sanitizeColor(mark.attrs['color']) ?? DEFAULT_HIGHLIGHT_COLOR;
    return ['mark', { style: `background-color: ${color}` }, 0];
  },
};

/* -------------------------------------------------------------------------- */
/* Tables                                                                     */
/* -------------------------------------------------------------------------- */

const tableNodeSpecs = tableNodes({
  tableGroup: 'block',
  cellContent: 'paragraph block*',
  cellAttributes: {},
}) as unknown as Record<string, NodeSpec>;

export function tableAlignmentStyle(align: unknown): string {
  const value = sanitizeImageAlignment(align);
  if (!value) return 'border-collapse: collapse; width: 100%; table-layout: fixed';
  const margins =
    value === 'center'
      ? 'margin-left: auto; margin-right: auto'
      : value === 'right'
        ? 'margin-left: auto; margin-right: 0'
        : 'margin-left: 0; margin-right: auto';
  return `border-collapse: collapse; width: auto; table-layout: fixed; ${margins}`;
}

export function tableCellStyle(isHeader: boolean): string {
  return `border: 1px solid; padding: 6px 10px; vertical-align: top; min-width: 60px;${isHeader ? ' font-weight: bold;' : ''}`;
}

export function sanitizeTableRowHeight(value: unknown): number | null {
  const height = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(height) && height >= 24 && height <= 4000 ? Math.round(height) : null;
}

function parseTableAlign(dom: HTMLElement): ImageAlignment | null {
  const data = sanitizeImageAlignment(dom.getAttribute('data-align'));
  if (data) return data;
  const style = dom.style;
  const leftAuto = style.marginLeft === 'auto';
  const rightAuto = style.marginRight === 'auto';
  if (leftAuto && rightAuto) return 'center';
  if (leftAuto && !rightAuto) return 'right';
  const alignAttr = dom.getAttribute('align');
  if (alignAttr === 'center' || alignAttr === 'right') return alignAttr;
  return null;
}

function columnWidthsFromFirstRow(table: ProseMirrorNode): number[] {
  const widths: number[] = [];
  const firstRow = table.firstChild;
  if (!firstRow) return widths;
  firstRow.forEach((cell) => {
    const span = Math.max(1, Math.min(100, Number(cell.attrs['colspan']) || 1));
    const colwidth = Array.isArray(cell.attrs['colwidth'])
      ? (cell.attrs['colwidth'] as number[])
      : [];
    for (let index = 0; index < span; index++) {
      const width = Number(colwidth[index]);
      widths.push(Number.isFinite(width) && width > 0 ? width : 0);
    }
  });
  return widths;
}

tableNodeSpecs['table'] = {
  ...tableNodeSpecs['table'],
  group: 'block',
  attrs: { align: { default: null, validate: 'string|null' } },
  parseDOM: [
    {
      tag: 'table',
      getAttrs: (dom) =>
        dom instanceof HTMLElement ? { align: parseTableAlign(dom) } : { align: null },
    },
  ],
  toDOM: (node): DOMOutputSpec => {
    const align = sanitizeImageAlignment(node.attrs['align']);
    const tableAttrs: Record<string, string> = { style: tableAlignmentStyle(align) };
    if (align) tableAttrs['data-align'] = align;
    const widths = columnWidthsFromFirstRow(node);
    if (widths.some((width) => width > 0)) {
      const cols: DOMOutputSpec[] = widths.map((width) =>
        width > 0 ? ['col', { style: `width: ${width}px` }] : ['col', {}],
      );
      return ['table', tableAttrs, ['colgroup', ...cols], ['tbody', 0]];
    }
    return ['table', tableAttrs, ['tbody', 0]];
  },
};

function tableCellToDOM(tag: 'td' | 'th', isHeader: boolean) {
  return (node: ProseMirrorNode): DOMOutputSpec => {
    const attrs: Record<string, string | number> = { style: tableCellStyle(isHeader) };
    if (node.attrs['colspan'] !== 1) attrs['colspan'] = node.attrs['colspan'] as number;
    if (node.attrs['rowspan'] !== 1) attrs['rowspan'] = node.attrs['rowspan'] as number;
    if (Array.isArray(node.attrs['colwidth']) && node.attrs['colwidth']) {
      attrs['data-colwidth'] = (node.attrs['colwidth'] as number[]).join(',');
    }
    return [tag, attrs, 0];
  };
}

tableNodeSpecs['table_cell'] = {
  ...tableNodeSpecs['table_cell'],
  toDOM: tableCellToDOM('td', false),
};

tableNodeSpecs['table_header'] = {
  ...tableNodeSpecs['table_header'],
  toDOM: tableCellToDOM('th', true),
};

tableNodeSpecs['table_row'] = {
  ...tableNodeSpecs['table_row'],
  attrs: { height: { default: null, validate: 'number|null' } },
  parseDOM: [
    {
      tag: 'tr',
      getAttrs: (dom) => {
        if (!(dom instanceof HTMLElement)) return { height: null };
        const height = sanitizeTableRowHeight(
          dom.style.height ? Number.parseFloat(dom.style.height) : null,
        );
        return { height };
      },
    },
  ],
  toDOM: (node): DOMOutputSpec => {
    const height = sanitizeTableRowHeight(node.attrs['height']);
    return ['tr', height ? { style: `height: ${height}px` } : {}, 0];
  },
};

/* -------------------------------------------------------------------------- */
/* Images and other nodes                                                     */
/* -------------------------------------------------------------------------- */

export function imageWrapperStyle(attrs: Record<string, unknown>): string {
  const align = sanitizeImageAlignment(attrs['align']) ?? 'left';
  const parts = ['display: block', 'max-width: 100%', 'height: auto'];
  if (align === 'center') parts.push('margin-left: auto', 'margin-right: auto');
  else if (align === 'right') parts.push('margin-left: auto', 'margin-right: 0');
  else parts.push('margin-left: 0', 'margin-right: auto');
  const width = sanitizeImageWidth(attrs['width']);
  if (width !== null) parts.push(`width: ${width}px`);
  return parts.join('; ');
}

const imageNode: NodeSpec = {
  inline: true,
  group: 'inline',
  atom: true,
  draggable: true,
  attrs: {
    src: { default: '' },
    alt: { default: '' },
    title: { default: null },
    width: { default: null, validate: 'number|null' },
    align: { default: 'left', validate: 'string' },
  },
  parseDOM: [
    {
      tag: 'img[src]',
      getAttrs: (dom) => {
        if (!(dom instanceof HTMLElement)) return false;
        const src = normalizeImageSrc(dom.getAttribute('src') ?? '');
        if (!src) return false;
        const style = dom.style;
        let width: number | null = null;
        if (style.width) width = sanitizeImageWidth(Number.parseFloat(style.width));
        if (width === null) width = sanitizeImageWidth(dom.getAttribute('width'));
        let align: ImageAlignment =
          sanitizeImageAlignment(dom.getAttribute('data-align')) ?? 'left';
        if (style.marginLeft === 'auto' && style.marginRight === 'auto') align = 'center';
        else if (style.marginLeft === 'auto') align = 'right';
        return {
          src,
          alt: dom.getAttribute('alt') ?? '',
          title: sanitizeTitle(dom.getAttribute('title')),
          width,
          align,
        };
      },
    },
  ],
  toDOM: (node): DOMOutputSpec => {
    const src = normalizeImageSrc(String(node.attrs['src'] ?? ''));
    const attrs: Record<string, string> = {
      style: imageWrapperStyle(node.attrs),
      'data-align': sanitizeImageAlignment(node.attrs['align']) ?? 'left',
    };
    if (src) attrs['src'] = src;
    attrs['alt'] = String(node.attrs['alt'] ?? '');
    const title = sanitizeTitle(node.attrs['title']);
    if (title) attrs['title'] = title;
    const width = sanitizeImageWidth(node.attrs['width']);
    if (width !== null) attrs['width'] = String(width);
    return ['img', attrs];
  },
};

const hardBreakNode: NodeSpec = {
  inline: true,
  group: 'inline',
  selectable: false,
  parseDOM: [{ tag: 'br' }],
  toDOM: (): DOMOutputSpec => ['br'],
};

/* -------------------------------------------------------------------------- */
/* Schema                                                                     */
/* -------------------------------------------------------------------------- */

export const editorSchema = new ProseMirrorSchema({
  nodes: {
    doc: {
      content: 'block+',
    },
    paragraph: {
      ...blockNodeSpecBase,
      content: 'inline*',
      toDOM: (node): DOMOutputSpec => ['p', getBlockDOMAttrs(node.attrs as BlockAttrs), 0],
    },
    heading: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: {
        ...blockAttrSpec,
        level: { default: 1, validate: 'number' },
      },
      parseDOM: [
        headingParseRule('h1', 1),
        headingParseRule('h2', 2),
        headingParseRule('h3', 3),
        headingParseRule('h4', 4),
        headingParseRule('h5', 5),
        headingParseRule('h6', 6),
      ],
      toDOM: (node): DOMOutputSpec => {
        const level = Math.min(6, Math.max(1, Math.round(Number(node.attrs['level']) || 1)));
        return [`h${level}`, getBlockDOMAttrs(node.attrs as BlockAttrs), 0];
      },
    },
    blockquote: {
      content: 'block+',
      group: 'block',
      defining: true,
      parseDOM: [{ tag: 'blockquote' }],
      toDOM: (): DOMOutputSpec => ['blockquote', 0],
    },
    bullet_list: {
      ...bulletListSpec,
      content: 'list_item+',
      group: 'block',
    },
    ordered_list: {
      ...orderedListSpec,
      content: 'list_item+',
      group: 'block',
    },
    list_item: {
      ...listItemSpec,
      content: 'paragraph block*',
    },
    horizontal_rule: {
      group: 'block',
      parseDOM: [{ tag: 'hr' }],
      toDOM: (): DOMOutputSpec => ['hr'],
    },
    image: imageNode,
    hard_break: hardBreakNode,
    table: tableNodeSpecs['table'] as NodeSpec,
    table_row: tableNodeSpecs['table_row'] as NodeSpec,
    table_cell: tableNodeSpecs['table_cell'] as NodeSpec,
    table_header: tableNodeSpecs['table_header'] as NodeSpec,
    text: {
      group: 'inline',
    },
  },
  marks: {
    link: linkMark,
    strong: strongMark,
    em: emMark,
    underline: underlineMark,
    strike: strikeMark,
    superscript: superscriptMark,
    subscript: subscriptMark,
    textStyle: textStyleMark,
    highlight: highlightMark,
  },
});

export const DEFAULT_TEXT_COLOR = '#111827';
export const DEFAULT_HIGHLIGHT_PALETTE = [
  '#fff59d',
  '#a7f3d0',
  '#bfdbfe',
  '#fbcfe8',
  '#fed7aa',
  '#e9d5ff',
] as const;
export const DEFAULT_TEXT_COLORS = [
  '#111827',
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#0284c7',
  '#4f46e5',
  '#9333ea',
] as const;
export const DEFAULT_HIGHLIGHT_SWATCHES = [
  '#fef08a',
  '#bbf7d0',
  '#bfdbfe',
  '#fbcfe8',
  '#fed7aa',
  '#e9d5ff',
] as const;

export function fontSizeToPx(value: number): string {
  const safe = FONT_SIZES.reduce((closest, candidate) =>
    Math.abs(candidate - value) < Math.abs(closest - value) ? candidate : closest,
  );
  return `${safe}px`;
}

export type EditorSchema = Schema;
