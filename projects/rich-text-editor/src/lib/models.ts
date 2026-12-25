import type { EditorLabels } from './labels';

export const SCHEMA_VERSION = 1 as const;

export type EditorPreset = 'plain' | 'basic' | 'full' | 'custom';
export type EditorOutputFormat = 'html' | 'json' | 'text';
export type EditorTheme = 'light' | 'dark';
export type EditorAlignment = 'left' | 'center' | 'right' | 'justify';
export type ImageAlignment = 'left' | 'center' | 'right';

export type EditorFeature =
  | 'history'
  | 'headings'
  | 'blockquote'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'superscript'
  | 'subscript'
  | 'fontFamily'
  | 'fontSize'
  | 'textColor'
  | 'highlight'
  | 'clearFormatting'
  | 'alignment'
  | 'lists'
  | 'indentation'
  | 'lineSpacing'
  | 'paragraphSpacing'
  | 'horizontalRule'
  | 'link'
  | 'image'
  | 'table'
  | 'specialCharacters'
  | 'emoji'
  | 'search'
  | 'fullscreen';

export type EditorFeatureMap = Record<EditorFeature, boolean>;

export interface RteMarkJson {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface RteNodeJson {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RteNodeJson[];
  marks?: RteMarkJson[];
  text?: string;
}

/**
 * Versioned document envelope. This is the canonical JSON shape produced by
 * the editor and accepted by `writeValue`.
 */
export interface RteDocument {
  version: typeof SCHEMA_VERSION;
  doc: RteNodeJson;
}

export type EditorValue = string | RteDocument;

export interface ImageUploadResult {
  url: string;
  alt?: string;
  width?: number;
  align?: ImageAlignment;
  title?: string;
}

export type ImageUploadAdapter = (
  file: File,
) => Promise<ImageUploadResult | string> | ImageUploadResult | string;

export interface EditorSavePayload {
  json: RteDocument;
  html: string;
  text: string;
  wordCount: number;
  characterCount: number;
  savedAt: string;
}

export interface EditorPersistenceAdapter {
  save: (payload: EditorSavePayload) => void | Promise<void>;
  /** When true, edits are saved automatically after `delayMs` of inactivity. */
  autosave?: boolean;
  /** Autosave debounce delay in milliseconds. Defaults to 1500. */
  delayMs?: number;
}

export interface EditorActionConfig {
  save?: boolean;
  cancel?: boolean;
}

export interface RichTextEditorConfig {
  preset?: EditorPreset;
  toolbar?: boolean;
  features?: Partial<EditorFeatureMap>;
  labels?: Partial<EditorLabels>;
  theme?: EditorTheme;
  outputFormat?: EditorOutputFormat;
  placeholder?: string;
  ariaLabel?: string;
  showCounts?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  actions?: EditorActionConfig;
  persistence?: EditorPersistenceAdapter;
  imageUpload?: ImageUploadAdapter;
  /** Maximum accepted image size in bytes. Defaults to 5 MiB. */
  maxImageSizeBytes?: number;
  /** Allowed raster image MIME types. SVG is intentionally not supported. */
  allowedImageTypes?: readonly string[];
  autofocus?: boolean;
}

export interface ResolvedToolbarState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  superscript: boolean;
  subscript: boolean;
  link: boolean;
  imageSelected: boolean;
  block: 'paragraph' | 'heading1' | 'heading2' | 'heading3' | 'heading4' | 'heading5' | 'heading6';
  blockquote: boolean;
  alignment: EditorAlignment | null;
  bulletList: boolean;
  orderedList: boolean;
  inList: boolean;
  inListItem: boolean;
  canIncreaseIndent: boolean;
  canDecreaseIndent: boolean;
  lineHeight: string | null;
  paragraphSpacing: 'none' | 'small' | 'medium' | 'large' | null;
  fontFamily: string | null;
  fontSize: string | null;
  color: string | null;
  highlight: string | null;
  inTable: boolean;
  canMergeCells: boolean;
  canSplitCell: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

export const EDITOR_FEATURES: readonly EditorFeature[] = [
  'history',
  'headings',
  'blockquote',
  'bold',
  'italic',
  'underline',
  'strike',
  'superscript',
  'subscript',
  'fontFamily',
  'fontSize',
  'textColor',
  'highlight',
  'clearFormatting',
  'alignment',
  'lists',
  'indentation',
  'lineSpacing',
  'paragraphSpacing',
  'horizontalRule',
  'link',
  'image',
  'table',
  'specialCharacters',
  'emoji',
  'search',
  'fullscreen',
];

export const ALL_FEATURES: EditorFeatureMap = {
  history: true,
  headings: true,
  blockquote: true,
  bold: true,
  italic: true,
  underline: true,
  strike: true,
  superscript: true,
  subscript: true,
  fontFamily: true,
  fontSize: true,
  textColor: true,
  highlight: true,
  clearFormatting: true,
  alignment: true,
  lists: true,
  indentation: true,
  lineSpacing: true,
  paragraphSpacing: true,
  horizontalRule: true,
  link: true,
  image: true,
  table: true,
  specialCharacters: true,
  emoji: true,
  search: true,
  fullscreen: true,
};

export const NO_FEATURES: EditorFeatureMap = EDITOR_FEATURES.reduce(
  (acc, feature) => ({ ...acc, [feature]: false }),
  {} as EditorFeatureMap,
);

export const BASIC_FEATURES: EditorFeatureMap = {
  ...NO_FEATURES,
  history: true,
  headings: true,
  blockquote: true,
  bold: true,
  italic: true,
  underline: true,
  strike: true,
  superscript: true,
  subscript: true,
  clearFormatting: true,
  alignment: true,
  lists: true,
  indentation: true,
  link: true,
  specialCharacters: true,
  emoji: true,
  search: true,
  fullscreen: true,
};

export const PRESET_FEATURES: Record<EditorPreset, EditorFeatureMap> = {
  plain: NO_FEATURES,
  basic: BASIC_FEATURES,
  full: ALL_FEATURES,
  custom: NO_FEATURES,
};

export const FONT_FAMILIES: readonly { label: string; value: string }[] = [
  { label: 'System', value: "system-ui, -apple-system, 'Segoe UI', sans-serif" },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: "'Times New Roman', Times, serif" },
  { label: 'Courier New', value: "'Courier New', Courier, monospace" },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: "'Trebuchet MS', Helvetica, sans-serif" },
];

