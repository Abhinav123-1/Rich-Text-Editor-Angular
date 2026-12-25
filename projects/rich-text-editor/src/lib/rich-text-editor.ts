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
import { baseKeymap, toggleMark } from 'prosemirror-commands';
import { history, redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { EditorState, Plugin, type Command } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import { RICH_TEXT_EDITOR_CONFIG, resolveEditorConfig } from './config';
import { editorSchema } from './schema';
import { documentNodeToHtml, valueToDocumentNode } from './serialization';
import type { RichTextEditorConfig } from './models';

type ToolbarMark = 'bold' | 'italic' | 'underline' | 'strike';

const MARK_NAMES: Record<ToolbarMark, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'underline',
  strike: 'strike',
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
  template: `
    <section class="rte-editor" [class.rte-editor--dark]="resolvedConfig().theme === 'dark'">
      @if (resolvedConfig().toolbar) {
        <div
          class="rte-toolbar"
          role="toolbar"
          [attr.aria-label]="resolvedConfig().labels.toolbarLabel"
        >
          @if (resolvedConfig().features['history']) {
            <button
              type="button"
              class="rte-toolbar__button"
              [attr.aria-label]="resolvedConfig().labels.undo"
              [title]="resolvedConfig().labels.undo + ' (Ctrl/⌘+Z)'"
              [disabled]="!canUndo()"
              (mousedown)="preserveSelection($event)"
              (click)="runHistory(undoCommand)"
            >
              <span aria-hidden="true">↶</span>
            </button>
            <button
              type="button"
              class="rte-toolbar__button"
              [attr.aria-label]="resolvedConfig().labels.redo"
              [title]="resolvedConfig().labels.redo + ' (Ctrl/⌘+Shift+Z)'"
              [disabled]="!canRedo()"
              (mousedown)="preserveSelection($event)"
              (click)="runHistory(redoCommand)"
            >
              <span aria-hidden="true">↷</span>
            </button>
          }
          <span class="rte-toolbar__separator" aria-hidden="true"></span>
          @if (resolvedConfig().features['bold']) {
            <button
              type="button"
              class="rte-toolbar__button rte-toolbar__button--bold"
              [class.rte-toolbar__button--active]="activeMarks().bold"
              [attr.aria-label]="resolvedConfig().labels.bold"
              [attr.aria-pressed]="activeMarks().bold"
              [title]="resolvedConfig().labels.bold + ' (Ctrl/⌘+B)'"
              (mousedown)="preserveSelection($event)"
              (click)="toggleToolbarMark('bold')"
            >
              B
            </button>
          }
          @if (resolvedConfig().features['italic']) {
            <button
              type="button"
              class="rte-toolbar__button rte-toolbar__button--italic"
              [class.rte-toolbar__button--active]="activeMarks().italic"
              [attr.aria-label]="resolvedConfig().labels.italic"
              [attr.aria-pressed]="activeMarks().italic"
              [title]="resolvedConfig().labels.italic + ' (Ctrl/⌘+I)'"
              (mousedown)="preserveSelection($event)"
              (click)="toggleToolbarMark('italic')"
            >
              I
            </button>
          }
          @if (resolvedConfig().features['underline']) {
            <button
              type="button"
              class="rte-toolbar__button rte-toolbar__button--underline"
              [class.rte-toolbar__button--active]="activeMarks().underline"
              [attr.aria-label]="resolvedConfig().labels.underline"
              [attr.aria-pressed]="activeMarks().underline"
              [title]="resolvedConfig().labels.underline + ' (Ctrl/⌘+U)'"
              (mousedown)="preserveSelection($event)"
              (click)="toggleToolbarMark('underline')"
            >
              U
            </button>
          }
          @if (resolvedConfig().features['strike']) {
            <button
              type="button"
              class="rte-toolbar__button rte-toolbar__button--strike"
              [class.rte-toolbar__button--active]="activeMarks().strike"
              [attr.aria-label]="resolvedConfig().labels.strikethrough"
              [attr.aria-pressed]="activeMarks().strike"
              [title]="resolvedConfig().labels.strikethrough"
              (mousedown)="preserveSelection($event)"
              (click)="toggleToolbarMark('strike')"
            >
              S
            </button>
          }
        </div>
      }
      <div #editorHost class="rte-content"></div>
    </section>
  `,
  styles: `
    .rte-editor {
      --rte-border: #d7dce3;
      --rte-surface: #ffffff;
      --rte-toolbar-surface: #f8fafc;
      --rte-text: #182230;
      --rte-muted: #657185;
      --rte-focus: #5268e8;
      display: block;
      overflow: hidden;
      color: var(--rte-text);
      background: var(--rte-surface);
      border: 1px solid var(--rte-border);
      border-radius: 12px;
      font:
        400 1rem/1.6 system-ui,
        -apple-system,
        BlinkMacSystemFont,
        'Segoe UI',
        sans-serif;
    }

    .rte-editor--dark {
      --rte-border: #394354;
      --rte-surface: #171d28;
      --rte-toolbar-surface: #202837;
      --rte-text: #edf2fa;
      --rte-muted: #a6b0c1;
      --rte-focus: #9aa8ff;
    }

    .rte-toolbar {
      display: flex;
      align-items: center;
      gap: 4px;
      min-height: 48px;
      padding: 6px 10px;
      background: var(--rte-toolbar-surface);
      border-bottom: 1px solid var(--rte-border);
    }

    .rte-toolbar__button {
      display: inline-grid;
      place-items: center;
      width: 34px;
      height: 34px;
      padding: 0;
      color: var(--rte-text);
      background: transparent;
      border: 0;
      border-radius: 7px;
      font: inherit;
      font-size: 15px;
      cursor: pointer;
    }

    .rte-toolbar__button:hover:not(:disabled),
    .rte-toolbar__button--active {
      background: color-mix(in srgb, var(--rte-focus) 14%, transparent);
    }

    .rte-toolbar__button:focus-visible {
      outline: 2px solid var(--rte-focus);
      outline-offset: 1px;
    }

    .rte-toolbar__button:disabled {
      color: var(--rte-muted);
      cursor: not-allowed;
      opacity: 0.5;
    }

    .rte-toolbar__button--bold {
      font-weight: 750;
    }
    .rte-toolbar__button--italic {
      font-style: italic;
    }
    .rte-toolbar__button--underline {
      text-decoration: underline;
    }
    .rte-toolbar__button--strike {
      text-decoration: line-through;
    }

    .rte-toolbar__separator {
      width: 1px;
      height: 22px;
      margin: 0 5px;
      background: var(--rte-border);
    }

    .rte-content {
      min-height: 180px;
      padding: 18px 20px;
      cursor: text;
    }

    .rte-prosemirror {
      min-height: 144px;
      outline: none;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .rte-prosemirror p {
      margin: 0 0 0.75em;
    }

    .rte-prosemirror p:last-child {
      margin-bottom: 0;
    }

    .rte-prosemirror:focus-visible {
      outline: none;
    }

    .rte-prosemirror.ProseMirror-focused {
      caret-color: var(--rte-focus);
    }

    .rte-placeholder {
      color: var(--rte-muted);
      pointer-events: none;
      user-select: none;
    }

    .rte-prosemirror ::selection {
      background: color-mix(in srgb, var(--rte-focus) 24%, transparent);
    }
  `,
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
  });
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);

  readonly undoCommand = undo;
  readonly redoCommand = redo;

  private readonly destroyRef = inject(DestroyRef);
  private editorView: EditorView | null = null;
  private readonly syncExternalValue = effect(() => {
    const value = this.value();
    const view = this.editorView;
    if (!view) return;

    const document = valueToDocumentNode(value, 'html');
    if (document.eq(view.state.doc)) return;

    const transaction = view.state.tr
      .replaceWith(0, view.state.doc.content.size, document.content)
      .setMeta('addToHistory', false);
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
        view.updateState(nextState);
        this.updateToolbarState(nextState);
        if (transaction.docChanged) {
          this.value.set(documentNodeToHtml(nextState.doc));
        }
      },
    });
    this.updateToolbarState(this.editorView.state);
    if (config.autofocus) this.editorView.focus();
  }

  preserveSelection(event: MouseEvent): void {
    event.preventDefault();
  }

  toggleToolbarMark(mark: ToolbarMark): void {
    const view = this.editorView;
    if (!view) return;
    toggleMark(editorSchema.marks[MARK_NAMES[mark]])(view.state, view.dispatch, view);
    view.focus();
  }

  runHistory(command: Command): void {
    const view = this.editorView;
    if (!view) return;
    command(view.state, view.dispatch, view);
    view.focus();
  }

  private updateToolbarState(state: EditorState): void {
    const marks: Record<ToolbarMark, boolean> = {
      bold: false,
      italic: false,
      underline: false,
      strike: false,
    };

    for (const toolbarMark of Object.keys(MARK_NAMES) as ToolbarMark[]) {
      const markType = editorSchema.marks[MARK_NAMES[toolbarMark]];
      marks[toolbarMark] = state.selection.empty
        ? (state.storedMarks ?? state.selection.$from.marks()).some(
            (mark) => mark.type === markType,
          )
        : state.doc.rangeHasMark(state.selection.from, state.selection.to, markType);
    }

    this.activeMarks.set(marks);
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
