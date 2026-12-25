/**
 * All user-facing strings used by the editor. Override any subset through
 * `RichTextEditorConfig.labels` (globally or per instance).
 */
export interface EditorLabels {
  editorLabel: string;
  toolbarLabel: string;
  statusLabel: string;
  undo: string;
  redo: string;
  blockType: string;
  paragraph: string;
  heading: string;
  heading1: string;
  heading2: string;
  heading3: string;
  heading4: string;
  heading5: string;
  heading6: string;
  blockquote: string;
  bold: string;
  italic: string;
  underline: string;
  strikethrough: string;
  superscript: string;
  subscript: string;
  fontFamily: string;
  fontSize: string;
  textColor: string;
  highlightColor: string;
  customColor: string;
  clearFormatting: string;
  textAlignment: string;
  alignLeft: string;
  alignCenter: string;
  alignRight: string;
  alignJustify: string;
  bulletList: string;
  orderedList: string;
  listControls: string;
  indentationControls: string;
  decreaseIndent: string;
  increaseIndent: string;
  lineSpacing: string;
  paragraphSpacing: string;
  horizontalRule: string;
  insertLink: string;
  editLink: string;
  insertImage: string;
  imageSettings: string;
  insertTable: string;
  insertNestedTable: string;
  tableActions: string;
  tableAddRowBefore: string;
  tableAddRowAfter: string;
  tableDeleteRow: string;
  tableAddColumnBefore: string;
  tableAddColumnAfter: string;
  tableDeleteColumn: string;
  tableMergeCells: string;
  tableSplitCell: string;
  tableToggleHeaderRow: string;
  tableAlignLeft: string;
  tableAlignCenter: string;
  tableAlignRight: string;
  tableDelete: string;
  specialCharacters: string;
  specialCharactersLabel: string;
  emoji: string;
  emojiLabel: string;
  search: string;
  fullscreen: string;
  exitFullscreen: string;
  save: string;
  cancel: string;
  defaultOption: string;
  lineSingle: string;
  lineTight: string;
  lineNormal: string;
  lineRelaxed: string;
  lineDouble: string;
  spacingNone: string;
  spacingSmall: string;
  spacingMedium: string;
  spacingLarge: string;
  dialogClose: string;
  dialogApply: string;
  dialogCancel: string;
  dialogLinkTitle: string;
  dialogEditLinkTitle: string;
  dialogLinkText: string;
  dialogLinkTextPlaceholder: string;
  dialogLinkUrl: string;
  dialogLinkUrlPlaceholder: string;
  dialogOpenInNewTab: string;
  dialogRemoveLink: string;
  dialogImageTitle: string;
  dialogImageEditTitle: string;
  dialogImageUrl: string;
  dialogImageUrlPlaceholder: string;
  dialogImageUpload: string;
  dialogImageChooseFile: string;
  dialogImageNoFile: string;
  dialogImageAlt: string;
  dialogImageAltHint: string;
  dialogImageWidth: string;
  dialogImageWidthHint: string;
  dialogImageAlignment: string;
  dialogImageUploading: string;
  dialogImageRemove: string;
  dialogTableTitle: string;
  dialogTableRows: string;
  dialogTableColumns: string;
  dialogTableHeaderRow: string;
  searchPlaceholder: string;
  replacePlaceholder: string;
  findNext: string;
  findPrevious: string;
  replace: string;
  replaceAll: string;
  matchCase: string;
  wholeWord: string;
  closeSearch: string;
  noResults: string;
  searchResults: string;
  placeholderDefault: string;
  words: string;
  characters: string;
  saving: string;
  saved: string;
  unsaved: string;
  saveError: string;
  pendingSave: string;
  uploadingImage: string;
  readOnlyBadge: string;
  contextMenu: string;
  cut: string;
  copy: string;
  paste: string;
  pastePlain: string;
  selectAll: string;
  clipboardUnavailable: string;
  imageTypeError: string;
  imageSizeError: string;
  imageUnreadableError: string;
  imageUploadFailed: string;
  imageUrlError: string;
  linkUrlError: string;
  validationRequired: string;
  validationMinlength: string;
  validationMaxlength: string;
  validationInvalid: string;
}

