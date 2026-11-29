import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Focus,
  Layers,
  Plus,
} from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { useAppStore } from '../../stores/useAppStore';
import { getDatabase } from '../../database/client';
import { createNote, getNoteById, listNotes } from '../../database/repositories/notesRepo';
import {
  createNoteLink,
  deleteNoteLink,
  getConnectionsForNote,
  type NoteLinkWithDegree,
} from '../../database/repositories/linksRepo';
import type { Note, RelationshipType } from '../../types/models';
import { AppText, Button, Card, EmptyState } from '../../components/ui';
import { MindMapBranchModal, MindMapFocusPickerModal } from './MindMapModals';

const CENTER_NODE_R = 45;
const CHILD_NODE_R = 31;
const ADD_NODE_R = 13;
const PAGE_SIZE = 6;

const RELATION_SHORT_LABEL: Partial<Record<RelationshipType, string>> = {
  supports: 'supports',
  contradicts: 'contrasts',
  example_of: 'example',
  part_of: 'part of',
  depends_on: 'depends',
};

interface OrbitalMindMapProps {
  focusNoteId: string | null;
  onChangeFocus: (noteId: string) => void;
  onOpenNote: (noteId: string) => void;
  onOpenReview?: () => void;
}

function wrapLabel(text: string, maxChars = 11): string[] {
  const clean = text.trim();
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w.slice(0, maxChars);
      if (lines.length === 1) break;
    }
  }
  if (current && lines.length < 2) lines.push(current);
  if (lines.length === 2 && clean.length > lines.join(' ').length) {
    lines[1] = `${lines[1].slice(0, Math.max(1, maxChars - 1))}…`;
  }
  return lines;
}

