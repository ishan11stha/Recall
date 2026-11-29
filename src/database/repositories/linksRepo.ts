import type { DatabaseAdapter } from '../adapter';
import type {
  NoteLink,
  NoteLinkDetail,
  NoteType,
  RelationshipType,
  UUID,
} from '../../types/models';
import { generateId, nowIso } from '../../utils/id';
import { recordOutboxMutation } from './syncHelpers';

export async function createNoteLink(
  db: DatabaseAdapter,
  input: {
    sourceNoteId: UUID;
    targetNoteId: UUID;
    relationshipType: RelationshipType;
    description?: string | null;
  }
): Promise<NoteLink> {
  if (input.sourceNoteId === input.targetNoteId) {
    throw new Error('Cannot link a note to itself.');
  }

  const id = generateId();
  const ts = nowIso();
  const description = input.description?.trim() || null;

  return db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{
      id: string;
      source_note_id: string;
      target_note_id: string;
      relationship_type: string;
      description: string | null;
      created_at: string;
    }>(
      `SELECT * FROM note_links
       WHERE source_note_id = ? AND target_note_id = ? AND relationship_type = ?`,
      [input.sourceNoteId, input.targetNoteId, input.relationshipType]
    );

    if (existing) {
      return {
        id: existing.id,
        sourceNoteId: existing.source_note_id,
        targetNoteId: existing.target_note_id,
        relationshipType: existing.relationship_type as RelationshipType,
        description: existing.description,
        createdAt: existing.created_at,
      };
    }

    await db.runAsync(
      `INSERT INTO note_links (id, source_note_id, target_note_id, relationship_type, description, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, input.sourceNoteId, input.targetNoteId, input.relationshipType, description, ts]
    );
    await recordOutboxMutation(db, 'note_link', id, 'upsert', {
      id,
      sourceNoteId: input.sourceNoteId,
      targetNoteId: input.targetNoteId,
      relationshipType: input.relationshipType,
    });

    return {
      id,
      sourceNoteId: input.sourceNoteId,
      targetNoteId: input.targetNoteId,
      relationshipType: input.relationshipType,
      description,
      createdAt: ts,
    };
  });
}

export async function deleteNoteLink(db: DatabaseAdapter, linkId: UUID): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM note_links WHERE id = ?', [linkId]);
    await recordOutboxMutation(db, 'note_link', linkId, 'delete', { id: linkId });
  });
}

export interface NoteLinkWithDegree extends NoteLinkDetail {
  linkedDegree: number;
  linkedExcerpt: string;
  dueCardCount: number;
}

function cleanNoteExcerpt(raw: string): string {
  return raw
    .replace(/!\[\[[^\]]+\]\]/g, '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/<\/?(c(?::[a-z]+)?|u)>/g, '')
    .replace(/==|~~/g, '')
    .replace(/[#>*_`[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export async function getConnectionsForNote(
  db: DatabaseAdapter,
  noteId: UUID
): Promise<{ outgoing: NoteLinkWithDegree[]; backlinks: NoteLinkWithDegree[] }> {
  const nowIsoStr = nowIso();
  const outgoingRows = await db.getAllAsync<{
    id: string;
    source_note_id: string;
    target_note_id: string;
    relationship_type: string;
    description: string | null;
    created_at: string;
    linked_title: string;
    linked_type: string;
    linked_content: string;
    linked_degree: number;
    due_card_count: number;
  }>(
    `SELECT l.*, n.title AS linked_title, n.note_type AS linked_type, n.content AS linked_content,
       (SELECT COUNT(*) FROM note_links l2
        INNER JOIN notes n2 ON n2.id = CASE WHEN l2.source_note_id = n.id THEN l2.target_note_id ELSE l2.source_note_id END
          AND n2.deleted_at IS NULL
        WHERE (l2.source_note_id = n.id OR l2.target_note_id = n.id)
          AND l2.source_note_id != ? AND l2.target_note_id != ?) AS linked_degree,
       (SELECT COUNT(*) FROM flashcards f
        INNER JOIN review_states rs ON rs.card_id = f.id
        WHERE f.note_id = n.id AND f.deleted_at IS NULL AND rs.due_at <= ?) AS due_card_count
     FROM note_links l
     INNER JOIN notes n ON n.id = l.target_note_id AND n.deleted_at IS NULL
     WHERE l.source_note_id = ?
     ORDER BY l.created_at DESC`,
    [noteId, noteId, nowIsoStr, noteId]
  );

  const incomingRows = await db.getAllAsync<{
    id: string;
    source_note_id: string;
    target_note_id: string;
    relationship_type: string;
    description: string | null;
    created_at: string;
    linked_title: string;
    linked_type: string;
    linked_content: string;
    linked_degree: number;
    due_card_count: number;
  }>(
    `SELECT l.*, n.title AS linked_title, n.note_type AS linked_type, n.content AS linked_content,
       (SELECT COUNT(*) FROM note_links l2
        INNER JOIN notes n2 ON n2.id = CASE WHEN l2.source_note_id = n.id THEN l2.target_note_id ELSE l2.source_note_id END
          AND n2.deleted_at IS NULL
        WHERE (l2.source_note_id = n.id OR l2.target_note_id = n.id)
          AND l2.source_note_id != ? AND l2.target_note_id != ?) AS linked_degree,
       (SELECT COUNT(*) FROM flashcards f
        INNER JOIN review_states rs ON rs.card_id = f.id
        WHERE f.note_id = n.id AND f.deleted_at IS NULL AND rs.due_at <= ?) AS due_card_count
     FROM note_links l
     INNER JOIN notes n ON n.id = l.source_note_id AND n.deleted_at IS NULL
     WHERE l.target_note_id = ?
     ORDER BY l.created_at DESC`,
    [noteId, noteId, nowIsoStr, noteId]
  );

  return {
    outgoing: outgoingRows.map((r) => ({
      id: r.id,
      sourceNoteId: r.source_note_id,
      targetNoteId: r.target_note_id,
      relationshipType: r.relationship_type as RelationshipType,
      description: r.description,
      createdAt: r.created_at,
      direction: 'outgoing',
      linkedNoteId: r.target_note_id,
      linkedNoteTitle: r.linked_title,
      linkedNoteType: r.linked_type as NoteType,
      linkedDegree: r.linked_degree ?? 0,
      linkedExcerpt: cleanNoteExcerpt(r.linked_content ?? ''),
      dueCardCount: r.due_card_count ?? 0,
    })),
    backlinks: incomingRows.map((r) => ({
      id: r.id,
      sourceNoteId: r.source_note_id,
      targetNoteId: r.target_note_id,
      relationshipType: r.relationship_type as RelationshipType,
      description: r.description,
      createdAt: r.created_at,
      direction: 'incoming',
      linkedNoteId: r.source_note_id,
      linkedNoteTitle: r.linked_title,
      linkedNoteType: r.linked_type as NoteType,
      linkedDegree: r.linked_degree ?? 0,
      linkedExcerpt: cleanNoteExcerpt(r.linked_content ?? ''),
      dueCardCount: r.due_card_count ?? 0,
    })),
  };
}

export interface FieldNode {
  id: UUID;
  title: string;
  excerpt: string;
  degree: number;
  dueCardCount: number;
}

export async function getMindMapFieldData(
  db: DatabaseAdapter,
  options: { tagId?: UUID | null; maxNodes?: number } = {}
): Promise<{ nodes: FieldNode[]; edges: GraphEdge[]; unlinkedCount: number }> {
  const maxNodes = options.maxNodes ?? 48;
  const nowIsoStr = nowIso();
  const params: (string | number)[] = [nowIsoStr];
  let tagJoin = '';
  let tagWhere = '';
  if (options.tagId) {
    tagJoin = 'INNER JOIN note_tags nt ON nt.note_id = n.id';
    tagWhere = 'AND nt.tag_id = ?';
    params.push(options.tagId);
  }
  params.push(maxNodes);

  const noteRows = await db.getAllAsync<{
    id: string;
    title: string;
    content: string;
    degree: number;
    due_card_count: number;
  }>(
    `SELECT n.id, n.title, n.content,
       (SELECT COUNT(*) FROM note_links l
        INNER JOIN notes n2 ON n2.id = CASE WHEN l.source_note_id = n.id THEN l.target_note_id ELSE l.source_note_id END
          AND n2.deleted_at IS NULL
        WHERE l.source_note_id = n.id OR l.target_note_id = n.id) AS degree,
       (SELECT COUNT(*) FROM flashcards f
        INNER JOIN review_states rs ON rs.card_id = f.id
        WHERE f.note_id = n.id AND f.deleted_at IS NULL AND rs.due_at <= ?) AS due_card_count
     FROM notes n
     ${tagJoin}
     WHERE n.deleted_at IS NULL AND n.is_archived = 0 ${tagWhere}
     ORDER BY degree DESC, n.updated_at DESC
     LIMIT ?`,
    params
  );

  const nodes: FieldNode[] = noteRows.map((r) => ({
    id: r.id,
    title: r.title,
    excerpt: cleanNoteExcerpt(r.content ?? ''),
    degree: r.degree ?? 0,
    dueCardCount: r.due_card_count ?? 0,
  }));

  if (nodes.length === 0) {
    return { nodes: [], edges: [], unlinkedCount: 0 };
  }

  const ids = nodes.map((n) => n.id);
  const placeholders = ids.map(() => '?').join(', ');
  const edgeRows = await db.getAllAsync<{
    id: string;
    source_note_id: string;
    target_note_id: string;
    relationship_type: string;
  }>(
    `SELECT id, source_note_id, target_note_id, relationship_type
     FROM note_links
     WHERE source_note_id IN (${placeholders}) AND target_note_id IN (${placeholders})`,
    [...ids, ...ids]
  );

  const edges: GraphEdge[] = edgeRows.map((l) => ({
    id: l.id,
    source: l.source_note_id,
    target: l.target_note_id,
    relationshipType: l.relationship_type as RelationshipType,
  }));

  const unlinkedCount = nodes.filter((n) => n.degree === 0).length;
  return { nodes, edges, unlinkedCount };
}

export interface GraphNode {
  id: UUID;
  title: string;
  noteType: NoteType;
  collectionId: UUID | null;
  degree: number;
}

export interface GraphEdge {
  id: UUID;
  source: UUID;
  target: UUID;
  relationshipType: RelationshipType;
}

export async function getKnowledgeGraphData(
  db: DatabaseAdapter,
  options: { collectionId?: UUID | null; maxNodes?: number } = {}
): Promise<{ nodes: GraphNode[]; edges: GraphEdge[] }> {
  const maxNodes = options.maxNodes ?? 80;
  const params: (string | number)[] = [];
  let whereCol = '';
  if (options.collectionId) {
    whereCol = 'AND n.collection_id = ?';
    params.push(options.collectionId);
  }
  params.push(maxNodes);

  const noteRows = await db.getAllAsync<{
    id: string;
    title: string;
    note_type: string;
    collection_id: string | null;
    degree: number;
  }>(
    `SELECT n.id, n.title, n.note_type, n.collection_id,
       (SELECT COUNT(*) FROM note_links l WHERE l.source_note_id = n.id OR l.target_note_id = n.id) AS degree
     FROM notes n
     WHERE n.deleted_at IS NULL AND n.is_archived = 0 ${whereCol}
     ORDER BY degree DESC, n.updated_at DESC
     LIMIT ?`,
    params
  );

  const nodeIds = new Set(noteRows.map((n) => n.id));
  const linkRows = await db.getAllAsync<{
    id: string;
    source_note_id: string;
    target_note_id: string;
    relationship_type: string;
  }>('SELECT id, source_note_id, target_note_id, relationship_type FROM note_links');

  const edges: GraphEdge[] = linkRows
    .filter((l) => nodeIds.has(l.source_note_id) && nodeIds.has(l.target_note_id))
    .map((l) => ({
      id: l.id,
      source: l.source_note_id,
      target: l.target_note_id,
      relationshipType: l.relationship_type as RelationshipType,
    }));

  const nodes: GraphNode[] = noteRows.map((n) => ({
    id: n.id,
    title: n.title,
    noteType: n.note_type as NoteType,
    collectionId: n.collection_id,
    degree: n.degree,
  }));

  return { nodes, edges };
}
