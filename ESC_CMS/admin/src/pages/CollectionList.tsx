import { useMemo, useState } from 'react';
import type { Collection, EntrySummary, Status } from '../lib/types';
import { get, post } from '../lib/api';
import { Button, Empty, ErrorBox, Icon, PageHeader, SiteBadge, Spinner, StatusBadge, useApp, useAsync } from '../components/ui';
import { ago } from '../lib/format';
import { navigate } from '../lib/router';

export function CollectionList({ col }: { col: Collection }) {
  const { toast, site } = useApp();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | Status>('');
  const { data, error, loading, setData } = useAsync(() => get<{ items: EntrySummary[] }>(`/collections/${col.key}/entries`), [col.key]);
  const items = data?.items ?? [];

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((i) => (!s || (i.title + ' ' + i.slug).toLowerCase().includes(s)) && (!status || i.status === status));
  }, [items, q, status]);
  const canReorder = col.sortable && !q && !status;

  const move = async (index: number, dir: -1 | 1) => {
    const to = index + dir;
    if (to < 0 || to >= items.length) return;
    const next = items.slice();
    [next[index], next[to]] = [next[to], next[index]];
    setData({ items: next });
    try {
      const r = await post<{ website?: { ok: boolean; problems: string[] } }>(`/collections/${col.key}/reorder`, { ids: next.map((i) => i.id) });
      if (r.website && !r.website.ok) toast(`Order saved, but the website could not be updated: ${r.website.problems.join('; ')}`, 'error');
    } catch (e) {
      toast((e as Error).message, 'error');
      setData({ items });
    }
  };

  const counts = items.reduce((acc, i) => ({ ...acc, [i.status]: (acc[i.status] ?? 0) + 1 }), {} as Record<string, number>);
  const siteInfo = site(col.site);

  return (
    <>
      <PageHeader
        eyebrow={<><SiteBadge site={col.site} /> {siteInfo?.label}</>}
        title={col.label}
        description={col.description ?? `${items.length} ${items.length === 1 ? 'entry' : 'entries'}${col.sortable ? ' · shown on the website in this order' : ''}`}
      >
        <Button variant="primary" icon="plus" onClick={() => navigate(`/c/${col.key}/new`)}>New {col.singular.toLowerCase()}</Button>
      </PageHeader>

      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={16} />
          <input className="input" placeholder={`Search ${col.label.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="segmented" role="tablist" aria-label="Filter by status">
          {([['', 'All', items.length], ['published', 'Published', counts.published], ['changed', 'Changed', counts.changed], ['draft', 'Drafts', counts.draft]] as const).map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={status === k} className={status === k ? 'active' : ''} onClick={() => setStatus(k)}>
              {label} <span className="count">{n ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : filtered.length === 0 ? (
        <Empty title={items.length ? 'Nothing matches your filters' : `No ${col.label.toLowerCase()} yet`}>
          {!items.length && <Button variant="primary" icon="plus" onClick={() => navigate(`/c/${col.key}/new`)}>Create the first one</Button>}
        </Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {canReorder && <th className="col-order"><span className="sr-only">Order</span></th>}
                <th>Title</th>
                <th className="hide-sm">ID</th>
                <th>Status</th>
                <th className="hide-sm">Last change</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i) => {
                const index = items.indexOf(i);
                return (
                  <tr key={i.id} className="row-link" onClick={() => navigate(`/e/${i.id}`)}>
                    {canReorder && (
                      <td className="col-order" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="icon-btn" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${i.title} up`}><Icon name="up" size={14} /></button>
                        <button type="button" className="icon-btn" disabled={index === items.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${i.title} down`}><Icon name="down" size={14} /></button>
                      </td>
                    )}
                    <td><a href={`#/e/${i.id}`} className="row-title" onClick={(e) => e.stopPropagation()}>{i.title}</a></td>
                    <td className="hide-sm"><code>{i.slug}</code></td>
                    <td><StatusBadge status={i.status} /></td>
                    <td className="hide-sm muted">{ago(i.updatedAt)}{i.updatedBy ? ` · ${i.updatedBy}` : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
