# Rich Text Editor

An Angular rich text editor component built on ProseMirror.

## Install

```bash
npm install rich-text-editor
```

## Use

Import the standalone component and bind its HTML value:

```ts
import { Component, signal } from '@angular/core';
import { RichTextEditor, type RichTextEditorConfig } from 'rich-text-editor';

@Component({
  imports: [RichTextEditor],
  template: `<rte-rich-text-editor [(value)]="content" [config]="editorConfig" />`,
})
export class Example {
  content = signal('<p>Write something...</p>');
  editorConfig: RichTextEditorConfig = { preset: 'basic' };
}
```

The `value` model contains sanitized HTML and updates as the user edits. The initial toolbar supports undo, redo, bold, italic, underline, and strikethrough. Keyboard shortcuts include Ctrl/⌘+Z, Ctrl/⌘+Shift+Z, Ctrl/⌘+B, Ctrl/⌘+I, and Ctrl/⌘+U.

The full preset also provides superscript, subscript, font family and size, text and highlight colors, clear formatting, a Paragraph icon, a Heading dropdown (levels 1–6), and an icon control for visibly styled blockquotes. Paragraph formatting includes text alignment, ordered and unordered lists with nesting, indentation, line and paragraph spacing, and horizontal rules. The `basic` preset shows core formatting controls; use `full` (the default) or `custom` with feature flags to expose the extended controls.

Use the optional `config` input to set the `placeholder`, `ariaLabel`, `theme` (`light` or `dark`), toolbar visibility, and available features. Global defaults can be provided with `provideRichTextEditor`.

The package also exports document serialization helpers and document/configuration types. Client-side sanitization improves safety but does not replace server-side sanitization before storing or rendering user content.

## Build and test

```bash
npm run build -- rich-text-editor
npm test -- --watch=false
```
