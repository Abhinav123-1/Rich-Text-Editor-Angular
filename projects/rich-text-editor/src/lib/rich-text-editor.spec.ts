import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { RichTextEditor } from './rich-text-editor';
import type { EditorSavePayload, RteDocument } from './models';

function selectEditorText(editor: HTMLElement, paragraphIndex = 0): void {
  const paragraph = editor.querySelectorAll('p')[paragraphIndex];
  if (!paragraph) throw new Error('Expected the editor to contain a paragraph.');

  const range = document.createRange();
  range.selectNodeContents(paragraph);
  editor.focus();
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
}

function selectEditorParagraphRange(editor: HTMLElement): void {
  const paragraphs = editor.querySelectorAll('p');
  const first = paragraphs[0];
  const last = paragraphs[paragraphs.length - 1];
  if (!first?.firstChild || !last?.lastChild) {
    throw new Error('Expected the editor to contain paragraphs with text.');
  }

  const range = document.createRange();
  range.setStart(first.firstChild, 0);
  range.setEnd(last.lastChild, last.lastChild.textContent?.length ?? 0);
  editor.focus();
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
}

function dispatchPaste(
  editor: HTMLElement,
  clipboard: { html?: string; text?: string; items?: DataTransferItem[] },
  shiftKey = false,
): void {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    clipboardData: {
      value: {
        items: clipboard.items ?? [],
        getData: (type: string) =>
          type === 'text/html'
            ? (clipboard.html ?? '')
            : type === 'text/plain'
              ? (clipboard.text ?? '')
              : '',
      },
    },
    shiftKey: { value: shiftKey },
  });
  editor.dispatchEvent(event);
}

