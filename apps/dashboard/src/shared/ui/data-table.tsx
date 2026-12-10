import { createColumnHelper, tableFeatures, useTable, type ColumnDef } from '@tanstack/react-table';
import type { ReactNode } from 'react';

/** Core features only: these tables are small and server-ordered, so no sorting or filtering is registered. */
const features = tableFeatures({});

/** `const col = columnsFor<Row>()`, then `col.columns([col.accessor('x', {...}), col.display({...})])`. */
export const columnsFor = <T extends object>() => createColumnHelper<typeof features, T>();
export type Columns<T extends object> = ColumnDef<typeof features, T>[];

interface Props<T extends object> {
  label: string;
  data: T[];
  /** Must be a stable reference (module scope or memo): a new array every render rebuilds the table. */
  columns: Columns<T>;
  getRowId: (row: T) => string;
  /** Column ids hidden below the `md` breakpoint, so phones keep the few columns that matter. */
  mobileHidden?: string[];
  footer?: ReactNode;
  /** Makes the whole row open something. Clicks on links and buttons inside the row still do their own thing. */
  onRowClick?: (row: T) => void;
}

/** Bordered card table: the one look every small table shares. */
export function DataTable<T extends object>({
  label,
  data,
  columns,
  getRowId,
  mobileHidden = [],
  footer,
  onRowClick,
}: Props<T>) {
  const table = useTable({ features, columns, data, getRowId });
  const hide = (id: string) => (mobileHidden.includes(id) ? 'hidden md:table-cell' : '');
  return (
    <div className="overflow-hidden rounded-xl border-2 border-line bg-raised shadow-neo">
      <div className="overflow-x-auto">
        <table aria-label={label} className="w-full border-collapse text-left text-sm">
          <thead className="bg-sunken">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th
                    key={header.id}
                    scope="col"
                    className={`whitespace-nowrap border-b-2 border-line px-4 py-2.5 text-xs font-bold text-muted ${hide(header.column.id)}`}
                  >
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                onClick={
                  onRowClick
                    ? (e) => {
                        if ((e.target as HTMLElement).closest('a, button')) return;
                        onRowClick(row.original);
                      }
                    : undefined
                }
                className={`border-b border-line/15 last:border-b-0 hover:bg-accent-soft/60 ${onRowClick ? 'cursor-pointer' : ''}`}
              >
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className={`px-4 py-3 align-middle ${hide(cell.column.id)}`}>
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer ? <div className="border-t-2 border-line bg-sunken px-4 py-2.5">{footer}</div> : null}
    </div>
  );
}

/** The small "Watch" pill used wherever a row can open a replay. */
export const WATCH_LINK =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border-2 border-line bg-accent px-2.5 text-xs font-bold text-on-accent shadow-neo-sm transition-[transform,box-shadow] hover:brightness-105 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none';

/** Round arrow button that opens a row's detail page. */
export const OPEN_LINK =
  'inline-flex size-8 items-center justify-center rounded-full border-2 border-line bg-raised text-ink shadow-neo-sm transition-[transform,box-shadow,background-color] hover:bg-accent hover:text-on-accent active:translate-x-0.5 active:translate-y-0.5 active:shadow-none';
