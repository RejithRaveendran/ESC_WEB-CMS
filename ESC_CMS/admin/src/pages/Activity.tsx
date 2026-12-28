import type { AuditItem } from '../lib/types';
import { get } from '../lib/api';
import { Empty, ErrorBox, PageHeader, Spinner, useApp, useAsync } from '../components/ui';
import { ACTION_LABEL, dateTime } from '../lib/format';

export function Activity() {
  const { collection } = useApp();
  const { data, error, loading } = useAsync(() => get<{ items: AuditItem[] }>('/activity'), []);
  return (
    <>
      <PageHeader title="Activity log" description="The latest 300 actions in Content Studio." />
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : !data?.items.length ? <Empty icon="activity" title="No activity yet" /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th className="hide-sm">IP address</th></tr></thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id}>
                  <td className="nowrap muted">{dateTime(a.created_at)}</td>
                  <td>{a.user_name ?? '—'}</td>
                  <td>{ACTION_LABEL[a.action] ?? a.action} {a.collection && <span className="muted">{collection(a.collection)?.label} › </span>}{a.entry_id && a.collection && a.action !== 'deleted' ? <a href={`#/e/${a.entry_id}`}>{a.detail}</a> : a.detail}</td>
                  <td className="hide-sm muted"><code>{a.ip}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
