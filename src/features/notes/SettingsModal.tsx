import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { CONTENT_MAX_WIDTH } from '../../theme/tokens';
import { useAppStore } from '../../stores/useAppStore';
import { getDatabase } from '../../database/client';
import { loadAppSettings, saveAppSettings } from '../../database/repositories/settingsRepo';
import {
  listNotes,
  purgeDeletedNotes,
  restoreNote,
} from '../../database/repositories/notesRepo';
import {
  listDeletedFlashcards,
  purgeDeletedFlashcards,
  restoreFlashcard,
} from '../../database/repositories/flashcardsRepo';
import {
  createBackupZipBase64,
  exportLibraryAsMarkdown,
  restoreFromBackupZipBase64,
} from '../../services/backup/backupService';
import {
  expoAttachmentFileIO,
  writeExportFileAndShare,
} from '../../services/files/attachmentStorage';
import type { Flashcard, FontSizePreference, Note, ThemeMode } from '../../types/models';
import { AppText, Button, Chip, Divider } from '../../components/ui';

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
}

const THEME_OPTIONS: { key: ThemeMode; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

const FONT_SIZE_OPTIONS: { key: FontSizePreference; label: string }[] = [
  { key: 'small', label: 'Small' },
  { key: 'medium', label: 'Medium' },
  { key: 'large', label: 'Large' },
];

export function SettingsModal({ visible, onClose }: SettingsModalProps) {
  const { colors, radius } = useTheme();
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [deletedNotes, setDeletedNotes] = useState<Note[]>([]);
  const [deletedCards, setDeletedCards] = useState<Flashcard[]>([]);
  const [trashExpanded, setTrashExpanded] = useState(false);

  const loadTrash = useCallback(async () => {
    const db = await getDatabase();
    const [notes, cards] = await Promise.all([
      listNotes(db, { scope: 'trash', limit: 50 }),
      listDeletedFlashcards(db),
    ]);
    setDeletedNotes(notes);
    setDeletedCards(cards);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadTrash();
    });
    return () => {
      active = false;
    };
  }, [visible, loadTrash]);

  const handleClose = () => {
    setStatusMessage(null);
    setTrashExpanded(false);
    onClose();
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await fn();
    } catch (err) {
      Alert.alert('Operation failed', err instanceof Error ? err.message : 'Unexpected error.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetTheme = async (theme: ThemeMode) => {
    const db = await getDatabase();
    setSettings(await saveAppSettings(db, { theme }));
  };

  const handleSetFontSize = async (fontSize: FontSizePreference) => {
    const db = await getDatabase();
    setSettings(await saveAppSettings(db, { fontSize }));
  };

  const handleExportZip = () =>
    run(async () => {
      const db = await getDatabase();
      const { base64 } = await createBackupZipBase64(db, expoAttachmentFileIO);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      await writeExportFileAndShare(`recall-backup-${stamp}.zip`, base64, {
        isBase64: true,
        mimeType: 'application/zip',
      });
      setStatusMessage('Full ZIP backup ready to save.');
    });

  const handleRestoreZip = () => {
    Alert.alert(
      'Restore from Backup?',
      'This will replace all current notes, mind maps, and flashcards on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Choose Backup',
          style: 'destructive',
          onPress: () =>
            void run(async () => {
              const res = await DocumentPicker.getDocumentAsync({
                type: ['application/zip', 'application/octet-stream', '*/*'],
                copyToCacheDirectory: true,
                multiple: false,
              });
              if (res.canceled || !res.assets[0]) return;
              const b64 = await FileSystem.readAsStringAsync(res.assets[0].uri, {
                encoding: FileSystem.EncodingType.Base64,
              });
              const db = await getDatabase();
              const outcome = await restoreFromBackupZipBase64(db, b64, expoAttachmentFileIO);
              setSettings(await loadAppSettings(db));
              bumpDataVersion();
              await loadTrash();
              setStatusMessage(
                `Restored ${outcome.manifest.counts.notes} notes and ${outcome.manifest.counts.flashcards} cards.`
              );
            }),
        },
      ]
    );
  };

  const handleExportMd = () =>
    run(async () => {
      const db = await getDatabase();
      const md = await exportLibraryAsMarkdown(db);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      await writeExportFileAndShare(`recall-notes-${stamp}.md`, md, {
        mimeType: 'text/markdown',
      });
      setStatusMessage('Markdown export ready to share.');
    });

  const handleRestoreNoteItem = (id: string) =>
    run(async () => {
      const db = await getDatabase();
      await restoreNote(db, id);
      bumpDataVersion();
      await loadTrash();
      setStatusMessage('Note restored.');
    });

  const handleRestoreCardItem = (id: string) =>
    run(async () => {
      const db = await getDatabase();
      await restoreFlashcard(db, id);
      bumpDataVersion();
      await loadTrash();
      setStatusMessage('Flashcard restored.');
    });

  const handleEmptyTrash = () => {
    Alert.alert(
      'Empty Recently Deleted?',
      'Deleted notes and flashcards will be permanently removed from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Empty Trash',
          style: 'destructive',
          onPress: () =>
            void run(async () => {
              const db = await getDatabase();
              await purgeDeletedNotes(db);
              await purgeDeletedFlashcards(db);
              await loadTrash();
              setTrashExpanded(false);
              setStatusMessage('Recently Deleted emptied.');
            }),
        },
      ]
    );
  };

  const trashTotal = deletedNotes.length + deletedCards.length;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={styles.header}>
          <AppText variant="h2">Settings</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={handleClose} hitSlop={10}>
            <X size={20} color={colors.textPrimary} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          {statusMessage ? (
            <View
              style={[
                styles.statusBanner,
                {
                  backgroundColor: colors.accentSoft,
                  borderColor: colors.accent,
                  borderRadius: radius.sm,
                },
              ]}
            >
              <AppText variant="bodySmall" color="accent" style={{ fontWeight: '500' }}>
                {statusMessage}
              </AppText>
            </View>
          ) : null}

          {/* Appearance */}
          <View style={styles.section}>
            <AppText variant="label" color="secondary">
              Appearance
            </AppText>
            <View style={styles.chipRow}>
              {THEME_OPTIONS.map((opt) => (
                <Chip
                  key={opt.key}
                  label={opt.label}
                  selected={settings.theme === opt.key}
                  onPress={() => void handleSetTheme(opt.key)}
                />
              ))}
            </View>
          </View>

          {/* Text Size */}
          <View style={styles.section}>
            <AppText variant="label" color="secondary">
              Text Size
            </AppText>
            <View style={styles.chipRow}>
              {FONT_SIZE_OPTIONS.map((opt) => (
                <Chip
                  key={opt.key}
                  label={opt.label}
                  selected={settings.fontSize === opt.key}
                  onPress={() => void handleSetFontSize(opt.key)}
                />
              ))}
            </View>
          </View>

          <Divider />

          {/* Data & Backup */}
          <View style={styles.section}>
            <AppText variant="label" color="secondary">
              Data & Backup
            </AppText>
            <AppText variant="caption" color="tertiary">
              Export a full ZIP archive (notes, connections, flashcards, and media) or portable Markdown anytime.
            </AppText>
            <View style={{ gap: 10, marginTop: 4 }}>
              <Button label="Export Full Backup (.zip)" onPress={handleExportZip} loading={busy} fullWidth />
              <Button label="Restore from Backup (.zip)" variant="secondary" onPress={handleRestoreZip} disabled={busy} fullWidth />
              <Button label="Export All Notes (.md)" variant="secondary" onPress={handleExportMd} disabled={busy} fullWidth />
            </View>
          </View>

          <Divider />

          {/* Recently Deleted */}
          <View style={styles.section}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setTrashExpanded((v) => !v)}
              style={styles.trashHeader}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Trash2 size={16} color={colors.textSecondary} strokeWidth={1.75} />
                <AppText variant="label" color="primary">
                  Recently Deleted ({trashTotal})
                </AppText>
              </View>
              <AppText variant="caption" color="accent" style={{ fontWeight: '600' }}>
                {trashTotal === 0 ? 'Empty' : trashExpanded ? 'Hide' : 'Manage'}
              </AppText>
            </Pressable>

            {trashExpanded && trashTotal > 0 ? (
              <View style={{ gap: 6, marginTop: 4 }}>
                {deletedNotes.map((n) => (
                  <View key={`dn-${n.id}`} style={[styles.trashRow, { borderColor: colors.border, borderRadius: radius.sm }]}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodySmall" numberOfLines={1}>
                        {n.title}
                      </AppText>
                      <AppText variant="caption" color="tertiary">
                        Note
                      </AppText>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Restore ${n.title}`}
                      onPress={() => void handleRestoreNoteItem(n.id)}
                      style={styles.restoreBtn}
                      hitSlop={8}
                    >
                      <RotateCcw size={14} color={colors.accent} />
                      <AppText variant="caption" color="accent" style={{ fontWeight: '600' }}>
                        Restore
                      </AppText>
                    </Pressable>
                  </View>
                ))}
                {deletedCards.map((c) => (
                  <View key={`dc-${c.id}`} style={[styles.trashRow, { borderColor: colors.border, borderRadius: radius.sm }]}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodySmall" numberOfLines={1}>
                        {c.front}
                      </AppText>
                      <AppText variant="caption" color="tertiary">
                        Flashcard
                      </AppText>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Restore flashcard"
                      onPress={() => void handleRestoreCardItem(c.id)}
                      style={styles.restoreBtn}
                      hitSlop={8}
                    >
                      <RotateCcw size={14} color={colors.accent} />
                      <AppText variant="caption" color="accent" style={{ fontWeight: '600' }}>
                        Restore
                      </AppText>
                    </Pressable>
                  </View>
                ))}
                <Button
                  label="Empty Trash Permanently"
                  variant="danger"
                  size="sm"
                  onPress={handleEmptyTrash}
                  disabled={busy}
                  style={{ marginTop: 6 }}
                />
              </View>
            ) : null}
          </View>

          <Divider />

          {/* Offline Privacy Promise */}
          <View style={styles.privacyBox}>
            <ShieldCheck size={16} color={colors.success} strokeWidth={1.8} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="caption" color="secondary" style={{ fontWeight: '600' }}>
                100% Offline & Private
              </AppText>
              <AppText variant="caption" color="tertiary">
                No accounts, no trackers, no cloud lock-in. Your notes, mind maps, and flashcards stay on this device. · RECALL v1.0.0
              </AppText>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingVertical: 16,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  body: {
    paddingHorizontal: 22,
    paddingTop: 6,
    paddingBottom: 40,
    gap: 18,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  statusBanner: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  section: {
    gap: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  trashHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  trashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  privacyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingTop: 4,
  },
});
