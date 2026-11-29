import type { DatabaseAdapter } from '../../database/adapter';
import { createNoteLink } from '../../database/repositories/linksRepo';
import { findNoteIdsByTitles } from '../../database/repositories/notesRepo';
import { setTagsForNote } from '../../database/repositories/tagsRepo';
import type { UUID } from '../../types/models';

function stripCodeBlocks(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
}

/**
 * Extracts unique [[Note Title]] or [[Note Title|Alias]] wikilink targets.
 */
export function extractWikilinks(markdown: string): string[] {
  const cleaned = stripCodeBlocks(markdown);
  // Ignore media embeds like ![[photo.jpg]]; match only [[Note Title]] or [[Note Title|Alias]]
  const regex = /(?:^|[^!])\[\[([^[\]|]+)(?:\|[^[\]]+)?\]\]/g;
  const seen = new Set<string>();
  const results: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleaned)) !== null) {
    const target = match[1].trim();
    if (!target) continue;
    const key = target.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      results.push(target);
    }
  }
  return results;
}

/**
 * Extracts unique inline #tags (ignoring Markdown headings like "# Heading").
 */
export function extractInlineTags(markdown: string): string[] {
  const cleaned = stripCodeBlocks(markdown);
  const regex = /(?:^|[\s(])#([a-zA-Z][a-zA-Z0-9_-]{0,39})\b/g;
  const seen = new Set<string>();
  const results: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleaned)) !== null) {
    const tag = match[1].toLowerCase();
    if (!seen.has(tag)) {
      seen.add(tag);
      results.push(tag);
    }
  }
  return results;
}

/**
 * Synchronizes inline [[Wikilinks]] -> SQLite note_links (so Mind Map stays live)
 * and inline #tags -> SQLite note_tags.
 */
export async function syncNoteWikilinksAndTags(
  db: DatabaseAdapter,
  noteId: UUID,
  content: string
): Promise<void> {
  const wikilinks = extractWikilinks(content);
  if (wikilinks.length > 0) {
    const resolved = await findNoteIdsByTitles(db, wikilinks);
    for (const title of wikilinks) {
      const targetId = resolved.get(title.toLowerCase());
      if (targetId && targetId !== noteId) {
        await createNoteLink(db, {
          sourceNoteId: noteId,
          targetNoteId: targetId,
          relationshipType: 'related_to',
        });
      }
    }
  }

  const tags = extractInlineTags(content);
  await setTagsForNote(db, noteId, tags);
}
