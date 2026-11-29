import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { ExternalLink, Minus, Orbit, Plus, RotateCcw } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { useAppStore } from '../../stores/useAppStore';
import { getDatabase } from '../../database/client';
import {
  getMindMapFieldData,
  type FieldNode,
  type GraphEdge,
} from '../../database/repositories/linksRepo';
import { AppText, Button, Card, EmptyState } from '../../components/ui';

interface FieldConstellationViewProps {
  selectedTagId: string | null;
  onFocusInOrbit: (noteId: string) => void;
  onOpenNote: (noteId: string) => void;
  onCreateNote: () => void;
}

interface PositionedNode extends FieldNode {
  x: number;
  y: number;
  r: number;
}

function truncateLabel(text: string, maxChars = 12): string {
  const clean = text.trim();
  return clean.length <= maxChars ? clean : `${clean.slice(0, maxChars - 1)}…`;
}

function computeConstellationLayout(
  nodes: FieldNode[],
  width: number,
  height: number
): { positioned: PositionedNode[]; outerRingR: number | null } {
  if (nodes.length === 0) return { positioned: [], outerRingR: null };

  const cx = width / 2;
  const cy = height / 2;
  const minDim = Math.min(width, height);
  const connected = nodes.filter((n) => n.degree > 0);
  const isolated = nodes.filter((n) => n.degree === 0);

  const positioned: PositionedNode[] = [];

  if (connected.length > 0) {
    // Primary hub near center
    const hub = connected[0];
    positioned.push({
      ...hub,
      x: cx,
      y: cy,
      r: Math.min(28, 20 + Math.min(hub.degree, 6) * 1.4),
    });

    // Inner ring (up to 7 neighbors/hubs)
    const inner = connected.slice(1, 8);
    const innerR = minDim * 0.25;
    inner.forEach((n, i) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, inner.length);
      positioned.push({
        ...n,
        x: cx + innerR * Math.cos(angle),
        y: cy + innerR * Math.sin(angle),
        r: Math.min(23, 16 + Math.min(n.degree, 5) * 1.2),
      });
    });

    // Middle ring (remaining connected notes)
    const middle = connected.slice(8);
    const middleR = minDim * 0.41;
    middle.forEach((n, i) => {
      const angle = -Math.PI / 3 + (2 * Math.PI * i) / Math.max(1, middle.length);
      positioned.push({
        ...n,
        x: cx + middleR * Math.cos(angle),
        y: cy + middleR * Math.sin(angle),
        r: 15,
      });
    });
  }

  // Quiet outer ring for unlinked notes (always kept inside visible canvas bounds)
  let outerRingR: number | null = null;
  if (isolated.length > 0) {
    outerRingR = connected.length > 8 ? minDim * 0.44 : connected.length > 0 ? minDim * 0.41 : minDim * 0.3;
    isolated.forEach((n, i) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, isolated.length);
      positioned.push({
        ...n,
        x: cx + outerRingR! * Math.cos(angle),
        y: cy + outerRingR! * Math.sin(angle),
        r: 13,
      });
    });
  }

  return { positioned, outerRingR };
}

