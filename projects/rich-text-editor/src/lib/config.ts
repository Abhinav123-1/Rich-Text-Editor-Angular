import { InjectionToken, type Provider } from '@angular/core';
import { DEFAULT_LABELS, type EditorLabels } from './labels';
import {
  ALL_FEATURES,
  DEFAULT_ALLOWED_IMAGE_TYPES,
  DEFAULT_MAX_IMAGE_SIZE_BYTES,
  PRESET_FEATURES,
  type EditorFeatureMap,
  type EditorOutputFormat,
  type EditorPreset,
  type EditorTheme,
  type ImageUploadAdapter,
  type RichTextEditorConfig,
  type EditorPersistenceAdapter,
} from './models';

export const RICH_TEXT_EDITOR_CONFIG = new InjectionToken<RichTextEditorConfig>(
  'RICH_TEXT_EDITOR_CONFIG',
);

/**
 * Provide workspace-wide defaults for every `<rte-editor>` in an application.
 * Per-instance inputs override these values.
 */
export function provideRichTextEditor(config: RichTextEditorConfig = {}): Provider {
  return { provide: RICH_TEXT_EDITOR_CONFIG, useValue: config };
}

export interface ResolvedEditorConfig {
  preset: EditorPreset;
  toolbar: boolean;
  features: EditorFeatureMap;
  labels: EditorLabels;
  theme: EditorTheme;
  outputFormat: EditorOutputFormat | undefined;
  placeholder: string;
  ariaLabel: string;
  showCounts: boolean;
  readOnly: boolean;
  disabled: boolean;
  required: boolean;
  minLength: number | undefined;
  maxLength: number | undefined;
  saveAction: boolean;
  cancelAction: boolean;
  persistence: EditorPersistenceAdapter | undefined;
  imageUpload: ImageUploadAdapter | undefined;
  maxImageSizeBytes: number;
  allowedImageTypes: readonly string[];
  autofocus: boolean;
}

/**
 * Merge configuration sources from lowest to highest priority. Labels and
 * feature flags are merged; adapters and actions replace earlier values.
 */
export function resolveEditorConfig(
  ...sources: Array<RichTextEditorConfig | undefined>
): ResolvedEditorConfig {
  let preset: EditorPreset = 'full';
  let toolbar: boolean | undefined;
  const featureOverrides: Array<Partial<EditorFeatureMap>> = [];
  let labels: EditorLabels = { ...DEFAULT_LABELS };
  let theme: EditorTheme = 'light';
  let outputFormat: EditorOutputFormat | undefined;
  let placeholder = '';
  let ariaLabel = '';
  let showCounts = true;
  let readOnly = false;
  let disabled = false;
  let required = false;
  let minLength: number | undefined;
  let maxLength: number | undefined;
  let saveAction = false;
  let cancelAction = false;
  let persistence: EditorPersistenceAdapter | undefined;
  let imageUpload: ImageUploadAdapter | undefined;
  let maxImageSizeBytes = DEFAULT_MAX_IMAGE_SIZE_BYTES;
  let allowedImageTypes: readonly string[] = DEFAULT_ALLOWED_IMAGE_TYPES;
  let autofocus = false;

  for (const source of sources) {
    if (!source) continue;
    if (source.preset) preset = source.preset;
    if (source.toolbar !== undefined) toolbar = source.toolbar;
    if (source.features) featureOverrides.push(source.features);
    if (source.labels) labels = { ...labels, ...source.labels };
    if (source.theme) theme = source.theme;
    if (source.outputFormat) outputFormat = source.outputFormat;
    if (source.placeholder !== undefined) placeholder = source.placeholder;
    if (source.ariaLabel !== undefined) ariaLabel = source.ariaLabel;
    if (source.showCounts !== undefined) showCounts = source.showCounts;
    if (source.readOnly !== undefined) readOnly = source.readOnly;
    if (source.disabled !== undefined) disabled = source.disabled;
    if (source.required !== undefined) required = source.required;
    if (source.minLength !== undefined) minLength = source.minLength;
    if (source.maxLength !== undefined) maxLength = source.maxLength;
    if (source.actions?.save !== undefined) saveAction = source.actions.save;
    if (source.actions?.cancel !== undefined) cancelAction = source.actions.cancel;
    if (source.persistence !== undefined) persistence = source.persistence;
    if (source.imageUpload !== undefined) imageUpload = source.imageUpload;
    if (source.maxImageSizeBytes !== undefined) maxImageSizeBytes = source.maxImageSizeBytes;
    if (source.allowedImageTypes !== undefined) {
      allowedImageTypes = [...source.allowedImageTypes];
    }
    if (source.autofocus !== undefined) autofocus = source.autofocus;
  }

  const features: EditorFeatureMap = { ...(PRESET_FEATURES[preset] ?? ALL_FEATURES) };
  for (const override of featureOverrides) {
    for (const key of Object.keys(override) as Array<keyof EditorFeatureMap>) {
      const value = override[key];
      if (value !== undefined) features[key] = value;
    }
  }

  return {
    preset,
    toolbar: toolbar ?? preset !== 'plain',
    features,
    labels,
    theme,
    outputFormat,
    placeholder,
    ariaLabel: ariaLabel || labels.editorLabel,
    showCounts,
    readOnly,
    disabled,
    required,
    minLength,
    maxLength,
    saveAction,
    cancelAction,
    persistence,
    imageUpload,
    maxImageSizeBytes,
    allowedImageTypes,
    autofocus,
  };
}
