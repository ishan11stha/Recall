import {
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
