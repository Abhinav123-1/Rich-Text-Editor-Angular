import { Component, signal } from '@angular/core';
import {
  RichTextEditor,
  type EditorSavePayload,
  type EditorPersistenceAdapter,
  type RichTextEditorConfig,
} from 'rich-text-editor';

@Component({
  selector: 'app-root',
  imports: [RichTextEditor],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly content = signal(
    '<p>Welcome to your new editor. Select text and try <strong>bold</strong>, <em>italic</em>, or undo.</p><p>Press Enter to create another paragraph.</p>',
  );

  protected readonly latestSavePayload = signal<EditorSavePayload | null>(null);
  private readonly persistence: EditorPersistenceAdapter = {
    autosave: true,
    delayMs: 1200,
    save: (payload) => {
      this.latestSavePayload.set(payload);
    },
  };

  protected readonly editorConfig: RichTextEditorConfig = {
    preset: 'full',
    placeholder: 'Start writing…',
    actions: { save: true, cancel: true },
    persistence: this.persistence,
  };

  protected onSaveRequested(payload: EditorSavePayload): void {
    this.latestSavePayload.set(payload);
  }

  protected formatJson(value: unknown): string {
    return JSON.stringify(value, null, 2);
  }
}
