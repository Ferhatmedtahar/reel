import type { ReplayMark } from '@app/shared';
import { newId } from '../../common/ids.ts';
import { BadRequestException, defineProvider, NotFoundException } from '../../core/index.ts';
import { SessionsService } from '../sessions/sessions.service.ts';
import { MarksRepo, MAX_MARKS_PER_SESSION, type MarkRow } from './marks.repo.ts';

const toDto = (r: MarkRow): ReplayMark => ({
  id: r.id,
  sessionId: r.sessionId,
  offsetMs: r.offsetMs,
  note: r.note,
  createdAt: r.createdAt,
});

export const MarksService = defineProvider('MarksService', (inject) => {
  const repo = inject(MarksRepo);
  const sessions = inject(SessionsService);

  /** A mark is addressed by id *and* session, so one session's URL can never touch another's mark. */
  const require = (sessionId: string, id: string): MarkRow => {
    const row = repo.findById(id);
    if (!row || row.sessionId !== sessionId) throw new NotFoundException('Mark not found');
    return row;
  };

  return {
    list(sessionId: string): ReplayMark[] {
      sessions.requireSession(sessionId);
      return repo.listForSession(sessionId).map(toDto);
    },
    create(
      sessionId: string,
      adminId: string,
      input: { offsetMs: number; note: string },
    ): ReplayMark {
      sessions.requireSession(sessionId);
      if (repo.countForSession(sessionId) >= MAX_MARKS_PER_SESSION) {
        throw new BadRequestException(`A session can have at most ${MAX_MARKS_PER_SESSION} marks`);
      }
      const row: MarkRow = { id: newId(), sessionId, adminId, createdAt: Date.now(), ...input };
      repo.insert(row);
      return toDto(row);
    },
    updateNote(sessionId: string, id: string, note: string): ReplayMark {
      require(sessionId, id);
      repo.updateNote(id, note);
      return toDto(require(sessionId, id));
    },
    remove(sessionId: string, id: string): void {
      require(sessionId, id);
      repo.delete(id);
    },
  };
});
