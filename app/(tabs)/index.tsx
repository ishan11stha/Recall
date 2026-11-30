import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { CheckSquare, FilePlus2, Folder, Image as ImageIcon, Moon, Pin, Search, Settings, Sun, X } from 'lucide-react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH } from '../../src/theme/tokens';
import { useAppStore } from '../../src/stores/useAppStore';
import { getDatabase } from '../../src/database/client';
import {
  listNotes,
  listNotesByIds,
  restoreNote,
  softDeleteNote,
  updateNote,
} from '../../src/database/repositories/notesRepo';
import { listTags } from '../../src/database/repositories/tagsRepo';
import { getCollectionById } from '../../src/database/repositories/collectionsRepo';
import { saveAppSettings } from '../../src/database/repositories/settingsRepo';
import { searchService } from '../../src/services/search/searchService';
import { SettingsModal } from '../../src/features/notes/SettingsModal';
import type { Note, Tag } from '../../src/types/models';
import { formatRelativeDate } from '../../src/utils/id';
import { AppText, Chip, Divider, EmptyState, SwipeToDeleteRow } from '../../src/components/ui';

const ListDivider = () => <Divider />;

function getNoteMetaSummary(content: string): {
  openTasks: number;
  doneTasks: number;
  hasMedia: boolean;
} {
  let openTasks = 0;
  let doneTasks = 0;
  for (const line of content.split('\n')) {
    if (/^\s*-\s+\[ \]/.test(line)) openTasks += 1;
    else if (/^\s*-\s+\[[xX]\]/.test(line)) doneTasks += 1;
  }
  const hasMedia = /!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]+\)/.test(content);
  return { openTasks, doneTasks, hasMedia };
}

