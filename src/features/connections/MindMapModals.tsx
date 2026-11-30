import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import type { Note, NoteLinkDetail, RelationshipType } from '../../types/models';
import { AppText, Button, Chip, Divider, Input } from '../../components/ui';

const RELATIONSHIP_OPTIONS: { key: RelationshipType; label: string }[] = [
  { key: 'related_to', label: 'Related' },
  { key: 'supports', label: 'Supports' },
  { key: 'example_of', label: 'Example' },
  { key: 'contradicts', label: 'Contrasts' },
  { key: 'part_of', label: 'Part of' },
];

interface BranchModalProps {
  visible: boolean;
  initialMode?: 'create' | 'link' | 'connected';
  focusTitle: string;
  linkableNotes: Note[];
  currentConnections: NoteLinkDetail[];
  saving: boolean;
  onClose: () => void;
  onCreateBranch: (title: string, relationshipType: RelationshipType) => Promise<void>;
  onLinkExisting: (targetNoteId: string, relationshipType: RelationshipType) => Promise<void>;
  onUnlink: (linkId: string) => Promise<void>;
}

export function MindMapBranchModal({
  visible,
  initialMode = 'create',
  focusTitle,
  linkableNotes,
  currentConnections,
  saving,
  onClose,
  onCreateBranch,
  onLinkExisting,
  onUnlink,
}: BranchModalProps) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<'create' | 'link' | 'connected'>(initialMode);
  const [relationshipType, setRelationshipType] = useState<RelationshipType>('related_to');
  const [title, setTitle] = useState('');

  const effectiveMode =
    mode === 'connected' && currentConnections.length === 0 ? 'create' : mode;

  const handleClose = () => {
    setMode(initialMode);
    setRelationshipType('related_to');
    setTitle('');
    onClose();
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      await onCreateBranch(title, relationshipType);
      return;
    }
    await onCreateBranch(title, relationshipType);
    setTitle('');
    setRelationshipType('related_to');
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={styles.header}>
          <AppText variant="h2" numberOfLines={1} style={{ flex: 1 }}>
            Branch from {focusTitle}
          </AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={handleClose} hitSlop={10}>
            <X size={20} color={colors.textPrimary} />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 8, gap: 16 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="New Note" selected={effectiveMode === 'create'} onPress={() => setMode('create')} />
            <Chip label="Link Existing" selected={effectiveMode === 'link'} onPress={() => setMode('link')} />
            {currentConnections.length > 0 ? (
              <Chip
                label={`Linked (${currentConnections.length})`}
                selected={effectiveMode === 'connected'}
                onPress={() => setMode('connected')}
              />
            ) : null}
          </View>
          {effectiveMode !== 'connected' ? (
            <View style={{ gap: 6 }}>
              <AppText variant="caption" color="secondary">
                Relationship
              </AppText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {RELATIONSHIP_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.key}
                    label={opt.label}
                    selected={relationshipType === opt.key}
                    onPress={() => setRelationshipType(opt.key)}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {effectiveMode === 'create' ? (
            <View style={{ gap: 14 }}>
              <Input
                label="Note Title"
                placeholder="Enter idea or subtopic…"
                value={title}
                onChangeText={setTitle}
              />
              <Button label="Add to Orbit" onPress={handleSubmit} loading={saving} fullWidth />
            </View>
          ) : effectiveMode === 'connected' ? (
            <View>
              {currentConnections.map((conn, i) => (
                <View key={conn.id}>
                  {i > 0 ? <Divider /> : null}
                  <View style={styles.linkedRow}>
                    <AppText variant="body" numberOfLines={1} style={{ flex: 1 }}>
                      {conn.linkedNoteTitle}
                    </AppText>
                    <Pressable
                      accessibilityLabel={`Unlink ${conn.linkedNoteTitle}`}
                      onPress={() => void onUnlink(conn.id)}
                      hitSlop={10}
                    >
                      <AppText variant="caption" color="danger" style={{ fontWeight: '600' }}>
                        Unlink
                      </AppText>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : linkableNotes.length === 0 ? (
            <AppText variant="bodySmall" color="secondary">
              No other unlinked notes yet. Create a new note instead.
            </AppText>
          ) : (
            <View>
              {linkableNotes.map((cand, i) => (
                <View key={cand.id}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Link note ${cand.title}`}
                    onPress={() => onLinkExisting(cand.id, relationshipType)}
                    style={{ paddingVertical: 14 }}
                  >
                    <AppText variant="body">{cand.title}</AppText>
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

interface FocusPickerModalProps {
  visible: boolean;
  currentFocusId: string;
  notes: Note[];
  onClose: () => void;
  onSelect: (noteId: string) => void;
}

export function MindMapFocusPickerModal({
  visible,
  currentFocusId,
  notes,
  onClose,
  onSelect,
}: FocusPickerModalProps) {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={styles.header}>
          <AppText variant="h2">Choose Center Note</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10}>
            <X size={20} color={colors.textPrimary} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 32 }}>
          {notes.map((n, i) => (
            <View key={n.id}>
              {i > 0 ? <Divider /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Focus note ${n.title}`}
                onPress={() => onSelect(n.id)}
                style={{ paddingVertical: 14 }}
              >
                <AppText
                  variant="body"
                  color={n.id === currentFocusId ? 'accent' : 'primary'}
                  style={n.id === currentFocusId ? { fontWeight: '600' } : undefined}
                >
                  {n.title}
                </AppText>
              </Pressable>
            </View>
          ))}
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
    gap: 12,
  },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    gap: 12,
  },
});
