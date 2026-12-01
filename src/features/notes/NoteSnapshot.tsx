import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { FileText } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { formatDateAndTime } from '../../utils/id';
import { parseLine } from '../../components/editor/blockLineCodec';
import { MarkdownRenderer } from '../../components/editor/MarkdownRenderer';
import type { Attachment, ISODateString } from '../../types/models';
import { AppText } from '../../components/ui';

interface NoteSnapshotProps {
  title: string;
  content: string;
  attachments: Attachment[];
  createdAt: ISODateString | null;
}

/**
 * Clean, read-only rendering of a note used for "Share note as picture".
 * Captured off-screen so the shared image contains only the note itself —
 * no keyboard, toolbar, caret, or formatting bar.
 */
export function NoteSnapshot({ title, content, attachments, createdAt }: NoteSnapshotProps) {
  const { colors, fonts } = useTheme();
  const lines = content.split('\n');

  return (
    <View style={styles.card}>
      {title.trim() ? <AppText variant="h1">{title}</AppText> : null}
      <AppText variant="caption" color="tertiary" style={styles.meta}>
        {formatDateAndTime(createdAt)} | {content.length}{' '}
        {content.length === 1 ? 'character' : 'characters'}
      </AppText>

      <View style={styles.body}>
        {lines.map((raw, idx) => {
          const parsed = parseLine(raw, attachments);

          if (parsed.kind === 'divider') {
            return (
              <View
                key={idx}
                style={[styles.rule, { backgroundColor: colors.borderStrong }]}
              />
            );
          }

          if (parsed.kind === 'image' && parsed.uri) {
            return (
              <Image
                key={idx}
                source={{ uri: parsed.uri }}
                style={[styles.image, { backgroundColor: colors.surfaceSubtle }]}
                resizeMode="contain"
              />
            );
          }

          if (parsed.kind === 'file' && parsed.uri) {
            return (
              <View key={idx} style={[styles.fileRow, { borderColor: colors.border }]}>
                <FileText size={15} color={colors.accent} strokeWidth={1.8} />
                <AppText variant="bodySmall" numberOfLines={1} style={{ flex: 1 }}>
                  {parsed.text}
                </AppText>
              </View>
            );
          }

          if (parsed.kind === 'heading') {
            const size = parsed.headingLevel === 1 ? 24 : parsed.headingLevel === 3 ? 17 : 20;
            return (
              <AppText
                key={idx}
                variant="h3"
                style={{
                  fontFamily: fonts.serifMedium,
                  fontSize: size,
                  lineHeight: size + 7,
                  marginTop: idx === 0 ? 0 : 10,
                }}
              >
                {parsed.text}
              </AppText>
            );
          }

          if (parsed.kind === 'quote') {
            return (
              <View
                key={idx}
                style={[styles.quoteRow, { borderLeftColor: colors.accent }]}
              >
                <MarkdownRenderer content={parsed.text} />
              </View>
            );
          }

          if (parsed.kind === 'check') {
            return (
              <View key={idx} style={styles.listRow}>
                <AppText variant="body" color="accent" style={styles.listMarker}>
                  {parsed.checked ? '✓' : '○'}
                </AppText>
                <AppText
                  variant="body"
                  color={parsed.checked ? 'secondary' : 'primary'}
                  style={parsed.checked ? styles.checkedText : undefined}
                >
                  {parsed.text}
                </AppText>
              </View>
            );
          }

          if (parsed.kind === 'bullet') {
            return (
              <View key={idx} style={styles.listRow}>
                <AppText variant="body" color="secondary" style={styles.listMarker}>
                  •
                </AppText>
                <MarkdownRenderer content={parsed.text} />
              </View>
            );
          }

          if (parsed.kind === 'ordered') {
            return (
              <View key={idx} style={styles.listRow}>
                <AppText
                  variant="bodySmall"
                  color="secondary"
                  tabular
                  style={[styles.listMarker, styles.orderedMarker]}
                >
                  {parsed.order ?? 1}.
                </AppText>
                <MarkdownRenderer content={parsed.text} />
              </View>
            );
          }

          return <MarkdownRenderer key={idx} content={raw} />;
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 6, gap: 6 },
  meta: { marginTop: 2 },
  body: { gap: 2, marginTop: 8 },
  rule: { height: 1, marginVertical: 10, borderRadius: 1 },
  image: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: 10,
    marginTop: 6,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
  },
  quoteRow: {
    borderLeftWidth: 2.5,
    paddingLeft: 12,
    paddingVertical: 2,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 1,
  },
  listMarker: { width: 18, marginTop: 1 },
  orderedMarker: { textAlign: 'right' },
  checkedText: { textDecorationLine: 'line-through' },
});
