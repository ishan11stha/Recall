import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { FileText, X } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import type { Attachment } from '../../types/models';
import { formatBytes } from '../../utils/id';
import { AppText } from '../ui/AppText';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  applyAlignToLine,
  applyColorToLine,
  applyLiveFormatToLine,
  getActiveLineFormats,
  parseLine,
  serializeLine,
  type ActiveLineFormatState,
  type LiveFormatCommand,
  type ParsedLine,
} from './blockLineCodec';

export {
  applyAlignToLine,
  applyColorToLine,
  applyLiveFormatToLine,
  getActiveLineFormats,
  type ActiveLineFormatState,
  type LiveFormatCommand,
};

interface LiveBlockEditorProps {
  content: string;
  attachments: Attachment[];
  activeLineIndex: number;
  onActiveLineChange: (index: number) => void;
  onChangeContent: (next: string) => void;
  onOpenWikilink: (title: string) => void;
  onOpenLink: (url: string) => void;
  onRemoveAttachmentByTitle?: (title: string) => void;
  onAppendLine?: () => void;
}

function InlineResponsiveImage({
  uri,
  onOpen,
  onRemove,
}: {
  uri: string;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const { colors, radius } = useTheme();
  const [aspectRatio, setAspectRatio] = useState(4 / 3);

  useEffect(() => {
    let active = true;
    Image.getSize(
      uri,
      (w, h) => {
        if (active && w > 0 && h > 0) {
          setAspectRatio(Math.max(0.55, Math.min(2.2, w / h)));
        }
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [uri]);

  return (
    <View style={{ marginVertical: 10, position: 'relative' }}>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel="Open image"
        onPress={onOpen}
      >
        <Image
          source={{ uri }}
          style={{
            width: '100%',
            aspectRatio,
            maxHeight: 420,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceSubtle,
          }}
          resizeMode="contain"
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Remove image"
        onPress={onRemove}
        style={[styles.removeBadge, { backgroundColor: colors.overlay }]}
        hitSlop={8}
      >
        <X size={13} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

// Parsing every line on every keystroke is O(n) with expensive regexes and
// makes large pastes (17k+ chars) lag. Raw line strings are immutable between
// edits, so parsed results are cached by exact string; the cache resets when
// the attachments array identity changes (embeds resolve against it).
let parseCacheOwner: Attachment[] | null = null;
let parseCacheStore = new Map<string, ParsedLine>();

function parseCached(raw: string, attachments: Attachment[]): ParsedLine {
  if (parseCacheOwner !== attachments) {
    parseCacheOwner = attachments;
    parseCacheStore = new Map();
  }
  const hit = parseCacheStore.get(raw);
  if (hit) return hit;
  const parsed = parseLine(raw, attachments);
  if (parseCacheStore.size > 3000) parseCacheStore = new Map();
  parseCacheStore.set(raw, parsed);
  return parsed;
}

export function LiveBlockEditor({
  content,
  attachments,
  activeLineIndex,
  onActiveLineChange,
  onChangeContent,
  onOpenWikilink,
  onOpenLink,
  onRemoveAttachmentByTitle,
  onAppendLine,
}: LiveBlockEditorProps) {
  const { colors, fonts, fontScale, radius } = useTheme();
  const inputRefs = useRef<Map<number, React.ComponentRef<typeof TextInput>>>(new Map());
  const [pendingFocusIndex, setPendingFocusIndex] = useState<number | null>(null);

  const lines = content.split('\n');

  useEffect(() => {
    if (pendingFocusIndex === null) return;
    const ref = inputRefs.current.get(pendingFocusIndex);
    if (ref) {
      ref.focus();
      setPendingFocusIndex(null);
    }
  }, [pendingFocusIndex, lines.length]);

  const resolveTextColor = (parsed: ParsedLine, fallback: string): string => {
    switch (parsed.colorKey) {
      case 'accent':
        return colors.accent;
      case 'green':
        return colors.success;
      case 'amber':
        return colors.warning;
      case 'red':
        return colors.danger;
      case 'muted':
        return colors.textSecondary;
      default:
        return fallback;
    }
  };

  const buildInlineStyle = (parsed: ParsedLine, fallbackColor: string): TextStyle => {
    const deco =
      parsed.isUnderline && (parsed.isStrike || parsed.checked)
        ? 'underline line-through'
        : parsed.isUnderline
        ? 'underline'
        : parsed.isStrike || parsed.checked
        ? 'line-through'
        : 'none';

    return {
      fontFamily: parsed.isCode
        ? fonts.monoRegular
        : parsed.isBold
        ? fonts.sansBold
        : fonts.sansRegular,
      fontWeight: parsed.isBold ? '700' : '400',
      fontStyle: parsed.isItalic || parsed.kind === 'quote' ? 'italic' : 'normal',
      textDecorationLine: deco,
      color: resolveTextColor(parsed, fallbackColor),
      backgroundColor: parsed.isHighlight ? colors.warningSoft : 'transparent',
    };
  };

  const updateLine = (idx: number, nextRaw: string) => {
    const copy = [...lines];
    copy[idx] = nextRaw;
    onChangeContent(copy.join('\n'));
  };

  const removeLine = (idx: number, attTitle?: string) => {
    const copy = lines.filter((_, i) => i !== idx);
    onChangeContent(copy.join('\n'));
    if (attTitle) onRemoveAttachmentByTitle?.(attTitle);
  };

  const handleTextChange = (idx: number, parsed: ParsedLine, newText: string) => {
    if (newText.includes('\n')) {
      const [before, ...rest] = newText.split('\n');
      const after = rest.join('\n');
      const copy = [...lines];

      if (
        (parsed.kind === 'check' ||
          parsed.kind === 'bullet' ||
          parsed.kind === 'ordered' ||
          parsed.kind === 'quote') &&
        before.trim() === '' &&
        after === ''
      ) {
        copy[idx] = '';
        onChangeContent(copy.join('\n'));
        return;
      }

      copy[idx] = serializeLine({ ...parsed, text: before });
      const nextLine =
        parsed.kind === 'check'
          ? `- [ ] ${after}`
          : parsed.kind === 'bullet'
          ? `- ${after}`
          : parsed.kind === 'ordered'
          ? `${(parsed.order ?? 1) + 1}. ${after}`
          : after;
      copy.splice(idx + 1, 0, nextLine);
      onChangeContent(copy.join('\n'));
      onActiveLineChange(idx + 1);
      setPendingFocusIndex(idx + 1);
      if (idx >= lines.length - 2) {
        onAppendLine?.();
      }
      return;
    }

    updateLine(idx, serializeLine({ ...parsed, text: newText }));
  };

  const handleKeyPress = (idx: number, parsed: ParsedLine, key: string) => {
    if (key !== 'Backspace' || parsed.text.length > 0) return;

    if (
      parsed.kind === 'check' ||
      parsed.kind === 'heading' ||
      parsed.kind === 'bullet' ||
      parsed.kind === 'ordered' ||
      parsed.kind === 'quote'
    ) {
      updateLine(idx, '');
      return;
    }

    if (idx > 0) {
      inputRefs.current.get(idx - 1)?.focus();
      const copy = lines.filter((_, i) => i !== idx);
      onChangeContent(copy.join('\n'));
      onActiveLineChange(idx - 1);
      setPendingFocusIndex(idx - 1);
    }
  };

  const baseFontSize = Math.round(16 * fontScale);
  const baseLineHeight = Math.round(24 * fontScale);

  return (
    <View style={styles.container}>
      {lines.map((rawLine, idx) => {
        const parsed = parseCached(rawLine, attachments);
        const isFocused = idx === activeLineIndex;

        if (parsed.kind === 'image' && parsed.uri) {
          return (
            <InlineResponsiveImage
              key={`img-${idx}`}
              uri={parsed.uri}
              onOpen={() => onOpenLink(parsed.uri!)}
              onRemove={() => removeLine(idx, parsed.attachment?.title)}
            />
          );
        }

        if (parsed.kind === 'file' && parsed.uri && parsed.attachment) {
          const att = parsed.attachment;
          return (
            <View
              key={`file-${idx}`}
              style={[
                styles.fileCard,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.sm },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open file ${att.title}`}
                onPress={() => onOpenLink(parsed.uri!)}
                style={styles.fileMain}
              >
                <FileText size={16} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <AppText variant="bodySmall" numberOfLines={1}>
                    {att.title}
                  </AppText>
                  <AppText variant="caption" color="tertiary" tabular>
                    {formatBytes(att.fileSizeBytes)}
                  </AppText>
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Remove file" onPress={() => removeLine(idx, att.title)} hitSlop={8}>
                <X size={15} color={colors.textTertiary} />
              </Pressable>
            </View>
          );
        }

        // --- Performance: for very long notes, collapse lines far from the
        // cursor; tapping a collapsed row jumps the window to it.
        if (lines.length > 300 && Math.abs(idx - activeLineIndex) > 120) {
          return (
            <Pressable
              key={`skip-${idx}`}
              accessibilityRole="button"
              accessibilityLabel={`Show line ${idx + 1}`}
              onPress={() => {
                onActiveLineChange(idx);
                setPendingFocusIndex(idx);
              }}
              style={{ paddingVertical: 5 }}
            >
              <AppText variant="caption" color="tertiary" tabular>
                ··· line {idx + 1}
              </AppText>
            </Pressable>
          );
        }

        // --- Performance: large pastes can create hundreds of lines. Rendering
        // a multiline TextInput per line lags badly, so only the ACTIVE line
        // gets an input; every other line renders as a cheap read-only row.
        if (!isFocused) {
          const focusLine = () => {
            onActiveLineChange(idx);
            setPendingFocusIndex(idx);
          };

          if (parsed.kind === 'heading') {
            const readSize = parsed.headingLevel === 1 ? 24 : parsed.headingLevel === 3 ? 17 : 20;
            return (
              <Pressable
                key={`line-${idx}`}
                accessibilityRole="button"
                accessibilityLabel={`Edit line ${idx + 1}`}
                onPress={focusLine}
                style={{ paddingVertical: 3, marginTop: idx === 0 ? 0 : 6 }}
              >
                <AppText
                  variant="h3"
                  style={{
                    fontFamily: fonts.serifMedium,
                    fontSize: Math.round(readSize * fontScale),
                    lineHeight: Math.round((readSize + 7) * fontScale),
                    color: resolveTextColor(parsed, colors.textPrimary),
                  }}
                >
                  {parsed.text}
                </AppText>
              </Pressable>
            );
          }

          if (parsed.kind === 'check') {
            return (
              <View key={`line-${idx}`} style={styles.rowBlock}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: Boolean(parsed.checked) }}
                  accessibilityLabel="Toggle checkbox"
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    updateLine(idx, serializeLine({ ...parsed, checked: !parsed.checked }));
                  }}
                  hitSlop={8}
                  style={[
                    styles.checkbox,
                    {
                      borderColor: parsed.checked ? colors.accent : colors.borderStrong,
                      backgroundColor: parsed.checked ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  {parsed.checked ? (
                    <AppText variant="caption" color="inverse" style={{ fontSize: 10, lineHeight: 12 }}>
                      ✓
                    </AppText>
                  ) : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit line ${idx + 1}`}
                  onPress={focusLine}
                  style={{ flex: 1 }}
                >
                  <AppText
                    variant="body"
                    color={parsed.checked ? 'secondary' : 'primary'}
                    style={parsed.checked ? { textDecorationLine: 'line-through' } : undefined}
                  >
                    {parsed.text}
                  </AppText>
                </Pressable>
              </View>
            );
          }

          // For list/quote rows, re-serialize as a paragraph so alignment and
          // color tags survive into the read-only renderer.
          const readContent =
            parsed.kind === 'paragraph' ? rawLine : serializeLine({ ...parsed, kind: 'paragraph' });

          return (
            <Pressable
              key={`md-${idx}`}
              accessibilityRole="button"
              accessibilityLabel={`Edit line ${idx + 1}`}
              onPress={focusLine}
              style={[
                parsed.kind === 'bullet' || parsed.kind === 'ordered' || parsed.kind === 'quote'
                  ? styles.rowBlock
                  : null,
                parsed.kind === 'quote'
                  ? [
                      styles.quoteBlock,
                      { borderLeftColor: colors.accent, backgroundColor: colors.surfaceSubtle },
                    ]
                  : null,
                { paddingVertical: 2 },
              ]}
            >
              {parsed.kind === 'bullet' || parsed.kind === 'ordered' || parsed.kind === 'quote' ? (
                <AppText variant="body" color="secondary" style={{ width: 16, marginTop: 2 }}>
                  {parsed.kind === 'bullet' ? '•' : parsed.kind === 'ordered' ? `${parsed.order ?? 1}.` : '❝'}
                </AppText>
              ) : null}
              <MarkdownRenderer
                content={readContent}
                onPressWikilink={onOpenWikilink}
                onPressLink={onOpenLink}
              />
            </Pressable>
          );
        }

        const isHeading = parsed.kind === 'heading';
        const hSize = parsed.headingLevel === 1 ? 24 : parsed.headingLevel === 3 ? 17 : 20;
        const containerStyle =
          parsed.kind === 'check' || parsed.kind === 'bullet'
            ? styles.rowBlock
            : parsed.kind === 'quote'
            ? [styles.quoteBlock, { borderLeftColor: colors.accent, backgroundColor: colors.surfaceSubtle }]
            : styles.plainBlock;

        const textAlignStyle: TextStyle = parsed.align === 'center'
          ? { textAlign: 'center' }
          : parsed.align === 'right'
          ? { textAlign: 'right' }
          : {};

        const inputStyle: TextStyle[] = isHeading
          ? [
              styles.lineInput,
              {
                fontFamily: fonts.serifMedium,
                fontSize: Math.round(hSize * fontScale),
                lineHeight: Math.round((hSize + 7) * fontScale),
                color: resolveTextColor(parsed, colors.textPrimary),
                paddingVertical: 4,
                marginTop: 6,
                ...textAlignStyle,
              },
            ]
          : [
              styles.lineInput,
              {
                fontSize: baseFontSize,
                lineHeight: baseLineHeight,
                paddingVertical: parsed.kind === 'paragraph' ? 3 : 0,
                paddingHorizontal: parsed.kind === 'paragraph' && parsed.isHighlight ? 4 : 0,
                borderRadius: parsed.kind === 'paragraph' && parsed.isHighlight ? 4 : 0,
                ...textAlignStyle,
              },
              buildInlineStyle(
                parsed,
                parsed.kind === 'check' && parsed.checked
                  ? colors.textSecondary
                  : parsed.kind === 'quote'
                  ? colors.textSecondary
                  : colors.textPrimary
              ),
            ];

        if (parsed.kind === 'divider') {
          return (
            <View
              key={`divider-${idx}`}
              style={[styles.dividerRow, isFocused ? styles.dividerFocused : null]}
            >
              <View style={[styles.dividerLine, { backgroundColor: colors.borderStrong }]} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove divider"
                onPress={() => removeLine(idx)}
                hitSlop={8}
              >
                <X size={13} color={colors.textTertiary} />
              </Pressable>
            </View>
          );
        }

        return (
          <View key={`line-${idx}`} style={containerStyle}>
            {parsed.kind === 'check' ? (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: Boolean(parsed.checked) }}
                accessibilityLabel="Toggle checkbox"
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  updateLine(idx, serializeLine({ ...parsed, checked: !parsed.checked }));
                }}
                hitSlop={8}
                style={[
                  styles.checkbox,
                  {
                    borderColor: parsed.checked ? colors.accent : colors.borderStrong,
                    backgroundColor: parsed.checked ? colors.accent : 'transparent',
                  },
                ]}
              >
                {parsed.checked ? (
                  <AppText variant="caption" color="inverse" style={{ fontSize: 10, lineHeight: 12 }}>
                    ✓
                  </AppText>
                ) : null}
              </Pressable>
            ) : parsed.kind === 'bullet' ? (
              <AppText variant="body" color="secondary" style={{ width: 16, marginTop: 2 }}>
                •
              </AppText>
            ) : parsed.kind === 'ordered' ? (
              <AppText
                variant="bodySmall"
                color="secondary"
                tabular
                style={{ width: 22, marginTop: 2, textAlign: 'right' }}
              >
                {parsed.order ?? 1}.
              </AppText>
            ) : null}

            <TextInput
              key="input"
              ref={(el) => {
                if (el) inputRefs.current.set(idx, el);
                else inputRefs.current.delete(idx);
              }}
              value={parsed.text}
              onFocus={() => onActiveLineChange(idx)}
              onChangeText={(t) => handleTextChange(idx, parsed, t)}
              onKeyPress={(e) => handleKeyPress(idx, parsed, e.nativeEvent.key)}
              multiline
              blurOnSubmit={false}
              style={inputStyle}
            />
          </View>
        );
      })}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add a new block"
        onPress={() => {
          const lastIdx = lines.length - 1;
          const lastParsed = parseLine(lines[lastIdx] ?? '', attachments);
          if (lastParsed.kind === 'image' || lastParsed.kind === 'file') {
            onChangeContent(`${content}\n`);
            onActiveLineChange(lines.length);
            setPendingFocusIndex(lines.length);
          } else {
            onActiveLineChange(lastIdx);
            inputRefs.current.get(lastIdx)?.focus();
          }
        }}
        style={{ minHeight: 160 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 2, marginTop: 8 },
  plainBlock: { flexDirection: 'row', alignItems: 'flex-start' },
  rowBlock: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 3 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    marginTop: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineInput: { flex: 1, paddingVertical: 0 },
  quoteBlock: {
    borderLeftWidth: 3,
    paddingLeft: 12,
    paddingVertical: 8,
    paddingRight: 10,
    marginVertical: 4,
    borderRadius: 4,
  },
  removeBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    marginVertical: 6,
  },
  fileMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  dividerFocused: { opacity: 0.95 },
  dividerLine: { flex: 1, height: 1, borderRadius: 1 },
});