export const DEFAULT_LABELS: EditorLabels = {
  editorLabel: 'Rich text editor',
  toolbarLabel: 'Formatting toolbar',
  statusLabel: 'Editor status',
  undo: 'Undo',
  redo: 'Redo',
  blockType: 'Paragraph style',
  paragraph: 'Paragraph',
  heading: 'Heading',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  heading4: 'Heading 4',
  heading5: 'Heading 5',
  heading6: 'Heading 6',
  blockquote: 'Blockquote',
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  superscript: 'Superscript',
  subscript: 'Subscript',
  fontFamily: 'Font family',
  fontSize: 'Font size',
  textColor: 'Text color',
  highlightColor: 'Highlight color',
  customColor: 'Custom color',
  clearFormatting: 'Clear formatting',
  textAlignment: 'Text alignment',
  alignLeft: 'Align left',
  alignCenter: 'Align center',
  alignRight: 'Align right',
  alignJustify: 'Justify',
  bulletList: 'Bulleted list',
  orderedList: 'Numbered list',
  listControls: 'List formatting',
  indentationControls: 'Indentation',
  decreaseIndent: 'Decrease indent',
  increaseIndent: 'Increase indent',
  lineSpacing: 'Line spacing',
  paragraphSpacing: 'Paragraph spacing',
  horizontalRule: 'Horizontal rule',
  insertLink: 'Insert link',
  editLink: 'Edit link',
  insertImage: 'Insert image',
  imageSettings: 'Image settings',
  insertTable: 'Insert table',
  insertNestedTable: 'Insert nested table',
  tableActions: 'Table actions',
  tableAddRowBefore: 'Add row above',
  tableAddRowAfter: 'Add row below',
  tableDeleteRow: 'Delete row',
  tableAddColumnBefore: 'Add column left',
  tableAddColumnAfter: 'Add column right',
  tableDeleteColumn: 'Delete column',
  tableMergeCells: 'Merge selected cells',
  tableSplitCell: 'Split cell',
  tableToggleHeaderRow: 'Toggle header row',
  tableAlignLeft: 'Align table left',
  tableAlignCenter: 'Align table center',
  tableAlignRight: 'Align table right',
  tableDelete: 'Delete table',
  specialCharacters: 'Special characters',
  specialCharactersLabel: 'Insert a special character',
  emoji: 'Emoji',
  emojiLabel: 'Insert an emoji',
  search: 'Find and replace',
  fullscreen: 'Full screen',
  exitFullscreen: 'Exit full screen',
  save: 'Save',
  cancel: 'Cancel',
  defaultOption: 'Default',
  lineSingle: 'Single (1.0)',
  lineTight: 'Tight (1.15)',
  lineNormal: 'Normal (1.5)',
  lineRelaxed: 'Relaxed (1.75)',
  lineDouble: 'Double (2.0)',
  spacingNone: 'None',
  spacingSmall: 'Small',
  spacingMedium: 'Medium',
  spacingLarge: 'Large',
  dialogClose: 'Close',
  dialogApply: 'Apply',
  dialogCancel: 'Cancel',
  dialogLinkTitle: 'Insert link',
  dialogEditLinkTitle: 'Edit link',
  dialogLinkText: 'Text',
  dialogLinkTextPlaceholder: 'Text to display',
  dialogLinkUrl: 'URL',
  dialogLinkUrlPlaceholder: 'https://example.com',
  dialogOpenInNewTab: 'Open in a new tab',
  dialogRemoveLink: 'Remove link',
  dialogImageTitle: 'Insert image',
  dialogImageEditTitle: 'Image settings',
  dialogImageUrl: 'Image URL',
  dialogImageUrlPlaceholder: 'https://example.com/image.jpg',
  dialogImageUpload: 'Upload image',
  dialogImageChooseFile: 'Choose image…',
  dialogImageNoFile: 'No file selected',
  dialogImageAlt: 'Alternative text (alt)',
  dialogImageAltHint:
    'Describe the image for people using screen readers. Leave empty only for decorative images.',
  dialogImageWidth: 'Width (px)',
  dialogImageWidthHint: 'Leave empty for automatic width.',
  dialogImageAlignment: 'Alignment',
  dialogImageUploading: 'Uploading image…',
  dialogImageRemove: 'Remove image',
  dialogTableTitle: 'Insert table',
  dialogTableRows: 'Rows',
  dialogTableColumns: 'Columns',
  dialogTableHeaderRow: 'Include a header row',
  searchPlaceholder: 'Find in document',
  replacePlaceholder: 'Replace with…',
  findNext: 'Next match',
  findPrevious: 'Previous match',
  replace: 'Replace',
  replaceAll: 'Replace all',
  matchCase: 'Match case',
  wholeWord: 'Whole words',
  closeSearch: 'Close search',
  noResults: 'No results',
  searchResults: 'Search results',
  placeholderDefault: 'Start writing…',
  words: 'Words',
  characters: 'Characters',
  saving: 'Saving…',
  saved: 'Saved',
  unsaved: 'Unsaved changes',
  saveError: 'Save failed',
  pendingSave: 'Changes pending…',
  uploadingImage: 'Uploading image…',
  readOnlyBadge: 'Read only',
  contextMenu: 'Editor context menu',
  cut: 'Cut',
  copy: 'Copy',
  paste: 'Paste',
  pastePlain: 'Paste as plain text',
  selectAll: 'Select all',
  clipboardUnavailable:
    "Clipboard access is unavailable. Use your browser's keyboard shortcut instead.",
  imageTypeError: 'Unsupported image type. Use PNG, JPEG, GIF, or WebP.',
  imageSizeError: 'Image is too large. The maximum size is {maxMb} MB.',
  imageUnreadableError: 'The selected file is not a valid image.',
  imageUploadFailed: 'Image upload failed. Please try again.',
  imageUrlError: 'Enter a valid image URL.',
  linkUrlError: 'Enter a valid http(s), mailto, or tel URL.',
  validationRequired: 'This field is required.',
  validationMinlength: 'Please enter at least {requiredLength} characters.',
  validationMaxlength: 'Please enter no more than {requiredLength} characters.',
  validationInvalid: 'The content is invalid.',
};