export function OrbitalMindMap({
  focusNoteId,
  onChangeFocus,
  onOpenNote,
  onOpenReview,
}: OrbitalMindMapProps) {
  const { colors, radius } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const mapSize = Math.max(250, Math.min(windowWidth - 44, 348));
  const centerX = mapSize / 2;
  const centerY = mapSize / 2;
  const orbitR = mapSize * 0.33;
  const dataVersion = useAppStore((s) => s.dataVersion);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [focusNote, setFocusNote] = useState<Note | null>(null);
  const [connections, setConnections] = useState<NoteLinkWithDegree[]>([]);
  const [parentStack, setParentStack] = useState<{ id: string; title: string }[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [peekedConnId, setPeekedConnId] = useState<string | null>(null);
  const [ringPage, setRingPage] = useState(0);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchInitialMode, setBranchInitialMode] = useState<'create' | 'link' | 'connected'>('create');
  const [focusPickerOpen, setFocusPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadFocus = useCallback(async () => {
    const db = await getDatabase();
    const notesList = await listNotes(db, { limit: 100 });
    setAllNotes(notesList);

    const activeIds = new Set(notesList.map((n) => n.id));
    const validFocusId = focusNoteId && activeIds.has(focusNoteId) ? focusNoteId : null;
    const targetId = validFocusId ?? notesList[0]?.id ?? null;

    if (!validFocusId) {
      setParentStack([]);
    }

    if (!targetId) {
      setFocusNote(null);
      setConnections([]);
      setPeekedConnId(null);
      return;
    }

    const [note, conns] = await Promise.all([
      getNoteById(db, targetId),
      getConnectionsForNote(db, targetId),
    ]);
    if (!note || note.deletedAt) {
      setFocusNote(null);
      setConnections([]);
      setPeekedConnId(null);
      return;
    }
    setFocusNote(note);

    const seen = new Set<string>();
    const merged: NoteLinkWithDegree[] = [];
    for (const item of [...conns.outgoing, ...conns.backlinks]) {
      if (seen.has(item.linkedNoteId)) continue;
      seen.add(item.linkedNoteId);
      merged.push(item);
    }
    setConnections(merged);
    setPeekedConnId((prev) => (prev && merged.some((m) => m.id === prev) ? prev : null));
    setRingPage((prev) => (prev * PAGE_SIZE >= merged.length ? 0 : prev));
  }, [focusNoteId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadFocus();
    });
    return () => {
      active = false;
    };
  }, [loadFocus, dataVersion]);

  const handleDrillDown = (targetNoteId: string) => {
    if (!focusNote || targetNoteId === focusNote.id) return;
    Haptics.selectionAsync().catch(() => {});
    setParentStack((prev) => [...prev, { id: focusNote.id, title: focusNote.title }]);
    setPeekedConnId(null);
    setRingPage(0);
    onChangeFocus(targetNoteId);
  };

  const handleJumpBreadcrumb = (stackIndex: number) => {
    const target = parentStack[stackIndex];
    if (!target) return;
    Haptics.selectionAsync().catch(() => {});
    setParentStack((prev) => prev.slice(0, stackIndex));
    setPeekedConnId(null);
    setRingPage(0);
    onChangeFocus(target.id);
  };

  const handleTapOrbitNode = (conn: NoteLinkWithDegree) => {
    Haptics.selectionAsync().catch(() => {});
    // First tap peeks the note; second tap on the same node drills right into it
    if (peekedConnId === conn.id) {
      handleDrillDown(conn.linkedNoteId);
    } else {
      setPeekedConnId(conn.id);
    }
  };

  const handleCreateBranch = async (rawTitle: string, relationshipType: RelationshipType) => {
    if (!focusNote) return;
    if (!rawTitle.trim()) {
      Alert.alert('Title required', 'Enter a title for the connected note.');
      return;
    }
    setSaving(true);
    try {
      const db = await getDatabase();
      const child = await createNote(db, { title: rawTitle.trim(), content: '', isInbox: false });
      await createNoteLink(db, {
        sourceNoteId: focusNote.id,
        targetNoteId: child.id,
        relationshipType,
      });
      setBranchModalOpen(false);
      bumpDataVersion();
      await loadFocus();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } finally {
      setSaving(false);
    }
  };

  const handleLinkExisting = async (targetNoteId: string, relationshipType: RelationshipType) => {
    if (!focusNote) return;
    const db = await getDatabase();
    await createNoteLink(db, {
      sourceNoteId: focusNote.id,
      targetNoteId,
      relationshipType,
    });
    setBranchModalOpen(false);
    bumpDataVersion();
    await loadFocus();
  };

  const handleUnlink = async (linkId: string) => {
    const db = await getDatabase();
    await deleteNoteLink(db, linkId);
    bumpDataVersion();
    await loadFocus();
  };

  const handleCreateFirstNote = () => {
    onOpenNote('new');
  };

  const totalPages = Math.max(1, Math.ceil(connections.length / PAGE_SIZE));
  const safePage = Math.min(ringPage, totalPages - 1);
  const visibleConnections = connections.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const addSlotAngles: number[] = useMemo(() => {
    const count = visibleConnections.length;
    if (count === 0) return [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
    const maxButtons = Math.min(3, Math.max(1, PAGE_SIZE - count));
    const step = (2 * Math.PI) / count;
    return Array.from({ length: maxButtons }, (_, i) => -Math.PI / 2 + i * step + step / 2);
  }, [visibleConnections.length]);

  const centerLines = useMemo(
    () => (focusNote ? wrapLabel(focusNote.title, 11) : []),
    [focusNote]
  );

  const linkableNotes = useMemo(() => {
    if (!focusNote) return [];
    const existingNeighborIds = new Set(connections.map((c) => c.linkedNoteId));
    return allNotes.filter((n) => n.id !== focusNote.id && !existingNeighborIds.has(n.id));
  }, [allNotes, connections, focusNote]);

  const peekedConn = useMemo(
    () => connections.find((c) => c.id === peekedConnId) ?? null,
    [connections, peekedConnId]
  );

  if (!focusNote) {
    return (
      <View style={{ paddingTop: 40 }}>
        <EmptyState
          title="No notes to map yet"
          description="Create your first note to start building your orbital mind map."
          actionLabel="New Note"
          onAction={handleCreateFirstNote}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Interactive Breadcrumb Trail OR Subtle Guidance + Persistent Ring Pager */}
      <View style={styles.hintRow}>
        {parentStack.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.breadcrumbBar}
            style={{ flex: 1 }}
          >
            {parentStack.map((crumb, idx) => (
              <View key={`${crumb.id}-${idx}`} style={styles.crumbItem}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleJumpBreadcrumb(idx)}
                  style={[
                    styles.crumbPill,
                    { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.full },
                  ]}
                >
                  <AppText variant="caption" color="secondary" numberOfLines={1} style={{ maxWidth: 110 }}>
                    {crumb.title}
                  </AppText>
                </Pressable>
                <ChevronRight size={13} color={colors.textTertiary} />
              </View>
            ))}
            <View
              style={[
                styles.crumbPill,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent, borderRadius: radius.full },
              ]}
            >
              <AppText variant="caption" color="accent" numberOfLines={1} style={{ maxWidth: 120, fontWeight: '600' }}>
                {focusNote.title}
              </AppText>
            </View>
          </ScrollView>
        ) : (
          <AppText variant="caption" color="tertiary" numberOfLines={1} style={{ flex: 1 }}>
            Tap orbiting note to peek · Tap again to focus
          </AppText>
        )}

        {totalPages > 1 ? (
          <View style={styles.pagerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous orbit page"
              disabled={safePage === 0}
              onPress={() => setRingPage((p) => Math.max(0, p - 1))}
              hitSlop={10}
              style={{ opacity: safePage === 0 ? 0.35 : 1 }}
            >
              <ChevronLeft size={16} color={colors.textPrimary} />
            </Pressable>
            <AppText variant="caption" color="secondary" tabular>
              {safePage + 1}/{totalPages}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next orbit page"
              disabled={safePage >= totalPages - 1}
              onPress={() => setRingPage((p) => Math.min(totalPages - 1, p + 1))}
              hitSlop={10}
              style={{ opacity: safePage >= totalPages - 1 ? 0.35 : 1 }}
            >
              <ChevronRight size={16} color={colors.textPrimary} />
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Orbital Constellation Canvas */}
      <View style={styles.orbitWrap}>
        <Svg width={mapSize} height={mapSize}>
          {parentStack.length > 0 ? (
            <Line
              x1={centerX}
              y1={0}
              x2={centerX}
              y2={centerY - CENTER_NODE_R}
              stroke={colors.borderStrong}
              strokeWidth={1.25}
            />
          ) : null}

          <Circle
            cx={centerX}
            cy={centerY}
            r={orbitR}
            fill="none"
            stroke={colors.borderStrong}
            strokeWidth={1}
            strokeDasharray="4,5"
          />

          {/* Radial spokes + optional relationship labels */}
          {visibleConnections.map((conn, idx) => {
            const angle = -Math.PI / 2 + (2 * Math.PI * idx) / Math.max(1, visibleConnections.length);
            const x = centerX + orbitR * Math.cos(angle);
            const y = centerY + orbitR * Math.sin(angle);
            const isPeeked = peekedConnId === conn.id;
            const relLabel = RELATION_SHORT_LABEL[conn.relationshipType];
            const midX = (centerX + x) / 2;
            const midY = (centerY + y) / 2;
            return (
              <G key={`spoke-${conn.id}`}>
                <Line
                  x1={centerX}
                  y1={centerY}
                  x2={x}
                  y2={y}
                  stroke={isPeeked ? colors.accent : colors.borderStrong}
                  strokeWidth={isPeeked ? 1.6 : 1}
                  opacity={isPeeked ? 0.85 : 0.35}
                />
                {relLabel ? (
                  <SvgText
                    x={midX}
                    y={midY - 3}
                    fontSize={8.5}
                    fontWeight="500"
                    fill={isPeeked ? colors.accent : colors.textTertiary}
                    textAnchor="middle"
                  >
                    {relLabel}
                  </SvgText>
                ) : null}
              </G>
            );
          })}

          {/* Orbiting Notes with Satellite Dots & Memory Pulse */}
          {visibleConnections.map((conn, idx) => {
            const angle = -Math.PI / 2 + (2 * Math.PI * idx) / Math.max(1, visibleConnections.length);
            const x = centerX + orbitR * Math.cos(angle);
            const y = centerY + orbitR * Math.sin(angle);
            const lines = wrapLabel(conn.linkedNoteTitle, 9);
            const isPeeked = peekedConnId === conn.id;
            const satCount = Math.min(4, conn.linkedDegree);

            return (
              <G key={conn.id} onPress={() => handleTapOrbitNode(conn)}>
                {/* Memory Pulse amber ring if this note has due flashcards */}
                {conn.dueCardCount > 0 ? (
                  <Circle
                    cx={x}
                    cy={y}
                    r={CHILD_NODE_R + 5.5}
                    fill="none"
                    stroke={colors.warning}
                    strokeWidth={1.4}
                    strokeDasharray="3,2"
                    opacity={0.9}
                  />
                ) : null}

                {/* Deeper branch satellite dots */}
                {Array.from({ length: satCount }, (_, si) => {
                  const satAngle = angle + (si - (satCount - 1) / 2) * 0.34;
                  const sx = x + (CHILD_NODE_R + 7) * Math.cos(satAngle);
                  const sy = y + (CHILD_NODE_R + 7) * Math.sin(satAngle);
                  return (
                    <Circle
                      key={`sat-${si}`}
                      cx={sx}
                      cy={sy}
                      r={2.2}
                      fill={colors.accent}
                      opacity={0.75}
                    />
                  );
                })}

                <Circle
                  cx={x}
                  cy={y}
                  r={CHILD_NODE_R}
                  fill={isPeeked ? colors.accentSoft : colors.surface}
                  stroke={isPeeked ? colors.accent : colors.borderStrong}
                  strokeWidth={isPeeked ? 1.8 : 1.25}
                />
                {lines.map((line, li) => (
                  <SvgText
                    key={li}
                    x={x}
                    y={y + (lines.length === 1 ? 4 : li === 0 ? -2 : 11)}
                    fontSize={10.5}
                    fontWeight={isPeeked ? '600' : '500'}
                    fill={isPeeked ? colors.accent : colors.textPrimary}
                    textAnchor="middle"
                  >
                    {line}
                  </SvgText>
                ))}
              </G>
            );
          })}

          {/* Orbit + Branch Buttons */}
          {addSlotAngles.map((angle, idx) => {
            const x = centerX + orbitR * Math.cos(angle);
            const y = centerY + orbitR * Math.sin(angle);
            return (
              <G
                key={`add-${idx}`}
                onPress={() => {
                  setBranchInitialMode('create');
                  setBranchModalOpen(true);
                }}
              >
                <Circle cx={x} cy={y} r={22} fill="transparent" />
                <Circle
                  cx={x}
                  cy={y}
                  r={ADD_NODE_R}
                  fill={colors.background}
                  stroke={colors.borderStrong}
                  strokeWidth={1.25}
                />
                <SvgText
                  x={x}
                  y={y + 4.5}
                  fontSize={15}
                  fontWeight="600"
                  fill={colors.textSecondary}
                  textAnchor="middle"
                >
                  +
                </SvgText>
              </G>
            );
          })}

          {/* Center Focal Node */}
          <G onPress={() => onOpenNote(focusNote.id)}>
            <Circle
              cx={centerX}
              cy={centerY}
              r={CENTER_NODE_R + 7}
              fill="none"
              stroke={colors.accent}
              strokeWidth={1.25}
              opacity={0.28}
            />
            <Circle cx={centerX} cy={centerY} r={CENTER_NODE_R} fill={colors.accent} />
            {centerLines.map((line, li) => (
              <SvgText
                key={li}
                x={centerX}
                y={centerY + (centerLines.length === 1 ? 4 : li === 0 ? -3 : 12)}
                fontSize={12.5}
                fontWeight="600"
                fill={colors.accentText}
                textAnchor="middle"
              >
                {line}
              </SvgText>
            ))}
          </G>
        </Svg>
      </View>

      {/* Tap-to-Peek Card when an orbiting node is tapped */}
      {peekedConn ? (
        <Card style={styles.peekCard}>
          <View style={styles.peekTop}>
            <AppText variant="h3" numberOfLines={1} style={{ flex: 1 }}>
              {peekedConn.linkedNoteTitle}
            </AppText>
            {peekedConn.dueCardCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={onOpenReview}
                style={[styles.duePill, { backgroundColor: colors.warningSoft, borderRadius: radius.full }]}
              >
                <Layers size={11} color={colors.warning} />
                <AppText variant="caption" color="warning" style={{ fontWeight: '600' }} tabular>
                  {peekedConn.dueCardCount} due
                </AppText>
              </Pressable>
            ) : null}
          </View>
          {peekedConn.linkedExcerpt ? (
            <AppText variant="bodySmall" color="secondary" numberOfLines={2}>
              {peekedConn.linkedExcerpt}
            </AppText>
          ) : null}
          <View style={styles.bottomBar}>
            <Button
              label="Focus"
              variant="secondary"
              size="sm"
              icon={<Focus size={14} color={colors.textPrimary} />}
              onPress={() => handleDrillDown(peekedConn.linkedNoteId)}
              style={{ flex: 1 }}
            />
            <Button
              label="Open"
              size="sm"
              icon={<ExternalLink size={14} color={colors.accentText} />}
              onPress={() => onOpenNote(peekedConn.linkedNoteId)}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      ) : (
        <View style={styles.bottomBar}>
          <Button
            label="Switch"
            variant="secondary"
            icon={<Compass size={15} color={colors.textPrimary} />}
            onPress={() => setFocusPickerOpen(true)}
          />
          <Button
            label="Branch"
            variant="secondary"
            icon={<Plus size={15} color={colors.textPrimary} />}
            onPress={() => {
              setBranchInitialMode('create');
              setBranchModalOpen(true);
            }}
            style={{ flex: 1 }}
          />
          <Button
            label="Open"
            icon={<ExternalLink size={15} color={colors.accentText} />}
            onPress={() => onOpenNote(focusNote.id)}
            style={{ flex: 1 }}
          />
        </View>
      )}

      <MindMapBranchModal
        visible={branchModalOpen}
        initialMode={branchInitialMode}
        focusTitle={focusNote.title}
        linkableNotes={linkableNotes}
        currentConnections={connections}
        saving={saving}
        onClose={() => setBranchModalOpen(false)}
        onCreateBranch={handleCreateBranch}
        onLinkExisting={handleLinkExisting}
        onUnlink={handleUnlink}
      />

      <MindMapFocusPickerModal
        visible={focusPickerOpen}
        currentFocusId={focusNote.id}
        notes={allNotes}
        onClose={() => setFocusPickerOpen(false)}
        onSelect={(noteId) => {
          setParentStack([]);
          setPeekedConnId(null);
          setRingPage(0);
          onChangeFocus(noteId);
          setFocusPickerOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'space-between', gap: 10 },
  breadcrumbBar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  crumbItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  crumbPill: { paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1 },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pagerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  orbitWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  peekCard: { padding: 14, gap: 8 },
  peekTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  duePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3 },
  bottomBar: { flexDirection: 'row', gap: 10 },
});
