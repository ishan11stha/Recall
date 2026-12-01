import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Camera,
  CheckSquare,
  Code,
  Highlighter,
  ListOrdered,
  Minus,
  Image as ImageIcon,
  Italic,
  List,
  Paperclip,
  Palette,
  Quote,
  Strikethrough,
  Type,
  Underline,
  X,
} from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { AppText } from '../ui';

export type TextColorKey = 'default' | 'accent' | 'green' | 'amber' | 'red' | 'muted';

export interface FormatAction {
  key:
    | 'check'
    | 'heading'
    | 'h1'
    | 'h2'
    | 'h3'
    | 'bold'
    | 'italic'
    | 'underline'
    | 'strike'
    | 'highlight'
    | 'bullet'
    | 'ordered'
    | 'code'
    | 'divider'
    | 'quote'
    | 'align-left'
    | 'align-center'
    | 'align-right';
}

export interface ActiveFormats {
  check?: boolean;
  heading?: boolean;
  headingLevel?: 1 | 2 | 3;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  highlight?: boolean;
  bullet?: boolean;
  quote?: boolean;
  colorKey?: TextColorKey;
  align?: 'left' | 'center' | 'right';
  ordered?: boolean;
  order?: number;
  code?: boolean;
}

interface MarkdownToolbarProps {
  activeFormats?: ActiveFormats;
  onApply: (action: FormatAction) => void;
  onApplyColor?: (color: TextColorKey) => void;
  onCapturePhoto?: () => void;
  onAttachImage?: () => void;
  onAttachFile?: () => void;
}

/** Secondary "T" strip: reference-app style paged format actions, X closes it. */
const TEXT_ACTIONS: { key: FormatAction['key'] | 'palette'; label: string; Render: (opts: {
  active: boolean;
  color: string;
  accent: string;
}) => React.ReactNode }[] = [
  {
    key: 'h1',
    label: 'Heading 1',
    Render: ({ active, color }) => (
      <AppText variant="label" color="primary" style={[styles.hGlyph, { color, opacity: active ? 1 : 0.9 }]}>
        H1
      </AppText>
    ),
  },
  {
    key: 'h2',
    label: 'Heading 2',
    Render: ({ active, color }) => (
      <AppText variant="label" color="primary" style={[styles.hGlyph, { color, opacity: active ? 1 : 0.9 }]}>
        H2
      </AppText>
    ),
  },
  {
    key: 'h3',
    label: 'Heading 3',
    Render: ({ active, color }) => (
      <AppText variant="label" color="primary" style={[styles.hGlyph, { color, opacity: active ? 1 : 0.9 }]}>
        H3
      </AppText>
    ),
  },
  {
    key: 'underline',
    label: 'Underline',
    Render: ({ color }) => <Underline size={17} color={color} strokeWidth={1.8} />,
  },
  {
    key: 'strike',
    label: 'Strikethrough',
    Render: ({ color }) => <Strikethrough size={17} color={color} strokeWidth={1.8} />,
  },
  {
    key: 'ordered',
    label: 'Numbered list',
    Render: ({ color }) => <ListOrdered size={17} color={color} strokeWidth={1.8} />,
  },
  {
    key: 'code',
    label: 'Inline code',
    Render: ({ color }) => <Code size={17} color={color} strokeWidth={1.8} />,
  },
  {
    key: 'divider',
    label: 'Divider line',
    Render: ({ color }) => <Minus size={17} color={color} strokeWidth={1.8} />,
  },
  {
    key: 'align-left',
    label: 'Align left',
    Render: ({ color }) => <AlignLeft size={17} color={color} strokeWidth={1.8} />,
  },
  {
    key: 'align-center',
    label: 'Align center',
    Render: ({ color }) => <AlignCenter size={17} color={color} strokeWidth={1.8} />,
  },
  {
    key: 'align-right',
    label: 'Align right',
    Render: ({ color }) => <AlignRight size={17} color={color} strokeWidth={1.8} />,
  },
  {
    key: 'palette',
    label: 'Text color and highlight',
    Render: ({ color }) => <Palette size={17} color={color} strokeWidth={1.8} />,
  },
];

