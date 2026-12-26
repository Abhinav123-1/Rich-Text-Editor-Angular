import { Component, computed, signal } from '@angular/core';
import {
  RichTextEditor,
  type EditorOutputFormat,
  type EditorPreset,
  type EditorSavePayload,
  type EditorTheme,
  type EditorValue,
  type RichTextEditorConfig,
} from 'rich-text-editor';

type OutputTab = 'html' | 'json' | 'text';

const SAMPLE_CONTENT = `
<h1>Product launch brief</h1>
<p>This demo shows the <strong>Rich Text Editor</strong> built with Angular and ProseMirror. Select text and use the toolbar or keyboard shortcuts to format it.</p>
<blockquote><p>Try the search tool, insert a table, or drop in an image from a URL or file.</p></blockquote>
<h2>Launch checklist</h2>
<ul>
  <li>Review the <a href="https://angular.dev">Angular</a> and ProseMirror integration</li>
  <li>Test <em>italic</em>, <u>underline</u>, <s>strikethrough</s>, H<sub>2</sub>O and x<sup>2</sup></li>
  <li>Explore tables, links, images, emoji, and special characters</li>
</ul>
<table>
  <tbody>
    <tr><th><p>Area</p></th><th><p>Owner</p></th><th><p>Status</p></th></tr>
    <tr><td><p>Editor</p></td><td><p>Design</p></td><td><p>Ready</p></td></tr>
    <tr><td><p>Demo</p></td><td><p>Engineering</p></td><td><p>In progress</p></td></tr>
  </tbody>
</table>
<p>Use <strong>Ctrl/⌘+B</strong> for bold, <strong>Ctrl/⌘+Z</strong> to undo, and <strong>Ctrl/⌘+Shift+V</strong> to paste as plain text.</p>
`.trim();

@Component({
  selector: 'app-root',
  imports: [RichTextEditor],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly initialContent = SAMPLE_CONTENT;
  protected readonly content = signal<EditorValue>(SAMPLE_CONTENT);

  protected readonly preset = signal<EditorPreset>('full');
  protected readonly theme = signal<EditorTheme>('light');
  protected readonly outputFormat = signal<EditorOutputFormat>('html');
  protected readonly readOnly = signal(false);
  protected readonly disabled = signal(false);
  protected readonly showCounts = signal(true);
  protected readonly useValidation = signal(false);
  protected readonly autosave = signal(true);
  protected readonly actionsEnabled = signal(true);

  protected readonly activeTab = signal<OutputTab>('html');
  protected readonly latestSavePayload = signal<EditorSavePayload | null>(null);
  protected readonly saveCount = signal(0);
  protected readonly copied = signal(false);

  protected readonly editorConfig = computed<RichTextEditorConfig>(() => ({
    preset: this.preset(),
    theme: this.theme(),
    outputFormat: this.outputFormat(),
    placeholder: 'Start writing…',
    actions: { save: this.actionsEnabled(), cancel: this.actionsEnabled() },
    persistence: {
      autosave: this.autosave(),
      delayMs: 1200,
      save: () => undefined,
    },
    required: this.useValidation(),
    maxLength: this.useValidation() ? 1500 : undefined,
    readOnly: this.readOnly(),
    disabled: this.disabled(),
    showCounts: this.showCounts(),
  }));

  protected readonly presets: readonly { value: EditorPreset; label: string }[] = [
    { value: 'full', label: 'Full' },
    { value: 'basic', label: 'Basic' },
    { value: 'plain', label: 'Plain' },
  ];

  protected readonly themes: readonly { value: EditorTheme; label: string }[] = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  protected readonly formats: readonly { value: EditorOutputFormat; label: string }[] = [
    { value: 'html', label: 'HTML' },
    { value: 'json', label: 'JSON' },
    { value: 'text', label: 'Text' },
  ];

  protected readonly outputTabs: readonly { value: OutputTab; label: string }[] = [
    { value: 'html', label: 'HTML' },
    { value: 'json', label: 'JSON' },
    { value: 'text', label: 'Plain text' },
  ];

  protected readonly featureCards: readonly { icon: string; title: string; body: string }[] = [
    {
      icon: '✍️',
      title: 'Rich formatting',
      body: 'Headings, marks, fonts, colors, alignment, lists, indentation, spacing, and horizontal rules.',
    },
    {
      icon: '🔗',
      title: 'Links, images & media',
      body: 'Validated links, URL or file image insertion, upload adapters, alt text, alignment, and resizing.',
    },
    {
      icon: '▦',
      title: 'Nested tables',
      body: 'Insert tables, edit headers, merge or split cells, align tables, and drag to resize rows and columns.',
    },
    {
      icon: '🔎',
      title: 'Find & replace',
      body: 'Search with match-case and whole-word filters, jump between matches, and replace one or all.',
    },
    {
      icon: '🛡️',
      title: 'Safe by default',
      body: 'Sanitized HTML, safe link schemes, validated image uploads, and plain-text paste support.',
    },
    {
      icon: '♿',
      title: 'Accessible & responsive',
      body: 'Keyboard navigation, focus management, ARIA labels, dark theme, and fullscreen mode.',
    },
  ];

  protected onSaveRequested(payload: EditorSavePayload): void {
    this.latestSavePayload.set(payload);
    this.saveCount.update((count) => count + 1);
  }

  protected resetContent(): void {
    this.content.set(this.initialContent);
    this.latestSavePayload.set(null);
    this.saveCount.set(0);
  }

  protected setPreset(value: EditorPreset): void {
    this.preset.set(value);
  }

  protected setTheme(value: EditorTheme): void {
    this.theme.set(value);
  }

  protected setOutputFormat(value: EditorOutputFormat): void {
    this.outputFormat.set(value);
  }

  protected setActiveTab(value: OutputTab): void {
    this.activeTab.set(value);
  }

  protected toggleReadOnly(event: Event): void {
    this.readOnly.set((event.target as HTMLInputElement).checked);
  }

  protected toggleDisabled(event: Event): void {
    this.disabled.set((event.target as HTMLInputElement).checked);
  }

  protected toggleShowCounts(event: Event): void {
    this.showCounts.set((event.target as HTMLInputElement).checked);
  }

  protected toggleValidation(event: Event): void {
    this.useValidation.set((event.target as HTMLInputElement).checked);
  }

  protected toggleAutosave(event: Event): void {
    this.autosave.set((event.target as HTMLInputElement).checked);
  }

  protected toggleActions(event: Event): void {
    this.actionsEnabled.set((event.target as HTMLInputElement).checked);
  }

  protected readonly outputText = computed(() => {
    const saved = this.latestSavePayload();
    if (!saved) return '';
    switch (this.activeTab()) {
      case 'json':
        return JSON.stringify(saved.json, null, 2);
      case 'text':
        return saved.text;
      default:
        return saved.html;
    }
  });

  protected readonly liveValue = computed(() => {
    const value = this.content();
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  });

  protected formatTime(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString();
  }

  protected async copyOutput(): Promise<void> {
    const text = this.outputText();
    if (!text || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1600);
    } catch {
      this.copied.set(false);
    }
  }
}
