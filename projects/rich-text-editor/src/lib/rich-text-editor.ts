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
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import type { Attrs, Mark as ProseMirrorMark, Node as ProseMirrorNode } from 'prosemirror-model';
import { EditorState, Plugin, type Command, type SelectionBookmark } from 'prosemirror-state';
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
  sanitizeIndent,
  sanitizeLineHeight,
  sanitizeParagraphSpacing,
  type BlockAttrs,
} from './schema';
import { documentNodeToHtml, valueToDocumentNode } from './serialization';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  LINE_HEIGHTS,
  PARAGRAPH_SPACINGS,
  type EditorAlignment,
  type RichTextEditorConfig,
} from './models';

type ToolbarMark = 'bold' | 'italic' | 'underline' | 'strike' | 'superscript' | 'subscript';
type TextStyleProperty = 'fontFamily' | 'fontSize' | 'color';
type BlockFormat = 'paragraph' | `heading${1 | 2 | 3 | 4 | 5 | 6}`;
type ListKind = 'bullet' | 'ordered';
type ColorProperty = 'color' | 'highlight';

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
  readonly maxIndentLevel = MAX_INDENT_LEVEL;
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);

  readonly undoCommand = undo;
  readonly redoCommand = redo;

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
    plugins.push(
      keymap(baseKeymap),
      this.placeholderPlugin(config.placeholder || config.labels.placeholderDefault),
    );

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
  }

  @HostListener('document:keydown.escape')
  closeColorPaletteOnEscape(): void {
    this.openColorPalette.set(null);
  }

  toggleColorPalette(property: ColorProperty): void {
    this.captureToolbarSelection();
    this.openColorPalette.update((open) => (open === property ? null : property));
  }

  selectPaletteColor(property: ColorProperty, color: string): void {
    this.setColor(property, color);
    this.openColorPalette.set(null);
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
