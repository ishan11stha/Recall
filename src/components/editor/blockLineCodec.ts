import type { Attachment } from '../../types/models';
import type { FormatAction, TextColorKey } from './MarkdownToolbar';

export type LiveFormatCommand = FormatAction['key'];

export type BlockKind =
  | 'image'
  | 'file'
  | 'check'
  | 'heading'
  | 'bullet'
  | 'ordered'
  | 'quote'
  | 'divider'
  | 'paragraph';

export interface ParsedLine {
  kind: BlockKind;
  text: string;
  checked?: boolean;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  isStrike?: boolean;
  isHighlight?: boolean;
  isCode?: boolean;
  colorKey?: TextColorKey;
  align?: 'left' | 'center' | 'right';
  order?: number;
  uri?: string;
  attachment?: Attachment;
  headingLevel?: 1 | 2 | 3;
}

export interface ActiveLineFormatState {
  check: boolean;
  heading: boolean;
  headingLevel?: 1 | 2 | 3;
  bullet: boolean;
  quote: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  highlight: boolean;
  code: boolean;
  ordered: boolean;
  order?: number;
  colorKey: TextColorKey;
  align?: 'left' | 'center' | 'right';
}

/**
 * Unwraps nested whole-line inline style markers in deterministic outermost -> innermost order.
 */
function unwrapInlineWrappers(raw: string): Omit<ParsedLine, 'kind'> {
  let cur = raw;
  let isBold = false;
  let isItalic = false;
  let isUnderline = false;
  let isStrike = false;
  let isHighlight = false;
  let colorKey: TextColorKey | undefined;
  let align: ParsedLine['align'];

  let isCode = false;
  let changed = true;
  while (changed) {
    changed = false;
    if (cur.startsWith('`') && cur.endsWith('`') && cur.length > 2 && !cur.slice(1, -1).includes('`')) {
      isCode = true;
      cur = cur.slice(1, -1);
      changed = true;
      continue;
    }
    const alignMatch = cur.match(/^<al:(left|center|right)>([\s\S]*)<\/al>$/);
    if (alignMatch) {
      align = alignMatch[1] as ParsedLine['align'];
      cur = alignMatch[2];
      changed = true;
      continue;
    }
    const colorMatch = cur.match(/^<c:(accent|green|amber|red|muted)>([\s\S]*)<\/c>$/);
    if (colorMatch) {
      colorKey = colorMatch[1] as TextColorKey;
      cur = colorMatch[2];
      changed = true;
      continue;
    }
    if (cur.startsWith('==') && cur.endsWith('==') && cur.length > 4) {
      isHighlight = true;
      cur = cur.slice(2, -2);
      changed = true;
      continue;
    }
    if (cur.startsWith('~~') && cur.endsWith('~~') && cur.length > 4) {
      isStrike = true;
      cur = cur.slice(2, -2);
      changed = true;
      continue;
    }
    if (cur.startsWith('<u>') && cur.endsWith('</u>') && cur.length > 7) {
      isUnderline = true;
      cur = cur.slice(3, -4);
      changed = true;
      continue;
    }
    if (cur.startsWith('***') && cur.endsWith('***') && cur.length > 6) {
      isBold = true;
      isItalic = true;
      cur = cur.slice(3, -3);
      changed = true;
      continue;
    }
    if (cur.startsWith('**') && cur.endsWith('**') && cur.length > 4 && !cur.slice(2, -2).includes('**')) {
      isBold = true;
      cur = cur.slice(2, -2);
      changed = true;
      continue;
    }
    if (cur.startsWith('*') && cur.endsWith('*') && cur.length > 2 && !cur.slice(1, -1).includes('*')) {
      isItalic = true;
      cur = cur.slice(1, -1);
      changed = true;
    }
  }

  return { text: cur, isBold, isItalic, isUnderline, isStrike, isHighlight, isCode, colorKey, align };
}

function wrapInlineStyles(parsed: ParsedLine): string {
  let out = parsed.text;
  if (!out && !parsed.align) return '';
  if (parsed.isBold && parsed.isItalic) out = `***${out}***`;
  else if (parsed.isBold) out = `**${out}**`;
  else if (parsed.isItalic) out = `*${out}*`;
  if (parsed.isUnderline) out = `<u>${out}</u>`;
  if (parsed.isStrike) out = `~~${out}~~`;
  if (parsed.isHighlight) out = `==${out}==`;
  if (parsed.colorKey && parsed.colorKey !== 'default') {
    out = `<c:${parsed.colorKey}>${out}</c>`;
  }
  if (parsed.align && parsed.align !== 'left') {
    out = `<al:${parsed.align}>${out}</al>`;
  }
  if (parsed.isCode) {
    out = `\u0060${out}\u0060`;
  }
  return out;
}

