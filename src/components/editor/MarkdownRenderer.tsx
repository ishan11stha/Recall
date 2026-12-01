import React from 'react';
import { Linking, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { isSafeExternalUrl } from '../../utils/id';
import { AppText } from '../ui/AppText';

interface MarkdownRendererProps {
  content: string;
  onPressWikilink?: (targetTitle: string) => void;
  onPressLink?: (url: string) => void;
}

interface InlineContext {
  baseColor: string;
  accentColor: string;
  accentSoft: string;
  warningSoft: string;
  codeBg: string;
  monoFont: string;
  onPressWikilink?: (targetTitle: string) => void;
  onPressLink?: (url: string) => void;
}

function renderInlineSpans(line: string, ctx: InlineContext): React.ReactNode[] {
  const regex =
    /(\[\[[^[\]]+\]\]|==[^=]+==|~~[^~]+~~|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|<u>[^<]+<\/u>|`[^`]+`|\[[^\]]+\]\([^)]+\)|(?:^|\s)#[a-zA-Z][a-zA-Z0-9_-]*)/g;
  const parts = line.split(regex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('[[') && part.endsWith(']]')) {
      const inner = part.slice(2, -2);
      const [rawTarget, rawAlias] = inner.split('|');
      const target = rawTarget.trim();
      const label = (rawAlias ?? rawTarget).trim();
      return (
        <Text
          key={idx}
          onPress={ctx.onPressWikilink ? () => ctx.onPressWikilink?.(target) : undefined}
          style={{
            color: ctx.accentColor,
            backgroundColor: ctx.accentSoft,
            fontWeight: '600',
          }}
        >
          {` ${label} `}
        </Text>
      );
    }

    if (part.startsWith('==') && part.endsWith('==')) {
      return (
        <Text key={idx} style={{ backgroundColor: ctx.warningSoft, color: ctx.baseColor }}>
          {part.slice(2, -2)}
        </Text>
      );
    }

    if (part.startsWith('~~') && part.endsWith('~~')) {
      return (
        <Text
          key={idx}
          style={{ textDecorationLine: 'line-through', color: ctx.baseColor, opacity: 0.65 }}
        >
          {part.slice(2, -2)}
        </Text>
      );
    }

    if (
      (part.startsWith('**') && part.endsWith('**') && part.length > 4) ||
      (part.startsWith('__') && part.endsWith('__') && part.length > 4)
    ) {
      return (
        <Text key={idx} style={{ fontWeight: '700', color: ctx.baseColor }}>
          {part.slice(2, -2)}
        </Text>
      );
    }

    if (
      (part.startsWith('*') && part.endsWith('*') && part.length > 2) ||
      (part.startsWith('_') && part.endsWith('_') && part.length > 2)
    ) {
      return (
        <Text key={idx} style={{ fontStyle: 'italic', color: ctx.baseColor }}>
          {part.slice(1, -1)}
        </Text>
      );
    }

    if (part.startsWith('<u>') && part.endsWith('</u>')) {
      return (
        <Text key={idx} style={{ textDecorationLine: 'underline', color: ctx.baseColor }}>
          {part.slice(3, -4)}
        </Text>
      );
    }

    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <Text
          key={idx}
          style={{
            fontFamily: ctx.monoFont,
            backgroundColor: ctx.codeBg,
            color: ctx.baseColor,
            fontSize: 13,
          }}
        >
          {` ${part.slice(1, -1)} `}
        </Text>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, url] = linkMatch;
      return (
        <Text
          key={idx}
          style={{ color: ctx.accentColor, textDecorationLine: 'underline' }}
          onPress={() => {
            if (ctx.onPressLink) {
              ctx.onPressLink(url);
            } else if (isSafeExternalUrl(url)) {
              Linking.openURL(url).catch(() => {});
            }
          }}
        >
          {label}
        </Text>
      );
    }

    if (/^\s?#[a-zA-Z][a-zA-Z0-9_-]*$/.test(part)) {
      const leadingSpace = part.startsWith(' ') ? ' ' : '';
      const tagText = part.trim();
      return (
        <Text key={idx}>
          {leadingSpace}
          <Text style={{ color: ctx.accentColor, fontWeight: '500' }}>{tagText}</Text>
        </Text>
      );
    }

    return <Text key={idx}>{part}</Text>;
  });
}

/**
 * Renders inline rich tokens ([[wikilinks]], [links](url), #tags, inline styles)
 * for unfocused paragraph lines inside LiveBlockEditor.
 */
export function MarkdownRenderer({
  content,
  onPressWikilink,
  onPressLink,
}: MarkdownRendererProps) {
  const { colors, fonts } = useTheme();

  const alignMatch = content.match(/^<al:(left|center|right)>([\s\S]*)<\/al>$/);
  const align = alignMatch ? (alignMatch[1] as 'left' | 'center' | 'right') : null;
  let lineContent = alignMatch ? alignMatch[2] : content;

  if (/^\s*-{3,}\s*$/.test(lineContent)) {
    return <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 10, width: '100%' }} />;
  }

  // Whole-line color tag (<c:key>…</c>) — resolve to a theme color.
  let baseColor = colors.textPrimary;
  const colorMatch = lineContent.match(/^<c:(accent|green|amber|red|muted)>([\s\S]*)<\/c>$/);
  if (colorMatch) {
    lineContent = colorMatch[2];
    baseColor =
      colorMatch[1] === 'accent'
        ? colors.accent
        : colorMatch[1] === 'green'
        ? colors.success
        : colorMatch[1] === 'amber'
        ? colors.warning
        : colorMatch[1] === 'red'
        ? colors.danger
        : colors.textSecondary;
  }

  const inlineCtx: InlineContext = {
    baseColor,
    accentColor: colors.accent,
    accentSoft: colors.accentSoft,
    warningSoft: colors.warningSoft,
    codeBg: colors.surfaceSubtle,
    monoFont: fonts.monoRegular,
    onPressWikilink,
    onPressLink,
  };

  return (
    <AppText
      variant="body"
      style={{
        paddingVertical: 3,
        textAlign: align ?? undefined,
        alignSelf: align === 'center' ? 'center' : align === 'right' ? 'flex-end' : undefined,
      }}
    >
      {renderInlineSpans(lineContent, inlineCtx)}
    </AppText>
  );
}
