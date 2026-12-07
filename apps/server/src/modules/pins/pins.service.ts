import type { Page, PageQuery, Pin, PinKind } from '@app/shared';
import { newId } from '../../common/ids.ts';
import { ConflictException, defineProvider, NotFoundException } from '../../core/index.ts';
import { PinsRepo, type PinRow } from './pins.repo.ts';

const toDto = (r: PinRow): Pin => ({
  id: r.id,
  kind: r.kind,
  refId: r.refId,
  note: r.note,
  createdAt: r.createdAt,
});

export const PinsService = defineProvider('PinsService', (inject) => {
  const repo = inject(PinsRepo);
  const require = (adminId: string, id: string): PinRow => {
    const row = repo.findById(adminId, id);
    if (!row) throw new NotFoundException('Pin not found');
    return row;
  };
  return {
    list(adminId: string, kind: PinKind | undefined, query: PageQuery): Page<Pin> {
      const page = repo.page(adminId, kind, query.cursor, query.limit);
      return { items: page.items.map(toDto), nextCursor: page.nextCursor };
    },
    create(adminId: string, input: { kind: PinKind; refId: string; note: string }): Pin {
      if (repo.findByRef(adminId, input.kind, input.refId)) {
        throw new ConflictException('Already pinned');
      }
      const row: PinRow = { id: newId(), adminId, createdAt: Date.now(), ...input };
      repo.insert(row);
      return toDto(row);
    },
    updateNote(adminId: string, id: string, note: string): Pin {
      require(adminId, id);
      repo.updateNote(adminId, id, note);
      return toDto(require(adminId, id));
    },
    remove(adminId: string, id: string): void {
      if (!repo.delete(adminId, id)) throw new NotFoundException('Pin not found');
    },
  };
});
