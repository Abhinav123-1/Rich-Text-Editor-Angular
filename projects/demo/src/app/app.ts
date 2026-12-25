import { Component, signal } from '@angular/core';
import { RichTextEditor, type RichTextEditorConfig } from 'rich-text-editor';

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

  protected readonly editorConfig: RichTextEditorConfig = {
    preset: 'basic',
    placeholder: 'Start writing…',
  };
}
