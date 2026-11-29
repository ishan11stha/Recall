import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ArrowLeft, Layers, Orbit, Pin, Redo2, Share2, Trash2, Undo2 } from 'lucide-react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH } from '../../src/theme/tokens';
import { useAppStore } from '../../src/stores/useAppStore';
import { getDatabase } from '../../src/database/client';
import {
  createNote,
  findNoteIdByTitle,
  getNoteById,
  listNotes,
  softDeleteNote,
  touchNoteAccess,
  updateNote,
} from '../../src/database/repositories/notesRepo';
import { createNoteLink, getConnectionsForNote } from '../../src/database/repositories/linksRepo';
import { countFlashcardsForNote } from '../../src/database/repositories/flashcardsRepo';
import { listAttachments } from '../../src/database/repositories/attachmentsRepo';
import { shareLocalFile } from '../../src/services/files/attachmentStorage';
import { syncNoteWikilinksAndTags } from '../../src/features/notes/markdownParser';
import {
  pickAndAttachFile,
  pickAndAttachPhoto,
  removeNoteAttachment,
} from '../../src/features/notes/noteMediaActions';
import { NoteAttachmentsAndBacklinks } from '../../src/features/notes/NoteAttachmentsAndBacklinks';
import type { Attachment, Note, NoteLinkDetail } from '../../src/types/models';
import { computeWordCount, isSafeExternalUrl } from '../../src/utils/id';
import { AppText, Divider } from '../../src/components/ui';
import {
  applyColorToLine,
  applyLiveFormatToLine,
  getActiveLineFormats,
  LiveBlockEditor,
  type LiveFormatCommand,
} from '../../src/components/editor/LiveBlockEditor';
import {
  MarkdownToolbar,
  type FormatAction,
  type TextColorKey,
} from '../../src/components/editor/MarkdownToolbar';

