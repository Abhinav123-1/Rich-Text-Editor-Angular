import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  ViewChild,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  PLATFORM_ID,
  model,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { baseKeymap, createParagraphNear, lift, toggleMark, wrapIn } from 'prosemirror-commands';
import { history, redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  columnResizing,
  deleteColumn,
  deleteRow,
  deleteTable as removeTable,
  goToNextCell,
  isInTable,
  mergeCells,
  splitCell,
  tableEditing,
  toggleHeaderRow,
} from 'prosemirror-tables';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import type { Attrs, Mark as ProseMirrorMark, Node as ProseMirrorNode } from 'prosemirror-model';
import {
  EditorState,
  NodeSelection,
  Plugin,
  Selection,
  type Command,
  type SelectionBookmark,
} from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import { RICH_TEXT_EDITOR_CONFIG, resolveEditorConfig } from './config';
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_TEXT_COLOR,
  MAX_INDENT_LEVEL,
  editorSchema,
  sanitizeAlignment,
  sanitizeColor,
  sanitizeFontFamily,
  sanitizeFontSize,
  sanitizeImageAlignment,
  sanitizeImageWidth,
  sanitizeIndent,
  sanitizeLineHeight,
  sanitizeParagraphSpacing,
  sanitizeTableRowHeight,
  type BlockAttrs,
} from './schema';
import { fileToDataUrl, normalizeImageSrc, normalizeLinkUrl, validateImageFile } from './sanitize';
import { documentNodeToHtml, valueToDocumentNode } from './serialization';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  LINE_HEIGHTS,
  PARAGRAPH_SPACINGS,
  type EditorAlignment,
  type ImageAlignment,
  type ImageUploadResult,
  type RichTextEditorConfig,
} from './models';

type ToolbarMark = 'bold' | 'italic' | 'underline' | 'strike' | 'superscript' | 'subscript';
type TextStyleProperty = 'fontFamily' | 'fontSize' | 'color';
type BlockFormat = 'paragraph' | `heading${1 | 2 | 3 | 4 | 5 | 6}`;
type ListKind = 'bullet' | 'ordered';
type ColorProperty = 'color' | 'highlight';
type InsertDialog = 'link' | 'image' | 'table' | null;
type InsertPicker = 'special' | 'emoji' | null;

const MIN_TABLE_ROW_HEIGHT = 24;
const MAX_TABLE_ROW_HEIGHT = 4000;
const TABLE_ROW_RESIZE_HANDLE_HEIGHT = 6;

const COLOR_PALETTE = [
  '#000000',
  '#434343',
  '#666666',
  '#999999',
  '#b7b7b7',
  '#cccccc',
  '#d9d9d9',
  '#efefef',
  '#f3f3f3',
  '#ffffff',
  '#b31412',
  '#d93025',
  '#e37400',
  '#f9ab00',
  '#188038',
  '#007b83',
  '#1967d2',
  '#5e35b1',
  '#9334e6',
  '#c5221f',
  '#f8d7da',
  '#fce8e6',
  '#fce5cd',
  '#fff2cc',
  '#d9ead3',
  '#d0e0e3',
  '#cfe2f3',
  '#d9d2e9',
  '#ead1dc',
  '#f4cccc',
  '#ea4335',
  '#f4511e',
  '#ff9900',
  '#fbbc04',
  '#34a853',
  '#00acc1',
  '#4285f4',
  '#673ab7',
  '#a142f4',
  '#e52592',
  '#7f1d1d',
  '#9a3412',
  '#9a6700',
  '#3f6212',
  '#115e59',
  '#075985',
  '#1e40af',
  '#4c1d95',
  '#831843',
  '#78350f',
  '#fca5a5',
  '#fdba74',
  '#fde047',
  '#bef264',
  '#5eead4',
  '#7dd3fc',
  '#93c5fd',
  '#c4b5fd',
  '#f0abfc',
  '#f9a8d4',
];

const LINE_HEIGHT_LABELS = [
  'lineSingle',
  'lineTight',
  'lineNormal',
  'lineRelaxed',
  'lineDouble',
] as const;

const MARK_NAMES: Record<ToolbarMark, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'underline',
  strike: 'strike',
  superscript: 'superscript',
  subscript: 'subscript',
};

const HISTORY_SHORTCUTS: Record<string, Command> = {
  'Mod-z': undo,
  'Mod-y': redo,
  'Mod-Shift-z': redo,
};

const SPECIAL_CHARACTERS = [
  '©',
  '®',
  '™',
  '§',
  '¶',
  '•',
  '…',
  '—',
  '–',
  '€',
  '£',
  '¥',
  'Ω',
  'π',
  '✓',
  '→',
  '←',
  '×',
  '÷',
  '±',
  '°',
  '≠',
  '≤',
  '≥',
  '∞',
] as const;

const EMOJIS = [
  '😀',
  '😁',
  '😂',
  '😊',
  '😉',
  '🙂',
  '👍',
  '❤️',
  '🎉',
  '🚀',
  '🤔',
  '🥳',
  '🙌',
  '✅',
  '🌟',
  '🫶',
] as const;