export function FieldConstellationView({
  selectedTagId,
  onFocusInOrbit,
  onOpenNote,
  onCreateNote,
}: FieldConstellationViewProps) {
  const { colors, radius } = useTheme();
  const { width: winW, height: winH } = useWindowDimensions();
  const dataVersion = useAppStore((s) => s.dataVersion);

  const canvasW = Math.max(280, Math.min(winW - 44, 716));
  const canvasH = Math.max(280, Math.min(winH * 0.52, 430));

  const [nodes, setNodes] = useState<FieldNode[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [unlinkedCount, setUnlinkedCount] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panOriginRef = useRef({ x: 0, y: 0 });
  const pinchOriginRef = useRef(1);

  const loadField = useCallback(async () => {
    const db = await getDatabase();
    const data = await getMindMapFieldData(db, { tagId: selectedTagId, maxNodes: 48 });
    setNodes(data.nodes);
    setEdges(data.edges);
    setUnlinkedCount(data.unlinkedCount);
    setSelectedId((prev) => (prev && data.nodes.some((n) => n.id === prev) ? prev : null));
  }, [selectedTagId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadField();
    });
    return () => {
      active = false;
    };
  }, [loadField, dataVersion]);

  const { positioned, outerRingR } = useMemo(
    () => computeConstellationLayout(nodes, canvasW, canvasH),
    [nodes, canvasW, canvasH]
  );

  const nodeById = useMemo(
    () => new Map(positioned.map((n) => [n.id, n])),
    [positioned]
  );

  const selectedNode = selectedId ? nodeById.get(selectedId) ?? null : null;

  const panGesture = usePanGesture({
    disableReanimated: true,
    minDistance: 4,
    onBegin: () => {
      panOriginRef.current = pan;
    },
    onUpdate: (e) => {
      const limit = Math.max(120, canvasW * 0.65 * scale);
      setPan({
        x: Math.max(-limit, Math.min(limit, panOriginRef.current.x + e.translationX)),
        y: Math.max(-limit, Math.min(limit, panOriginRef.current.y + e.translationY)),
      });
    },
  });

  const pinchGesture = usePinchGesture({
    disableReanimated: true,
    onBegin: () => {
      pinchOriginRef.current = scale;
    },
    onUpdate: (e) => {
      const next = Math.max(0.65, Math.min(2.2, pinchOriginRef.current * e.scale));
      setScale(Number(next.toFixed(2)));
    },
  });

  const fieldGesture = useSimultaneousGestures(panGesture, pinchGesture);

  const handleZoom = (delta: number) => {
    setScale((prev) => Math.max(0.65, Math.min(2.2, Number((prev + delta).toFixed(2)))));
  };

  const handleResetView = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  if (nodes.length === 0) {
    return (
      <View style={{ paddingTop: 40 }}>
        <EmptyState
          title={selectedTagId ? 'No notes in this tag' : 'Your knowledge field is empty'}
          description={
            selectedTagId
              ? 'Clear the tag filter to see all notes across your workspace.'
              : 'Create notes and link ideas with [[wikilinks]] to watch your field grow.'
          }
          actionLabel={selectedTagId ? undefined : 'New Note'}
          onAction={selectedTagId ? undefined : onCreateNote}
        />
      </View>
    );
  }

  const dueNodesCount = nodes.filter((n) => n.dueCardCount > 0).length;

  return (
    <View style={styles.container}>
      {/* Compact Field Telemetry Strip */}
      <View style={styles.statsStrip}>
        <AppText variant="caption" color="secondary" tabular>
          {nodes.length} {nodes.length === 1 ? 'note' : 'notes'} · {edges.length}{' '}
          {edges.length === 1 ? 'link' : 'links'}
          {unlinkedCount > 0 ? ` · ${unlinkedCount} unlinked` : ''}
        </AppText>
        {dueNodesCount > 0 ? (
          <View style={styles.pulseLegend}>
            <View style={[styles.pulseDot, { backgroundColor: colors.warning }]} />
            <AppText variant="caption" color="warning" tabular>
              {dueNodesCount} due
            </AppText>
          </View>
        ) : null}
      </View>

      {/* Interactive Pan/Zoom Overall Field Canvas */}
      <View
        style={[
          styles.canvasFrame,
          {
            height: canvasH,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.md,
          },
        ]}
      >
        <GestureDetector gesture={fieldGesture}>
          <View style={{ flex: 1 }}>
            <Svg width={canvasW} height={canvasH}>
              <G
                transform={`translate(${canvasW / 2 + pan.x}, ${canvasH / 2 + pan.y}) scale(${scale}) translate(${-canvasW / 2}, ${-canvasH / 2})`}
              >
                {outerRingR ? (
                  <Circle
                    cx={canvasW / 2}
                    cy={canvasH / 2}
                    r={outerRingR}
                    fill="none"
                    stroke={colors.border}
                    strokeWidth={1}
                    strokeDasharray="3,6"
                  />
                ) : null}

                {/* Edges */}
                {edges.map((edge) => {
                  const a = nodeById.get(edge.source);
                  const b = nodeById.get(edge.target);
                  if (!a || !b) return null;
                  const highlighted = selectedId === edge.source || selectedId === edge.target;
                  return (
                    <Line
                      key={edge.id}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={highlighted ? colors.accent : colors.borderStrong}
                      strokeWidth={highlighted ? 1.6 : 1}
                      opacity={highlighted ? 0.9 : 0.45}
                    />
                  );
                })}

                {/* Nodes */}
                {positioned.map((node) => {
                  const isSelected = node.id === selectedId;
                  const isHub = node.degree >= 2;
                  const hasDue = node.dueCardCount > 0;
                  return (
                    <G
                      key={node.id}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setSelectedId(node.id);
                      }}
                    >
                      <Circle cx={node.x} cy={node.y} r={Math.max(22, node.r + 6)} fill="transparent" />
                      {hasDue ? (
                        <Circle
                          cx={node.x}
                          cy={node.y}
                          r={node.r + 4.5}
                          fill="none"
                          stroke={colors.warning}
                          strokeWidth={1.4}
                          strokeDasharray="3,2"
                          opacity={0.9}
                        />
                      ) : null}
                      {isSelected ? (
                        <Circle
                          cx={node.x}
                          cy={node.y}
                          r={node.r + 7}
                          fill="none"
                          stroke={colors.accent}
                          strokeWidth={1.5}
                          opacity={0.45}
                        />
                      ) : null}
                      <Circle
                        cx={node.x}
                        cy={node.y}
                        r={node.r}
                        fill={
                          isSelected || isHub
                            ? colors.accent
                            : node.degree > 0
                            ? colors.background
                            : colors.surfaceSubtle
                        }
                        stroke={
                          isSelected || isHub
                            ? colors.accent
                            : node.degree > 0
                            ? colors.borderStrong
                            : colors.border
                        }
                        strokeWidth={1.25}
                      />
                      <SvgText
                        x={node.x}
                        y={node.y + node.r + 12}
                        fontSize={10}
                        fontWeight={isSelected || isHub ? '600' : '500'}
                        fill={isSelected ? colors.accent : colors.textSecondary}
                        textAnchor="middle"
                      >
                        {truncateLabel(node.title, 13)}
                      </SvgText>
                    </G>
                  );
                })}
              </G>
            </Svg>
          </View>
        </GestureDetector>

        {/* Floating Zoom Controls */}
        <View
          style={[
            styles.zoomBar,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderRadius: radius.full,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
            onPress={() => handleZoom(-0.25)}
            style={styles.zoomBtn}
            hitSlop={6}
          >
            <Minus size={14} color={colors.textPrimary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset view"
            onPress={handleResetView}
            style={styles.zoomBtn}
            hitSlop={6}
          >
            <RotateCcw size={13} color={colors.textSecondary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
            onPress={() => handleZoom(0.25)}
            style={styles.zoomBtn}
            hitSlop={6}
          >
            <Plus size={14} color={colors.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Tap-to-Peek Card */}
      {selectedNode ? (
        <Card style={styles.peekCard}>
          <View style={styles.peekTop}>
            <AppText variant="h3" numberOfLines={1} style={{ flex: 1 }}>
              {selectedNode.title}
            </AppText>
            <AppText variant="caption" color="tertiary" tabular>
              {selectedNode.degree} {selectedNode.degree === 1 ? 'link' : 'links'}
              {selectedNode.dueCardCount > 0 ? ` · ${selectedNode.dueCardCount} due` : ''}
            </AppText>
          </View>
          {selectedNode.excerpt ? (
            <AppText variant="bodySmall" color="secondary" numberOfLines={2}>
              {selectedNode.excerpt}
            </AppText>
          ) : null}
          <View style={styles.peekActions}>
            <Button
              label="Focus Orbit"
              variant="secondary"
              size="sm"
              icon={<Orbit size={14} color={colors.textPrimary} />}
              onPress={() => onFocusInOrbit(selectedNode.id)}
              style={{ flex: 1 }}
            />
            <Button
              label="Open Note"
              size="sm"
              icon={<ExternalLink size={14} color={colors.accentText} />}
              onPress={() => onOpenNote(selectedNode.id)}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      ) : (
        <AppText variant="caption" color="tertiary" style={{ textAlign: 'center', paddingVertical: 6 }}>
          Drag to pan · Tap any node to peek or focus its orbit
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: 10 },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pulseLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  canvasFrame: {
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  zoomBar: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 4,
    paddingVertical: 3,
    gap: 2,
  },
  zoomBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peekCard: {
    padding: 14,
    gap: 8,
    elevation: 2,
  },
  peekTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  peekActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
});
