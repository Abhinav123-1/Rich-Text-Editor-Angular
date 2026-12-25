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

The full preset also supports inserting, editing, and removing links; inserting images from a URL or file, with optional upload adapter, alt text, width, and alignment; and inserting nested tables with row, column, header, merge, split, table alignment, and drag-to-resize controls. Tables fill the editor width by default, with columns sharing the available width evenly. Drag a column border to change its width or a row border to change its height. Special-character and emoji pickers insert directly at the current selection. Each insertion feature can be enabled or disabled with its `features` flag.

Provide `imageUpload` in the editor config to upload selected files to your own service. The adapter receives a `File` and may return an image URL or an object containing `url` and optional `alt`, `width`, `align`, and `title` attributes. Without an upload adapter, accepted image files are embedded as data URLs. Configure `allowedImageTypes` and `maxImageSizeBytes` to control accepted uploads.

Content is HTML by default. Set `outputFormat` to `json` to bind a versioned `RteDocument`, or to `text` for plain text. The editor accepts HTML strings or versioned documents through its `value` model and `writeValue`. Enable `actions.save` and `actions.cancel` to show footer actions; `(saveRequested)` emits HTML, JSON, text, counts, and a timestamp, and `(cancelRequested)` notifies the host when the editor restores its initial or last-saved content. Provide `persistence.save` to persist payloads directly. Set `persistence.autosave` and optionally `delayMs` to debounce automatic saves; save failures are displayed in the editor status.

Clipboard copy and paste use the browser's native shortcuts and preserve supported editor formatting. Pasted HTML, including content copied from Word or Google Docs, is sanitized and reduced to supported elements and styles. Use Ctrl/⌘+Shift+V to paste plain text. Clipboard image files are validated and inserted using the configured `imageUpload` adapter, or embedded as data URLs when no adapter is provided.

The `search` feature opens Find and Replace from the toolbar. It highlights matches, supports previous/next navigation, match-case and whole-word options, and can replace the selected match or all matches.

The toolbar reflows on narrow screens and exposes native hover tooltips. Fullscreen mode can be entered from the toolbar and exited with Escape. Right-click inside the editor for Cut, Copy, Paste, Paste as plain text, and Select all; clipboard permission failures are announced in the editor.

Use the optional `config` input to set the `placeholder`, `ariaLabel`, `theme` (`light` or `dark`), toolbar visibility, and available features. Word and character counts are shown by default and can be hidden with `showCounts: false`. Set `readOnly` to allow selection and copying without editing, or `disabled` to disable editing and toolbar interaction. Optional `required`, `minLength`, and `maxLength` constraints display accessible validation messages after the editor loses focus. Global defaults can be provided with `provideRichTextEditor`.

Dialogs move focus to their controls, keep Tab navigation inside the dialog, and return focus to the invoking toolbar control when closed. The editor exposes labeled toolbar and editing regions, visible keyboard focus, and live count/validation announcements. Theme UI colors meet WCAG AA contrast for normal text and focus indicators; authored text/highlight colors remain user-controlled, so hosts should check the contrast of saved content. Layout remains responsive when zoomed; applications should also include a standard responsive viewport meta tag.

HTML is sanitized on input, paste, and output; unsupported elements, event-handler attributes, unsafe links, and script markup are removed. Links are limited to HTTP(S), email, and telephone schemes. Image files are checked against the configured raster MIME allowlist, size limit, and file signature before upload or embedding. Client-side sanitization and file validation improve safety but do not replace server-side validation and sanitization before storing or rendering user content.

The package also exports document serialization helpers and document/configuration types.

## Build and test

```bash
npm run build -- rich-text-editor
npm test -- --watch=false
```
