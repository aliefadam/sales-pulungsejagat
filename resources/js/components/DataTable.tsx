import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, Card, Dropdown, EmptyState, Icon, ListSkeleton, Pagination, cx, useToast, type MenuItem } from './ui';
import { SearchInput } from './forms';

export interface Column<T> {
  key: string;
  header: string;
  cell: (r: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  hideMobile?: boolean;
  className?: string;
  width?: string;
}

interface Props<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (r: T) => string;
  mobileTitle: (r: T) => ReactNode;
  mobileSubtitle?: (r: T) => ReactNode;
  mobileBadge?: (r: T) => ReactNode;
  actions?: (r: T) => MenuItem[];
  onRowClick?: (r: T) => void;
  searchFields?: (r: T) => string;
  searchPlaceholder?: string;
  filters?: ReactNode;
  onRefresh?: () => void;
  loading?: boolean;
  pageSize?: number;
  emptyTitle?: string;
  emptyDesc?: string;
  emptyIcon?: string;
  emptyAction?: ReactNode;
  toolbarExtra?: ReactNode;
  footer?: ReactNode;
  caption?: string;
}

const alignCls = (a?: 'left' | 'right' | 'center') => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  mobileTitle,
  mobileSubtitle,
  mobileBadge,
  actions,
  onRowClick,
  searchFields,
  searchPlaceholder = 'Cari data...',
  filters,
  onRefresh,
  loading,
  pageSize = 10,
  emptyTitle = 'Belum ada data',
  emptyDesc = 'Data akan muncul di sini setelah ditambahkan.',
  emptyIcon = 'inbox',
  emptyAction,
  toolbarExtra,
  footer,
  caption,
}: Props<T>) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  const filtered = useMemo(() => {
    if (!searchFields || !query.trim()) return rows;
    const q = query.trim().toLowerCase();
    return rows.filter((r) => searchFields(r).toLowerCase().includes(q));
  }, [rows, query, searchFields]);

  useEffect(() => setPage(1), [query, rows.length]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const mobileCols = columns.filter((c) => !c.hideMobile);

  const refresh = () => {
    setRefreshing(true);
    onRefresh?.();
    setTimeout(() => {
      setRefreshing(false);
      toast.info('Data diperbarui', 'Daftar sudah sesuai dengan penyimpanan terbaru.');
    }, 450);
  };

  const busy = loading || refreshing;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/70 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
        {searchFields && <SearchInput value={query} onChange={setQuery} placeholder={searchPlaceholder} className="min-w-0 basis-full sm:min-w-64 sm:flex-[1_1_18rem]" />}
        {filters && <div className="flex min-w-0 flex-wrap items-center gap-2">{filters}</div>}
        {(toolbarExtra || onRefresh) && (
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {toolbarExtra}
            {onRefresh && (
              <Button variant="secondary" size="md" icon="refresh" onClick={refresh}>
                Refresh Data
              </Button>
            )}
          </div>
        )}
      </div>

      {busy ? (
        <ListSkeleton rows={4} />
      ) : rows.length === 0 ? (
        <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDesc} action={emptyAction} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="search"
          title="Data tidak ditemukan"
          description={`Tidak ada hasil untuk "${query}". Coba kata kunci lain atau ubah filter.`}
          action={
            <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
              Hapus pencarian
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop: tabel terstruktur */}
          <Card padding={false} className="hidden overflow-hidden md:block">
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left">
                {caption && <caption className="sr-only">{caption}</caption>}
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80">
                    {columns.map((c) => (
                      <th key={c.key} style={{ width: c.width }} className={cx('whitespace-nowrap px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500', alignCls(c.align))}>
                        {c.header}
                      </th>
                    ))}
                    {actions && <th className="w-14 px-4 py-3" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((r, idx) => (
                    <tr
                      key={rowKey(r)}
                      onClick={onRowClick ? () => onRowClick(r) : undefined}
                      style={{ animationDelay: `${Math.min(idx, 12) * 25}ms` }}
                      className={cx('animate-slide-up text-sm text-slate-700 transition-colors hover:bg-slate-50/80', onRowClick && 'cursor-pointer')}
                    >
                      {columns.map((c) => (
                        <td key={c.key} className={cx('px-4 py-3 align-middle', alignCls(c.align), c.className)}>
                          {c.cell(r)}
                        </td>
                      ))}
                      {actions && (
                        <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <Dropdown items={actions(r)}>
                            <span className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                              <Icon name="menu-dots-vertical" className="text-[15px]" />
                            </span>
                          </Dropdown>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                {footer && <tfoot className="border-t border-slate-200 bg-slate-50/60">{footer}</tfoot>}
              </table>
            </div>
          </Card>

          {/* Mobile: setiap baris menjadi card vertikal */}
          <div className="space-y-3 md:hidden">
            {pageRows.map((r, idx) => (
              <div
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                style={{ animationDelay: `${Math.min(idx, 10) * 30}ms` }}
                className={cx('animate-slide-up rounded-2xl border border-slate-200/70 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition active:bg-slate-50', onRowClick && 'cursor-pointer')}
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold leading-snug text-slate-900">{mobileTitle(r)}</div>
                    {mobileSubtitle && <div className="mt-0.5 text-xs text-slate-500">{mobileSubtitle(r)}</div>}
                  </div>
                  {mobileBadge && <div className="shrink-0">{mobileBadge(r)}</div>}
                  {actions && (
                    <div onClick={(e) => e.stopPropagation()} className="-mr-2 -mt-1 shrink-0">
                      <Dropdown items={actions(r)}>
                        <span className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100">
                          <Icon name="menu-dots-vertical" className="text-[15px]" />
                        </span>
                      </Dropdown>
                    </div>
                  )}
                </div>
                {mobileCols.length > 0 && (
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-100 pt-3">
                    {mobileCols.map((c) => (
                      <div key={c.key} className="min-w-0">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{c.header}</dt>
                        <dd className="mt-0.5 text-sm text-slate-700">{c.cell(r)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            ))}
          </div>

          <div className="px-4 pb-2 pt-1 sm:px-5">
            <Pagination page={safePage} pageCount={pageCount} onChange={setPage} total={filtered.length} pageSize={pageSize} />
          </div>
        </>
      )}
    </div>
  );
}