export default function NotesHomeScreen() {
  const router = useRouter();
  const { colors, fonts, isDark } = useTheme();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const setSettings = useAppStore((s) => s.setSettings);
  const lastDeletedNote = useAppStore((s) => s.lastDeletedNote);
  const setLastDeletedNote = useAppStore((s) => s.setLastDeletedNote);
  const selectedCollectionId = useAppStore((s) => s.selectedCollectionId);
  const setSelectedCollectionId = useAppStore((s) => s.setSelectedCollectionId);

  const [selectedCollectionName, setSelectedCollectionName] = useState<string | null>(null);

  const [notes, setNotes] = useState<Note[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [backupOpen, setBackupOpen] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 150);
    return () => clearTimeout(timer);
  }, [query]);

  const loadTags = useCallback(async () => {
    const db = await getDatabase();
    const allTags = await listTags(db);
    setTags(allTags.filter((t) => (t.noteCount ?? 0) > 0));
  }, []);

  const loadNotes = useCallback(
    async (searchText: string, tagId: string | null, collectionId: string | null) => {
    const reqId = ++requestIdRef.current;
    const db = await getDatabase();
    const trimmed = searchText.trim();
    let result: Note[];
    if (trimmed.length >= 2) {
      const hits = await searchService.search(db, trimmed, {
        includeResources: false,
        tagId,
      });
      const matchedIds = hits.filter((h) => h.entityType === 'note').map((h) => h.id);
      result = await listNotesByIds(db, matchedIds);
    } else if (trimmed.length === 1) {
      const all = await listNotes(db, { tagId, limit: 200 });
      const lower = trimmed.toLowerCase();
      result = all.filter(
        (n) => n.title.toLowerCase().includes(lower) || n.content.toLowerCase().includes(lower)
      );
    } else {
      result = await listNotes(db, {
        tagId,
        collectionId: collectionId ?? undefined,
        limit: 200,
      });
    }
    if (reqId !== requestIdRef.current) return;
    setNotes(result);
    setLoading(false);
    },
    []
  );

  useEffect(() => {
    if (!selectedCollectionId) {
      void Promise.resolve().then(() => {
        setSelectedCollectionName(null);
      });
      return;
    }
    let active = true;
    void (async () => {
      const db = await getDatabase();
      const col = await getCollectionById(db, selectedCollectionId);
      if (active) setSelectedCollectionName(col?.name ?? null);
    })();
    return () => {
      active = false;
    };
  }, [selectedCollectionId, dataVersion]);

  useFocusEffect(
    useCallback(() => {
      void loadTags();
      void loadNotes(debouncedQuery, selectedTagId, selectedCollectionId);
    }, [loadTags, loadNotes, debouncedQuery, selectedTagId, selectedCollectionId])
  );

  useEffect(() => {
    if (dataVersion > 0) {
      void Promise.resolve().then(() => {
        void loadTags();
        void loadNotes(debouncedQuery, selectedTagId, selectedCollectionId);
      });
    }
  }, [dataVersion, loadTags, loadNotes, debouncedQuery, selectedTagId, selectedCollectionId]);

  useEffect(() => {
    if (!lastDeletedNote) return;
    const timer = setTimeout(() => setLastDeletedNote(null), 5000);
    return () => clearTimeout(timer);
  }, [lastDeletedNote, setLastDeletedNote]);

  const handleUndoDelete = async () => {
    if (!lastDeletedNote) return;
    const db = await getDatabase();
    await restoreNote(db, lastDeletedNote.id);
    setLastDeletedNote(null);
    bumpDataVersion();
  };

  const handleCreateNote = () => {
    router.push({
      pathname: '/notes/new',
      params: selectedCollectionId ? { collectionId: selectedCollectionId } : {},
    });
  };

  const handleTogglePin = async (note: Note) => {
    Haptics.selectionAsync().catch(() => {});
    const db = await getDatabase();
    await updateNote(db, note.id, { isPinned: !note.isPinned });
    bumpDataVersion();
    void loadNotes(debouncedQuery, selectedTagId, selectedCollectionId);
  };

  const handleSlideDeleteNote = async (note: Note) => {
    const db = await getDatabase();
    await softDeleteNote(db, note.id);
    setNotes((prev) => prev.filter((n) => n.id !== note.id));
    setLastDeletedNote({ id: note.id, title: note.title });
    bumpDataVersion();
  };

  const handleToggleTheme = async () => {
    const db = await getDatabase();
    setSettings(await saveAppSettings(db, { theme: isDark ? 'light' : 'dark' }));
  };


  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <AppText variant="display">Notes</AppText>
        <View style={styles.headerActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Toggle theme" onPress={handleToggleTheme} style={styles.iconHit} hitSlop={10}>
            {isDark ? <Sun size={20} color={colors.textSecondary} strokeWidth={1.75} /> : <Moon size={20} color={colors.textSecondary} strokeWidth={1.75} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Settings" hitSlop={8} onPress={() => setBackupOpen(true)} style={[styles.newBtn, { backgroundColor: colors.accent }]}>
            <Settings size={18} color={colors.accentText} strokeWidth={2.1} />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: colors.surface,
              borderColor: searchFocused ? colors.accent : colors.border,
            },
          ]}
        >
          <Search
            size={16}
            color={searchFocused ? colors.accent : colors.textTertiary}
            strokeWidth={1.75}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Search notes"
            placeholderTextColor={colors.textTertiary}
            style={{ flex: 1, color: colors.textPrimary, fontFamily: fonts.sansRegular, fontSize: 15, paddingVertical: 10 }}
          />
          {query.length > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={8}>
              <X size={16} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {tags.length > 0 || selectedCollectionId ? (
        <View style={styles.filterWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Chip
              label="All"
              selected={selectedTagId === null && !selectedCollectionId}
              onPress={() => {
                setSelectedTagId(null);
                setSelectedCollectionId(null);
              }}
            />
            <Chip
              label={selectedCollectionName ?? 'Folders'}
              icon={
                <Folder
                  size={12}
                  color={selectedCollectionId ? colors.accent : colors.textSecondary}
                />
              }
              selected={!!selectedCollectionId}
              onPress={() => router.push('/notes/folders')}
            />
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

      <FlatList
        data={notes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={ListDivider}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={{ paddingTop: 40 }}>
              <EmptyState
                title={
                  query.trim()
                    ? 'No matching notes'
                    : selectedCollectionId
                    ? 'This folder is empty'
                    : 'A quiet place to think'
                }
                description={
                  query.trim()
                    ? 'Try another keyword or clear your search.'
                    : selectedCollectionId
                    ? 'New notes you create stay in this folder until you switch back to All.'
                    : 'Start with a single note. Connect ideas visually in Mind Map, and review what matters.'
                }
                actionLabel={query.trim() ? 'Clear Search' : 'New Note'}
                onAction={query.trim() ? () => setQuery('') : handleCreateNote}
              />
            </View>
          )
        }
        renderItem={({ item, index }) => {
          const prev = index > 0 ? notes[index - 1] : null;
          const showPinnedLabel = index === 0 && item.isPinned;
          const showNotesLabel = prev?.isPinned && !item.isPinned;
          const meta = getNoteMetaSummary(item.content);
          const totalTasks = meta.openTasks + meta.doneTasks;
          const excerpt = item.content
            .replace(/!\[\[[^\]]+\]\]/g, '')
            .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
            .replace(/<\/?(c(?::[a-z]+)?|u)>/g, '')
            .replace(/==|~~/g, '')
            .replace(/[#>*_`[\]]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
          return (
            <View>
              {showPinnedLabel ? (
                <AppText variant="caption" color="tertiary" style={styles.sectionLabel}>
                  Pinned
                </AppText>
              ) : showNotesLabel ? (
                <AppText variant="caption" color="tertiary" style={styles.sectionLabel}>
                  Notes
                </AppText>
              ) : null}
              <SwipeToDeleteRow onDelete={() => void handleSlideDeleteNote(item)}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open note ${item.title}`}
                  onPress={() => router.push(`/notes/${item.id}`)}
                  onLongPress={() => handleTogglePin(item)}
                  style={({ pressed }) => [styles.noteRow, { opacity: pressed ? 0.65 : 1 }]}
                >
                  <View style={styles.noteTopRow}>
                    <View style={styles.titleRow}>
                      {item.isPinned ? <Pin size={13} color={colors.accent} strokeWidth={2} /> : null}
                      <AppText variant="h3" numberOfLines={1} style={{ flex: 1 }}>
                        {item.title}
                      </AppText>
                    </View>
                    <AppText variant="caption" color="tertiary" tabular>
                      {formatRelativeDate(item.updatedAt)}
                    </AppText>
                  </View>
                  {excerpt.length > 0 ? (
                    <AppText variant="bodySmall" color="secondary" numberOfLines={2}>
                      {excerpt}
                    </AppText>
                  ) : null}
                  {(item.tags && item.tags.length > 0) || totalTasks > 0 || meta.hasMedia ? (
                    <View style={styles.tagRow}>
                      {totalTasks > 0 ? (
                        <View style={styles.metaBadge}>
                          <CheckSquare
                            size={11}
                            color={meta.openTasks === 0 ? colors.success : colors.accent}
                            strokeWidth={2}
                          />
                          <AppText
                            variant="caption"
                            color={meta.openTasks === 0 ? 'success' : 'accent'}
                            tabular
                            style={{ fontWeight: '600' }}
                          >
                            {meta.doneTasks}/{totalTasks}
                          </AppText>
                        </View>
                      ) : null}
                      {meta.hasMedia ? (
                        <ImageIcon size={12} color={colors.textTertiary} strokeWidth={1.8} />
                      ) : null}
                      {item.tags?.slice(0, 4).map((t) => (
                        <AppText key={t.id} variant="caption" color="tertiary">
                          #{t.name}
                        </AppText>
                      ))}
                    </View>
                  ) : null}
                </Pressable>
              </SwipeToDeleteRow>
            </View>
          );
        }}
      />

      {lastDeletedNote ? (
        <View
          style={[
            styles.undoToast,
            { backgroundColor: colors.textPrimary },
          ]}
        >
          <AppText variant="bodySmall" color="inverse" numberOfLines={1} style={{ flex: 1 }}>
            Deleted &ldquo;{lastDeletedNote.title}&rdquo;
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Undo delete"
            onPress={handleUndoDelete}
            hitSlop={8}
          >
            <AppText variant="label" color="accent" style={{ fontWeight: '700' }}>
              Undo
            </AppText>
          </Pressable>
        </View>
      ) : null}

      {/* New note action pinned to the bottom (note icon) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New note"
        onPress={handleCreateNote}
        style={({ pressed }) => [styles.fab, { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 }]}
      >
        <FilePlus2 size={22} color={colors.accentText} strokeWidth={2} />
      </Pressable>

      <SettingsModal visible={backupOpen} onClose={() => setBackupOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 14, paddingBottom: 12, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconHit: { padding: 6 },
  newBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  fab: {
    position: 'absolute',
    right: 22,
    bottom: 24,
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  searchWrap: { paddingHorizontal: 22, paddingBottom: 10, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  filterWrap: { paddingHorizontal: 22, paddingBottom: 8, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderWidth: 1, borderRadius: 10 },
  listContent: { paddingHorizontal: 22, paddingBottom: 40, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  sectionLabel: { paddingTop: 10, paddingBottom: 2, fontWeight: '600' },
  noteRow: { paddingVertical: 16, gap: 5 },
  noteTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 2 },
  metaBadge: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  undoToast: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
  },
});
