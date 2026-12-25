import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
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
import { baseKeymap, lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands';
import { history, redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import type { Mark as ProseMirrorMark, Node as ProseMirrorNode } from 'prosemirror-model';
import { EditorState, Plugin, type Command, type SelectionBookmark } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import { RICH_TEXT_EDITOR_CONFIG, resolveEditorConfig } from './config';
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_TEXT_COLOR,
  editorSchema,
  sanitizeColor,
  sanitizeFontFamily,
  sanitizeFontSize,
} from './schema';
import { documentNodeToHtml, valueToDocumentNode } from './serialization';
import { FONT_FAMILIES, FONT_SIZES, type RichTextEditorConfig } from './models';

type ToolbarMark = 'bold' | 'italic' | 'underline' | 'strike' | 'superscript' | 'subscript';
type TextStyleProperty = 'fontFamily' | 'fontSize' | 'color';
type BlockFormat = 'paragraph' | `heading${1 | 2 | 3 | 4 | 5 | 6}`;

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
  readonly fontFamilies = FONT_FAMILIES;
  readonly fontSizes = FONT_SIZES;
  readonly defaultTextColor = DEFAULT_TEXT_COLOR;
  readonly defaultHighlightColor = DEFAULT_HIGHLIGHT_COLOR;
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
      this.runCommand(setBlockType(editorSchema.nodes['heading'], { level: Number(heading[1]) }));
    }
  }

  setParagraph(): void {
    this.restoreToolbarSelection();
    this.runCommand(setBlockType(editorSchema.nodes['paragraph']));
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

  onColorChange(property: 'color' | 'highlight', event: Event): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    const color = sanitizeColor(event.currentTarget.value);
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
          return DecorationSet.create(state.doc, [
            Decoration.widget(
              1,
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