export default function NoteScreen() {
  const { id: routeId } = useLocalSearchParams<{ id: string }>();
  const isDraftRoute = !routeId || routeId === 'new';
  const router = useRouter();
  const { colors, fonts, fontScale } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const setLastDeletedNote = useAppStore((s) => s.setLastDeletedNote);

  const [noteId, setNoteId] = useState<string | null>(isDraftRoute ? null : routeId);
  const noteIdRef = useRef<string | null>(isDraftRoute ? null : routeId);
  const creatingPromiseRef = useRef<Promise<string> | null>(null);
  const [loaded, setLoaded] = useState(isDraftRoute);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const handleEditContent = useCallback((next: string) => {
    setContent((prev) => {
      if (prev === next) return prev;
      setUndoStack((hist) => [...hist.slice(-29), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setContent((cur) => {
        setRedoStack((r) => [...r.slice(-29), cur]);
        return previous;
      });
      Haptics.selectionAsync().catch(() => {});
      return hist.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((hist) => {
      if (hist.length === 0) return hist;
      const next = hist[hist.length - 1];
      setContent((cur) => {
        setUndoStack((u) => [...u.slice(-29), cur]);
        return next;
      });
      Haptics.selectionAsync().catch(() => {});
      return hist.slice(0, -1);
    });
  }, []);

  const ensureNoteId = useCallback(
    async (initialTitle?: string, initialContent?: string): Promise<string> => {
      if (noteIdRef.current) return noteIdRef.current;
      if (creatingPromiseRef.current) return creatingPromiseRef.current;

      creatingPromiseRef.current = (async () => {
        const db = await getDatabase();
        const created = await createNote(db, {
          title: (initialTitle ?? title).trim() || 'Untitled',
          content: initialContent ?? content,
          isInbox: false,
        });
        noteIdRef.current = created.id;
        setNoteId(created.id);
        bumpDataVersion();
        return created.id;
      })();

      try {
        return await creatingPromiseRef.current;
      } finally {
        creatingPromiseRef.current = null;
      }
    },
    [title, content, bumpDataVersion]
  );

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [backlinks, setBacklinks] = useState<NoteLinkDetail[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [cardCount, setCardCount] = useState(0);
  const isFirstLoad = useRef(!isDraftRoute);
  const latestRef = useRef({ title: '', content: '', loaded: isDraftRoute, dirty: false });

  useEffect(() => {
    latestRef.current.title = title;
    latestRef.current.content = content;
    latestRef.current.loaded = loaded;
  }, [title, content, loaded]);

  const loadMeta = useCallback(async (targetId?: string | null) => {
    const resolvedId = targetId ?? noteIdRef.current;
    const db = await getDatabase();
    if (!resolvedId) {
      const notesList = await listNotes(db, { limit: 150 });
      setAllNotes(notesList);
      setCardCount(0);
      return;
    }
    const [atts, conns, notesList, cardsForNote] = await Promise.all([
      listAttachments(db, { noteId: resolvedId }),
      getConnectionsForNote(db, resolvedId),
      listNotes(db, { limit: 150 }),
      countFlashcardsForNote(db, resolvedId),
    ]);
    setAttachments(atts);
    setBacklinks(conns.backlinks);
    setAllNotes(notesList.filter((n) => n.id !== resolvedId));
    setCardCount(cardsForNote);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (isDraftRoute) {
        await loadMeta(null);
        if (!mounted) return;
        isFirstLoad.current = false;
        setLoaded(true);
        return;
      }
      if (!routeId) return;
      const db = await getDatabase();
      const note = await getNoteById(db, routeId);
      if (!mounted) return;
      if (note) {
        await touchNoteAccess(db, routeId);
        setTitle(note.title === 'Untitled' || note.title === 'Untitled Note' ? '' : note.title);
        setContent(note.content);
        setIsPinned(note.isPinned);
      }
      await loadMeta(routeId);
      if (!mounted) return;
      isFirstLoad.current = false;
      setLoaded(true);
    })();
    return () => {
      mounted = false;
    };
  }, [routeId, isDraftRoute, loadMeta]);

  // Flush any pending unsaved edits on unmount (e.g., Android hardware Back)
  useEffect(() => {
    const stateRef = latestRef;
    const idRef = noteIdRef;
    return () => {
      const { title: t, content: c, loaded: isLoaded, dirty } = stateRef.current;
      if (!isLoaded || !dirty) return;
      const hasAnyText = t.trim().length > 0 || c.trim().length > 0;
      const existingId = idRef.current;
      if (!existingId && !hasAnyText) return;
      void (async () => {
        try {
          const db = await getDatabase();
          if (!existingId) {
            const created = await createNote(db, {
              title: t.trim() || 'Untitled',
              content: c,
              isInbox: false,
            });
            await syncNoteWikilinksAndTags(db, created.id, c);
          } else {
            await updateNote(db, existingId, { title: t.trim() || 'Untitled', content: c });
            await syncNoteWikilinksAndTags(db, existingId, c);
          }
          bumpDataVersion();
        } catch {
          // Best-effort unmount flush
        }
      })();
    };
  }, [bumpDataVersion]);

  useEffect(() => {
    if (!loaded || isFirstLoad.current) return;
    const hasAnyText = title.trim().length > 0 || content.trim().length > 0;
    if (!noteIdRef.current && !hasAnyText) return;

    let active = true;
    latestRef.current.dirty = true;
    const timer = setTimeout(async () => {
      if (active) setSaveStatus('saving');
      try {
        const db = await getDatabase();
        const activeId = noteIdRef.current ?? (await ensureNoteId(title, content));
        await updateNote(db, activeId, { title: title.trim() || 'Untitled', content });
        await syncNoteWikilinksAndTags(db, activeId, content);
        latestRef.current.dirty = false;
        bumpDataVersion();
      } catch {
        // Keep dirty=true so next edit or unmount retries
      } finally {
        if (active) setSaveStatus('saved');
      }
    }, 550);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loaded, title, content, bumpDataVersion, ensureNoteId]);

  const activeWikilinkQuery = useMemo(() => {
    const line = content.split('\n')[activeLineIndex] ?? '';
    const match = line.match(/\[\[([^[\]]*)$/);
    return match ? match[1] : null;
  }, [content, activeLineIndex]);

  const wikilinkSuggestions = useMemo(() => {
    if (activeWikilinkQuery === null) return [];
    const q = activeWikilinkQuery.trim().toLowerCase();
    return allNotes.filter((n) => (q ? n.title.toLowerCase().includes(q) : true)).slice(0, 6);
  }, [activeWikilinkQuery, allNotes]);

  const handleApplyFormat = (action: FormatAction) => {
    const next = applyLiveFormatToLine(
      content,
      activeLineIndex,
      action.key as LiveFormatCommand,
      attachments
    );
    handleEditContent(next);
  };

  const handleApplyColor = (colorKey: TextColorKey) => {
    handleEditContent(applyColorToLine(content, activeLineIndex, colorKey, attachments));
  };

  const handleInsertMedia = async (kind: 'camera' | 'library' | 'file') => {
    const activeId = await ensureNoteId();
    const embed =
      kind === 'file' ? await pickAndAttachFile(activeId) : await pickAndAttachPhoto(activeId, kind);
    if (!embed) return;
    const lines = content.split('\n');
    const insertAt = Math.min(activeLineIndex + 1, lines.length);
    lines.splice(insertAt, 0, embed, '');
    handleEditContent(lines.join('\n'));
    setActiveLineIndex(insertAt + 1);
    bumpDataVersion();
    await loadMeta(activeId);
  };

  const handleOpenWikilink = async (targetTitle: string) => {
    const activeId = await ensureNoteId();
    const db = await getDatabase();
    const existingId = await findNoteIdByTitle(db, targetTitle);
    if (existingId) {
      router.push(`/notes/${existingId}`);
      return;
    }
    const created = await createNote(db, { title: targetTitle, content: '', isInbox: false });
    await createNoteLink(db, { sourceNoteId: activeId, targetNoteId: created.id, relationshipType: 'related_to' });
    bumpDataVersion();
    router.push(`/notes/${created.id}`);
  };

  const handleOpenLink = async (url: string) => {
    if (url.startsWith('file://')) {
      await shareLocalFile(url).catch(() => Alert.alert('Unable to open file'));
      return;
    }
    if (!isSafeExternalUrl(url)) return;
    Linking.openURL(url).catch(() => {});
  };

  const handleBack = async () => {
    const hasAnyText = title.trim().length > 0 || content.trim().length > 0;
    if (loaded && latestRef.current.dirty && (noteIdRef.current || hasAnyText)) {
      const db = await getDatabase();
      const activeId = noteIdRef.current ?? (await ensureNoteId(title, content));
      await updateNote(db, activeId, { title: title.trim() || 'Untitled', content });
      await syncNoteWikilinksAndTags(db, activeId, content);
      latestRef.current.dirty = false;
      bumpDataVersion();
    }
    router.back();
  };

  const handleDeleteNote = () => {
    const activeId = noteIdRef.current;
    if (!activeId) {
      latestRef.current.dirty = false;
      router.back();
      return;
    }
    Alert.alert('Delete note?', 'You can undo right after deleting.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const db = await getDatabase();
          await softDeleteNote(db, activeId);
          latestRef.current.dirty = false;
          setLastDeletedNote({ id: activeId, title: title.trim() || 'Untitled' });
          bumpDataVersion();
          router.back();
        },
      },
    ]);
  };

  const handleShareNote = async () => {
    const cleanTitle = title.trim() || 'Untitled';
    const cleanBody = content
      .replace(/<\/?(c(?::[a-z]+)?|u)>/g, '')
      .replace(/==|~~/g, '')
      .trim();
    if (!title.trim() && !cleanBody) return;
    await Share.share({
      title: cleanTitle,
      message: cleanBody ? `${cleanTitle}\n\n${cleanBody}` : cleanTitle,
    }).catch(() => {});
  };

  const wordCount = useMemo(() => computeWordCount(`${title} ${content}`), [title, content]);
  const activeFormats = useMemo(
    () => getActiveLineFormats(content, activeLineIndex, attachments),
    [content, activeLineIndex, attachments]
  );

  const hasNoteContent = Boolean(noteId || title.trim() || content.trim());

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      {/* Single Clean Top Bar — No Read/Edit Toggle */}
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={handleBack} hitSlop={12}>
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.75} />
        </Pressable>
        <AppText variant="caption" color="tertiary" tabular numberOfLines={1} style={{ flexShrink: 1 }}>
          {wordCount} words · {saveStatus === 'saving' ? 'Saving…' : 'Saved'}
        </AppText>
        <View style={styles.topRightActions}>
          {undoStack.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Undo"
              onPress={handleUndo}
              hitSlop={10}
            >
              <Undo2 size={18} color={colors.textSecondary} strokeWidth={1.75} />
            </Pressable>
          ) : null}
          {redoStack.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Redo"
              onPress={handleRedo}
              hitSlop={10}
            >
              <Redo2 size={18} color={colors.textSecondary} strokeWidth={1.75} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share note"
            disabled={!hasNoteContent}
            onPress={() => void handleShareNote()}
            hitSlop={10}
            style={{ opacity: hasNoteContent ? 1 : 0.35 }}
          >
            <Share2 size={18} color={colors.textSecondary} strokeWidth={1.75} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPinned ? 'Unpin note' : 'Pin note'}
            disabled={!hasNoteContent}
            onPress={async () => {
              if (!hasNoteContent) return;
              const activeId = noteIdRef.current ?? (await ensureNoteId(title, content));
              Haptics.selectionAsync().catch(() => {});
              const next = !isPinned;
              setIsPinned(next);
              const db = await getDatabase();
              await updateNote(db, activeId, { isPinned: next });
              bumpDataVersion();
            }}
            hitSlop={10}
            style={{ opacity: hasNoteContent ? 1 : 0.35 }}
          >
            <Pin size={19} color={isPinned ? colors.accent : colors.textTertiary} strokeWidth={1.75} />
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.editorContent}
          keyboardShouldPersistTaps="handled"
        >
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Title"
            placeholderTextColor={colors.textTertiary}
            multiline
            style={{
              fontFamily: fonts.serifMedium,
              fontSize: Math.round(28 * fontScale),
              lineHeight: Math.round(35 * fontScale),
              color: colors.textPrimary,
            }}
          />

          <Divider style={styles.titleDivider} />

          <LiveBlockEditor
            content={content}
            attachments={attachments}
            activeLineIndex={activeLineIndex}
            onActiveLineChange={setActiveLineIndex}
            onChangeContent={handleEditContent}
            onOpenWikilink={handleOpenWikilink}
            onOpenLink={handleOpenLink}
            onAppendLine={() => {
              setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 40);
            }}
            onRemoveAttachmentByTitle={async (attTitle) => {
              const target = attachments.find(
                (a) => a.title.toLowerCase() === attTitle.toLowerCase()
              );
              if (target) {
                await removeNoteAttachment(target);
                bumpDataVersion();
                await loadMeta();
              }
            }}
          />

          <NoteAttachmentsAndBacklinks
            content={content}
            attachments={attachments}
            backlinks={backlinks}
            onOpenFile={handleOpenLink}
            onRemoveAttachment={async (att) => {
              await removeNoteAttachment(att);
              bumpDataVersion();
              await loadMeta();
            }}
            onOpenNote={(noteId) => router.push(`/notes/${noteId}`)}
          />
        </ScrollView>

        {activeWikilinkQuery !== null && wikilinkSuggestions.length > 0 ? (
          <View
            style={[
              styles.suggestWrap,
              { backgroundColor: colors.surfaceSubtle, borderTopColor: colors.border },
            ]}
          >
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="always"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.suggestBar}
            >
              {wikilinkSuggestions.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    const lines = content.split('\n');
                    lines[activeLineIndex] = (lines[activeLineIndex] ?? '').replace(
                      /\[\[[^[\]]*$/,
                      `[[${item.title}]]`
                    );
                    handleEditContent(lines.join('\n'));
                  }}
                  style={[
                    styles.suggestChip,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <AppText variant="caption" color="accent" style={{ fontWeight: '600' }}>
                    [[{item.title}]]
                  </AppText>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <MarkdownToolbar
          activeFormats={activeFormats}
          onApply={handleApplyFormat}
          onApplyColor={handleApplyColor}
          onCapturePhoto={() => void handleInsertMedia('camera')}
          onAttachImage={() => void handleInsertMedia('library')}
          onAttachFile={() => void handleInsertMedia('file')}
        />

        {!keyboardVisible ? (
          <>
            <Divider />

            <View style={[styles.footerBar, { backgroundColor: colors.background }]}>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/mindmap',
                    params: noteId ? { focusNoteId: noteId } : {},
                  })
                }
                style={styles.footerAction}
              >
                <Orbit size={17} color={colors.textSecondary} strokeWidth={1.75} />
                <AppText variant="caption" color="secondary">Mind Map</AppText>
              </Pressable>
              <Pressable
                onPress={() => {
                  const highlightedLines = content
                    .split('\n')
                    .filter((l) => /==[^=]+==/.test(l))
                    .map((l) =>
                      l
                        .replace(/==([^=]+)==/g, '$1')
                        .replace(/<\/?(c(?::[a-z]+)?|u)>/g, '')
                        .replace(/^[#>\-\s[\]xX*]+/, '')
                        .trim()
                    )
                    .filter(Boolean);
                  const prefillParagraph =
                    highlightedLines.length > 0 ? highlightedLines.join(' ') : content.trim();
                  router.push({
                    pathname: '/flashcards/edit/[id]',
                    params: {
                      id: 'new',
                      ...(noteId ? { noteId } : {}),
                      prefillFront: title.trim() || 'Untitled',
                      prefillParagraph,
                    },
                  });
                }}
                style={styles.footerAction}
              >
                <Layers size={17} color={colors.textSecondary} strokeWidth={1.75} />
                <AppText variant="caption" color="secondary">
                  {cardCount > 0 ? `Cards (${cardCount})` : 'Make Card'}
                </AppText>
              </Pressable>
              <Pressable onPress={handleDeleteNote} style={styles.footerAction}>
                <Trash2 size={17} color={colors.danger} strokeWidth={1.75} />
                <AppText variant="caption" color="danger">Delete</AppText>
              </Pressable>
            </View>
          </>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingVertical: 12, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  topRightActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  editorContent: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 36, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  titleDivider: { marginTop: 10, marginBottom: 4 },
  suggestWrap: { height: 42, flexShrink: 0, flexGrow: 0, borderTopWidth: 1, justifyContent: 'center' },
  suggestBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  suggestChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, borderWidth: 1 },
  footerBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: 11, paddingHorizontal: 16 },
  footerAction: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 10 },
});
