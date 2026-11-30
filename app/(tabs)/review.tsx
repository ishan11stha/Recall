import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Play, Plus } from 'lucide-react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH } from '../../src/theme/tokens';
import { useAppStore } from '../../src/stores/useAppStore';
import { getDatabase } from '../../src/database/client';
import {
  countReviewedToday,
  deleteFlashcard,
  listFlashcards,
  restoreFlashcard,
} from '../../src/database/repositories/flashcardsRepo';
import type { Flashcard } from '../../src/types/models';
import { formatIntervalDays } from '../../src/utils/id';
import { AppText, Button, Divider, EmptyState, SwipeToDeleteRow } from '../../src/components/ui';

const ListDivider = () => <Divider />;

export default function ReviewScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [dueCards, setDueCards] = useState<Flashcard[]>([]);
  const [allCards, setAllCards] = useState<Flashcard[]>([]);
  const [reviewedToday, setReviewedToday] = useState(0);
  const [lastDeletedCard, setLastDeletedCard] = useState<{ id: string; front: string } | null>(null);

  useEffect(() => {
    if (!lastDeletedCard) return;
    const timer = setTimeout(() => setLastDeletedCard(null), 5000);
    return () => clearTimeout(timer);
  }, [lastDeletedCard]);

  const handleSlideDeleteCard = async (card: Flashcard) => {
    const db = await getDatabase();
    await deleteFlashcard(db, card.id);
    setAllCards((prev) => prev.filter((c) => c.id !== card.id));
    setDueCards((prev) => prev.filter((c) => c.id !== card.id));
    setLastDeletedCard({ id: card.id, front: card.front });
    bumpDataVersion();
  };

  const handleUndoDeleteCard = async () => {
    if (!lastDeletedCard) return;
    const db = await getDatabase();
    await restoreFlashcard(db, lastDeletedCard.id);
    setLastDeletedCard(null);
    bumpDataVersion();
    void load();
  };

  const load = useCallback(async () => {
    const db = await getDatabase();
    const [due, all, todayCount] = await Promise.all([
      listFlashcards(db, { dueOnly: true }),
      listFlashcards(db),
      countReviewedToday(db),
    ]);
    setDueCards(due);
    setAllCards(all);
    setReviewedToday(todayCount);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (dataVersion > 0) {
      void Promise.resolve().then(() => load());
    }
  }, [dataVersion, load]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Minimal Header */}
      <View style={styles.header}>
        <AppText variant="display">Review</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New flashcard"
          hitSlop={8}
          onPress={() =>
            router.push({ pathname: '/flashcards/edit/[id]', params: { id: 'new' } })
          }
          style={[styles.newBtn, { backgroundColor: colors.accent }]}
        >
          <Plus size={18} color={colors.accentText} strokeWidth={2.2} />
        </Pressable>
      </View>

      {/* Calm Single-Column Summary */}
      <View style={styles.heroBlock}>
        <AppText variant="stat" tabular>
          {dueCards.length === 0 ? 'All caught up' : `${dueCards.length} due`}
        </AppText>
        <AppText variant="bodySmall" color="secondary" tabular>
          {allCards.length} {allCards.length === 1 ? 'card' : 'cards'} total
          {reviewedToday > 0 ? ` · ${reviewedToday} reviewed today` : ''}
        </AppText>

        {reviewedToday > 0 || dueCards.length > 0 ? (
          <View style={[styles.dailyTrack, { backgroundColor: colors.surfaceSubtle }]}>
            <View
              style={[
                styles.dailyFill,
                {
                  backgroundColor: colors.accent,
                  width: `${Math.min(
                    100,
                    Math.round((reviewedToday / Math.max(1, reviewedToday + dueCards.length)) * 100)
                  )}%`,
                },
              ]}
            />
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
          {dueCards.length > 0 ? (
            <Button
              label="Start Review"
              icon={<Play size={15} color={colors.accentText} />}
              onPress={() => router.push('/flashcards/session')}
            />
          ) : null}
          <Button
            label="From Paragraph"
            variant={dueCards.length > 0 ? 'secondary' : 'primary'}
            onPress={() =>
              router.push({
                pathname: '/flashcards/edit/[id]',
                params: { id: 'new', mode: 'paragraph' },
              })
            }
          />
        </View>
      </View>

      <Divider style={{ marginHorizontal: 22 }} />

      {/* Clean Single-Column Card List */}
      <FlatList
        data={allCards}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={ListDivider}
        ListEmptyComponent={
          <View style={{ paddingTop: 36 }}>
            <EmptyState
              title="No flashcards yet"
              description="Turn key ideas from your notes into flashcards to remember them effortlessly."
              actionLabel="New Flashcard"
              onAction={() =>
                router.push({ pathname: '/flashcards/edit/[id]', params: { id: 'new' } })
              }
            />
          </View>
        }
        renderItem={({ item }) => (
          <SwipeToDeleteRow onDelete={() => void handleSlideDeleteCard(item)}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit card ${item.front}`}
              onPress={() => router.push(`/flashcards/edit/${item.id}`)}
              style={({ pressed }) => [styles.cardRow, { opacity: pressed ? 0.65 : 1 }]}
            >
              <AppText variant="h3" numberOfLines={1}>
                {item.front}
              </AppText>
              <AppText variant="bodySmall" color="secondary" numberOfLines={1}>
                {item.back}
              </AppText>
              {item.reviewState ? (
                <AppText variant="caption" color="tertiary" tabular>
                  {item.reviewState.reps === 0
                    ? 'New'
                    : `Interval ${formatIntervalDays(item.reviewState.scheduledDays)}`}
                </AppText>
              ) : null}
            </Pressable>
          </SwipeToDeleteRow>
        )}
      />

      {lastDeletedCard ? (
        <View style={[styles.undoToast, { backgroundColor: colors.textPrimary }]}>
          <AppText variant="bodySmall" color="inverse" numberOfLines={1} style={{ flex: 1 }}>
            Deleted &ldquo;{lastDeletedCard.front}&rdquo;
          </AppText>
          <Pressable accessibilityRole="button" onPress={handleUndoDeleteCard} hitSlop={8}>
            <AppText variant="label" color="accent" style={{ fontWeight: '700' }}>
              Undo
            </AppText>
          </Pressable>
        </View>
      ) : null}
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
  newBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBlock: {
    paddingHorizontal: 22,
    paddingVertical: 14,
    gap: 4,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  dailyTrack: {
    height: 3,
    width: '100%',
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 6,
  },
  dailyFill: {
    height: '100%',
    borderRadius: 2,
  },
  listContent: {
    paddingHorizontal: 22,
    paddingBottom: 40,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  cardRow: {
    paddingVertical: 15,
    gap: 4,
  },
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