function tableRowResizing(): Plugin {
  let drag: {
    rowPosition: number;
    startY: number;
    startHeight: number;
    height: number;
    originalInlineHeight: string;
    row: HTMLTableRowElement;
  } | null = null;
  let moveListener: ((event: MouseEvent) => void) | null = null;
  let upListener: (() => void) | null = null;

  const stopDragging = (view: EditorView, commit: boolean): void => {
    if (moveListener) view.dom.ownerDocument.removeEventListener('mousemove', moveListener);
    if (upListener) view.dom.ownerDocument.removeEventListener('mouseup', upListener);
    moveListener = null;
    upListener = null;
    if (!drag) return;

    const activeDrag = drag;
    drag = null;
    activeDrag.row.classList.remove('rte-table-row-resize-active');
    view.dom.classList.remove('rte-table-row-resizing');
    if (commit && activeDrag.height !== activeDrag.startHeight) {
      const row = view.state.doc.nodeAt(activeDrag.rowPosition);
      if (row?.type === editorSchema.nodes['table_row']) {
        view.dispatch(
          view.state.tr.setNodeMarkup(activeDrag.rowPosition, row.type, {
            ...row.attrs,
            height: activeDrag.height,
          }),
        );
        return;
      }
    }
    activeDrag.row.style.height = activeDrag.originalInlineHeight;
  };

  return new Plugin({
    props: {
      handleDOMEvents: {
        mousemove: (view, event) => {
          const target = event.target;
          const cell = target instanceof Element ? target.closest('td, th') : null;
          const row = cell?.closest('tr') ?? null;
          const rect = row?.getBoundingClientRect();
          const mouseEvent = event as MouseEvent;
          const nearBottom =
            !!rect &&
            rect.bottom - mouseEvent.clientY >= 0 &&
            rect.bottom - mouseEvent.clientY <= TABLE_ROW_RESIZE_HANDLE_HEIGHT &&
            rect.right - mouseEvent.clientX > TABLE_ROW_RESIZE_HANDLE_HEIGHT;
          const previous = view.dom.querySelector('tr.rte-table-row-resize-hover');
          if (previous !== row || !nearBottom) {
            previous?.classList.remove('rte-table-row-resize-hover');
          }
          if (nearBottom && row && view.dom.contains(row)) {
            row.classList.add('rte-table-row-resize-hover');
            view.dom.classList.add('rte-table-row-resize-cursor');
          } else {
            view.dom.classList.remove('rte-table-row-resize-cursor');
          }
          return false;
        },
        mouseleave: (view) => {
          view.dom
            .querySelector('tr.rte-table-row-resize-hover')
            ?.classList.remove('rte-table-row-resize-hover');
          view.dom.classList.remove('rte-table-row-resize-cursor');
          return false;
        },
        mousedown: (view, event) => {
          const mouseEvent = event as MouseEvent;
          if (mouseEvent.button !== 0) return false;
          const target = mouseEvent.target;
          const cell = target instanceof Element ? target.closest('td, th') : null;
          const row = cell?.closest('tr') ?? null;
          if (!cell || !row || !view.dom.contains(row)) return false;

          const rect = row.getBoundingClientRect();
          const distanceFromBottom = rect.bottom - mouseEvent.clientY;
          if (
            distanceFromBottom < 0 ||
            distanceFromBottom > TABLE_ROW_RESIZE_HANDLE_HEIGHT ||
            rect.right - mouseEvent.clientX <= TABLE_ROW_RESIZE_HANDLE_HEIGHT
          ) {
            return false;
          }

          const cellPosition = view.posAtDOM(cell, 0);
          const $cell = view.state.doc.resolve(cellPosition);
          let rowDepth = $cell.depth;
          while (rowDepth > 0 && $cell.node(rowDepth).type !== editorSchema.nodes['table_row']) {
            rowDepth--;
          }
          if (rowDepth === 0) return false;

          const rowNode = $cell.node(rowDepth);
          const rowPosition = $cell.before(rowDepth);
          const startHeight =
            sanitizeTableRowHeight(rowNode.attrs['height']) ??
            Math.max(MIN_TABLE_ROW_HEIGHT, Math.round(rect.height) || 40);
          drag = {
            rowPosition,
            startY: mouseEvent.clientY,
            startHeight,
            height: startHeight,
            originalInlineHeight: row.style.height,
            row,
          };
          mouseEvent.preventDefault();
          row.classList.add('rte-table-row-resize-active');
          view.dom.classList.add('rte-table-row-resizing');

          moveListener = (moveEvent) => {
            if (!drag) return;
            drag.height = Math.min(
              MAX_TABLE_ROW_HEIGHT,
              Math.max(
                MIN_TABLE_ROW_HEIGHT,
                Math.round(drag.startHeight + moveEvent.clientY - drag.startY),
              ),
            );
            drag.row.style.height = `${drag.height}px`;
          };
          upListener = () => stopDragging(view, true);
          view.dom.ownerDocument.addEventListener('mousemove', moveListener);
          view.dom.ownerDocument.addEventListener('mouseup', upListener);
          return true;
        },
      },
    },
    view: (view) => ({
      destroy: () => stopDragging(view, false),
    }),
  });
}

@Component({
  selector: 'rte-rich-text-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './rich-text-editor.html',
  styleUrl: './rich-text-editor.css',
})
export class RichTextEditor implements AfterViewInit {
  @ViewChild('editorHost', { static: true }) private editorHost!: ElementRef<HTMLElement>;

