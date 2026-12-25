import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RichTextEditor } from './rich-text-editor';

function selectEditorText(editor: HTMLElement): void {
  const paragraph = editor.querySelector('p');
  if (!paragraph) throw new Error('Expected the editor to contain a paragraph.');

  const range = document.createRange();
  range.selectNodeContents(paragraph);
  editor.focus();
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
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
    expect(toolbar.querySelectorAll('button').length).toBe(11);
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
    ]) {
      expect(toolbar.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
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

    const textColor = fixture.nativeElement.querySelector(
      '[aria-label="Text color"]',
    ) as HTMLInputElement;
    textColor.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    textColor.value = '#dc2626';
    textColor.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    const highlightColor = fixture.nativeElement.querySelector(
      '[aria-label="Highlight color"]',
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
    expect(textColor.value).toBe('#111827');
    expect(highlightColor.value).toBe('#fff59d');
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
});