export function MarkdownToolbar({
  activeFormats,
  onApply,
  onApplyColor,
  onCapturePhoto,
  onAttachImage,
  onAttachFile,
}: MarkdownToolbarProps) {
  const { colors, radius } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [textBarOpen, setTextBarOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const swatches: { key: TextColorKey; hex: string; label: string }[] = [
    { key: 'default', hex: colors.textPrimary, label: 'Default color' },
    { key: 'accent', hex: colors.accent, label: 'Indigo' },
    { key: 'green', hex: colors.success, label: 'Green' },
    { key: 'amber', hex: colors.warning, label: 'Amber' },
    { key: 'red', hex: colors.danger, label: 'Red' },
    { key: 'muted', hex: colors.textSecondary, label: 'Muted' },
  ];

  const colorActive =
    Boolean(activeFormats?.highlight) ||
    Boolean(activeFormats?.strike) ||
    Boolean(activeFormats?.colorKey && activeFormats.colorKey !== 'default');

  return (
    <View style={{ flexShrink: 0, flexGrow: 0 }}>
      {/* Color & extra-style popover strip (opened from the palette in the T strip) */}
      {paletteOpen ? (
        <View
          style={[
            styles.paletteRow,
            { backgroundColor: colors.surfaceSubtle, borderTopColor: colors.border },
          ]}
        >
          <View style={styles.swatchGroup}>
            {swatches.map((sw) => {
              const isSelected = (activeFormats?.colorKey ?? 'default') === sw.key;
              return (
                <Pressable
                  key={sw.key}
                  accessibilityRole="button"
                  accessibilityLabel={sw.label}
                  onPress={() => {
                    onApplyColor?.(sw.key);
                    setPaletteOpen(false);
                  }}
                  hitSlop={6}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: sw.hex,
                      borderColor: isSelected ? colors.accent : colors.border,
                      borderWidth: isSelected ? 2.5 : 1,
                    },
                  ]}
                />
              );
            })}
          </View>

          <View style={[styles.sep, { backgroundColor: colors.border }]} />

          <View style={styles.extraGroup}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Highlight"
              onPress={() => {
                onApply({ key: 'highlight' });
                setPaletteOpen(false);
              }}
              hitSlop={4}
              style={[
                styles.btn,
                {
                  borderRadius: radius.sm,
                  backgroundColor: activeFormats?.highlight ? colors.warningSoft : 'transparent',
                },
              ]}
            >
              <Highlighter size={16} color={colors.warning} strokeWidth={1.8} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Strikethrough"
              onPress={() => {
                onApply({ key: 'strike' });
                setPaletteOpen(false);
              }}
              hitSlop={4}
              style={[
                styles.btn,
                {
                  borderRadius: radius.sm,
                  backgroundColor: activeFormats?.strike ? colors.accentSoft : 'transparent',
                },
              ]}
            >
              <Strikethrough
                size={16}
                color={activeFormats?.strike ? colors.accent : colors.textPrimary}
                strokeWidth={1.8}
              />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* "T" text-formatting strip, opened from the T button */}
      {textBarOpen ? (
        <View
          style={[
            styles.wrapper,
            { backgroundColor: colors.surfaceSubtle, borderTopColor: colors.border },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.scrollRow}
          >
            {TEXT_ACTIONS.map(({ key, label, Render }) => {
              const isPalette = key === 'palette';
              const active = isPalette
                ? colorActive || paletteOpen
                : Boolean(activeFormats?.[key as keyof ActiveFormats]);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: Boolean(active) }}
                  onPress={() => {
                    if (isPalette) {
                      setPaletteOpen((o) => !o);
                      return;
                    }
                    onApply({ key: key as FormatAction['key'] });
                  }}
                  hitSlop={3}
                  style={({ pressed }) => [
                    styles.btn,
                    styles.textBtn,
                    {
                      backgroundColor: active || pressed ? colors.accentSoft : 'transparent',
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  {Render({
                    active: Boolean(active),
                    color: !isPalette && active ? colors.accent : colors.textPrimary,
                    accent: colors.accent,
                  })}
                </Pressable>
              );
            })}

            <View style={[styles.sep, { backgroundColor: colors.border }]} />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close formatting"
              onPress={() => {
                setPaletteOpen(false);
                setTextBarOpen(false);
              }}
              hitSlop={6}
              style={({ pressed }) => [
                styles.btn,
                {
                  backgroundColor: pressed ? colors.accentSoft : 'transparent',
                  borderRadius: radius.sm,
                },
              ]}
            >
              <X size={19} color={colors.textSecondary} strokeWidth={1.9} />
            </Pressable>
          </ScrollView>
        </View>
      ) : null}

      {/* Camera source options: camera · gallery · attachment */}
      {cameraOpen ? (
        <View
          style={[
            styles.paletteRow,
            { backgroundColor: colors.surfaceSubtle, borderTopColor: colors.border },
          ]}
        >
          {onCapturePhoto ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Take photo with camera"
              onPress={() => {
                setCameraOpen(false);
                onCapturePhoto();
              }}
              style={({ pressed }) => [styles.mediaOption, pressed ? { opacity: 0.6 } : null]}
            >
              <Camera size={15} color={colors.accent} strokeWidth={1.8} />
              <AppText variant="caption" color="secondary">
                Camera
              </AppText>
            </Pressable>
          ) : null}
          {onAttachImage ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose from gallery"
              onPress={() => {
                setCameraOpen(false);
                onAttachImage();
              }}
              style={({ pressed }) => [styles.mediaOption, pressed ? { opacity: 0.6 } : null]}
            >
              <ImageIcon size={15} color={colors.accent} strokeWidth={1.8} />
              <AppText variant="caption" color="secondary">
                Gallery
              </AppText>
            </Pressable>
          ) : null}
          {onAttachFile ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Attach document"
              onPress={() => {
                setCameraOpen(false);
                onAttachFile();
              }}
              style={({ pressed }) => [styles.mediaOption, pressed ? { opacity: 0.6 } : null]}
            >
              <Paperclip size={15} color={colors.accent} strokeWidth={1.8} />
              <AppText variant="caption" color="secondary">
                Attachment
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Persistent bottom action bar: quick formats · T · camera (right) */}
      <View
        style={[
          styles.wrapper,
          styles.bottomBar,
          { backgroundColor: colors.surface, borderTopColor: colors.border },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          style={styles.quickScroll}
          contentContainerStyle={styles.scrollRow}
        >
          <FormatButton
            label="Bold"
            active={Boolean(activeFormats?.bold)}
            onPress={() => onApply({ key: 'bold' })}
            radius={radius.sm}
            pressedColor={colors.accentSoft}
          >
            <Bold size={17} color={activeFormats?.bold ? colors.accent : colors.textPrimary} strokeWidth={2} />
          </FormatButton>

          <FormatButton
            label="Italic"
            active={Boolean(activeFormats?.italic)}
            onPress={() => onApply({ key: 'italic' })}
            radius={radius.sm}
            pressedColor={colors.accentSoft}
          >
            <Italic size={17} color={activeFormats?.italic ? colors.accent : colors.textPrimary} strokeWidth={1.8} />
          </FormatButton>

          <FormatButton
            label="Checkbox"
            active={Boolean(activeFormats?.check)}
            onPress={() => onApply({ key: 'check' })}
            radius={radius.sm}
            pressedColor={colors.accentSoft}
          >
            <CheckSquare
              size={17}
              color={activeFormats?.check ? colors.accent : colors.textPrimary}
              strokeWidth={activeFormats?.check ? 2.2 : 1.8}
            />
          </FormatButton>

          <FormatButton
            label="Bullet list"
            active={Boolean(activeFormats?.bullet)}
            onPress={() => onApply({ key: 'bullet' })}
            radius={radius.sm}
            pressedColor={colors.accentSoft}
          >
            <List size={17} color={activeFormats?.bullet ? colors.accent : colors.textPrimary} strokeWidth={1.8} />
          </FormatButton>

          <FormatButton
            label="Quote"
            active={Boolean(activeFormats?.quote)}
            onPress={() => onApply({ key: 'quote' })}
            radius={radius.sm}
            pressedColor={colors.accentSoft}
          >
            <Quote size={17} color={activeFormats?.quote ? colors.accent : colors.textPrimary} strokeWidth={1.8} />
          </FormatButton>
        </ScrollView>

        <View style={[styles.sep, { backgroundColor: colors.border }]} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Text formatting"
          accessibilityState={{ selected: textBarOpen }}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setCameraOpen(false);
            setTextBarOpen((o) => !o);
          }}
          hitSlop={3}
          style={({ pressed }) => [
            styles.btn,
            {
              backgroundColor: textBarOpen || pressed ? colors.accentSoft : 'transparent',
              borderRadius: radius.sm,
            },
          ]}
        >
          <Type
            size={18}
            color={textBarOpen ? colors.accent : colors.textPrimary}
            strokeWidth={1.9}
          />
        </Pressable>

        <View style={[styles.sep, { backgroundColor: colors.border }]} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Insert media"
          accessibilityState={{ selected: cameraOpen }}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setTextBarOpen(false);
            setPaletteOpen(false);
            setCameraOpen((o) => !o);
          }}
          hitSlop={3}
          style={({ pressed }) => [
            styles.btn,
            {
              backgroundColor: cameraOpen || pressed ? colors.accentSoft : 'transparent',
              borderRadius: radius.sm,
            },
          ]}
        >
          <Camera
            size={18}
            color={cameraOpen ? colors.accent : colors.textPrimary}
            strokeWidth={1.9}
          />
        </Pressable>
      </View>
    </View>
  );
}

interface FormatButtonProps {
  label: string;
  active?: boolean;
  onPress: () => void;
  radius: number;
  pressedColor: string;
  children: React.ReactNode;
}

function FormatButton({ label, active, onPress, radius, pressedColor, children }: FormatButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active) }}
      onPress={onPress}
      hitSlop={3}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: active || pressed ? pressedColor : 'transparent',
          borderRadius: radius,
        },
      ]}
    >
      {children}
    </Pressable>
  );
}



const styles = StyleSheet.create({
  paletteRow: {
    height: 40,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  swatchGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  swatch: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
  },
  extraGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  wrapper: {
    height: 46,
    borderTopWidth: 1,
    justifyContent: 'center',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  quickScroll: {
    flex: 1,
  },
  mediaOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  scrollRow: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingHorizontal: 6,
    gap: 2,
  },
  btn: {
    width: 32,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBtn: {
    minWidth: 40,
  },
  sep: {
    width: 1,
    height: 18,
  },
  hGlyph: {
    fontSize: 13,
    fontWeight: '700',
  },
});
