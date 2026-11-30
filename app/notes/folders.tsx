import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ArrowLeft, Check, MinusCircle, Plus, Trash2 } from 'lucide-react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH } from '../../src/theme/tokens';
import { useAppStore } from '../../src/stores/useAppStore';
import { getDatabase } from '../../src/database/client';
import {
  countAllNotes,
  createCollection,
  deleteCollectionSafely,
  listCollections,
} from '../../src/database/repositories/collectionsRepo';
import type { Collection } from '../../src/types/models';
import { AppText, Button } from '../../src/components/ui';

export default function FoldersScreen() {
  const router = useRouter();
  const { colors, radius, fonts } = useTheme();
  const selectedCollectionId = useAppStore((s) => s.selectedCollectionId);
  const setSelectedCollectionId = useAppStore((s) => s.setSelectedCollectionId);
  const dataVersion = useAppStore((s) => s.dataVersion);

  const [folders, setFolders] = useState<Collection[]>([]);
  const [allCount, setAllCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [deleteMode, setDeleteMode] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  const loadFolders = useCallback(async () => {
    const db = await getDatabase();
    const [list, total] = await Promise.all([listCollections(db), countAllNotes(db)]);
    setFolders(list);
    setAllCount(total);
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => {
      void loadFolders();
    });
  }, [loadFolders, dataVersion]);

  const handleSelectAll = () => {
    setSelectedCollectionId(null);
    router.back();
  };

  const handleSelectFolder = async (folder: Collection) => {
    if (deleteMode) {
      Alert.alert(
        'Delete folder?',
        `“${folder.name}” will be removed. Its notes stay in All.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                const db = await getDatabase();
                await deleteCollectionSafely(db, folder.id);
                if (selectedCollectionId === folder.id) setSelectedCollectionId(null);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                await loadFolders();
              })();
            },
          },
        ]
      );
      return;
    }
    setSelectedCollectionId(folder.id);
    router.back();
  };

  const handleCreateFolder = async () => {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const db = await getDatabase();
      await createCollection(db, { name });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setNewName('');
      setCreateOpen(false);
      await loadFolders();
    } catch {
      Alert.alert('Cannot create folder', 'Please try a different name.');
    } finally {
      setBusy(false);
    }
  };

  const renderItem = ({ item }: { item: Collection }) => {
    const isSelected = !deleteMode && selectedCollectionId === item.id;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={deleteMode ? `Delete folder ${item.name}` : `Select folder ${item.name}`}
        onPress={() => void handleSelectFolder(item)}
        style={({ pressed }) => [
          styles.folderRow,
          {
            backgroundColor: colors.surface,
            borderRadius: radius.lg,
            opacity: pressed ? 0.7 : 1,
            borderColor: isSelected ? colors.accent : 'transparent',
            borderWidth: 1,
          },
        ]}
      >
        {deleteMode ? (
          <MinusCircle size={20} color={colors.danger} strokeWidth={1.75} />
        ) : isSelected ? (
          <Check size={20} color={colors.accent} strokeWidth={2.4} />
        ) : (
          <View style={{ width: 20 }} />
        )}
        <AppText variant="body" style={styles.folderName} numberOfLines={1}>
          {item.name}
        </AppText>
        <AppText variant="caption" color="tertiary" tabular>
          {item.noteCount ?? 0}
        </AppText>
      </Pressable>
    );
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <View style={[styles.header, { maxWidth: CONTENT_MAX_WIDTH }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          hitSlop={12}
        >
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.75} />
        </Pressable>
        <AppText variant="h3" style={styles.headerTitle}>
          Folders
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={deleteMode ? 'Done deleting' : 'Delete folders'}
          accessibilityState={{ selected: deleteMode }}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setDeleteMode((v) => !v);
          }}
          hitSlop={10}
        >
          <Trash2
            size={21}
            color={deleteMode ? colors.danger : colors.textSecondary}
            strokeWidth={1.75}
          />
        </Pressable>
      </View>

      {deleteMode ? (
        <AppText variant="caption" color="danger" style={styles.deleteHint}>
          Tap a folder to delete it. Its notes stay in All.
        </AppText>
      ) : null}

      <View style={[styles.listWrap, { maxWidth: CONTENT_MAX_WIDTH }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Show notes from all folders"
          onPress={handleSelectAll}
          style={({ pressed }) => [
            styles.folderRow,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.lg,
              opacity: pressed ? 0.7 : 1,
              borderColor:
                !deleteMode && selectedCollectionId === null ? colors.accent : 'transparent',
              borderWidth: 1,
            },
          ]}
        >
          {!deleteMode && selectedCollectionId === null ? (
            <Check size={20} color={colors.accent} strokeWidth={2.4} />
          ) : (
            <View style={{ width: 20 }} />
          )}
          <AppText variant="body" style={styles.folderName}>
            All
          </AppText>
          <AppText variant="caption" color="tertiary" tabular>
            {allCount}
          </AppText>
        </Pressable>

        <FlatList
          data={folders}
          keyExtractor={(item) => item.id}
          ItemSeparatorComponent={RowGap}
          renderItem={renderItem}
          ListFooterComponent={
            <View style={{ gap: 12 }}>
              <RowGap />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Create a new folder"
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setCreateOpen(true);
                }}
                style={({ pressed }) => [
                  styles.newFolderRow,
                  { backgroundColor: colors.surface, borderRadius: radius.lg, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <View style={[styles.plusBadge, { backgroundColor: colors.accent }]}>
                  <Plus size={16} color={colors.accentText} strokeWidth={2.4} />
                </View>
                <AppText variant="body" color="secondary">
                  New folder
                </AppText>
              </Pressable>
            </View>
          }
          ListEmptyComponent={
            loading ? undefined : (
              <AppText variant="caption" color="tertiary" style={styles.emptyHint}>
                No folders yet. Create one to group related notes.
              </AppText>
            )
          }
        />
      </View>

      <Modal visible={createOpen} transparent animationType="fade" onRequestClose={() => setCreateOpen(false)}>
        <Pressable style={styles.modalScrim} onPress={() => setCreateOpen(false)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: colors.surface, borderRadius: radius.lg }]}
            onPress={() => undefined}
          >
            <AppText variant="h3" style={styles.modalTitle}>
              New folder
            </AppText>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Folder name"
              placeholderTextColor={colors.textTertiary}
              autoFocus
              maxLength={60}
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                  borderRadius: radius.md,
                  fontFamily: fonts.sansRegular,
                },
              ]}
              onSubmitEditing={() => void handleCreateFolder()}
            />
            <Button
              label={busy ? 'Creating…' : 'Create'}
              onPress={() => void handleCreateFolder()}
              disabled={busy || newName.trim().length === 0}
              fullWidth
            />
            <Button label="Cancel" variant="ghost" onPress={() => setCreateOpen(false)} fullWidth />
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const RowGap = () => <View style={{ height: 12 }} />;

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingVertical: 14,
    width: '100%',
    alignSelf: 'center',
  },
  headerTitle: { fontStyle: 'italic' },
  deleteHint: { paddingHorizontal: 22, paddingBottom: 8 },
  listWrap: { flex: 1, paddingHorizontal: 22, width: '100%', alignSelf: 'center' },
  folderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  folderName: { flex: 1 },
  newFolderRow: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 22,
  },
  plusBadge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  emptyHint: { textAlign: 'center', paddingVertical: 24 },
  modalScrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  modalCard: { padding: 24, gap: 14, margin: 20 },
  modalTitle: { textAlign: 'center' },
  modalInput: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
});
