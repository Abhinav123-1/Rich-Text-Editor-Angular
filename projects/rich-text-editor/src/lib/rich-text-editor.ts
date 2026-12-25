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
  output,
  PLATFORM_ID,
  model,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  baseKeymap,
  createParagraphNear,
  lift,
  selectAll,
  toggleMark,
  wrapIn,
} from 'prosemirror-commands';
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
import {
  Fragment,
  Slice,
  type Attrs,
  type Mark as ProseMirrorMark,
  type Node as ProseMirrorNode,
} from 'prosemirror-model';
import {
  EditorState,
  NodeSelection,
  Plugin,
  Selection,
  TextSelection,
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
import {
  fileToDataUrl,
  normalizeImageSrc,
  normalizeLinkUrl,
  sanitizeHtml,
  validateImageFile,
} from './sanitize';
import {
  documentNodeToHtml,
  documentNodeToJson,
  documentNodeToText,
  documentToFormat,
  getDocumentCounts,
  valueToDocumentNode,
} from './serialization';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  LINE_HEIGHTS,
  PARAGRAPH_SPACINGS,
  type EditorAlignment,
  type EditorSavePayload,
  type EditorValue,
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
const SEARCH_WORD_CHARACTER = /[\p{L}\p{N}_]/u;
let nextEditorInstanceId = 0;

interface SearchRange {
  from: number;
  to: number;
}

function isWordCharacterAt(text: string, index: number): boolean {
  if (index < 0 || index >= text.length) return false;
  const character = String.fromCodePoint(text.codePointAt(index) ?? 0);
  return SEARCH_WORD_CHARACTER.test(character);
}

function findSearchRanges(
  doc: ProseMirrorNode,
  query: string,
  matchCase: boolean,
  wholeWord: boolean,
): SearchRange[] {
  if (!query) return [];
  const needle = query;
  const matches: SearchRange[] = [];

  doc.descendants((block, blockPosition) => {
    if (!block.isTextblock) return;

    let text = '';
    const positions: number[] = [];
    block.forEach((child, offset) => {
      const position = blockPosition + 1 + offset;
      if (child.isText) {
        const content = child.text ?? '';
        text += content;
        for (let index = 0; index < content.length; index++) positions.push(position + index);
      } else if (child.isInline) {
        text += '\n';
        positions.push(position);
      }
    });

    const matcher = new RegExp(
      needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      matchCase ? 'gu' : 'giu',
    );
    for (const result of text.matchAll(matcher)) {
      const index = result.index;
      const end = index + result[0].length;
      const isWholeWord =
        !wholeWord || (!isWordCharacterAt(text, index - 1) && !isWordCharacterAt(text, end));
      if (isWholeWord && positions[index] !== undefined && positions[end - 1] !== undefined) {
        matches.push({ from: positions[index], to: positions[end - 1] + 1 });
      }
    }
  });

  return matches;
}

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

  readonly editorId = `rte-editor-${++nextEditorInstanceId}`;
  readonly validationMessageId = `${this.editorId}-validation`;
  readonly value = model<EditorValue>('');
  readonly config = input<RichTextEditorConfig>({});
  readonly saveRequested = output<EditorSavePayload>();
  readonly cancelRequested = output<void>();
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
  readonly saveStatus = signal<'saved' | 'pending' | 'saving' | 'unsaved' | 'error'>('saved');
  readonly saveError = signal('');
  readonly clipboardError = signal('');
  readonly searchOpen = signal(false);
  readonly searchQuery = signal('');
  readonly replaceText = signal('');
  readonly searchMatchCase = signal(false);
  readonly searchWholeWord = signal(false);
  readonly searchMatchCount = signal(0);
  readonly activeSearchMatch = signal(-1);
  readonly wordCount = signal(0);
  readonly characterCount = signal(0);
  readonly fullscreen = signal(false);
  readonly validationMessage = signal('');
  readonly validationTouched = signal(false);
  readonly contextMenuOpen = signal(false);
  readonly contextMenuPosition = signal({ left: 0, top: 0 });
  readonly contextSelectionAvailable = signal(false);
  readonly searchPosition = computed(() =>
    this.searchMatchCount() === 0 || this.activeSearchMatch() < 0
      ? 0
      : this.activeSearchMatch() + 1,
  );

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
  private pendingDialogTrigger: HTMLElement | null = null;
  private dialogReturnFocus: HTMLElement | null = null;
  private dialogKeydownElement: HTMLElement | null = null;
  private readonly dialogKeydownHandler = (event: KeyboardEvent) => this.trapDialogFocus(event);
  private lastEditorValue: EditorValue | null = null;
  private lastSavedDocument: ReturnType<typeof documentNodeToJson> | null = null;
  private contentRevision = 0;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private saveQueue: Promise<void> = Promise.resolve();
  private readonly syncExternalValue = effect(() => {
    const value = this.value();
    const view = this.editorView;
    if (!view || value === this.lastEditorValue) return;

    this.lastEditorValue = value;
    const format = this.resolvedConfig().outputFormat ?? 'html';
    const document = valueToDocumentNode(value, format);
    if (document.eq(view.state.doc)) return;

    const transaction = view.state.tr
      .replaceWith(0, view.state.doc.content.size, document.content)
      .setMeta('addToHistory', false);
    if (this.toolbarSelection) {
      this.toolbarSelection = this.toolbarSelection.map(transaction.mapping);
    }
    const nextState = view.state.apply(transaction);
    if (this.searchOpen()) this.syncSearchState(nextState);
    view.updateState(nextState);
    this.updateToolbarState(nextState);
    this.syncDocumentMetrics(nextState);
    this.lastSavedDocument = documentNodeToJson(document);
    this.contentRevision++;
    this.clearAutosaveTimer();
    this.saveError.set('');
    this.saveStatus.set('saved');
  });
  private readonly syncRuntimeConfig = effect(() => {
    const config = this.resolvedConfig();
    const view = this.editorView;
    if (!view) return;
    this.applyEditorMode(view);
    if (!config.features['fullscreen']) this.fullscreen.set(false);
    this.syncDocumentMetrics(view.state);
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearAutosaveTimer();
      this.dialogKeydownElement?.removeEventListener('keydown', this.dialogKeydownHandler);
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
    plugins.push(
      new Plugin({
        props: {
          transformPastedHTML: (html) => sanitizeHtml(html),
          handlePaste: (view, event, _slice, forcedPlain) => {
            if (this.resolvedConfig().readOnly || this.resolvedConfig().disabled) {
              event?.preventDefault();
              return true;
            }
            if (forcedPlain || !event) return false;
            return this.handleClipboardImagePaste(view, event);
          },
        },
      }),
    );
    if (config.features['search']) plugins.push(this.searchPlugin());

    this.editorView = new EditorView(this.editorHost.nativeElement, {
      state: EditorState.create({
        schema: editorSchema,
        doc: valueToDocumentNode(this.value(), config.outputFormat ?? 'html'),
        plugins,
      }),
      attributes: {
        class: 'rte-prosemirror',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': config.ariaLabel,
        'aria-placeholder': config.placeholder || config.labels.placeholderDefault,
        'aria-required': String(config.required),
        'aria-readonly': String(config.readOnly),
        'aria-disabled': String(config.disabled),
        'data-placeholder': config.placeholder || config.labels.placeholderDefault,
      },
      editable: () => !this.resolvedConfig().readOnly && !this.resolvedConfig().disabled,
      handleKeyDown: (_view, event) => this.handleEditorKeyDown(event),
      handleDOMEvents: {
        cut: (_view, event) => {
          if (!this.resolvedConfig().readOnly && !this.resolvedConfig().disabled) return false;
          event.preventDefault();
          return true;
        },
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
        if (transaction.docChanged && this.searchOpen()) this.syncSearchState(nextState);
        view.updateState(nextState);
        this.updateToolbarState(nextState);
        if (transaction.docChanged) {
          const output = documentToFormat(
            nextState.doc,
            this.resolvedConfig().outputFormat ?? config.outputFormat ?? 'html',
          );
          this.lastEditorValue = output;
          this.value.set(output);
          this.contentRevision++;
          this.syncDocumentMetrics(nextState);
          this.saveError.set('');
          if (this.resolvedConfig().persistence?.autosave) this.scheduleAutosave();
          else this.saveStatus.set('unsaved');
        }
      },
    });
    this.lastEditorValue = this.value();
    this.lastSavedDocument = documentNodeToJson(this.editorView.state.doc);
    this.updateToolbarState(this.editorView.state);
    this.syncDocumentMetrics(this.editorView.state);
    this.applyEditorMode(this.editorView);
    this.addToolbarTooltips();
    if (config.autofocus) this.editorView.focus();
  }

  toggleFullscreen(): void {
    if (!this.resolvedConfig().features['fullscreen']) return;
    this.fullscreen.update((active) => !active);
    if (this.fullscreen()) this.editorView?.focus();
  }

  ensureToolbarTooltip(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const control = target.closest<HTMLElement>('.rte-toolbar [aria-label]');
    if (control && !control.hasAttribute('title')) {
      control.setAttribute('title', control.getAttribute('aria-label') ?? '');
    }
  }

  openContextMenu(event: MouseEvent): void {
    const view = this.editorView;
    if (!view || this.resolvedConfig().disabled) return;
    event.preventDefault();
    const menuWidth = 210;
    const menuHeight = 210;
    this.contextMenuPosition.set({
      left: Math.max(4, Math.min(event.clientX, window.innerWidth - menuWidth - 4)),
      top: Math.max(4, Math.min(event.clientY, window.innerHeight - menuHeight - 4)),
    });
    this.contextSelectionAvailable.set(!view.state.selection.empty);
    this.contextMenuOpen.set(true);
    queueMicrotask(() => {
      if (!this.contextMenuOpen()) return;
      this.editorHost.nativeElement
        .closest('.rte-editor')
        ?.querySelector<HTMLElement>('.rte-context-menu [role="menuitem"]:not(:disabled)')
        ?.focus();
    });
  }

  onContextMenuKeydown(event: KeyboardEvent): void {
    const root = this.editorHost.nativeElement.closest('.rte-editor');
    const items = Array.from(
      root?.querySelectorAll<HTMLButtonElement>(
        '.rte-context-menu [role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    } else if (event.key === 'ArrowUp') {
      nextIndex =
        currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
    } else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = items.length - 1;
    else if (event.key === 'Escape') {
      event.preventDefault();
      this.contextMenuOpen.set(false);
      this.editorView?.focus();
      return;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      items[nextIndex]?.focus();
    }
  }

  async runContextMenuAction(
    action: 'cut' | 'copy' | 'paste' | 'pastePlain' | 'selectAll',
  ): Promise<void> {
    const view = this.editorView;
    if (!view) return;
    this.contextMenuOpen.set(false);

    if (action === 'selectAll') {
      selectAll(view.state, view.dispatch);
      view.focus();
      return;
    }
    if (action === 'copy' || action === 'cut') {
      await this.copySelection(action === 'cut');
      return;
    }
    await this.pasteFromContextMenu(action === 'pastePlain');
  }

  onEditorFocusOut(): void {
    this.captureToolbarSelection();
    this.validationTouched.set(true);
    if (this.editorView) this.syncDocumentMetrics(this.editorView.state);
  }

  toggleSearch(): void {
    const open = !this.searchOpen();
    this.searchOpen.set(open);
    if (open) this.refreshSearch();
    else this.closeSearch();
  }

  closeSearch(): void {
    this.searchOpen.set(false);
    this.searchMatchCount.set(0);
    this.activeSearchMatch.set(-1);
    this.refreshSearchDecorations();
  }

  onSearchQueryInput(event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    this.searchQuery.set(event.currentTarget.value);
    this.activeSearchMatch.set(-1);
    this.refreshSearch();
  }

  onReplaceTextInput(event: Event): void {
    if (event.currentTarget instanceof HTMLInputElement) {
      this.replaceText.set(event.currentTarget.value);
    }
  }

  onSearchOptionChange(option: 'matchCase' | 'wholeWord', event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    if (option === 'matchCase') this.searchMatchCase.set(event.currentTarget.checked);
    else this.searchWholeWord.set(event.currentTarget.checked);
    this.activeSearchMatch.set(-1);
    this.refreshSearch();
  }

  navigateSearch(direction: -1 | 1): void {
    const view = this.editorView;
    if (!view) return;
    const matches = this.getSearchMatches(view.state);
    this.searchMatchCount.set(matches.length);
    if (matches.length === 0) {
      this.activeSearchMatch.set(-1);
      this.refreshSearchDecorations();
      return;
    }

    const current = this.activeSearchMatch();
    const index =
      current < 0
        ? direction > 0
          ? 0
          : matches.length - 1
        : (current + direction + matches.length) % matches.length;
    this.activeSearchMatch.set(index);
    const match = matches[index];
    view.dispatch(
      view.state.tr
        .setSelection(TextSelection.create(view.state.doc, match.from, match.to))
        .scrollIntoView(),
    );
    view.focus();
  }

  replaceSearchMatch(): void {
    const view = this.editorView;
    if (!view) return;
    const matches = this.getSearchMatches(view.state);
    if (!matches.length) return;
    const index = Math.max(0, Math.min(this.activeSearchMatch(), matches.length - 1));
    const match = matches[index];
    let transaction = view.state.tr.insertText(this.replaceText(), match.from, match.to);
    const cursor = Math.min(match.from + this.replaceText().length, transaction.doc.content.size);
    transaction = transaction.setSelection(Selection.near(transaction.doc.resolve(cursor)));
    view.dispatch(transaction.scrollIntoView());
    this.refreshSearch();
    view.focus();
  }

  replaceAllSearchMatches(): void {
    const view = this.editorView;
    if (!view) return;
    const matches = this.getSearchMatches(view.state);
    if (!matches.length) return;

    let transaction = view.state.tr;
    for (const match of [...matches].reverse()) {
      transaction = transaction.insertText(this.replaceText(), match.from, match.to);
    }
    this.activeSearchMatch.set(-1);
    view.dispatch(transaction.scrollIntoView());
    this.refreshSearch();
    view.focus();
  }

  private getSearchMatches(state: EditorState): SearchRange[] {
    return findSearchRanges(
      state.doc,
      this.searchQuery(),
      this.searchMatchCase(),
      this.searchWholeWord(),
    );
  }

  private refreshSearch(): void {
    const view = this.editorView;
    if (!view) return;
    this.syncSearchState(view.state);
    this.refreshSearchDecorations();
  }

  private refreshSearchDecorations(): void {
    const view = this.editorView;
    if (view) view.dispatch(view.state.tr.setMeta('rteSearchRefresh', true));
  }

  private syncSearchState(state: EditorState): void {
    const count = this.searchOpen() ? this.getSearchMatches(state).length : 0;
    this.searchMatchCount.set(count);
    if (count === 0) this.activeSearchMatch.set(-1);
    else if (this.activeSearchMatch() >= count) this.activeSearchMatch.set(count - 1);
  }

  private searchPlugin(): Plugin {
    return new Plugin({
      props: {
        decorations: (state) => {
          if (!this.searchOpen() || !this.searchQuery()) return null;
          const matches = this.getSearchMatches(state);
          if (!matches.length) return null;
          const active = this.activeSearchMatch();
          return DecorationSet.create(
            state.doc,
            matches.map((match, index) =>
              Decoration.inline(match.from, match.to, {
                class:
                  index === active
                    ? 'rte-search-match rte-search-match--active'
                    : 'rte-search-match',
              }),
            ),
          );
        },
      },
    });
  }

  private handleClipboardImagePaste(view: EditorView, event: ClipboardEvent): boolean {
    if (this.resolvedConfig().readOnly || this.resolvedConfig().disabled) {
      event.preventDefault();
      return true;
    }
    const clipboard = event.clipboardData;
    if (!clipboard) return false;
    const safeHtml = sanitizeHtml(clipboard.getData('text/html'));
    if (safeHtml.includes('<img')) return false;

    const files = Array.from(clipboard.items ?? [])
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null);
    if (!files.length) return false;

    event.preventDefault();
    this.uploadClipboardImages(view, files);
    return true;
  }

  private uploadClipboardImages(view: EditorView, files: readonly File[]): void {
    this.clipboardError.set('');
    const bookmark = view.state.selection.getBookmark();
    const config = this.resolvedConfig();

    void Promise.all(
      files.map(async (file) => {
        const validation = await validateImageFile(file, {
          maxBytes: config.maxImageSizeBytes,
          allowedTypes: config.allowedImageTypes,
        });
        if (!validation.valid) {
          const maxMb = Math.max(1, Math.round(config.maxImageSizeBytes / 1024 / 1024));
          const message =
            validation.error === 'type'
              ? config.labels.imageTypeError
              : validation.error === 'size'
                ? config.labels.imageSizeError.replace('{maxMb}', String(maxMb))
                : config.labels.imageUnreadableError;
          throw new Error(message);
        }

        const result = config.imageUpload
          ? await config.imageUpload(file)
          : await fileToDataUrl(file);
        const upload: ImageUploadResult = typeof result === 'string' ? { url: result } : result;
        const src = normalizeImageSrc(upload.url);
        if (!src) throw new Error(config.labels.imageUrlError);
        return editorSchema.nodes['image'].create({
          src,
          alt: upload.alt ?? '',
          title: upload.title ?? null,
          width: sanitizeImageWidth(upload.width),
          align: sanitizeImageAlignment(upload.align) ?? 'left',
        });
      }),
    )
      .then((images) => {
        if (this.editorView !== view) return;
        const selection = bookmark.resolve(view.state.doc);
        view.dispatch(
          view.state.tr
            .setSelection(selection)
            .replaceSelection(new Slice(Fragment.fromArray(images), 0, 0))
            .scrollIntoView(),
        );
        this.clipboardError.set('');
      })
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : '';
        this.clipboardError.set(`${config.labels.imageUploadFailed}${reason ? ` ${reason}` : ''}`);
      });
  }

  private async copySelection(cut: boolean): Promise<void> {
    const view = this.editorView;
    if (!view || view.state.selection.empty) return;
    const config = this.resolvedConfig();
    if (cut && (config.readOnly || config.disabled)) return;
    const selection = view.state.selection;
    const bookmark = selection.getBookmark();

    try {
      const clipboard = navigator.clipboard;
      if (!clipboard) throw new Error(config.labels.clipboardUnavailable);
      const serialized = view.serializeForClipboard(selection.content());
      if (clipboard.write && typeof ClipboardItem !== 'undefined') {
        await clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([serialized.dom.innerHTML], { type: 'text/html' }),
            'text/plain': new Blob([serialized.text], { type: 'text/plain' }),
          }),
        ]);
      } else if (clipboard.writeText) {
        await clipboard.writeText(serialized.text);
      } else {
        throw new Error(config.labels.clipboardUnavailable);
      }

      if (cut && this.editorView === view) {
        const currentSelection = bookmark.resolve(view.state.doc);
        view.dispatch(
          view.state.tr.setSelection(currentSelection).deleteSelection().scrollIntoView(),
        );
      }
      this.clipboardError.set('');
    } catch (error) {
      this.showClipboardError(error);
    }
  }

  private async pasteFromContextMenu(plainText: boolean): Promise<void> {
    const view = this.editorView;
    const config = this.resolvedConfig();
    if (!view || config.readOnly || config.disabled) return;

    try {
      const clipboard = navigator.clipboard;
      if (!clipboard) throw new Error(config.labels.clipboardUnavailable);
      if (plainText || !clipboard.read) {
        if (!clipboard.readText) throw new Error(config.labels.clipboardUnavailable);
        const text = await clipboard.readText();
        if (this.editorView === view && text) view.pasteText(text);
      } else {
        const items = await clipboard.read();
        let pasted = false;
        const imageFiles: File[] = [];
        for (const item of items) {
          const htmlType = item.types.find((type) => type.toLowerCase() === 'text/html');
          const textType = item.types.find((type) => type.toLowerCase() === 'text/plain');
          if (htmlType) {
            const html = await (await item.getType(htmlType)).text();
            if (this.editorView === view && html) view.pasteHTML(html);
            pasted = true;
            break;
          }
          const imageType = item.types.find((type) => type.toLowerCase().startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            imageFiles.push(
              new File([blob], `clipboard-image.${imageType.split('/')[1]}`, {
                type: imageType,
              }),
            );
            continue;
          }
          if (textType) {
            const text = await (await item.getType(textType)).text();
            if (this.editorView === view && text) view.pasteText(text);
            pasted = true;
            break;
          }
        }
        if (!pasted && imageFiles.length && this.editorView === view) {
          this.uploadClipboardImages(view, imageFiles);
          return;
        }
        if (!pasted && !imageFiles.length && clipboard.readText) {
          const text = await clipboard.readText();
          if (this.editorView === view && text) view.pasteText(text);
        }
      }
      this.clipboardError.set('');
    } catch (error) {
      this.showClipboardError(error);
    }
  }

  private showClipboardError(error: unknown): void {
    const reason = error instanceof Error ? error.message : '';
    const unavailable = this.resolvedConfig().labels.clipboardUnavailable;
    this.clipboardError.set(reason ? `${unavailable} ${reason}` : unavailable);
  }

  private applyEditorMode(view: EditorView): void {
    const config = this.resolvedConfig();
    view.setProps({ editable: () => !config.readOnly && !config.disabled });
    view.dom.setAttribute(
      'aria-placeholder',
      config.placeholder || config.labels.placeholderDefault,
    );
    view.dom.setAttribute('aria-required', String(config.required));
    view.dom.setAttribute('aria-readonly', String(config.readOnly));
    view.dom.setAttribute('aria-disabled', String(config.disabled));
    if (config.disabled) view.dom.setAttribute('tabindex', '-1');
    else view.dom.removeAttribute('tabindex');
  }

  private handleEditorKeyDown(event: KeyboardEvent): boolean {
    const config = this.resolvedConfig();
    if (!config.readOnly && !config.disabled) return false;
    if (event.key === 'Tab' || event.key === 'Escape') return false;

    const key = event.key.toLowerCase();
    const modified = event.ctrlKey || event.metaKey;
    const permittedShortcut = !config.disabled && modified && (key === 'a' || key === 'c');
    if (permittedShortcut) return false;

    const editingShortcut = modified && ['b', 'i', 'u', 'x', 'v', 'z', 'y'].includes(key);
    const textEditingKey =
      !modified &&
      (event.key.length === 1 ||
        event.key === 'Backspace' ||
        event.key === 'Delete' ||
        event.key === 'Enter');
    if (config.disabled || editingShortcut || textEditingKey) {
      event.preventDefault();
      return true;
    }
    return false;
  }

  private syncDocumentMetrics(state: EditorState): void {
    const counts = getDocumentCounts(state.doc);
    this.wordCount.set(counts.words);
    this.characterCount.set(counts.characters);

    const config = this.resolvedConfig();
    let message = '';
    if (this.validationTouched()) {
      if (config.required && !counts.text.trim()) {
        message = config.labels.validationRequired;
      } else if (
        config.minLength !== undefined &&
        Number.isFinite(config.minLength) &&
        config.minLength >= 0 &&
        counts.characters < config.minLength
      ) {
        message = config.labels.validationMinlength.replace(
          '{requiredLength}',
          String(config.minLength),
        );
      } else if (
        config.maxLength !== undefined &&
        Number.isFinite(config.maxLength) &&
        config.maxLength >= 0 &&
        counts.characters > config.maxLength
      ) {
        message = config.labels.validationMaxlength.replace(
          '{requiredLength}',
          String(config.maxLength),
        );
      }
    }
    this.validationMessage.set(message);
    const view = this.editorView;
    if (view) {
      view.dom.setAttribute('aria-invalid', String(Boolean(message)));
      if (message) view.dom.setAttribute('aria-describedby', this.validationMessageId);
      else view.dom.removeAttribute('aria-describedby');
    }
  }

  private addToolbarTooltips(): void {
    const root = this.editorHost.nativeElement.closest('.rte-editor');
    root?.querySelectorAll<HTMLElement>('.rte-toolbar [aria-label]').forEach((control) => {
      if (!control.hasAttribute('title')) {
        control.title = control.getAttribute('aria-label') ?? '';
      }
    });
  }

  preserveSelection(event: MouseEvent): void {
    event.preventDefault();
    this.captureToolbarSelection();
    const labels = this.resolvedConfig().labels;
    const triggerLabel =
      event.currentTarget instanceof HTMLElement
        ? event.currentTarget.getAttribute('aria-label')
        : null;
    if (
      event.currentTarget instanceof HTMLElement &&
      [
        labels.insertLink,
        labels.editLink,
        labels.insertImage,
        labels.imageSettings,
        labels.insertTable,
      ].includes(triggerLabel ?? '')
    ) {
      this.pendingDialogTrigger = event.currentTarget;
    } else {
      this.pendingDialogTrigger = null;
    }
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
    if (!(target instanceof Element) || !target.closest('.rte-context-menu')) {
      this.contextMenuOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  closeColorPaletteOnEscape(): void {
    this.openColorPalette.set(null);
    this.insertPicker.set(null);
    if (this.activeDialog()) this.closeInsertDialog();
    if (this.searchOpen()) this.closeSearch();
    this.contextMenuOpen.set(false);
    this.fullscreen.set(false);
  }

  private showInsertDialog(dialog: Exclude<InsertDialog, null>): void {
    const root = this.editorHost.nativeElement.closest('.rte-editor');
    const activeElement = document.activeElement;
    this.dialogReturnFocus = this.pendingDialogTrigger?.isConnected
      ? this.pendingDialogTrigger
      : activeElement instanceof HTMLElement && root?.contains(activeElement)
        ? activeElement
        : (this.editorView?.dom ?? null);
    this.pendingDialogTrigger = null;
    this.activeDialog.set(dialog);
    queueMicrotask(() => {
      if (this.activeDialog() !== dialog) return;
      this.dialogKeydownElement?.removeEventListener('keydown', this.dialogKeydownHandler);
      this.dialogKeydownElement = root?.querySelector<HTMLElement>('.rte-dialog') ?? null;
      this.dialogKeydownElement?.addEventListener('keydown', this.dialogKeydownHandler);
      root
        ?.querySelector<HTMLElement>(
          '.rte-dialog input:not([type="file"]), .rte-dialog select, .rte-dialog button:not(:disabled)',
        )
        ?.focus();
    });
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
    this.showInsertDialog('link');
  }

  closeInsertDialog(): void {
    this.activeDialog.set(null);
    this.dialogKeydownElement?.removeEventListener('keydown', this.dialogKeydownHandler);
    this.dialogKeydownElement = null;
    this.linkError.set('');
    this.imageError.set('');
    this.tableError.set('');
    const returnFocus = this.dialogReturnFocus;
    this.dialogReturnFocus = null;
    queueMicrotask(() => {
      if (returnFocus?.isConnected) returnFocus.focus();
      else this.editorView?.focus();
    });
  }

  trapDialogFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = this.editorHost.nativeElement
      .closest('.rte-editor')
      ?.querySelector<HTMLElement>('.rte-dialog');
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button, input:not([type="hidden"]), select, textarea, [href], [tabindex]',
      ),
    ).filter(
      (element) =>
        !element.hasAttribute('disabled') &&
        element.tabIndex >= 0 &&
        element.getAttribute('aria-hidden') !== 'true',
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }

    const activeElement =
      event.target instanceof HTMLElement ? event.target : (document.activeElement as HTMLElement);
    const activeIndex = focusable.indexOf(activeElement);
    if (event.shiftKey && (activeIndex <= 0 || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (activeIndex === focusable.length - 1 || !dialog.contains(document.activeElement))
    ) {
      event.preventDefault();
      first.focus();
    }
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
    this.showInsertDialog('image');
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
    this.showInsertDialog('table');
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

  writeValue(value: EditorValue): void {
    this.value.set(value);
  }

  async saveContent(): Promise<void> {
    const view = this.editorView;
    if (!view) return;
    this.clearAutosaveTimer();

    const doc = view.state.doc;
    const counts = getDocumentCounts(doc);
    const payload: EditorSavePayload = {
      json: documentNodeToJson(doc),
      html: documentNodeToHtml(doc),
      text: documentNodeToText(doc),
      wordCount: counts.words,
      characterCount: counts.characters,
      savedAt: new Date().toISOString(),
    };
    const revision = this.contentRevision;
    const persistence = this.resolvedConfig().persistence;
    this.saveRequested.emit(payload);
    this.saveError.set('');

    if (!persistence) {
      this.lastSavedDocument = payload.json;
      if (revision === this.contentRevision) this.saveStatus.set('saved');
      return;
    }

    this.saveStatus.set('saving');
    const operation = this.saveQueue
      .then(() => persistence.save(payload))
      .then(() => {
        this.lastSavedDocument = payload.json;
        if (revision === this.contentRevision) this.saveStatus.set('saved');
      });
    this.saveQueue = operation.catch(() => undefined);

    try {
      await operation;
    } catch (error) {
      const reason = error instanceof Error ? ` ${error.message}` : '';
      this.saveError.set(`${this.resolvedConfig().labels.saveError}.${reason}`);
      this.saveStatus.set('error');
    }
  }

  cancelContent(): void {
    this.cancelRequested.emit();
    const view = this.editorView;
    const savedDocument = this.lastSavedDocument;
    if (!view || !savedDocument) return;

    const document = valueToDocumentNode(savedDocument, 'json');
    if (!document.eq(view.state.doc)) {
      const transaction = view.state.tr
        .replaceWith(0, view.state.doc.content.size, document.content)
        .setMeta('addToHistory', false);
      transaction.setSelection(Selection.atStart(transaction.doc));
      view.dispatch(transaction);
    }
    const outputValue = documentToFormat(document, this.resolvedConfig().outputFormat ?? 'html');
    this.lastEditorValue = outputValue;
    this.value.set(outputValue);
    this.contentRevision++;
    this.clearAutosaveTimer();
    this.saveError.set('');
    this.saveStatus.set('saved');
  }

  private scheduleAutosave(): void {
    this.clearAutosaveTimer();
    const delay = Math.max(0, this.resolvedConfig().persistence?.delayMs ?? 1500);
    this.saveStatus.set('pending');
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      void this.saveContent();
    }, delay);
  }

  private clearAutosaveTimer(): void {
    if (this.autosaveTimer === null) return;
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = null;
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
