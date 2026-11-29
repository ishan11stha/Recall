import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH } from '../../src/theme/tokens';
import { useAppStore } from '../../src/stores/useAppStore';
import { getDatabase } from '../../src/database/client';
import { listNotes } from '../../src/database/repositories/notesRepo';
import { listTags } from '../../src/database/repositories/tagsRepo';
import { OrbitalMindMap } from '../../src/features/connections/OrbitalMindMap';
import { FieldConstellationView } from '../../src/features/connections/FieldConstellationView';
import type { Tag } from '../../src/types/models';
import { AppText, Chip } from '../../src/components/ui';

type MindMapViewMode = 'orbit' | 'field';

export default function MindMapTabScreen() {
  const params = useLocalSearchParams<{ focusNoteId?: string }>();
  const router = useRouter();
  const { colors, radius } = useTheme();
  const dataVersion = useAppStore((s) => s.dataVersion);

  const [viewMode, setViewMode] = useState<MindMapViewMode>('orbit');
  const [focusNoteId, setFocusNoteId] = useState<string | null>(
    params.focusNoteId ?? null
  );
  const appliedParamRef = useRef<string | undefined>(params.focusNoteId);
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);

  const ensureFocus = useCallback(async () => {
    const db = await getDatabase();
    const [notes, allTags] = await Promise.all([
      listNotes(db, { limit: 250 }),
      listTags(db),
    ]);
    const activeTags = allTags.filter((t) => (t.noteCount ?? 0) > 0);
    setTags(activeTags);
    setSelectedTagId((prev) =>
      prev && !activeTags.some((t) => t.id === prev) ? null : prev
    );

    if (notes.length === 0) {
      setFocusNoteId(null);
      return;
    }

    // Only apply route param when it newly changes so it never hijacks user drill-downs
    let preferred = focusNoteId;
    if (params.focusNoteId && params.focusNoteId !== appliedParamRef.current) {
      appliedParamRef.current = params.focusNoteId;
      preferred = params.focusNoteId;
    }

    if (preferred && notes.some((n) => n.id === preferred)) {
      if (preferred !== focusNoteId) setFocusNoteId(preferred);
      return;
    }
    setFocusNoteId(notes[0].id);
  }, [focusNoteId, params.focusNoteId]);

  useFocusEffect(
    useCallback(() => {
      void ensureFocus();
    }, [ensureFocus])
  );

  useEffect(() => {
    if (dataVersion > 0) {
      void Promise.resolve().then(() => ensureFocus());
    }
  }, [dataVersion, ensureFocus]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <AppText variant="display">Mind Map</AppText>

        {/* Minimal Segmented Toggle: Orbit | Field */}
        <View
          style={[
            styles.modeSwitch,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: colors.border,
              borderRadius: radius.full,
            },
          ]}
        >
          {(
            [
              { key: 'orbit', label: 'Orbit' },
              { key: 'field', label: 'Field' },
            ] as const
          ).map((tab) => {
            const active = viewMode === tab.key;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setViewMode(tab.key)}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor: active ? colors.surface : 'transparent',
                    borderRadius: radius.full,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  color={active ? 'primary' : 'tertiary'}
                  style={{ fontWeight: active ? '600' : '500' }}
                >
                  {tab.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {viewMode === 'field' && tags.length > 0 ? (
        <View style={styles.tagStrip}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Chip label="All" selected={selectedTagId === null} onPress={() => setSelectedTagId(null)} />
            {tags.map((t) => (
              <Chip
                key={t.id}
                label={`#${t.name}`}
                selected={selectedTagId === t.id}
                onPress={() => setSelectedTagId(selectedTagId === t.id ? null : t.id)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.body}>
        {viewMode === 'orbit' ? (
          <OrbitalMindMap
            focusNoteId={focusNoteId}
            onChangeFocus={(nextId) => setFocusNoteId(nextId)}
            onOpenNote={(noteId) => router.push(`/notes/${noteId}`)}
            onOpenReview={() => router.push('/flashcards/session')}
          />
        ) : (
          <FieldConstellationView
            selectedTagId={selectedTagId}
            onFocusInOrbit={(noteId) => {
              setFocusNoteId(noteId);
              setViewMode('orbit');
            }}
            onOpenNote={(noteId) => router.push(`/notes/${noteId}`)}
            onCreateNote={() => router.push('/notes/new')}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 10,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  modeSwitch: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderWidth: 1,
    gap: 2,
  },
  modeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  tagStrip: {
    paddingHorizontal: 22,
    paddingBottom: 8,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  body: {
    flex: 1,
    paddingHorizontal: 22,
    paddingBottom: 18,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
});
