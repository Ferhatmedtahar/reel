import type { Page } from '@app/shared';
import { sql } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { z } from 'zod';
import { BadRequestException } from '../core/index.ts';

/** Position of the last row on a page: [sort time, id]. Lists sort newest first by (time desc, id desc). */
export type KeysetCursor = readonly [number, string];

const cursorSchema = z.tuple([z.number().int(), z.string().min(1).max(128)]);

export function encodeCursor(c: KeysetCursor): string {
  return Buffer.from(JSON.stringify(c)).toString('base64url');
}

export function decodeCursor(raw: string | undefined): KeysetCursor | undefined {
  if (raw === undefined) return undefined;
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}

/** Repos fetch `limit + 1` rows; the extra row only proves there is a next page. */
export function toPage<T>(rows: T[], limit: number, keyOf: (row: T) => KeysetCursor): Page<T> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > limit && last ? encodeCursor(keyOf(last)) : null };
}

/** SQL for "rows strictly after this cursor" in (time desc, id desc) order. Undefined for the first page. */
export function keysetBefore(
  time: SQLiteColumn,
  id: SQLiteColumn,
  cursor: KeysetCursor | undefined,
) {
  return cursor ? sql`(${time}, ${id}) < (${cursor[0]}, ${cursor[1]})` : undefined;
}