// Needed above: empty aligned lines persist as `<al:center></al>` and round-trip.

export function parseLine(raw: string, attachments: Attachment[] = []): ParsedLine {
  const trimmed = raw.trim();

  const embedMatch = trimmed.match(/^!\[\[([^[\]]+)\]\]$/);
  if (embedMatch) {
    const target = embedMatch[1].trim();
    const att = attachments.find((a) => a.title.toLowerCase() === target.toLowerCase());
    if (att?.localUri) {
      const isImg = att.fileType === 'image' || (att.mimeType ?? '').startsWith('image/');
      return {
        kind: isImg ? 'image' : 'file',
        text: att.title,
        uri: att.localUri,
        attachment: att,
      };
    }
  }

  const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
  if (imgMatch) {
    return { kind: 'image', text: imgMatch[1], uri: imgMatch[2] };
  }

  const checkMatch = raw.match(/^\s*-\s+\[([ xX])\]\s*(.*)$/);
  if (checkMatch) {
    return {
      kind: 'check',
      checked: checkMatch[1].toLowerCase() === 'x',
      ...unwrapInlineWrappers(checkMatch[2]),
    };
  }

  const hMatch = raw.match(/^(#{1,3})\s+(.*)$/);
  if (hMatch) {
    return {
      kind: 'heading',
      headingLevel: hMatch[1].length as 1 | 2 | 3,
      ...unwrapInlineWrappers(hMatch[2]),
    };
  }

  if (/^\s*-{3,}\s*$/.test(raw)) {
    return { kind: 'divider', text: '' };
  }

  const orderedMatch = raw.match(/^\s*(\d+)\.\s+(.*)$/);
  if (orderedMatch) {
    return {
      kind: 'ordered',
      order: Number(orderedMatch[1]),
      ...unwrapInlineWrappers(orderedMatch[2]),
    };
  }

  const quoteMatch = raw.match(/^>\s+(.*)$/);
  if (quoteMatch) {
    return {
      kind: 'quote',
      ...unwrapInlineWrappers(quoteMatch[1]),
    };
  }

  const bulletMatch = raw.match(/^\s*[-*]\s+(.*)$/);
  if (bulletMatch) {
    return {
      kind: 'bullet',
      ...unwrapInlineWrappers(bulletMatch[1]),
    };
  }

  return { kind: 'paragraph', ...unwrapInlineWrappers(raw) };
}

/** Sets (or removes, with 'left') whole-line alignment. */
export function applyAlignToLine(
  content: string,
  lineIndex: number,
  align: 'left' | 'center' | 'right'
): string {
  const lines = content.split('\n');
  const safeIdx = Math.max(0, Math.min(lineIndex, lines.length - 1));
  const parsed = parseLine(lines[safeIdx] ?? '');
  if (parsed.kind === 'image' || parsed.kind === 'file') return content;
  lines[safeIdx] = serializeLine({ ...parsed, align: align === 'left' ? undefined : align });
  return lines.join('\n');
}

export function serializeLine(parsed: ParsedLine): string {
  const styled = wrapInlineStyles(parsed);
  if (parsed.kind === 'check') return `- [${parsed.checked ? 'x' : ' '}] ${styled}`;
  if (parsed.kind === 'heading') return `${'#'.repeat(parsed.headingLevel ?? 2)} ${styled}`;
  if (parsed.kind === 'quote') return `> ${styled}`;
  if (parsed.kind === 'bullet') return `- ${styled}`;
  if (parsed.kind === 'ordered') return `${parsed.order ?? 1}. ${styled}`;
  if (parsed.kind === 'divider') return '---';
  return styled;
}

export function applyLiveFormatToLine(
  content: string,
  lineIndex: number,
  command: LiveFormatCommand,
  attachments: Attachment[] = []
): string {
  const lines = content.split('\n');
  const safeIdx = Math.max(0, Math.min(lineIndex, lines.length - 1));
  const parsed = parseLine(lines[safeIdx] ?? '', attachments);

  if (command === 'divider') {
    return content;
  }

  if (parsed.kind === 'image' || parsed.kind === 'file') {
    const headingPrefix =
      command === 'h1' ? '# ' : command === 'h2' ? '## ' : command === 'h3' ? '### ' : '## ';
    const prefix =
      command === 'check'
        ? '- [ ] '
        : command === 'heading' || command === 'h1' || command === 'h2' || command === 'h3'
        ? headingPrefix
        : command === 'bullet'
        ? '- '
        : command === 'quote'
        ? '> '
        : command === 'ordered'
        ? '1. '
        : '';
    lines.splice(safeIdx + 1, 0, prefix);
    return lines.join('\n');
  }

  if (command === 'check') {
    lines[safeIdx] = serializeLine({
      ...parsed,
      kind: parsed.kind === 'check' ? 'paragraph' : 'check',
      checked: false,
    });
  } else if (command === 'ordered') {
    lines[safeIdx] = serializeLine({
      ...parsed,
      kind: parsed.kind === 'ordered' ? 'paragraph' : 'ordered',
      order: 1,
    });
  } else if (command === 'h1' || command === 'h2' || command === 'h3') {
    const level: 1 | 2 | 3 = command === 'h1' ? 1 : command === 'h2' ? 2 : 3;
    lines[safeIdx] = serializeLine({
      ...parsed,
      kind: parsed.kind === 'heading' && parsed.headingLevel === level ? 'paragraph' : 'heading',
      headingLevel: level,
    });
  } else if (command === 'heading') {
    lines[safeIdx] = serializeLine({
      ...parsed,
      kind: parsed.kind === 'heading' ? 'paragraph' : 'heading',
      headingLevel: 2,
    });
  } else if (command === 'bullet') {
    lines[safeIdx] = serializeLine({
      ...parsed,
      kind: parsed.kind === 'bullet' ? 'paragraph' : 'bullet',
    });
  } else if (command === 'quote') {
    lines[safeIdx] = serializeLine({
      ...parsed,
      kind: parsed.kind === 'quote' ? 'paragraph' : 'quote',
    });
  } else if (command in INLINE_STYLE_FLAGS) {
    const { flag, placeholder } = INLINE_STYLE_FLAGS[command as keyof typeof INLINE_STYLE_FLAGS];
    const isOn = Boolean(parsed[flag]);
    if (parsed.kind === 'divider') return content;
    // Inline styles need text to attach to: toggling on an empty line is a
    // no-op instead of inserting a visible placeholder word.
    if (!isOn && !(parsed.text && parsed.text.trim())) {
      return content;
    }
    const next: ParsedLine = { ...parsed, [flag]: !isOn };
    if (isOn && next.text === placeholder && !hasAnyInlineStyle(next)) {
      // The line held only the text that was styled: undo restores it empty.
      next.text = '';
    }
    lines[safeIdx] = serializeLine(next);
  }

  return lines.join('\n');
}

const INLINE_STYLE_FLAGS = {
  bold: { flag: 'isBold' as const, placeholder: 'Bold' },
  italic: { flag: 'isItalic' as const, placeholder: 'Italic' },
  underline: { flag: 'isUnderline' as const, placeholder: 'Underlined' },
  strike: { flag: 'isStrike' as const, placeholder: 'Strikethrough' },
  highlight: { flag: 'isHighlight' as const, placeholder: 'Highlight' },
  code: { flag: 'isCode' as const, placeholder: undefined as string | undefined },
};

function hasAnyInlineStyle(parsed: ParsedLine): boolean {
  return Boolean(
    parsed.isBold || parsed.isItalic || parsed.isUnderline || parsed.isStrike || parsed.isHighlight
  );
}

export function applyColorToLine(
  content: string,
  lineIndex: number,
  colorKey: TextColorKey,
  attachments: Attachment[] = []
): string {
  const lines = content.split('\n');
  const safeIdx = Math.max(0, Math.min(lineIndex, lines.length - 1));
  const parsed = parseLine(lines[safeIdx] ?? '', attachments);
  if (parsed.kind === 'image' || parsed.kind === 'file') return content;

  lines[safeIdx] = serializeLine({
    ...parsed,
    colorKey: colorKey === 'default' ? undefined : colorKey,
  });
  return lines.join('\n');
}

export function getActiveLineFormats(
  content: string,
  lineIndex: number,
  attachments: Attachment[] = []
): ActiveLineFormatState {
  const lines = content.split('\n');
  const safeIdx = Math.max(0, Math.min(lineIndex, lines.length - 1));
  const parsed = parseLine(lines[safeIdx] ?? '', attachments);
  return {
    check: parsed.kind === 'check',
    heading: parsed.kind === 'heading',
    headingLevel: parsed.kind === 'heading' ? (parsed.headingLevel ?? 2) : undefined,
    bullet: parsed.kind === 'bullet',
    ordered: parsed.kind === 'ordered',
    order: parsed.kind === 'ordered' ? parsed.order : undefined,
    quote: parsed.kind === 'quote',
    code: Boolean(parsed.isCode),
    bold: Boolean(parsed.isBold),
    italic: Boolean(parsed.isItalic),
    underline: Boolean(parsed.isUnderline),
    strike: Boolean(parsed.isStrike),
    highlight: Boolean(parsed.isHighlight),
    colorKey: parsed.colorKey ?? 'default',
    align: parsed.align ?? 'left',
  };
}
