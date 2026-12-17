import type { AssistantAttachmentType, AssistantChat, AssistantMessage, Page } from '@app/shared';
import { and, asc, count, desc, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import { defineProvider } from '../../core/index.ts';
import { Db } from '../../database/database.provider.ts';
import { decodeCursor, keysetBefore, toPage } from '../../database/keyset.ts';
import { assistantChats, assistantMessages } from '../../database/schema.ts';

type ChatRow = typeof assistantChats.$inferSelect;
type MessageRow = typeof assistantMessages.$inferSelect;

const toChat = (r: ChatRow): AssistantChat => ({
  id: r.id,
  projectId: r.projectId,
  title: r.title,
  pinned: r.pinnedAt !== null,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

const toMessage = (r: MessageRow): AssistantMessage => ({
  id: r.id,
  chatId: r.chatId,
  role: r.role,
  text: r.text,
  attachments: (r.meta.attachments ?? []).map((a) => ({
    name: a.name,
    type: a.type as AssistantAttachmentType,
  })),
  tools: r.meta.tools ?? [],
  thoughts: r.meta.thoughts ?? '',
  model: r.meta.model ?? null,
  error: r.meta.error ?? null,
  createdAt: r.createdAt,
});

export const AssistantRepo = defineProvider('AssistantRepo', (inject) => {
  const { db } = inject(Db);
  return {
    insertChat(row: ChatRow): AssistantChat {
      db.insert(assistantChats).values(row).run();
      return toChat(row);
    },
    /** The chat, only if it belongs to this admin. */
    chat(id: string, adminId: string): AssistantChat | null {
      const row = db
        .select()
        .from(assistantChats)
        .where(and(eq(assistantChats.id, id), eq(assistantChats.adminId, adminId)))
        .get();
      return row ? toChat(row) : null;
    },
    chats(projectId: string, adminId: string, cursor: string | undefined, limit: number) {
      const rows = db
        .select()
        .from(assistantChats)
        .where(
          and(
            eq(assistantChats.projectId, projectId),
            eq(assistantChats.adminId, adminId),
            isNull(assistantChats.pinnedAt),
            keysetBefore(assistantChats.updatedAt, assistantChats.id, decodeCursor(cursor)),
          ),
        )
        .orderBy(desc(assistantChats.updatedAt), desc(assistantChats.id))
        .limit(limit + 1)
        .all();
      const page = toPage(rows, limit, (r) => [r.updatedAt, r.id]);
      return {
        items: page.items.map(toChat),
        nextCursor: page.nextCursor,
      } satisfies Page<AssistantChat>;
    },
    /** Pinned chats of a project, newest pin first. Small (capped), so not paged. */
    pinnedChats(projectId: string, adminId: string): AssistantChat[] {
      return db
        .select()
        .from(assistantChats)
        .where(
          and(
            eq(assistantChats.projectId, projectId),
            eq(assistantChats.adminId, adminId),
            isNotNull(assistantChats.pinnedAt),
          ),
        )
        .orderBy(desc(assistantChats.pinnedAt), desc(assistantChats.id))
        .all()
        .map(toChat);
    },
    pinCount(projectId: string, adminId: string): number {
      return (
        db
          .select({ n: count() })
          .from(assistantChats)
          .where(
            and(
              eq(assistantChats.projectId, projectId),
              eq(assistantChats.adminId, adminId),
              isNotNull(assistantChats.pinnedAt),
            ),
          )
          .get()?.n ?? 0
      );
    },
    setPinned(id: string, pinnedAt: number | null): void {
      db.update(assistantChats).set({ pinnedAt }).where(eq(assistantChats.id, id)).run();
    },
    touchChat(id: string, now: number): void {
      db.update(assistantChats).set({ updatedAt: now }).where(eq(assistantChats.id, id)).run();
    },
    deleteChat(id: string, adminId: string): boolean {
      const res = db
        .delete(assistantChats)
        .where(and(eq(assistantChats.id, id), eq(assistantChats.adminId, adminId)))
        .run();
      return res.changes > 0;
    },
    insertMessage(row: MessageRow): AssistantMessage {
      db.insert(assistantMessages).values(row).run();
      return toMessage(row);
    },
    /** Oldest first. */
    messages(chatId: string): AssistantMessage[] {
      return db
        .select()
        .from(assistantMessages)
        .where(eq(assistantMessages.chatId, chatId))
        .orderBy(asc(assistantMessages.createdAt), asc(assistantMessages.id))
        .all()
        .map(toMessage);
    },
    /** The newest `limit` messages, returned oldest first. */
    recentMessages(chatId: string, limit: number): AssistantMessage[] {
      return db
        .select()
        .from(assistantMessages)
        .where(eq(assistantMessages.chatId, chatId))
        .orderBy(desc(assistantMessages.createdAt), desc(assistantMessages.id))
        .limit(limit)
        .all()
        .map(toMessage)
        .reverse();
    },
    /** Deletes this project's chats not touched since `before`. Messages go with them (cascade). */
    deleteChatsBefore(projectId: string, before: number): number {
      return db
        .delete(assistantChats)
        .where(and(eq(assistantChats.projectId, projectId), lt(assistantChats.updatedAt, before)))
        .run().changes;
    },
  };
});
