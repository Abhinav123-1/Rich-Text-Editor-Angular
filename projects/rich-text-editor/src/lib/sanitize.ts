import DOMPurifyFactory from 'dompurify';
import type { Config as PurifyConfig, DOMPurify } from 'dompurify';
import { DEFAULT_ALLOWED_IMAGE_TYPES, DEFAULT_MAX_IMAGE_SIZE_BYTES } from './models';

/* -------------------------------------------------------------------------- */
/* URLs                                                                       */
/* -------------------------------------------------------------------------- */

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const SAFE_RASTER_DATA_URL = /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/]+={0,2}$/i;
const EMAIL_PATTERN = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]{2,}$/;
const PHONE_PATTERN = /^\+?[0-9().\-\s]{5,}$/;

function hasUnsafeCharacters(value: string): boolean {
  return CONTROL_CHARS.test(value) || value.length > 2048;
}

/**
 * Normalize and validate a hyperlink target. Only `http:`, `https:`,
 * `mailto:` and `tel:` links are accepted. Bare domains and e-mail
 * addresses are upgraded to their canonical scheme.
 *
 * Returns the normalized URL, or `null` when the value is invalid/unsafe.
 */
export function normalizeLinkUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value || hasUnsafeCharacters(value)) return null;

  let candidate = value;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    if (EMAIL_PATTERN.test(candidate)) {
      candidate = `mailto:${candidate}`;
    } else if (/^\+?[0-9().\-\s]{5,}$/.test(candidate)) {
      candidate = `tel:${candidate.trim()}`;
    } else if (/^(?:[\w-]+\.)+[a-z]{2,}(?:[/?#].*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  const scheme = candidate.slice(0, candidate.indexOf(':')).toLowerCase();
  if (scheme === 'http' || scheme === 'https') {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      if (!parsed.hostname) return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  if (scheme === 'mailto') {
    const rest = candidate.slice(candidate.indexOf(':') + 1);
    const [address, ...queryParts] = rest.split('?');
    if (!address || !EMAIL_PATTERN.test(address)) return null;
    const query = queryParts.join('?');
    if (query && /[<>"\u0000-\u001f]/.test(query)) return null;
    return `mailto:${address}${query ? `?${query}` : ''}`;
  }

  if (scheme === 'tel') {
    const rest = candidate.slice(candidate.indexOf(':') + 1);
    if (!PHONE_PATTERN.test(rest) || !/[0-9]/.test(rest)) return null;
    return `tel:${rest.trim()}`;
  }

  return null;
}

/**
 * Validate and normalize an image source. Accepted values are http(s) URLs,
 * raster `data:` URLs (PNG, JPEG, GIF, WebP) and app-relative paths.
 */
export function normalizeImageSrc(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  if (value.length > 10 * 1024 * 1024) return null;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return null;

  if (value.startsWith('data:')) {
    return SAFE_RASTER_DATA_URL.test(value) ? value : null;
  }

  if (/^https?:\/\//i.test(value)) {
    if (CONTROL_CHARS.test(value) || value.length > 4096) return null;
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  // App-relative paths only. Protocol-relative URLs (`//host`) are rejected.
  if (/^(?:\.{1,2}\/|\/(?!\/))/.test(value) && !/\s/.test(value) && !CONTROL_CHARS.test(value)) {
    return value;
  }

  return null;
}

export function isSafeLinkUrl(raw: string): boolean {
  return normalizeLinkUrl(raw) !== null;
}

export function isSafeImageSrc(raw: string): boolean {
  return normalizeImageSrc(raw) !== null;
}

/* -------------------------------------------------------------------------- */
/* CSS value validation                                                       */
/* -------------------------------------------------------------------------- */

const NAMED_COLORS = new Set([
  'black',
  'white',
  'red',
  'green',
  'blue',
  'yellow',
  'orange',
  'purple',
  'gray',
  'grey',
  'silver',
  'maroon',
  'navy',
  'teal',
  'aqua',
  'fuchsia',
  'lime',
  'olive',
  'transparent',
]);

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COLOR =
  /^rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i;
const HSL_COLOR =
  /^hsla?\(\s*\d{1,3}(?:deg)?\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i;

export function isValidColor(value: string): boolean {
  const v = value.trim().toLowerCase();
  return HEX_COLOR.test(v) || RGB_COLOR.test(v) || HSL_COLOR.test(v) || NAMED_COLORS.has(v);
}

function isValidLengthOrKeyword(value: string, keywords: readonly string[]): boolean {
  const v = value.trim().toLowerCase();
  if (keywords.includes(v)) return true;
  const match = /^(-?\d+(?:\.\d+)?)(px|%|em|rem|pt|vh|vw)?$/.exec(v);
  if (!match) return false;
  const amount = Number(match[1]);
  const unit = match[2] ?? '';
  if (!Number.isFinite(amount)) return false;
  if (unit === '' && amount !== 0) return false;
  return Math.abs(amount) <= 5000;
}

function isValidFontFamily(value: string): boolean {
  const v = value.trim();
  if (!v || v.length > 300) return false;
  if (!/^[a-zA-Z0-9\s,"'_-]+$/.test(v)) return false;
  return /[a-z]/i.test(v);
}

function isValidFontSize(value: string): boolean {
  const v = value.trim().toLowerCase();
  const match = /^(\d{1,3}(?:\.\d{1,2})?)(px|pt|em|rem|%)$/.exec(v);
  if (!match) return false;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return false;
  switch (match[2]) {
    case 'px':
    case 'pt':
      return amount <= 400;
    case 'em':
    case 'rem':
      return amount <= 20;
    case '%':
      return amount <= 500;
    default:
      return false;
  }
}

function isValidLineHeight(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (v === 'normal') return true;
  const match = /^(\d+(?:\.\d+)?)(px|em|rem|%)?$/.exec(v);
  if (!match) return false;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (!match[2]) return amount >= 0.5 && amount <= 5;
  return amount <= 400;
}

function isValidTextDecoration(value: string): boolean {
  const parts = value.trim().toLowerCase().split(/\s+/);
  const allowed = new Set(['none', 'underline', 'line-through', 'overline']);
  return parts.length > 0 && parts.every((part) => allowed.has(part));
}

function isValidBorder(value: string): boolean {
  const v = value.trim().toLowerCase();
  const parts = v.split(/\s+/);
  if (parts.length < 2 || parts.length > 3) return false;
  let widthOk = false;
  let styleOk = false;
  let colorSeen = false;
  for (const part of parts) {
    if (/^(?:0|\d{1,2}(?:\.\d+)?(?:px|pt))$/.test(part)) widthOk = true;
    else if (['solid', 'dashed', 'dotted', 'double'].includes(part)) styleOk = true;
    else if (isValidColor(part)) colorSeen = true;
    else return false;
  }
  return widthOk && styleOk && (colorSeen || parts.length === 2);
}

function isValidBorderSpacing(value: string): boolean {
  const parts = value.trim().split(/\s+/);
  if (parts.length < 1 || parts.length > 2) return false;
  return parts.every((part) => /^(?:0|\d{1,2}(?:\.\d+)?(?:px|pt|em|rem))$/.test(part));
}

type StyleValidator = (value: string) => boolean;

const STYLE_VALIDATORS: Record<string, StyleValidator> = {
  color: isValidColor,
  'background-color': isValidColor,
  'border-color': isValidColor,
  'text-align': (v) =>
    ['left', 'right', 'center', 'justify', 'start', 'end'].includes(v.trim().toLowerCase()),
  'font-family': isValidFontFamily,
  'font-size': isValidFontSize,
  'font-weight': (v) => /^(?:normal|bold|bolder|lighter|[1-9]00)$/i.test(v.trim()),
  'font-style': (v) => /^(?:normal|italic|oblique)$/i.test(v.trim()),
  'text-decoration': isValidTextDecoration,
  'text-decoration-line': isValidTextDecoration,
  'line-height': isValidLineHeight,
  'margin-top': (v) => isValidLengthOrKeyword(v, []),
  'margin-right': (v) => isValidLengthOrKeyword(v, ['auto']),
  'margin-bottom': (v) => isValidLengthOrKeyword(v, []),
  'margin-left': (v) => isValidLengthOrKeyword(v, ['auto']),
  'padding-top': (v) => isValidLengthOrKeyword(v, []),
  'padding-right': (v) => isValidLengthOrKeyword(v, []),
  'padding-bottom': (v) => isValidLengthOrKeyword(v, []),
  'padding-left': (v) => isValidLengthOrKeyword(v, []),
  'text-indent': (v) => isValidLengthOrKeyword(v, []),
  width: (v) => isValidLengthOrKeyword(v, ['auto']),
  height: (v) => isValidLengthOrKeyword(v, ['auto']),
  'min-width': (v) => isValidLengthOrKeyword(v, ['auto']),
  'max-width': (v) => isValidLengthOrKeyword(v, ['none']),
  'min-height': (v) => isValidLengthOrKeyword(v, ['auto']),
  'max-height': (v) => isValidLengthOrKeyword(v, ['none']),
  border: isValidBorder,
  'border-top': isValidBorder,
  'border-right': isValidBorder,
  'border-bottom': isValidBorder,
  'border-left': isValidBorder,
  'border-collapse': (v) => /^(?:collapse|separate)$/i.test(v.trim()),
  'border-spacing': isValidBorderSpacing,
  'table-layout': (v) => /^(?:auto|fixed)$/i.test(v.trim()),
  'vertical-align': (v) => /^(?:top|middle|bottom|baseline|sub|super)$/i.test(v.trim()),
  display: (v) => /^(?:block|inline|inline-block)$/i.test(v.trim()),
  'white-space': (v) => /^(?:normal|pre-wrap|pre-line)$/i.test(v.trim()),
  'list-style-type': (v) =>
    /^(?:disc|circle|square|decimal|lower-alpha|upper-alpha|lower-roman|upper-roman|none)$/i.test(
      v.trim(),
    ),
};

/**
 * Keep only explicitly allowed CSS properties with values that pass a strict
 * per-property validator. Unknown or dangerous declarations are dropped.
 */
export function sanitizeStyleAttribute(style: string): string {
  const output: string[] = [];
  for (const declaration of style.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 1) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (!value) continue;
    const validator = STYLE_VALIDATORS[property];
    if (!validator || !validator(value)) continue;
    output.push(`${property}: ${value}`);
  }
  return output.join('; ');
}

/* -------------------------------------------------------------------------- */
/* HTML sanitization                                                          */
/* -------------------------------------------------------------------------- */

const ALLOWED_TAGS = [
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'del',
  'sup',
  'sub',
  'a',
  'img',
  'br',
  'hr',
  'span',
  'mark',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
  'colgroup',
  'col',
];

const ALLOWED_ATTR = [
  'href',
  'target',
  'rel',
  'title',
  'src',
  'alt',
  'width',
  'height',
  'colspan',
  'rowspan',
  'start',
  'align',
  'style',
  'data-colwidth',
  'data-align',
];

const PURIFY_CONFIG: PurifyConfig = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  ALLOW_UNKNOWN_PROTOCOLS: false,
  FORBID_TAGS: [
    'script',
    'style',
    'iframe',
    'object',
    'embed',
    'form',
    'input',
    'button',
    'select',
    'option',
    'textarea',
    'svg',
    'math',
    'template',
    'link',
    'meta',
    'base',
    'noscript',
    'video',
    'audio',
    'canvas',
  ],
  FORBID_ATTR: ['srcdoc', 'formaction', 'action', 'background', 'poster', 'xlink:href'],
  KEEP_CONTENT: true,
  RETURN_TRUSTED_TYPE: false,
};

function getPurifier(): DOMPurify {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error(
      'Rich text editor sanitization requires a browser DOM. On the server, sanitize content with your own server-side sanitizer.',
    );
  }
  const direct = DOMPurifyFactory as unknown as Partial<DOMPurify> &
    ((window: Window) => DOMPurify);
  if (typeof direct.sanitize === 'function') {
    return direct as unknown as DOMPurify;
  }
  return direct(window);
}

function cleanElement(el: Element): 'keep' | 'remove' | 'unwrap' {
  const tag = el.tagName.toLowerCase();

  const style = el.getAttribute('style');
  if (style !== null) {
    const cleaned = sanitizeStyleAttribute(style);
    if (cleaned) el.setAttribute('style', cleaned);
    else el.removeAttribute('style');
  }

  if (tag === 'a') {
    const normalized = normalizeLinkUrl(el.getAttribute('href') ?? '');
    if (!normalized) return 'unwrap';
    el.setAttribute('href', normalized);
    const target = el.getAttribute('target');
    if (target === '_blank') {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    } else {
      el.removeAttribute('target');
      el.removeAttribute('rel');
    }
  }

  if (tag === 'img') {
    const src = normalizeImageSrc(el.getAttribute('src') ?? '');
    if (!src) return 'remove';
    el.setAttribute('src', src);
    for (const dimension of ['width', 'height'] as const) {
      const value = el.getAttribute(dimension);
      if (value !== null) {
        const numeric = Number(value);
        if (!Number.isInteger(numeric) || numeric < 1 || numeric > 10000) {
          el.removeAttribute(dimension);
        }
      }
    }
  }

  if (tag === 'td' || tag === 'th') {
    for (const span of ['colspan', 'rowspan'] as const) {
      const value = el.getAttribute(span);
      if (value !== null) {
        const numeric = Number(value);
        if (!Number.isInteger(numeric) || numeric < 1 || numeric > 100) {
          el.removeAttribute(span);
        }
      }
    }
    const widths = el.getAttribute('data-colwidth');
    if (widths !== null && !/^\d{1,5}(,\d{1,5})*$/.test(widths)) {
      el.removeAttribute('data-colwidth');
    }
  }

  if (tag === 'ol') {
    const start = el.getAttribute('start');
    if (start !== null && !/^-?\d{1,6}$/.test(start)) el.removeAttribute('start');
  }

  if (tag === 'p' || /^h[1-6]$/.test(tag)) {
    const align = el.getAttribute('align');
    if (align !== null && !['left', 'center', 'right', 'justify'].includes(align.toLowerCase())) {
      el.removeAttribute('align');
    }
  }

  return 'keep';
}

function cleanFragment(fragment: DocumentFragment): void {
  const elements = Array.from(fragment.querySelectorAll('*'));
  for (const el of elements) {
    const action = cleanElement(el);
    if (action === 'remove') {
      el.remove();
    } else if (action === 'unwrap') {
      const parent = el.parentNode;
      if (!parent) continue;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      el.remove();
    }
  }
}

/**
 * Sanitize untrusted HTML against the editor's allow-list and return a
 * cleaned DocumentFragment. Requires a browser DOM.
 */
export function sanitizeHtmlToFragment(html: string): DocumentFragment {
  const purifier = getPurifier();
  const fragment = purifier.sanitize(html, {
    ...PURIFY_CONFIG,
    RETURN_DOM_FRAGMENT: true,
  }) as unknown as DocumentFragment;
  cleanFragment(fragment);
  return fragment;
}

/**
 * Sanitize untrusted HTML against the editor's allow-list.
 *
 * Note: this is a client-side helper. Always sanitize again on the server
 * before persisting or rendering content submitted by users.
 */
export function sanitizeHtml(html: string): string {
  if (!html) return '';
  const fragment = sanitizeHtmlToFragment(html);
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}

/* -------------------------------------------------------------------------- */
/* Image file validation                                                      */
/* -------------------------------------------------------------------------- */

export type ImageValidationError = 'type' | 'size' | 'unreadable';

export interface ImageValidationOptions {
  maxBytes?: number;
  allowedTypes?: readonly string[];
}

export interface ImageValidationResult {
  valid: boolean;
  error?: ImageValidationError;
}

function matchesSignature(bytes: Uint8Array, mime: string): boolean {
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  switch (mime) {
    case 'image/png':
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/jpeg':
    case 'image/jpg':
      return starts(0xff, 0xd8, 0xff);
    case 'image/gif': {
      const header = String.fromCharCode(...Array.from(bytes.slice(0, 6)));
      return header === 'GIF87a' || header === 'GIF89a';
    }
    case 'image/webp': {
      const riff = String.fromCharCode(...Array.from(bytes.slice(0, 4)));
      const webp = String.fromCharCode(...Array.from(bytes.slice(8, 12)));
      return riff === 'RIFF' && webp === 'WEBP';
    }
    default:
      return false;
  }
}

/**
 * Validate an image upload on the client for better UX. This checks the
 * declared MIME type, file size, and the file's magic bytes. Server-side
 * validation remains mandatory because clients can be bypassed.
 */
export async function validateImageFile(
  file: Blob & { type: string; name?: string },
  options: ImageValidationOptions = {},
): Promise<ImageValidationResult> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_IMAGE_SIZE_BYTES;
  const allowedTypes = options.allowedTypes ?? DEFAULT_ALLOWED_IMAGE_TYPES;

  const normalizedType = file.type.toLowerCase() === 'image/jpg' ? 'image/jpeg' : file.type.toLowerCase();
  const normalizedAllowed = allowedTypes.map((type) =>
    type.toLowerCase() === 'image/jpg' ? 'image/jpeg' : type.toLowerCase(),
  );

  if (!normalizedType || !normalizedAllowed.includes(normalizedType)) {
    return { valid: false, error: 'type' };
  }
  if (file.size > maxBytes) {
    return { valid: false, error: 'size' };
  }
  if (file.size < 12) {
    return { valid: false, error: 'unreadable' };
  }

  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (!matchesSignature(head, normalizedType)) {
      return { valid: false, error: 'unreadable' };
    }
  } catch {
    return { valid: false, error: 'unreadable' };
  }

  return { valid: true };
}

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read file'));
    reader.readAsDataURL(file);
  });
}