export const FONT_SIZES: readonly number[] = [10, 12, 14, 16, 18, 20, 24, 30, 36, 48];
export const LINE_HEIGHTS: readonly string[] = ['1', '1.15', '1.5', '1.75', '2'];
export const PARAGRAPH_SPACINGS: readonly {
  value: string;
  label: 'none' | 'small' | 'medium' | 'large';
}[] = [
  { value: '0px', label: 'none' },
  { value: '4px', label: 'small' },
  { value: '8px', label: 'medium' },
  { value: '16px', label: 'large' },
];

export const DEFAULT_MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const DEFAULT_ALLOWED_IMAGE_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
];

export const DEFAULT_CONFIG: Required<
  Pick<
    RichTextEditorConfig,
    | 'preset'
    | 'toolbar'
    | 'features'
    | 'labels'
    | 'theme'
    | 'placeholder'
    | 'showCounts'
    | 'actions'
    | 'maxImageSizeBytes'
    | 'allowedImageTypes'
    | 'autofocus'
  >
> &
  RichTextEditorConfig = {
  preset: 'full',
  toolbar: true,
  features: {},
  labels: {},
  theme: 'light',
  placeholder: '',
  ariaLabel: '',
  showCounts: true,
  actions: {},
  maxImageSizeBytes: DEFAULT_MAX_IMAGE_SIZE_BYTES,
  allowedImageTypes: DEFAULT_ALLOWED_IMAGE_TYPES,
  autofocus: false,
};