  readonly value = model('');
  readonly config = input<RichTextEditorConfig>({});
  private readonly platformId = inject(PLATFORM_ID);
  private readonly applicationConfig = inject(RICH_TEXT_EDITOR_CONFIG, { optional: true });
  readonly resolvedConfig = computed(() =>
    resolveEditorConfig(this.applicationConfig ?? undefined, this.config()),
  );
  readonly activeMarks = signal<Record<ToolbarMark, boolean>>({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    superscript: false,
    subscript: false,
  });
  readonly activeBlock = signal<BlockFormat>('paragraph');
  readonly activeBlockquote = signal(false);
  readonly activeTextStyle = signal({ fontFamily: '', fontSize: '', color: '' });
  readonly activeHighlight = signal('');
  readonly activeAlignment = signal<EditorAlignment | null>(null);
  readonly activeList = signal<ListKind | null>(null);
  readonly activeLineHeight = signal('');
  readonly activeParagraphSpacing = signal('');
  readonly activeIndent = signal(0);
  readonly blockOptions = computed(() => {
    const labels = this.resolvedConfig().labels;
    return [
      { value: 'heading1' as BlockFormat, label: labels.heading1 },
      { value: 'heading2' as BlockFormat, label: labels.heading2 },
      { value: 'heading3' as BlockFormat, label: labels.heading3 },
      { value: 'heading4' as BlockFormat, label: labels.heading4 },
      { value: 'heading5' as BlockFormat, label: labels.heading5 },
      { value: 'heading6' as BlockFormat, label: labels.heading6 },
    ];
  });
  readonly lineHeightOptions = computed(() => {
    const labels = this.resolvedConfig().labels;
    return LINE_HEIGHTS.map((value, index) => ({
      value,
      label: labels[LINE_HEIGHT_LABELS[index]],
    }));
  });
  readonly paragraphSpacingOptions = computed(() => {
    const labels = this.resolvedConfig().labels;
    const spacingLabels = {
      none: labels.spacingNone,
      small: labels.spacingSmall,
      medium: labels.spacingMedium,
      large: labels.spacingLarge,
    };
    return PARAGRAPH_SPACINGS.map((spacing) => ({
      value: spacing.value,
      label: spacingLabels[spacing.label],
    }));
  });
  readonly fontFamilies = FONT_FAMILIES;
  readonly fontSizes = FONT_SIZES;
  readonly colorPalette = COLOR_PALETTE;
  readonly defaultTextColor = DEFAULT_TEXT_COLOR;
  readonly defaultHighlightColor = DEFAULT_HIGHLIGHT_COLOR;
  readonly openColorPalette = signal<ColorProperty | null>(null);
  readonly insertPicker = signal<InsertPicker>(null);
  readonly activeDialog = signal<InsertDialog>(null);
  readonly activeLink = signal(false);
  readonly activeImage = signal(false);
  readonly inTable = signal(false);
  readonly canMergeTableCells = signal(false);
  readonly canSplitTableCell = signal(false);
  readonly linkText = signal('');
  readonly linkUrl = signal('');
  readonly linkOpenInNewTab = signal(false);
  readonly linkError = signal('');
  readonly imageSrc = signal('');
  readonly imageAlt = signal('');
  readonly imageTitle = signal('');
  readonly imageWidth = signal('');
  readonly imageAlignment = signal<ImageAlignment>('left');
  readonly imageError = signal('');
  readonly imageUploading = signal(false);
  readonly imagePosition = signal<number | null>(null);
  readonly tableRows = signal(2);
  readonly tableColumns = signal(2);
  readonly tableHeaderRow = signal(true);
  readonly tableError = signal('');
  readonly specialCharacters = SPECIAL_CHARACTERS;
  readonly emojis = EMOJIS;
  readonly maxIndentLevel = MAX_INDENT_LEVEL;
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);

  readonly undoCommand = undo;
  readonly redoCommand = redo;
  readonly addRowBeforeCommand = addRowBefore;
  readonly addRowAfterCommand = addRowAfter;
  readonly deleteRowCommand = deleteRow;
  readonly addColumnBeforeCommand = addColumnBefore;
  readonly addColumnAfterCommand = addColumnAfter;
  readonly deleteColumnCommand = deleteColumn;
  readonly mergeCellsCommand = mergeCells;
  readonly splitCellCommand = splitCell;
  readonly toggleHeaderRowCommand = toggleHeaderRow;
  readonly deleteTableCommand = removeTable;

  private readonly destroyRef = inject(DestroyRef);
  private editorView: EditorView | null = null;
  private toolbarSelection: SelectionBookmark | null = null;
  private lastEditorValue: string | null = null;
  private readonly syncExternalValue = effect(() => {
    const value = this.value();
    const view = this.editorView;
    if (!view || value === this.lastEditorValue) return;

    this.lastEditorValue = value;
    const document = valueToDocumentNode(value, 'html');
    if (document.eq(view.state.doc)) return;

    const transaction = view.state.tr
      .replaceWith(0, view.state.doc.content.size, document.content)
      .setMeta('addToHistory', false);
    if (this.toolbarSelection) {
      this.toolbarSelection = this.toolbarSelection.map(transaction.mapping);
    }
    view.updateState(view.state.apply(transaction));
    this.updateToolbarState(view.state);
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.editorView?.destroy();
      this.editorView = null;
    });
  }

  ngAfterViewInit(): void {
    const config = this.resolvedConfig();
    if (!isPlatformBrowser(this.platformId)) return;

    const plugins: Plugin[] = [];
    if (config.features['history']) {
      plugins.push(history(), keymap(HISTORY_SHORTCUTS));
    }

    const markShortcuts: Record<string, Command> = {};
    if (config.features['bold']) markShortcuts['Mod-b'] = toggleMark(editorSchema.marks['strong']);
    if (config.features['italic']) markShortcuts['Mod-i'] = toggleMark(editorSchema.marks['em']);
    if (config.features['underline'])
      markShortcuts['Mod-u'] = toggleMark(editorSchema.marks['underline']);
    if (Object.keys(markShortcuts).length > 0) plugins.push(keymap(markShortcuts));
    if (config.features['lists']) {
      const listItem = editorSchema.nodes['list_item'];
      plugins.push(
        keymap({
          Tab: sinkListItem(listItem),
          'Shift-Tab': liftListItem(listItem),
          Enter: splitListItem(listItem),
        }),
      );
    }
    if (config.features['table']) {
      plugins.push(
        keymap({
          Tab: goToNextCell(1),
          'Shift-Tab': goToNextCell(-1),
        }),
        columnResizing({ cellMinWidth: 60, defaultCellMinWidth: 100, View: null }),
        tableRowResizing(),
      );
    }
    plugins.push(keymap(baseKeymap));
    if (config.features['table']) plugins.push(tableEditing());
    plugins.push(this.placeholderPlugin(config.placeholder || config.labels.placeholderDefault));

    this.editorView = new EditorView(this.editorHost.nativeElement, {
      state: EditorState.create({
        schema: editorSchema,
        doc: valueToDocumentNode(this.value(), 'html'),
        plugins,
      }),
      attributes: {
        class: 'rte-prosemirror',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': config.ariaLabel,
        'data-placeholder': config.placeholder || config.labels.placeholderDefault,
      },
      dispatchTransaction: (transaction) => {
        const view = this.editorView;
        if (!view) return;
        const nextState = view.state.apply(transaction);
        if (this.toolbarSelection) {
          this.toolbarSelection = view.hasFocus()
            ? nextState.selection.getBookmark()
            : this.toolbarSelection.map(transaction.mapping);
        }
        view.updateState(nextState);
        this.updateToolbarState(nextState);
        if (transaction.docChanged) {
          const html = documentNodeToHtml(nextState.doc);
          this.lastEditorValue = html;
          this.value.set(html);
        }
      },
    });
    this.updateToolbarState(this.editorView.state);
    if (config.autofocus) this.editorView.focus();
  }

  preserveSelection(event: MouseEvent): void {
    event.preventDefault();
    this.captureToolbarSelection();
  }

  captureToolbarSelection(): void {
    if (!this.toolbarSelection && this.editorView) {
      this.toolbarSelection = this.editorView.state.selection.getBookmark();
    }
  }

  clearToolbarSelection(): void {
    this.toolbarSelection = null;
  }

  @HostListener('document:mousedown', ['$event'])
  closeColorPaletteOnOutsideClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('.rte-toolbar__color-picker')) {
      this.openColorPalette.set(null);
    }
    if (!(target instanceof Element) || !target.closest('.rte-toolbar__insert-picker')) {
      this.insertPicker.set(null);
    }
  }

  @HostListener('document:keydown.escape')
  closeColorPaletteOnEscape(): void {
    this.openColorPalette.set(null);
    this.insertPicker.set(null);
    if (this.activeDialog()) this.closeInsertDialog();
  }

  toggleColorPalette(property: ColorProperty): void {
    this.captureToolbarSelection();
    this.openColorPalette.update((open) => (open === property ? null : property));
  }

  selectPaletteColor(property: ColorProperty, color: string): void {
    this.setColor(property, color);
    this.openColorPalette.set(null);
  }

  toggleInsertPicker(picker: Exclude<InsertPicker, null>): void {
    this.captureToolbarSelection();
    this.insertPicker.update((open) => (open === picker ? null : picker));
  }

  insertCharacter(character: string): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    view.dispatch(view.state.tr.insertText(character).scrollIntoView());
    this.insertPicker.set(null);
    view.focus();
  }

  openLinkDialog(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    const { state } = view;
    const link = this.selectedLinkMark(state);
    const range = link && state.selection.empty ? this.linkRangeAtCursor(state, link) : null;
    const selection = range ?? {
      from: state.selection.from,
      to: state.selection.to,
    };

    this.linkText.set(state.doc.textBetween(selection.from, selection.to, ''));
    this.linkUrl.set(typeof link?.attrs['href'] === 'string' ? link.attrs['href'] : '');
    this.linkOpenInNewTab.set(link?.attrs['target'] === '_blank');
    this.linkError.set('');
    this.activeDialog.set('link');
  }

  closeInsertDialog(): void {
    this.activeDialog.set(null);
    this.linkError.set('');
    this.imageError.set('');
    this.tableError.set('');
    this.editorView?.focus();
  }

  onLinkInput(field: 'text' | 'url', event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    (field === 'text' ? this.linkText : this.linkUrl).set(event.currentTarget.value);
    this.linkError.set('');
  }

  onLinkTargetChange(event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    this.linkOpenInNewTab.set(event.currentTarget.checked);
  }

  applyLink(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();

    const href = normalizeLinkUrl(this.linkUrl());
    if (!href) {
      this.linkError.set(this.resolvedConfig().labels.linkUrlError);
      return;
    }
    const text = this.linkText();
    if (!text.trim()) {
      this.linkError.set(this.resolvedConfig().labels.validationRequired);
      return;
    }

    const { state } = view;
    const linkType = editorSchema.marks['link'];
    const existingLink = this.selectedLinkMark(state);
    const link = linkType.create({
      href,
      target: this.linkOpenInNewTab() ? '_blank' : null,
      rel: this.linkOpenInNewTab() ? 'noopener noreferrer' : null,
    });
    const cursorRange =
      existingLink && state.selection.empty ? this.linkRangeAtCursor(state, existingLink) : null;
    const from = cursorRange?.from ?? state.selection.from;
    const to = cursorRange?.to ?? state.selection.to;
    const selectedText = state.doc.textBetween(from, to, '');
    let transaction = state.tr;

    if (from === to) {
      transaction = transaction.insertText(text, from);
      transaction = transaction.addMark(from, from + text.length, link);
    } else if (text !== selectedText) {
      transaction = transaction.insertText(text, from, to);
      transaction = transaction.addMark(from, from + text.length, link);
    } else {
      transaction = transaction.removeMark(from, to, linkType).addMark(from, to, link);
    }

    view.dispatch(transaction.scrollIntoView());
    this.closeInsertDialog();
  }

  removeLink(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    const { state } = view;
    const link = this.selectedLinkMark(state);
    const range = !state.selection.empty
      ? { from: state.selection.from, to: state.selection.to }
      : link
        ? this.linkRangeAtCursor(state, link)
        : null;
    if (!range) return;

    view.dispatch(state.tr.removeMark(range.from, range.to, editorSchema.marks['link']));
    if (this.activeDialog() === 'link') this.closeInsertDialog();
    else view.focus();
  }

  openImageDialog(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();

    const selection = view.state.selection;
    const image =
      selection instanceof NodeSelection && selection.node.type === editorSchema.nodes['image']
        ? selection.node
        : null;
    this.imagePosition.set(image ? selection.from : null);
    this.imageSrc.set(typeof image?.attrs['src'] === 'string' ? image.attrs['src'] : '');
    this.imageAlt.set(typeof image?.attrs['alt'] === 'string' ? image.attrs['alt'] : '');
    this.imageTitle.set(typeof image?.attrs['title'] === 'string' ? image.attrs['title'] : '');
    this.imageWidth.set(
      typeof image?.attrs['width'] === 'number' ? String(image.attrs['width']) : '',
    );
    this.imageAlignment.set(sanitizeImageAlignment(image?.attrs['align']) ?? 'left');
    this.imageError.set('');
    this.activeDialog.set('image');
  }

  onImageInput(field: 'src' | 'alt' | 'title' | 'width', event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    const signals = {
      src: this.imageSrc,
      alt: this.imageAlt,
      title: this.imageTitle,
      width: this.imageWidth,
    };
    signals[field].set(event.currentTarget.value);
    this.imageError.set('');
  }

  onImageAlignmentChange(event: Event): void {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    this.imageAlignment.set(sanitizeImageAlignment(event.currentTarget.value) ?? 'left');
  }

  async onImageFileChange(event: Event): Promise<void> {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    const file = event.currentTarget.files?.[0];
    if (!file) return;

    const config = this.resolvedConfig();
    const validation = await validateImageFile(file, {
      maxBytes: config.maxImageSizeBytes,
      allowedTypes: config.allowedImageTypes,
    });
    if (!validation.valid) {
      const labels = config.labels;
      const maxMb = Math.max(1, Math.round(config.maxImageSizeBytes / 1024 / 1024));
      this.imageError.set(
        validation.error === 'type'
          ? labels.imageTypeError
          : validation.error === 'size'
            ? labels.imageSizeError.replace('{maxMb}', String(maxMb))
            : labels.imageUnreadableError,
      );
      return;
    }

    this.imageUploading.set(true);
    this.imageError.set('');
    try {
      const result = config.imageUpload
        ? await config.imageUpload(file)
        : await fileToDataUrl(file);
      const upload: ImageUploadResult = typeof result === 'string' ? { url: result } : result;
      const src = normalizeImageSrc(upload.url);
      if (!src) {
        this.imageError.set(config.labels.imageUrlError);
        return;
      }
      this.imageSrc.set(src);
      if (upload.alt !== undefined) this.imageAlt.set(upload.alt);
      if (upload.title !== undefined) this.imageTitle.set(upload.title ?? '');
      if (upload.width !== undefined) this.imageWidth.set(String(upload.width));
      if (upload.align !== undefined) {
        this.imageAlignment.set(sanitizeImageAlignment(upload.align) ?? 'left');
      }
    } catch (error) {
      const reason = error instanceof Error ? ` ${error.message}` : '';
      this.imageError.set(`${config.labels.imageUploadFailed}${reason}`);
    } finally {
      this.imageUploading.set(false);
    }
  }

  applyImage(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();

    const config = this.resolvedConfig();
    const src = normalizeImageSrc(this.imageSrc());
    if (!src) {
      this.imageError.set(config.labels.imageUrlError);
      return;
    }
    const widthInput = this.imageWidth().trim();
    const width = widthInput ? sanitizeImageWidth(Number(widthInput)) : null;
    if (widthInput && (width === null || !Number.isFinite(Number(widthInput)))) {
      this.imageError.set(config.labels.validationInvalid);
      return;
    }

    const attrs = {
      src,
      alt: this.imageAlt(),
      title: this.imageTitle() || null,
      width,
      align: sanitizeImageAlignment(this.imageAlignment()) ?? 'left',
    };
    const { state } = view;
    const imageType = editorSchema.nodes['image'];
    const imagePosition = this.imagePosition();
    let transaction = state.tr;
    if (imagePosition !== null) {
      const current = state.doc.nodeAt(imagePosition);
      if (current?.type !== imageType) {
        this.imageError.set(config.labels.validationInvalid);
        return;
      }
      transaction = transaction.setNodeMarkup(imagePosition, imageType, attrs, current.marks);
    } else {
      transaction = transaction.replaceSelectionWith(imageType.create(attrs));
    }

    view.dispatch(transaction.scrollIntoView());
    this.closeInsertDialog();
  }

  removeImage(): void {
    const view = this.editorView;
    const position = this.imagePosition();
    if (!view || position === null) return;
    const node = view.state.doc.nodeAt(position);
    if (node?.type !== editorSchema.nodes['image']) return;
    view.dispatch(view.state.tr.delete(position, position + node.nodeSize).scrollIntoView());
    this.closeInsertDialog();
  }

  openTableDialog(): void {
    this.restoreToolbarSelection();
    this.tableRows.set(2);
    this.tableColumns.set(2);
    this.tableHeaderRow.set(true);
    this.tableError.set('');
    this.activeDialog.set('table');
  }

  onTableDimensionChange(dimension: 'rows' | 'columns', event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    const value = Number(event.currentTarget.value);
    if (dimension === 'rows') this.tableRows.set(value);
    else this.tableColumns.set(value);
    this.tableError.set('');
  }

  onTableHeaderChange(event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    this.tableHeaderRow.set(event.currentTarget.checked);
  }

  applyTableDialog(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();

    const rows = this.tableRows();
    const columns = this.tableColumns();
    if (
      !Number.isInteger(rows) ||
      !Number.isInteger(columns) ||
      rows < 1 ||
      rows > 20 ||
      columns < 1 ||
      columns > 20
    ) {
      this.tableError.set(this.resolvedConfig().labels.validationInvalid);
      return;
    }

    const tableType = editorSchema.nodes['table'];
    const rowType = editorSchema.nodes['table_row'];
    const cellType = editorSchema.nodes['table_cell'];
    const headerType = editorSchema.nodes['table_header'];
    const paragraph = editorSchema.nodes['paragraph'];
    const content = Array.from({ length: rows }, (_, row) =>
      rowType.create(
        null,
        Array.from({ length: columns }, () =>
          (row === 0 && this.tableHeaderRow() ? headerType : cellType).create(
            null,
            paragraph.create(),
          ),
        ),
      ),
    );
    const { state } = view;
    const insertionPosition = state.selection.from;
    let transaction = state.tr.replaceSelectionWith(tableType.create({ align: null }, content));
    const mappedPosition = transaction.mapping.map(insertionPosition, -1);
    let tablePosition: number | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    transaction.doc.descendants((node, position) => {
      if (node.type !== tableType) return;
      const distance = Math.abs(position - mappedPosition);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        tablePosition = position;
      }
    });
    if (tablePosition === null) {
      this.tableError.set(this.resolvedConfig().labels.validationInvalid);
      return;
    }

    const cursorPosition = Math.min(tablePosition + 4, transaction.doc.content.size);
    transaction = transaction.setSelection(
      Selection.near(transaction.doc.resolve(cursorPosition), 1),
    );
    view.dispatch(transaction.scrollIntoView());
    this.closeInsertDialog();
  }

  runTableCommand(command: Command): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    if (command(view.state, view.dispatch, view)) view.focus();
  }

  private restoreToolbarSelection(): void {
    const view = this.editorView;
    const bookmark = this.toolbarSelection;
    if (!view || !bookmark) return;
    const selection = bookmark.resolve(view.state.doc);
    if (selection.eq(view.state.selection)) return;
    view.dispatch(view.state.tr.setSelection(selection));
  }

  onBlockTypeChange(event: Event): void {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    this.restoreToolbarSelection();
    const value = event.currentTarget.value;
    const heading = /^heading([1-6])$/.exec(value);
    if (heading) {
      this.setHeadingLevel(Number(heading[1]));
    }
  }

  setParagraph(): void {
    this.restoreToolbarSelection();
    const paragraph = editorSchema.nodes['paragraph'];
    this.transformSelectedBlocks((node) => ({
      type: paragraph,
      attrs: this.preserveBlockAttrs(node),
    }));
  }

  private setHeadingLevel(level: number): void {
    const heading = editorSchema.nodes['heading'];
    this.transformSelectedBlocks((node) => ({
      type: heading,
      attrs: this.preserveBlockAttrs(node, { level }),
    }));
  }

  setAlignment(alignment: EditorAlignment): void {
    this.restoreToolbarSelection();
    const normalized = sanitizeAlignment(alignment);
    if (!normalized) return;
    this.updateSelectedBlocks((attrs) => ({ ...attrs, textAlign: normalized }));
  }

  setTableAlignment(alignment: ImageAlignment): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    const normalized = sanitizeImageAlignment(alignment);
    if (!normalized) return;

    const { state } = view;
    const tableType = editorSchema.nodes['table'];
    for (let depth = state.selection.$from.depth; depth > 0; depth--) {
      const node = state.selection.$from.node(depth);
      if (node.type !== tableType) continue;
      const position = state.selection.$from.before(depth);
      view.dispatch(
        state.tr.setNodeMarkup(position, tableType, { ...node.attrs, align: normalized }),
      );
      view.focus();
      return;
    }
  }

  toggleList(kind: ListKind): void {
    this.restoreToolbarSelection();
    const view = this.editorView;
    if (!view) return;

    const listType = editorSchema.nodes[kind === 'bullet' ? 'bullet_list' : 'ordered_list'];
    const currentList = this.findListAncestor();
    if (currentList) {
      if (currentList.type === listType) {
        this.runCommand(liftListItem(editorSchema.nodes['list_item']));
      } else {
        const listItem = editorSchema.nodes['list_item'];
        if (liftListItem(listItem)(view.state, view.dispatch, view)) {
          wrapInList(listType)(view.state, view.dispatch, view);
        }
        view.focus();
      }
      return;
    }

    this.runCommand(wrapInList(listType));
  }

  increaseIndent(): void {
    this.restoreToolbarSelection();
    if (this.findListAncestor()) {
      this.runCommand(sinkListItem(editorSchema.nodes['list_item']));
      return;
    }

    this.updateSelectedBlocks((attrs) => ({
      ...attrs,
      indent: sanitizeIndent(Number(attrs['indent'] ?? 0) + 1),
    }));
  }

  decreaseIndent(): void {
    this.restoreToolbarSelection();
    if (this.findListAncestor()) {
      this.runCommand(liftListItem(editorSchema.nodes['list_item']));
      return;
    }

    this.updateSelectedBlocks((attrs) => ({
      ...attrs,
      indent: sanitizeIndent(Number(attrs['indent'] ?? 0) - 1),
    }));
  }

  onBlockSpacingChange(property: 'lineHeight' | 'paragraphSpacing', event: Event): void {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    this.restoreToolbarSelection();
    const value = event.currentTarget.value;
    const normalized =
      property === 'lineHeight'
        ? value === ''
          ? null
          : sanitizeLineHeight(value)
        : value === ''
          ? null
          : sanitizeParagraphSpacing(value);
    if (value !== '' && !normalized) return;

    this.updateSelectedBlocks((attrs) =>
      property === 'lineHeight'
        ? { ...attrs, lineHeight: normalized }
        : { ...attrs, marginBottom: normalized },
    );
  }

  insertHorizontalRule(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    const rule = editorSchema.nodes['horizontal_rule'].create();
    view.dispatch(view.state.tr.replaceSelectionWith(rule).scrollIntoView());
    createParagraphNear(view.state, view.dispatch, view);
    view.focus();
  }

  toggleBlockquote(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    const { state } = view;
    let insideBlockquote = false;
    for (let depth = state.selection.$from.depth; depth > 0; depth--) {
      if (state.selection.$from.node(depth).type === editorSchema.nodes['blockquote']) {
        insideBlockquote = true;
        break;
      }
    }

    this.runCommand(insideBlockquote ? lift : wrapIn(editorSchema.nodes['blockquote']));
  }

  onTextStyleChange(property: 'fontFamily' | 'fontSize', event: Event): void {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    this.restoreToolbarSelection();
    this.applyTextStyle(property, event.currentTarget.value);
  }

  colorInputValue(color: string, fallback: string): string {
    const hex = /^#(?:([0-9a-f]{3})|([0-9a-f]{6}))$/i.exec(color);
    if (hex) {
      const digits = (hex[1] ?? hex[2]).toLowerCase();
      return digits.length === 3
        ? `#${[...digits].map((digit) => digit + digit).join('')}`
        : `#${digits}`;
    }

    const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(color);
    if (!rgb) return fallback;
    const channels = rgb.slice(1).map(Number);
    if (channels.some((channel) => channel > 255)) return fallback;
    return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  }

  onColorChange(property: ColorProperty, event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    this.setColor(property, event.currentTarget.value);
    this.openColorPalette.set(null);
  }

  private setColor(property: ColorProperty, value: string): void {
    const color = sanitizeColor(value);
    if (!color) return;

    this.restoreToolbarSelection();
    if (property === 'color') {
      this.applyTextStyle('color', color);
    } else {
      this.applyMark('highlight', { color });
    }
  }

  toggleToolbarMark(mark: ToolbarMark): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    toggleMark(editorSchema.marks[MARK_NAMES[mark]])(view.state, view.dispatch, view);
    view.focus();
  }

  clearFormatting(): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();

    const { state } = view;
    const { selection } = state;
    const paragraph = editorSchema.nodes['paragraph'];
    let transaction = state.tr.setStoredMarks([]);
    if (!selection.empty) {
      transaction = transaction.removeMark(selection.from, selection.to);
    }
    const blocks = new Map<number, ProseMirrorNode>();

    if (selection.empty && selection.$from.depth > 0) {
      blocks.set(selection.$from.before(selection.$from.depth), selection.$from.parent);
    } else if (!selection.empty) {
      state.doc.nodesBetween(selection.from, selection.to, (node, position) => {
        if (node.isTextblock) blocks.set(position, node);
      });
    }

    for (const [position, node] of blocks) {
      transaction = transaction.setNodeMarkup(
        position,
        paragraph,
        paragraph.create().attrs,
        node.marks,
      );
    }

    view.dispatch(transaction);
    view.focus();
  }

  runHistory(command: Command): void {
    const view = this.editorView;
    if (!view) return;
    this.restoreToolbarSelection();
    command(view.state, view.dispatch, view);
    view.focus();
  }

  private runCommand(command: Command): void {
    const view = this.editorView;
    if (!view) return;
    command(view.state, view.dispatch, view);
    view.focus();
  }

  private findListAncestor(): ProseMirrorNode | null {
    const selection = this.editorView?.state.selection;
    if (!selection) return null;
    const { $from, $to } = selection;

    for (let depth = $from.depth; depth > 0; depth--) {
      const node = $from.node(depth);
      if (
        node.type !== editorSchema.nodes['bullet_list'] &&
        node.type !== editorSchema.nodes['ordered_list']
      ) {
        continue;
      }

      const position = $from.before(depth);
      if ($to.depth >= depth && $to.node(depth) === node && $to.before(depth) === position) {
        return node;
      }
    }

    return null;
  }

  private selectedLinkMark(state: EditorState): ProseMirrorMark | null {
    const { selection } = state;
    if (selection.empty) {
      const marks = state.storedMarks ?? selection.$from.marks();
      return marks.find((mark) => mark.type === editorSchema.marks['link']) ?? null;
    }

    let selected: ProseMirrorMark | null = null;
    state.doc.nodesBetween(selection.from, selection.to, (node) => {
      if (!node.isText || selected) return;
      selected = node.marks.find((mark) => mark.type === editorSchema.marks['link']) ?? null;
    });
    return selected;
  }

  private linkRangeAtCursor(
    state: EditorState,
    link: ProseMirrorMark,
  ): { from: number; to: number } | null {
    const { $from } = state.selection;
    const parent = $from.parent;
    if (!parent.inlineContent) return null;

    const offsets: number[] = [];
    let offset = 0;
    let target = -1;
    for (let index = 0; index < parent.childCount; index++) {
      const child = parent.child(index);
      offsets.push(offset);
      if (
        target < 0 &&
        child.isText &&
        link.isInSet(child.marks) &&
        $from.parentOffset >= offset &&
        $from.parentOffset <= offset + child.nodeSize
      ) {
        target = index;
      }
      offset += child.nodeSize;
    }
    if (target < 0) return null;

    let first = target;
    let last = target;
    while (first > 0) {
      const previous = parent.child(first - 1);
      if (!previous.isText || !link.isInSet(previous.marks)) break;
      first--;
    }
    while (last + 1 < parent.childCount) {
      const next = parent.child(last + 1);
      if (!next.isText || !link.isInSet(next.marks)) break;
      last++;
    }

    const start = $from.start() + offsets[first];
    const end = $from.start() + offsets[last] + parent.child(last).nodeSize;
    return { from: start, to: end };
  }

  private updateSelectedBlocks(update: (attrs: Attrs) => Attrs): void {
    this.transformSelectedBlocks((node) => ({
      type: node.type,
      attrs: update(node.attrs),
    }));
  }

  private transformSelectedBlocks(
    transform: (node: ProseMirrorNode) => { type: ProseMirrorNode['type']; attrs: Attrs },
  ): void {
    const view = this.editorView;
    if (!view) return;

    const { state } = view;
    const { selection } = state;
    const blocks = new Map<number, ProseMirrorNode>();
    const isFormatBlock = (node: ProseMirrorNode) =>
      node.type === editorSchema.nodes['paragraph'] || node.type === editorSchema.nodes['heading'];

    if (selection.empty) {
      for (let depth = selection.$from.depth; depth > 0; depth--) {
        const node = selection.$from.node(depth);
        if (isFormatBlock(node)) {
          blocks.set(selection.$from.before(depth), node);
          break;
        }
      }
    } else {
      state.doc.nodesBetween(selection.from, selection.to, (node, position) => {
        if (isFormatBlock(node)) blocks.set(position, node);
      });
    }

    let transaction = state.tr;
    for (const [position, node] of blocks) {
      const { type, attrs } = transform(node);
      transaction = transaction.setNodeMarkup(position, type, attrs, node.marks);
    }
    if (transaction.docChanged) view.dispatch(transaction);
    view.focus();
  }

  private preserveBlockAttrs(node: ProseMirrorNode, extra: Attrs = {}): Attrs {
    return {
      textAlign: node.attrs['textAlign'],
      lineHeight: node.attrs['lineHeight'],
      marginTop: node.attrs['marginTop'],
      marginBottom: node.attrs['marginBottom'],
      indent: node.attrs['indent'],
      ...extra,
    };
  }

  private applyTextStyle(property: TextStyleProperty, value: string): void {
    const view = this.editorView;
    if (!view) return;

    const normalized =
      value === ''
        ? null
        : property === 'fontFamily'
          ? sanitizeFontFamily(value)
          : property === 'fontSize'
            ? sanitizeFontSize(value)
            : sanitizeColor(value);
    if (value !== '' && !normalized) return;

    const { state } = view;
    const { selection } = state;
    const markType = editorSchema.marks['textStyle'];
    let transaction = state.tr;

    if (selection.empty) {
      const currentMarks = state.storedMarks ?? selection.$from.marks();
      const currentMark = currentMarks.find((mark) => mark.type === markType);
      const attrs = { ...currentMark?.attrs, [property]: normalized };
      const nextMarks = currentMarks.filter((mark) => mark.type !== markType);
      if (Object.values(attrs).some((attr) => typeof attr === 'string' && attr.length > 0)) {
        nextMarks.push(markType.create(attrs));
      }
      transaction = transaction.setStoredMarks(nextMarks);
    } else {
      state.doc.nodesBetween(selection.from, selection.to, (node, position) => {
        if (!node.isText) return;
        const from = Math.max(selection.from, position);
        const to = Math.min(selection.to, position + node.nodeSize);
        if (from >= to) return;

        const currentMark = node.marks.find((mark) => mark.type === markType);
        const attrs = { ...currentMark?.attrs, [property]: normalized };
        transaction = transaction.removeMark(from, to, markType);
        if (Object.values(attrs).some((attr) => typeof attr === 'string' && attr.length > 0)) {
          transaction = transaction.addMark(from, to, markType.create(attrs));
        }
      });
    }

    view.dispatch(transaction);
    view.focus();
  }

  private applyMark(markName: 'highlight', attrs: Record<string, string>): void {
    const view = this.editorView;
    if (!view) return;

    const { state } = view;
    const { selection } = state;
    const markType = editorSchema.marks[markName];
    let transaction = state.tr;

    if (selection.empty) {
      const marks = state.storedMarks ?? selection.$from.marks();
      const nextMarks = marks.filter((mark) => mark.type !== markType);
      nextMarks.push(markType.create(attrs));
      transaction = transaction.setStoredMarks(nextMarks);
    } else {
      transaction = transaction
        .removeMark(selection.from, selection.to, markType)
        .addMark(selection.from, selection.to, markType.create(attrs));
    }

    view.dispatch(transaction);
    view.focus();
  }

  private updateToolbarState(state: EditorState): void {
    const selection = this.toolbarSelection?.resolve(state.doc) ?? state.selection;
    const marks: Record<ToolbarMark, boolean> = {
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      superscript: false,
      subscript: false,
    };

    for (const toolbarMark of Object.keys(MARK_NAMES) as ToolbarMark[]) {
      const markType = editorSchema.marks[MARK_NAMES[toolbarMark]];
      marks[toolbarMark] = selection.empty
        ? (selection.eq(state.selection)
            ? (state.storedMarks ?? selection.$from.marks())
            : selection.$from.marks()
          ).some((mark) => mark.type === markType)
        : state.doc.rangeHasMark(selection.from, selection.to, markType);
    }

    let selectedMarks: readonly ProseMirrorMark[] | undefined;
    if (!selection.empty) {
      state.doc.nodesBetween(selection.from, selection.to, (node) => {
        if (!selectedMarks && node.isText) selectedMarks = node.marks;
      });
    }

    const selectionMarks = selection.empty
      ? selection.eq(state.selection)
        ? (state.storedMarks ?? selection.$from.marks())
        : selection.$from.marks()
      : (selectedMarks ?? selection.$from.marks());
    const textStyle = selectionMarks.find((mark) => mark.type === editorSchema.marks['textStyle']);
    const textStyleAttrs = textStyle?.attrs;
    const highlight = selectionMarks.find((mark) => mark.type === editorSchema.marks['highlight']);
    const parent = selection.$from.parent;

    this.activeMarks.set(marks);
    const headingLevel = Math.min(6, Math.max(1, Math.round(Number(parent.attrs['level']) || 1)));
    this.activeBlock.set(
      parent.type === editorSchema.nodes['heading']
        ? (`heading${headingLevel}` as BlockFormat)
        : 'paragraph',
    );
    this.activeBlockquote.set(
      Array.from({ length: selection.$from.depth }, (_, index) => index + 1).some(
        (depth) => selection.$from.node(depth).type === editorSchema.nodes['blockquote'],
      ),
    );
    let activeList: ListKind | null = null;
    for (let depth = selection.$from.depth; depth > 0; depth--) {
      const node = selection.$from.node(depth);
      if (node.type === editorSchema.nodes['bullet_list']) {
        activeList = 'bullet';
        break;
      }
      if (node.type === editorSchema.nodes['ordered_list']) {
        activeList = 'ordered';
        break;
      }
    }
    this.activeList.set(activeList);
    this.activeLink.set(this.selectedLinkMark(state) !== null);
    this.activeImage.set(
      selection instanceof NodeSelection && selection.node.type === editorSchema.nodes['image'],
    );
    this.inTable.set(isInTable(state));
    this.canMergeTableCells.set(mergeCells(state));
    this.canSplitTableCell.set(splitCell(state));
    this.activeAlignment.set(sanitizeAlignment(parent.attrs['textAlign']));
    this.activeLineHeight.set(
      typeof parent.attrs['lineHeight'] === 'string' ? parent.attrs['lineHeight'] : '',
    );
    this.activeParagraphSpacing.set(
      typeof parent.attrs['marginBottom'] === 'string' ? parent.attrs['marginBottom'] : '',
    );
    this.activeIndent.set(sanitizeIndent(parent.attrs['indent']));
    this.activeTextStyle.set({
      fontFamily:
        typeof textStyleAttrs?.['fontFamily'] === 'string' ? textStyleAttrs['fontFamily'] : '',
      fontSize: typeof textStyleAttrs?.['fontSize'] === 'string' ? textStyleAttrs['fontSize'] : '',
      color: typeof textStyleAttrs?.['color'] === 'string' ? textStyleAttrs['color'] : '',
    });
    this.activeHighlight.set(
      typeof highlight?.attrs['color'] === 'string' ? highlight.attrs['color'] : '',
    );
    this.canUndo.set(undoDepth(state) > 0);
    this.canRedo.set(redoDepth(state) > 0);
  }

  private placeholderPlugin(placeholder: string): Plugin {
    return new Plugin({
      props: {
        decorations: (state) => {
          if (state.doc.textContent || !placeholder) return null;
          let position: number | null = null;
          const { $from } = state.selection;
          if ($from.parent.isTextblock && $from.parent.content.size === 0) {
            position = $from.start();
          } else {
            state.doc.descendants((node, nodePosition) => {
              if (position === null && node.isTextblock && node.content.size === 0) {
                position = nodePosition + 1;
              }
            });
          }
          if (position === null) return null;

          return DecorationSet.create(state.doc, [
            Decoration.widget(
              position,
              () => {
                const element = document.createElement('span');
                element.className = 'rte-placeholder';
                element.setAttribute('aria-hidden', 'true');
                element.textContent = placeholder;
                return element;
              },
              { side: -1 },
            ),
          ]);
        },
      },
    });
  }
}
