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
    <div className="overflow-hidden rounded-xl border border-line bg-raised">
      <div className="overflow-x-auto">
        <table aria-label={label} className="w-full border-collapse text-left text-sm">
          <thead className="bg-sunken/60">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th
                    key={header.id}
                    scope="col"
                    className={`whitespace-nowrap border-b border-line px-4 py-2.5 text-xs font-medium text-muted ${hide(header.column.id)}`}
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
                className={`border-b border-line transition-colors last:border-b-0 hover:bg-sunken/70 ${onRowClick ? 'cursor-pointer' : ''}`}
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
      {footer ? (
        <div className="border-t border-line bg-sunken/60 px-4 py-2.5">{footer}</div>
      ) : null}
    </div>
  );
}

/** The small "Watch" pill used wherever a row can open a replay. */
export const WATCH_LINK =
  'btn btn-primary inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium';

/** Square arrow button that opens a row's detail page. */
export const OPEN_LINK =
  'btn btn-quiet inline-flex size-8 items-center justify-center rounded-lg border';
