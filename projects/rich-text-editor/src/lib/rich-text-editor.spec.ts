import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RichTextEditor } from './rich-text-editor';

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
    expect(toolbar.querySelectorAll('button').length).toBe(6);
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

  it('updates from the bound HTML value and keeps the model synchronized when formatting', async () => {
    component.value.set('<p>Hello</p>');
    await fixture.whenStable();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('.rte-prosemirror') as HTMLElement;
    const paragraph = content.querySelector('p')!;
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    content.focus();
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));

    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }));
    fixture.detectChanges();

    expect(content.querySelector('strong')?.textContent).toBe('Hello');
    expect(component.value()).toContain('<strong>Hello</strong>');

    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    fixture.detectChanges();
    expect(content.querySelector('strong')).toBeNull();
  });
});
