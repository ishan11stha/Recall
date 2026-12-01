import {
  applyAlignToLine,
  applyColorToLine,
  applyLiveFormatToLine,
  getActiveLineFormats,
  parseLine,
  serializeLine,
} from '../../src/components/editor/blockLineCodec';

describe('blockLineCodec', () => {
  it('parses and toggles block prefixes (checkbox, heading, quote, bullet)', () => {
    const withCheck = applyLiveFormatToLine('Buy milk', 0, 'check');
    expect(withCheck).toBe('- [ ] Buy milk');
    expect(parseLine(withCheck)).toMatchObject({ kind: 'check', checked: false, text: 'Buy milk' });

    const backToParagraph = applyLiveFormatToLine(withCheck, 0, 'check');
    expect(backToParagraph).toBe('Buy milk');

    const withHeading = applyLiveFormatToLine('Overview', 0, 'heading');
    expect(withHeading).toBe('## Overview');
    expect(getActiveLineFormats(withHeading, 0).heading).toBe(true);
  });

  it('never inserts placeholder letters for inline styles on empty lines', () => {
    expect(applyLiveFormatToLine('', 0, 'underline')).toBe('');
    expect(applyLiveFormatToLine('   ', 0, 'bold')).toBe('   ');
    expect(applyLiveFormatToLine('Title line', 0, 'h1')).toBe('# Title line');
    expect(applyLiveFormatToLine('Title line', 0, 'h1')).toBe('# Title line');
    expect(applyLiveFormatToLine('Title line', 0, 'h2')).toBe('## Title line');
    expect(applyLiveFormatToLine('Title line', 0, 'h3')).toBe('### Title line');
    expect(getActiveLineFormats('### Deep', 0)).toMatchObject({
      heading: true,
      headingLevel: 3,
    });

    // Toggling the same level turns it back into plain text
    expect(applyLiveFormatToLine('### Deep', 0, 'h3')).toBe('Deep');
    // Switching levels rewrites the marker
    expect(applyLiveFormatToLine('# Top', 0, 'h2')).toBe('## Top');
  });

  it('toggles underline cleanly on and off without leaving text behind', () => {
    const on = applyLiveFormatToLine('Hello', 0, 'underline');
    expect(on).toBe('<u>Hello</u>');
    expect(getActiveLineFormats(on, 0).underline).toBe(true);

    // Toggle off restores the original text
    expect(applyLiveFormatToLine(on, 0, 'underline')).toBe('Hello');
    expect(getActiveLineFormats('Hello', 0).underline).toBe(false);
  });

  it('legacy placeholder lines are fully cleaned when their style is toggled off', () => {
    expect(applyLiveFormatToLine('**Bold**', 0, 'bold')).toBe('');
    expect(applyLiveFormatToLine('==Highlight==', 0, 'highlight')).toBe('');
  });

  it('alignment persists on empty lines and round-trips', () => {
    const centered = applyAlignToLine('', 0, 'center');
    expect(centered).toBe('<al:center></al>');
    expect(parseLine(centered)).toMatchObject({ kind: 'paragraph', align: 'center', text: '' });
    expect(applyAlignToLine(centered, 0, 'left')).toBe('');
    // Closing tag follows the codebase's color-tag scheme (<c:accent>…</c>)
    expect(applyAlignToLine('Right side', 0, 'right')).toBe('<al:right>Right side</al>');
  });

  it('toggles numbered lists and preserves the item number', () => {
    expect(applyLiveFormatToLine('First item', 0, 'ordered')).toBe('1. First item');
    expect(getActiveLineFormats('1. First item', 0)).toMatchObject({ ordered: true, order: 1 });
    expect(getActiveLineFormats('3. Third item', 0)).toMatchObject({ ordered: true, order: 3 });

    // Toggling off returns plain text
    expect(applyLiveFormatToLine('1. First item', 0, 'ordered')).toBe('First item');
    // Toggling on keeps existing text with a fresh number
    expect(parseLine('2. Second')).toMatchObject({ kind: 'ordered', order: 2, text: 'Second' });
  });

  it('round-trips divider lines', () => {
    expect(parseLine('---')).toMatchObject({ kind: 'divider', text: '' });
    expect(parseLine('- - -')  .kind).not.toBe('divider');
    expect(serializeLine({ kind: 'divider', text: '' })).toBe('---');
  });

  it('toggles inline code on and off without placeholders', () => {
    expect(applyLiveFormatToLine('', 0, 'code')).toBe('');
    const on = applyLiveFormatToLine('const x = 1', 0, 'code');
    expect(on).toBe('`const x = 1`');
    expect(getActiveLineFormats(on, 0).code).toBe(true);
    expect(applyLiveFormatToLine(on, 0, 'code')).toBe('const x = 1');
  });

  it('round-trips nested inline styles and text color cleanly', () => {
    let line = 'Key insight';
    line = applyLiveFormatToLine(line, 0, 'bold');
    line = applyLiveFormatToLine(line, 0, 'highlight');
    line = applyColorToLine(line, 0, 'accent');

    expect(line).toBe('<c:accent>==**Key insight**==</c>');

    const parsed = parseLine(line);
    expect(parsed.text).toBe('Key insight');
    expect(parsed.isBold).toBe(true);
    expect(parsed.isHighlight).toBe(true);
    expect(parsed.colorKey).toBe('accent');
    expect(serializeLine(parsed)).toBe(line);

    const active = getActiveLineFormats(line, 0);
    expect(active).toMatchObject({
      bold: true,
      highlight: true,
      colorKey: 'accent',
      italic: false,
    });
  });

  it('resolves ![[filename]] embeds from note attachments', () => {
    const parsed = parseLine('![[diagram.png]]', [
      {
        id: 'att-1',
        title: 'diagram.png',
        fileType: 'image',
        mimeType: 'image/png',
        localUri: 'file:///app/diagram.png',
        sourceUrl: null,
        fileSizeBytes: 2048,
        notesMetadata: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        deletedAt: null,
      },
    ]);
    expect(parsed.kind).toBe('image');
    expect(parsed.uri).toBe('file:///app/diagram.png');
  });
});