describe('RichTextEditor', () => {
  let component: RichTextEditor;
  let fixture: ComponentFixture<RichTextEditor>;

  beforeEach(async () => {
    const emptyRect = {
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => [],
    });
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => emptyRect,
    });

    await TestBed.configureTestingModule({
      imports: [RichTextEditor],
    }).compileComponents();

    fixture = TestBed.createComponent(RichTextEditor);
    component = fixture.componentInstance;
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders an accessible, editable surface with basic formatting controls', () => {
    const editor = fixture.nativeElement.querySelector('[role="textbox"]') as HTMLElement;
    const toolbar = fixture.nativeElement.querySelector('[role="toolbar"]') as HTMLElement;

    expect(editor.getAttribute('aria-multiline')).toBe('true');
    expect(editor.getAttribute('aria-placeholder')).toBe('Start writing…');
    expect(toolbar.querySelectorAll('button').length).toBeGreaterThanOrEqual(22);
    for (const label of [
      'Paragraph',
      'Paragraph style',
      'Heading',
      'Blockquote',
      'Superscript',
      'Subscript',
      'Font family',
      'Font size',
      'Text color',
      'Highlight color',
      'Clear formatting',
      'Text alignment',
      'Align left',
      'Align center',
      'Align right',
      'Justify',
      'Bulleted list',
      'Numbered list',
      'List formatting',
      'Indentation',
      'Decrease indent',
      'Increase indent',
      'Line spacing',
      'Paragraph spacing',
      'Horizontal rule',
      'Insert link',
      'Insert image',
      'Insert table',
      'Insert a special character',
      'Insert an emoji',
    ]) {
      expect(toolbar.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
    }
    for (const label of [
      'Heading',
      'Font family',
      'Font size',
      'Line spacing',
      'Paragraph spacing',
    ]) {
      expect(
        (toolbar.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement).options[0]
          .textContent,
      ).toBe(label);
    }
    for (const label of ['Bulleted list', 'Numbered list', 'Decrease indent', 'Increase indent']) {
      expect(
        toolbar.querySelector(`button[aria-label="${label}"] svg[aria-hidden="true"]`),
      ).not.toBeNull();
    }
    for (const label of ['Text color', 'Highlight color']) {
      expect(
        toolbar.querySelector(`button[aria-label="${label}"] svg[aria-hidden="true"]`),
      ).not.toBeNull();
    }
  });

  it('respects the plain preset by hiding controls and formatting shortcuts', () => {
    const plainFixture = TestBed.createComponent(RichTextEditor);
    plainFixture.componentRef.setInput('config', { preset: 'plain' });
    plainFixture.detectChanges();

    const editor = plainFixture.nativeElement.querySelector('[role="textbox"]') as HTMLElement;
    expect(plainFixture.nativeElement.querySelector('[role="toolbar"]')).toBeNull();
    expect(plainFixture.nativeElement.querySelector('.rte-placeholder')?.textContent).toBe(
      'Start writing…',
    );

    editor.focus();
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }));
    expect(plainFixture.componentInstance.activeMarks().bold).toBe(false);
    plainFixture.destroy();
  });

  it('maps the saved toolbar selection when external content replaces the document', async () => {
    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    component.captureToolbarSelection();

    component.value.set('<p>x</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(content.textContent).toBe('x');
    const headingSelect = fixture.nativeElement.querySelector(
      '[aria-label="Heading"]',
    ) as HTMLSelectElement;
    headingSelect.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    headingSelect.value = 'heading1';
    headingSelect.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();

    expect(content.querySelector('h1')?.textContent).toBe('x');
  });

  it('updates from the bound HTML value and keeps the model synchronized when formatting', async () => {
    component.value.set('<p>Hello</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);

    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }));
    fixture.detectChanges();

    expect(content.querySelector('strong')?.textContent).toBe('Hello');
    expect(component.value()).toContain('<strong>Hello</strong>');

    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    fixture.detectChanges();
    expect(content.querySelector('strong')).toBeNull();
  });

  it('applies mutually exclusive superscript and subscript marks', async () => {
    component.value.set('<p>H2O</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Superscript"]') as HTMLButtonElement
    ).click();
    expect(content.querySelector('sup')?.textContent).toBe('H2O');

    (fixture.nativeElement.querySelector('[aria-label="Subscript"]') as HTMLButtonElement).click();
    expect(content.querySelector('sup')).toBeNull();
    expect(content.querySelector('sub')?.textContent).toBe('H2O');
  });

  it('applies font family, size, text color, and highlight to selected text', async () => {
    component.value.set('<p>Styled text</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);

    const fontFamily = fixture.nativeElement.querySelector(
      '[aria-label="Font family"]',
    ) as HTMLSelectElement;
    fontFamily.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    fontFamily.value = 'Georgia, serif';
    fontFamily.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();

    const fontSize = fixture.nativeElement.querySelector(
      '[aria-label="Font size"]',
    ) as HTMLSelectElement;
    fontSize.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    fontSize.value = '24px';
    fontSize.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();

    const textColorButton = fixture.nativeElement.querySelector(
      'button[aria-label="Text color"]',
    ) as HTMLButtonElement;
    textColorButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    textColorButton.click();
    fixture.detectChanges();
    const textColor = fixture.nativeElement.querySelector(
      'input[aria-label="Text color Custom color"]',
    ) as HTMLInputElement;
    textColor.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    textColor.value = '#dc2626';
    textColor.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    const highlightColorButton = fixture.nativeElement.querySelector(
      'button[aria-label="Highlight color"]',
    ) as HTMLButtonElement;
    highlightColorButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    highlightColorButton.click();
    fixture.detectChanges();
    const highlightColor = fixture.nativeElement.querySelector(
      'input[aria-label="Highlight color Custom color"]',
    ) as HTMLInputElement;
    highlightColor.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    highlightColor.value = '#fef08a';
    highlightColor.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    const styled = content.querySelector('span') as HTMLSpanElement;
    expect(styled.style.fontFamily).toContain('Georgia');
    expect(styled.style.fontSize).toBe('24px');
    expect(styled.style.color).not.toBe('');
    expect(content.querySelector('mark')?.style.backgroundColor).not.toBe('');
    expect(component.value()).toContain('<mark');
    expect(component.activeTextStyle()).toEqual({
      fontFamily: 'Georgia, serif',
      fontSize: '24px',
      color: '#dc2626',
    });
    expect(component.activeHighlight()).toBe('#fef08a');
    expect(textColor.value).toBe('#dc2626');
    expect(highlightColor.value).toBe('#fef08a');

    (
      fixture.nativeElement.querySelector('[aria-label="Clear formatting"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(content.querySelector('span')).toBeNull();
    expect(content.querySelector('mark')).toBeNull();
    expect(component.activeTextStyle()).toEqual({ fontFamily: '', fontSize: '', color: '' });
    expect(component.activeHighlight()).toBe('');
    expect(fontFamily.value).toBe('');
    expect(fontSize.value).toBe('');
    expect(textColorButton.style.getPropertyValue('--rte-current-color')).toBe('#111827');
    expect(highlightColorButton.style.getPropertyValue('--rte-current-color')).toBe('#fff59d');
  });

  it('applies solid text and highlight colors from the swatch palettes', async () => {
    component.value.set('<p>Palette colors</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);

    const highlightColorButton = fixture.nativeElement.querySelector(
      'button[aria-label="Highlight color"]',
    ) as HTMLButtonElement;
    highlightColorButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    highlightColorButton.click();
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector(
        'button[aria-label="Highlight color #fff2cc"]',
      ) as HTMLButtonElement
    ).click();

    const textColorButton = fixture.nativeElement.querySelector(
      'button[aria-label="Text color"]',
    ) as HTMLButtonElement;
    textColorButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    textColorButton.click();
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector(
        'button[aria-label="Text color #d93025"]',
      ) as HTMLButtonElement
    ).click();
    expect(component.value()).toContain('rgb(217, 48, 37)');
    expect(component.value()).toContain('rgb(255, 242, 204)');
    expect(getComputedStyle(content.querySelector('mark') as HTMLElement).color).toBe(
      'rgb(217, 48, 37)',
    );
  });

  it('supports heading levels, blockquotes, and clearing formatting', async () => {
    component.value.set('<p><strong>Hello</strong></p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);

    const paragraphButton = fixture.nativeElement.querySelector(
      '[aria-label="Paragraph"]',
    ) as HTMLButtonElement;
    expect(paragraphButton).toBeTruthy();
    expect(paragraphButton.querySelector('[aria-hidden="true"]')?.textContent).toBe('¶');
    const blockType = fixture.nativeElement.querySelector(
      '[aria-label="Heading"]',
    ) as HTMLSelectElement;
    expect(blockType.options.length).toBe(7);
    blockType.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    blockType.value = 'heading1';
    blockType.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(content.querySelector('h1')?.textContent).toBe('Hello');

    blockType.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    blockType.value = 'heading3';
    blockType.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(content.querySelector('h3')?.textContent).toBe('Hello');

    expect(fixture.nativeElement.querySelector('button[aria-label="Heading"]')).toBeNull();
    const blockquoteButton = fixture.nativeElement.querySelector(
      '[aria-label="Blockquote"]',
    ) as HTMLButtonElement;
    expect(blockquoteButton.querySelector('[aria-hidden="true"]')?.textContent).toBe('❝');
    blockquoteButton.click();
    expect(content.querySelector('blockquote h3')?.textContent).toBe('Hello');

    (
      fixture.nativeElement.querySelector('[aria-label="Clear formatting"]') as HTMLButtonElement
    ).click();
    expect(content.querySelector('blockquote p')?.textContent).toBe('Hello');
    expect(content.querySelector('strong')).toBeNull();

    (fixture.nativeElement.querySelector('[aria-label="Blockquote"]') as HTMLButtonElement).click();
    expect(content.querySelector('blockquote')).toBeNull();
    expect(content.querySelector('p')?.textContent).toBe('Hello');
  });

  it('applies alignment, indentation, and paragraph spacing and inserts a divider', async () => {
    component.value.set('<p>First</p><p>Second</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content, 1);
    (
      fixture.nativeElement.querySelector('[aria-label="Align center"]') as HTMLButtonElement
    ).click();
    const secondParagraph = content.querySelectorAll('p')[1] as HTMLParagraphElement;
    expect(secondParagraph.style.textAlign).toBe('center');

    const increaseIndent = fixture.nativeElement.querySelector(
      '[aria-label="Increase indent"]',
    ) as HTMLButtonElement;
    const decreaseIndent = fixture.nativeElement.querySelector(
      '[aria-label="Decrease indent"]',
    ) as HTMLButtonElement;
    increaseIndent.click();
    fixture.detectChanges();
    expect((content.querySelectorAll('p')[1] as HTMLParagraphElement).style.marginLeft).toBe(
      '24px',
    );
    decreaseIndent.click();
    fixture.detectChanges();
    expect((content.querySelectorAll('p')[1] as HTMLParagraphElement).style.marginLeft).toBe('');
    expect(decreaseIndent.disabled).toBe(true);
    increaseIndent.click();
    fixture.detectChanges();

    const lineSpacing = fixture.nativeElement.querySelector(
      '[aria-label="Line spacing"]',
    ) as HTMLSelectElement;
    lineSpacing.value = '1.5';
    lineSpacing.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect((content.querySelectorAll('p')[1] as HTMLParagraphElement).style.lineHeight).toBe('1.5');

    const paragraphSpacing = fixture.nativeElement.querySelector(
      '[aria-label="Paragraph spacing"]',
    ) as HTMLSelectElement;
    paragraphSpacing.value = '8px';
    paragraphSpacing.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect((content.querySelectorAll('p')[1] as HTMLParagraphElement).style.marginBottom).toBe(
      '8px',
    );
    expect(component.value()).toContain('text-align: center');
    expect(component.value()).toContain('line-height: 1.5');
    expect(component.value()).toContain('margin-bottom: 8px');

    const heading = fixture.nativeElement.querySelector(
      '[aria-label="Heading"]',
    ) as HTMLSelectElement;
    heading.value = 'heading2';
    heading.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    const styledHeading = content.querySelector('h2') as HTMLHeadingElement;
    expect(styledHeading.style.textAlign).toBe('center');
    expect(styledHeading.style.lineHeight).toBe('1.5');
    expect(styledHeading.style.marginBottom).toBe('8px');
    expect(styledHeading.style.marginLeft).toBe('24px');

    (fixture.nativeElement.querySelector('[aria-label="Paragraph"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const restoredParagraph = content.querySelectorAll('p')[1] as HTMLParagraphElement;
    expect(restoredParagraph.style.textAlign).toBe('center');
    expect(restoredParagraph.style.lineHeight).toBe('1.5');
    expect(restoredParagraph.style.marginBottom).toBe('8px');
    expect(restoredParagraph.style.marginLeft).toBe('24px');

    component.value.set('<p>Divider</p>');
    await fixture.whenStable();
    fixture.detectChanges();
    selectEditorText(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Horizontal rule"]') as HTMLButtonElement
    ).click();
    expect(content.querySelector('hr')).not.toBeNull();
  });

  it('creates ordered, unordered, and nested lists and indents list items', async () => {
    component.value.set('<p>First</p><p>Second</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorParagraphRange(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Bulleted list"]') as HTMLButtonElement
    ).click();
    expect(content.querySelectorAll('ul > li')).toHaveLength(2);

    (
      fixture.nativeElement.querySelector('[aria-label="Numbered list"]') as HTMLButtonElement
    ).click();
    expect(content.querySelectorAll('ol > li')).toHaveLength(2);

    (
      fixture.nativeElement.querySelector('[aria-label="Numbered list"]') as HTMLButtonElement
    ).click();
    expect(content.querySelector('ol, ul')).toBeNull();

    component.value.set('<ul><li><p>First</p></li><li><p>Second</p></li></ul>');
    await fixture.whenStable();
    fixture.detectChanges();
    selectEditorText(content, 1);
    (
      fixture.nativeElement.querySelector('[aria-label="Increase indent"]') as HTMLButtonElement
    ).click();
    expect(content.querySelector('ul > li > ul > li p')?.textContent).toBe('Second');

    (
      fixture.nativeElement.querySelector('[aria-label="Decrease indent"]') as HTMLButtonElement
    ).click();
    expect(content.querySelectorAll('ul > li')).toHaveLength(2);
  });

  it('continues an ordered list with the next item when Enter is pressed', async () => {
    component.value.set('<ol><li><p>First item</p></li></ol>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    const text = content.querySelector('ol > li > p')?.firstChild;
    if (!text) throw new Error('Expected the ordered list to contain text.');

    const range = document.createRange();
    range.setStart(text, text.textContent?.length ?? 0);
    range.collapse(true);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    content.focus();

    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    content.dispatchEvent(enter);
    fixture.detectChanges();

    expect(enter.defaultPrevented).toBe(true);
    expect(content.querySelectorAll('ol > li')).toHaveLength(2);
    expect(content.querySelectorAll('ol > li > p')[1]?.textContent).toBe('');
  });

  it('keeps the empty-editor placeholder inside the paragraph when starting an ordered list', async () => {
    component.value.set('');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    (
      fixture.nativeElement.querySelector('[aria-label="Numbered list"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    const placeholder = content.querySelector('.rte-placeholder');
    expect(placeholder?.parentElement?.tagName).toBe('P');
    expect(placeholder?.closest('ol > li')).not.toBeNull();
  });

  it('keeps neighboring bullet items when changing one item to a numbered list', async () => {
    component.value.set('<ul><li><p>Keep bullets</p></li><li><p>Use numbers</p></li></ul>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content, 1);
    (
      fixture.nativeElement.querySelector('[aria-label="Numbered list"]') as HTMLButtonElement
    ).click();

    expect(content.querySelector('ul > li p')?.textContent).toBe('Keep bullets');
    expect(content.querySelector('ol > li p')?.textContent).toBe('Use numbers');
  });

  it('inserts, edits, and removes hyperlinks', async () => {
    component.value.set('<p>Link text</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Insert link"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    const url = fixture.nativeElement.querySelector('[aria-label="URL"]') as HTMLInputElement;
    url.value = 'https://example.com';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    (fixture.nativeElement.querySelector('.rte-dialog__primary') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(content.querySelector('a[href="https://example.com/"]')?.textContent).toBe('Link text');

    selectEditorText(content);
    (fixture.nativeElement.querySelector('[aria-label="Edit link"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const updatedUrl = fixture.nativeElement.querySelector(
      '[aria-label="URL"]',
    ) as HTMLInputElement;
    updatedUrl.value = 'https://example.org';
    updatedUrl.dispatchEvent(new Event('input', { bubbles: true }));
    (fixture.nativeElement.querySelector('.rte-dialog__primary') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(content.querySelector('a[href="https://example.org/"]')?.textContent).toBe('Link text');

    selectEditorText(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Remove link"]') as HTMLButtonElement
    ).click();
    expect(content.querySelector('a')).toBeNull();
    expect(content.textContent).toContain('Link text');
  });

  it('validates link URLs and supports new-tab, email, and telephone links', async () => {
    component.value.set('<p>Contact us</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Insert link"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    const url = fixture.nativeElement.querySelector('[aria-label="URL"]') as HTMLInputElement;
    url.value = 'javascript:alert(1)';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    (fixture.nativeElement.querySelector('.rte-dialog__primary') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'Enter a valid http(s), mailto, or tel URL.',
    );
    expect(content.querySelector('a')).toBeNull();

    url.value = 'https://example.com';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    const newTab = fixture.nativeElement.querySelector(
      '.rte-dialog__checkbox input',
    ) as HTMLInputElement;
    newTab.checked = true;
    newTab.dispatchEvent(new Event('change', { bubbles: true }));
    (fixture.nativeElement.querySelector('.rte-dialog__primary') as HTMLButtonElement).click();
    fixture.detectChanges();
    const externalLink = content.querySelector('a') as HTMLAnchorElement;
    expect(externalLink.getAttribute('target')).toBe('_blank');
    expect(externalLink.getAttribute('rel')).toBe('noopener noreferrer');

    for (const [label, address, expectedHref] of [
      ['Email us', 'hello@example.com', 'mailto:hello@example.com'],
      ['Call us', '+1 (555) 123-4567', 'tel:+1 (555) 123-4567'],
    ]) {
      component.value.set(`<p>${label}</p>`);
      await fixture.whenStable();
      fixture.detectChanges();
      selectEditorText(content);
      (
        fixture.nativeElement.querySelector('[aria-label="Insert link"]') as HTMLButtonElement
      ).click();
      fixture.detectChanges();
      const linkUrl = fixture.nativeElement.querySelector('[aria-label="URL"]') as HTMLInputElement;
      linkUrl.value = address;
      linkUrl.dispatchEvent(new Event('input', { bubbles: true }));
      (fixture.nativeElement.querySelector('.rte-dialog__primary') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(content.querySelector('a')?.getAttribute('href')).toBe(expectedHref);
    }
  });

  it('inserts images with accessible alternative text and selected display attributes', async () => {
    component.value.set('<p>Before</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Insert image"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    const src = fixture.nativeElement.querySelector('[aria-label="Image URL"]') as HTMLInputElement;
    src.value = 'https://example.com/image.png';
    src.dispatchEvent(new Event('input', { bubbles: true }));
    const alt = fixture.nativeElement.querySelector(
      '[aria-label="Alternative text (alt)"]',
    ) as HTMLInputElement;
    alt.value = 'A sample image';
    alt.dispatchEvent(new Event('input', { bubbles: true }));
    const width = fixture.nativeElement.querySelector(
      '[aria-label="Width (px)"]',
    ) as HTMLInputElement;
    width.value = '4000';
    width.dispatchEvent(new Event('input', { bubbles: true }));
    (fixture.nativeElement.querySelector('.rte-dialog__primary') as HTMLButtonElement).click();
    fixture.detectChanges();

    const image = content.querySelector('img[src]') as HTMLImageElement;
    expect(image.getAttribute('src')).toBe('https://example.com/image.png');
    expect(image.getAttribute('alt')).toBe('A sample image');
    expect(image.getAttribute('width')).toBe('4000');
    expect(image.style.maxWidth).toBe('100%');
    expect(image.style.height).toBe('auto');

    component.value.set('<p><img src="https://example.com/intrinsic.png"></p>');
    await fixture.whenStable();
    fixture.detectChanges();
    const intrinsicImage = content.querySelector('img[src]') as HTMLImageElement;
    expect(intrinsicImage.hasAttribute('width')).toBe(false);
    expect(intrinsicImage.style.maxWidth).toBe('100%');
    expect(intrinsicImage.style.height).toBe('auto');
  });

  it('inserts tables with a header row and exposes row and column actions', async () => {
    component.value.set('<p>Before</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Insert table"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelector('[aria-label="Rows"]') as HTMLInputElement;
    rows.value = '3';
    rows.dispatchEvent(new Event('input', { bubbles: true }));
    const columns = fixture.nativeElement.querySelector(
      '[aria-label="Columns"]',
    ) as HTMLInputElement;
    columns.value = '4';
    columns.dispatchEvent(new Event('input', { bubbles: true }));
    (fixture.nativeElement.querySelector('.rte-dialog__primary') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(component.value()).toContain('width: 100%');
    expect(content.querySelectorAll('table tr')).toHaveLength(3);
    expect(content.querySelectorAll('table th')).toHaveLength(4);
    expect(content.querySelectorAll('table td')).toHaveLength(8);

    selectEditorText(content, 0);
    (
      fixture.nativeElement.querySelector('[aria-label="Align table center"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    const table = content.querySelector('table') as HTMLTableElement;
    expect(table.getAttribute('data-align')).toBe('center');
    expect(table.style.width).toBe('auto');
    expect(table.style.marginLeft).toBe('auto');
    expect(table.style.marginRight).toBe('auto');

    (
      fixture.nativeElement.querySelector('[aria-label="Add row below"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(content.querySelectorAll('table tr')).toHaveLength(4);
    (
      fixture.nativeElement.querySelector('[aria-label="Add column right"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(content.querySelectorAll('table tr:first-child th')).toHaveLength(5);
    expect(
      fixture.nativeElement.querySelector('[aria-label="Merge selected cells"]'),
    ).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Split cell"]')).not.toBeNull();
    (
      fixture.nativeElement.querySelector('[aria-label="Delete column"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(content.querySelectorAll('table tr:first-child th')).toHaveLength(4);
    (fixture.nativeElement.querySelector('[aria-label="Delete row"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(content.querySelectorAll('table tr')).toHaveLength(3);
  });

  it('applies text formatting to text inside table cells', async () => {
    component.value.set(
      '<table><tbody><tr><td><p>Cell text</p></td><td><p>Other text</p></td></tr></tbody></table>',
    );
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (fixture.nativeElement.querySelector('[aria-label="Bold"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(content.querySelector('td strong')?.textContent).toBe('Cell text');
  });

  it('saves a payload and restores the last saved content when cancelled', async () => {
    fixture.componentRef.setInput('config', {
      actions: { save: true, cancel: true },
    });
    component.value.set('<p>Save me</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const saved: EditorSavePayload[] = [];
    component.saveRequested.subscribe((payload) => saved.push(payload));
    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (fixture.nativeElement.querySelector('[aria-label="Bold"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('.rte-actions__button--primary') as HTMLButtonElement
    ).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(saved).toHaveLength(1);
    expect(saved[0]?.html).toContain('<strong>Save me</strong>');
    expect(saved[0]?.json.version).toBe(1);
    expect(saved[0]?.text).toBe('Save me');
    expect(saved[0]?.wordCount).toBe(2);
    expect(saved[0]?.characterCount).toBe(7);
    expect(saved[0]?.savedAt).toBeTruthy();

    selectEditorText(content);
    (fixture.nativeElement.querySelector('[aria-label="Bold"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(content.querySelector('strong')).toBeNull();
    (
      fixture.nativeElement.querySelector(
        '.rte-actions__button:not(.rte-actions__button--primary)',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(content.querySelector('strong')?.textContent).toBe('Save me');
  });

  it('autosaves after the configured debounce and exposes persistence errors', async () => {
    const save = vi.fn(async (_payload: EditorSavePayload) => {});
    fixture.componentRef.setInput('config', {
      actions: { save: true },
      persistence: { save, autosave: true, delayMs: 5 },
    });
    component.value.set('<p>Autosave me</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (fixture.nativeElement.querySelector('[aria-label="Bold"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();

    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[0].html).toContain('<strong>Autosave me</strong>');
    expect(component.saveStatus()).toBe('saved');

    fixture.componentRef.setInput('config', {
      actions: { save: true },
      persistence: {
        save: async () => {
          throw new Error('Storage unavailable');
        },
      },
    });
    await component.saveContent();
    fixture.detectChanges();
    expect(component.saveStatus()).toBe('error');
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'Storage unavailable',
    );
  });

  it('loads and emits versioned JSON documents while retaining formatting', async () => {
    fixture.componentRef.setInput('config', { outputFormat: 'json' });
    const savedDocument: RteDocument = {
      version: 1,
      doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Formatted', marks: [{ type: 'strong' }] }],
          },
        ],
      },
    };
    component.writeValue(savedDocument);
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    expect(content.querySelector('strong')?.textContent).toBe('Formatted');

    selectEditorText(content);
    (fixture.nativeElement.querySelector('[aria-label="Italic"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const output = component.value();
    expect(typeof output).toBe('object');
    if (typeof output === 'string') throw new Error('Expected the editor to emit JSON.');
    expect(output.doc.content?.[0]?.content?.[0]?.marks).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'strong' }), { type: 'em' }]),
    );
  });

  it('resizes a table row by dragging its bottom border', async () => {
    component.value.set(
      '<table><tbody><tr><td><p>First</p></td><td><p>Second</p></td></tr><tr><td><p>Third</p></td><td><p>Fourth</p></td></tr></tbody></table>',
    );
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    const row = content.querySelector('table tr') as HTMLTableRowElement;
    const cell = row.querySelector('td') as HTMLTableCellElement;
    Object.defineProperty(row, 'getBoundingClientRect', {
      configurable: true,
      value: () =>
        ({
          left: 0,
          right: 300,
          top: 0,
          bottom: 40,
          width: 300,
          height: 40,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect,
    });

    const start = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX: 100,
      clientY: 38,
    });
    cell.dispatchEvent(start);
    expect(start.defaultPrevented).toBe(true);

    document.dispatchEvent(new MouseEvent('mousemove', { clientY: 88 }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    fixture.detectChanges();

    expect(row.style.height).toBe('90px');
    expect(component.value()).toContain('height: 90px');
  });

  it('inserts a nested table inside the active table cell', async () => {
    component.value.set(
      '<table><tbody><tr><td><p>Parent cell</p></td><td><p>Sibling cell</p></td></tr></tbody></table>',
    );
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (
      fixture.nativeElement.querySelector('[aria-label="Insert nested table"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.rte-dialog__primary') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(content.querySelectorAll('table')).toHaveLength(2);
    expect(content.querySelector('td table')).not.toBeNull();
    expect(content.querySelector('td table tr')).not.toBeNull();
  });

  it('inserts selected special characters and emoji at the saved cursor', async () => {
    component.value.set('<p>Text</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);
    (
      fixture.nativeElement.querySelector(
        '[aria-label="Insert a special character"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector(
        '[aria-label="Insert a special character ©"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(content.textContent).toContain('©');

    (
      fixture.nativeElement.querySelector('[aria-label="Insert an emoji"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('.rte-insert-picker__item--emoji') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(content.textContent).toContain('😀');
  });

  it('sanitizes rich clipboard HTML and preserves supported formatting', async () => {
    component.value.set('<p>Replace this</p>');
    await fixture.whenStable();
    fixture.detectChanges();
    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);

    dispatchPaste(content, {
      html: '<p><b>Rich</b><span style="color: red; background-image: url(javascript:bad)"> text</span><a href="javascript:alert(1)" onclick="alert(1)">unsafe link</a><img src="x" onerror="alert(1)"><script>bad()</script></p>',
      text: 'Rich text',
    });
    fixture.detectChanges();

    expect(content.querySelector('strong')?.textContent).toBe('Rich');
    expect(content.querySelector('script')).toBeNull();
    expect(content.querySelector('[onclick], [onerror]')).toBeNull();
    expect(content.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(content.querySelector('img[src="x"]')).toBeNull();
    expect(content.innerHTML).not.toContain('background-image');
    expect(component.value()).not.toContain('javascript:');
    expect(component.value()).not.toContain('onclick');
    expect(content.textContent).toContain('Rich text');
  });

  it('uses plain clipboard text when the browser requests a plain-text paste', async () => {
    component.value.set('<p>Replace this</p>');
    await fixture.whenStable();
    fixture.detectChanges();
    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);

    content.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'v',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      }),
    );
    dispatchPaste(content, { html: '<p><strong>Rich</strong></p>', text: 'Plain text' }, true);
    fixture.detectChanges();

    expect(content.textContent).toBe('Plain text');
    expect(content.querySelector('strong')).toBeNull();
  });

  it('pastes validated clipboard images through the configured image upload adapter', async () => {
    const imageUpload = vi.fn(async () => 'https://example.com/pasted.png');
    fixture.componentRef.setInput('config', { imageUpload });
    component.value.set('<p>Replace this</p>');
    await fixture.whenStable();
    fixture.detectChanges();
    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    selectEditorText(content);

    const file = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])],
      'pasted.png',
      { type: 'image/png' },
    );
    const item = {
      kind: 'file',
      type: 'image/png',
      getAsFile: () => file,
    } as DataTransferItem;
    dispatchPaste(content, { items: [item] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    fixture.detectChanges();

    expect(imageUpload).toHaveBeenCalledWith(file);
    expect(component.clipboardError()).toBe('');
    expect(component.value()).toContain('pasted.png');
    expect(content.querySelector('img[src]')?.getAttribute('src')).toBe(
      'https://example.com/pasted.png',
    );
  });

  it('finds, filters, navigates, and replaces individual or all matches', async () => {
    component.value.set('<p>cat catalog cat</p>');
    await fixture.whenStable();
    fixture.detectChanges();
    component.toggleSearch();
    fixture.detectChanges();

    const search = fixture.nativeElement.querySelector(
      'input[aria-label="Find in document"]',
    ) as HTMLInputElement;
    search.value = 'cat';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(component.searchMatchCount()).toBe(3);

    const wholeWord = fixture.nativeElement.querySelector(
      'input[type="checkbox"][aria-label="Whole words"]',
    ) as HTMLInputElement;
    wholeWord.checked = true;
    wholeWord.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(component.searchMatchCount()).toBe(2);

    component.navigateSearch(1);
    expect(component.activeSearchMatch()).toBe(0);
    const replacement = fixture.nativeElement.querySelector(
      'input[aria-label="Replace with…"]',
    ) as HTMLInputElement;
    replacement.value = 'dog';
    replacement.dispatchEvent(new Event('input', { bubbles: true }));
    component.replaceSearchMatch();
    fixture.detectChanges();
    expect(
      (fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement).textContent,
    ).toBe('dog catalog cat');
    expect(component.searchMatchCount()).toBe(1);

    component.replaceAllSearchMatches();
    fixture.detectChanges();
    expect(
      (fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement).textContent,
    ).toBe('dog catalog dog');
    expect(component.searchMatchCount()).toBe(0);
  });

  it('shows live counts and configurable validation messages', async () => {
    fixture.componentRef.setInput('config', {
      showCounts: true,
      required: true,
      minLength: 3,
      maxLength: 5,
    });
    component.value.set('<p>two words</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.rte-editor__counts')?.textContent).toContain(
      '2 Words · 9 Characters',
    );
    component.onEditorFocusOut();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'no more than 5 characters',
    );

    component.value.set('<p></p>');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'required',
    );
    expect(
      fixture.nativeElement.querySelector('[role="textbox"]')?.getAttribute('aria-invalid'),
    ).toBe('true');
  });

  it('uses a high-contrast validation color in dark mode', async () => {
    fixture.componentRef.setInput('config', { theme: 'dark', required: true });
    await fixture.whenStable();
    component.onEditorFocusOut();
    fixture.detectChanges();

    const editor = fixture.nativeElement.querySelector('.rte-editor--dark') as HTMLElement;
    expect(getComputedStyle(editor).getPropertyValue('--rte-error')).toBe('#f28b82');
  });

  it('supports read-only and disabled modes without accepting editor input', async () => {
    component.value.set('<p>Protected text</p>');
    await fixture.whenStable();
    fixture.componentRef.setInput('config', { readOnly: true });
    fixture.detectChanges();

    const editor = fixture.nativeElement.querySelector('[role="textbox"]') as HTMLElement;
    expect(editor.getAttribute('contenteditable')).toBe('false');
    expect(editor.getAttribute('aria-readonly')).toBe('true');
    expect(fixture.nativeElement.querySelector('.rte-editor__read-only')?.textContent).toContain(
      'Read only',
    );
    expect(fixture.nativeElement.querySelector('[role="toolbar"]')?.hasAttribute('inert')).toBe(
      true,
    );
    fixture.componentRef.setInput('config', { disabled: true });
    fixture.detectChanges();
    expect(editor.getAttribute('aria-disabled')).toBe('true');
    expect(fixture.nativeElement.querySelector('.rte-editor')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('moves focus into dialogs and traps keyboard tab navigation', async () => {
    const insertImage = fixture.nativeElement.querySelector(
      'button[aria-label="Insert image"]',
    ) as HTMLButtonElement;
    insertImage.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    insertImage.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    const firstInput = dialog.querySelector('input') as HTMLInputElement;
    const applyButton = dialog.querySelector('.rte-dialog__primary') as HTMLButtonElement;
    expect(document.activeElement).toBe(firstInput);

    const trapDialogFocus = vi.spyOn(component, 'trapDialogFocus');
    const shiftTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    firstInput.dispatchEvent(shiftTab);
    expect(trapDialogFocus).toHaveBeenCalled();
    expect(trapDialogFocus.mock.calls[0]?.[0].key).toBe('Tab');
    expect(trapDialogFocus.mock.calls[0]?.[0].shiftKey).toBe(true);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(applyButton);
    applyButton.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(firstInput);

    component.closeInsertDialog();
    await fixture.whenStable();
    expect(document.activeElement).toBe(insertImage);
  });

  it('rejects image file types outside the configured allowlist', async () => {
    const imageUpload = vi.fn(async () => 'https://example.com/image.png');
    fixture.componentRef.setInput('config', { imageUpload });
    component.openImageDialog();
    fixture.detectChanges();

    const fileInput = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const svgFile = new File(['<svg></svg>'], 'unsafe.svg', { type: 'image/svg+xml' });
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [svgFile] });
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();

    expect(component.imageError()).toBe('Unsupported image type. Use PNG, JPEG, GIF, or WebP.');
    expect(imageUpload).not.toHaveBeenCalled();
  });

  it('rejects image files larger than the configured maximum', async () => {
    const maxImageSizeBytes = 2 * 1024 * 1024;
    const imageUpload = vi.fn(async () => 'https://example.com/image.png');
    fixture.componentRef.setInput('config', { maxImageSizeBytes, imageUpload });
    component.openImageDialog();
    fixture.detectChanges();

    const fileInput = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const oversizedFile = new File([new Uint8Array(maxImageSizeBytes + 1)], 'oversized.png', {
      type: 'image/png',
    });
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [oversizedFile],
    });
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();

    expect(component.imageError()).toBe('Image is too large. The maximum size is 2 MB.');
    expect(imageUpload).not.toHaveBeenCalled();
  });

  it('opens the context menu and toggles fullscreen with Escape support', async () => {
    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    const contextMenuEvent = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 80,
      clientY: 90,
    });
    content.dispatchEvent(contextMenuEvent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(contextMenuEvent.defaultPrevented).toBe(true);
    expect(fixture.nativeElement.querySelector('[role="menu"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="menuitem"]')?.textContent).toContain('Cut');
    const menu = fixture.nativeElement.querySelector('[role="menu"]') as HTMLElement;
    const firstEnabledItem = menu.querySelector(
      '[role="menuitem"]:not(:disabled)',
    ) as HTMLButtonElement;
    expect(document.activeElement).toBe(firstEnabledItem);
    firstEnabledItem.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(menu.querySelector('[role="menuitem"]:last-child'));

    const fullscreenButton = fixture.nativeElement.querySelector(
      'button[aria-label="Full screen"]',
    ) as HTMLButtonElement;
    expect(fullscreenButton.title).toBe('Full screen');
    fullscreenButton.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.rte-editor--fullscreen')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.rte-editor--fullscreen')).toBeNull();
  });

  it('adds native tooltips to toolbar controls without one', () => {
    const toolbar = fixture.nativeElement.querySelector('[role="toolbar"]') as HTMLElement;
    for (const control of toolbar.querySelectorAll<HTMLElement>('[aria-label]')) {
      expect(control.title).toBeTruthy();
    }
  });
});
