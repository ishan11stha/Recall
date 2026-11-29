import type { DatabaseAdapter } from '../../database/adapter';
import { createFlashcardsBatch } from '../../database/repositories/flashcardsRepo';
import { createNote } from '../../database/repositories/notesRepo';
import { getSettingValue, setSettingValue } from '../../database/repositories/settingsRepo';
import { syncNoteWikilinksAndTags } from '../../features/notes/markdownParser';

const ONBOARDING_FLAG_KEY = 'onboarding_seeded';

/**
 * Seeds a minimal, interconnected starter workspace on the very first launch
 * so new users immediately see Notes, Mind Map, and Review in action.
 * Never touches existing user libraries.
 */
export async function seedStarterWorkspaceIfFirstLaunch(db: DatabaseAdapter): Promise<boolean> {
  const alreadySeeded = await getSettingValue(db, ONBOARDING_FLAG_KEY);
  if (alreadySeeded === '1') return false;

  const existing = await db.getFirstAsync<{ note_count: number; card_count: number }>(
    `SELECT
       (SELECT COUNT(*) FROM notes WHERE deleted_at IS NULL) AS note_count,
       (SELECT COUNT(*) FROM flashcards WHERE deleted_at IS NULL) AS card_count`
  );

  if ((existing?.note_count ?? 0) > 0 || (existing?.card_count ?? 0) > 0) {
    await setSettingValue(db, ONBOARDING_FLAG_KEY, '1');
    return false;
  }

  const welcomeContent = [
    'RECALL is your quiet, 100% offline space to write, connect, and remember.',
    '',
    '## Start here',
    '- [ ] Explore your visual web in [[Mind Map Guide]]',
    '- [ ] Try live checkboxes, colors, and highlights in [[Quick Formatting]]',
    '- [ ] Slide left on any note or flashcard to delete it (with 5-second Undo)',
    '',
    '#welcome',
  ].join('\n');

  const mindMapContent = [
    'Every link between notes automatically appears in your Mind Map.',
    '',
    '- Tap any orbiting circle to focus on it',
    '- Tap + on the orbit ring to create or link a branch',
    '- Tap the center circle to jump straight into the note',
    '',
    'Back to [[Welcome to RECALL]].',
    '',
    '#guide',
  ].join('\n');

  const formattingContent = [
    'Everything formats live as you write — no mode switching.',
    '',
    '## Try the toolbar below',
    '**Bold ideas stand out clearly.**',
    '==Highlight key sentences you want to review later.==',
    '> Good notes are short, clear, and connected.',
    '- [x] Tap a checkbox to mark it done',
    '- [ ] Attach photos from your camera or gallery',
    '',
    '#guide',
  ].join('\n');

  const welcome = await createNote(db, {
    title: 'Welcome to RECALL',
    content: welcomeContent,
    isPinned: true,
    isInbox: false,
  });
  const mindMap = await createNote(db, {
    title: 'Mind Map Guide',
    content: mindMapContent,
    isInbox: false,
  });
  const formatting = await createNote(db, {
    title: 'Quick Formatting',
    content: formattingContent,
    isInbox: false,
  });

  await syncNoteWikilinksAndTags(db, welcome.id, welcomeContent);
  await syncNoteWikilinksAndTags(db, mindMap.id, mindMapContent);
  await syncNoteWikilinksAndTags(db, formatting.id, formattingContent);

  await createFlashcardsBatch(db, [
    {
      front: 'In RECALL, all your notes, maps, and flashcards stay 100% {{offline}} on your device.',
      back: 'offline',
      cardType: 'cloze',
      noteId: welcome.id,
    },
    {
      front: 'Active recall paired with {{spaced repetition}} strengthens long-term memory far better than rereading.',
      back: 'spaced repetition',
      cardType: 'cloze',
      noteId: welcome.id,
    },
  ]);

  await setSettingValue(db, ONBOARDING_FLAG_KEY, '1');
  return true;
}
