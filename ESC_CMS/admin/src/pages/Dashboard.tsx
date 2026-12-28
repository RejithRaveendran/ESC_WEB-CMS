import type { AuditItem, EntrySummary } from '../lib/types';
import { get } from '../lib/api';
import { Empty, ErrorBox, Icon, PageHeader, SITE_ICON, SiteBadge, Spinner, StatusBadge, useApp, useAsync } from '../components/ui';
import { ACTION_LABEL, ago } from '../lib/format';

type Counts = Record<string, { total: number; draft: number; changed: number; published: number }>;
type Dash = { counts: Counts; pending: EntrySummary[]; newSubmissions: number; mediaCount: number; recent: AuditItem[] };

export function Dashboard() {
  const { user, schema, collection } = useApp();
  const { data, error, loading } = useAsync(() => get<Dash>('/dashboard'), []);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHeader title={`${greet}, ${user.name.split(' ')[0]}`} description="Manage the content of the ESC and DVGW websites from one place." />
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : data && (
        <>
          <div className="stat-row">
            <a className="stat" href="#/inbox">
              <span className="stat-label">New messages</span>
              <span className="stat-value">{data.newSubmissions}</span>
              <span className="stat-foot">Contact forms and applications</span>
            </a>
            <div className="stat">
              <span className="stat-label">Waiting to be published</span>
              <span className="stat-value">{data.pending.length}{data.pending.length >= 10 ? '+' : ''}</span>
              <span className="stat-foot">Drafts and unpublished changes</span>
            </div>
            <a className="stat" href="#/media">
              <span className="stat-label">Media files</span>
              <span className="stat-value">{data.mediaCount}</span>
              <span className="stat-foot">Images, videos and PDFs</span>
            </a>
          </div>

          <div className="site-cards">
            {schema.sites.map((s) => {
              const cols = schema.collections.filter((c) => c.site === s.key);
              return (
                <section className="card site-card" key={s.key}>
                  <div className="card-head">
                    <span className={`site-icon site-${s.key}`}><Icon name={SITE_ICON[s.key]} /></span>
                    <div>
                      <h2>{s.label}</h2>
                      {s.url && <a className="muted small" href={s.url} target="_blank" rel="noreferrer">{s.url.replace(/^https?:\/\//, '').replace(/\/$/, '')} <Icon name="external" size={12} /></a>}
                    </div>
                  </div>
                  <ul className="col-links">
                    {cols.map((c) => {
                      const n = data.counts[c.key];
                      const pending = (n?.draft ?? 0) + (n?.changed ?? 0);
                      return (
                        <li key={c.key}>
                          <a href={`#/c/${c.key}`}>
                            <Icon name={c.singleton ? 'page' : 'file'} size={16} />
                            <span>{c.label}</span>
                            {!c.singleton && <span className="muted small">{n?.total ?? 0}</span>}
                            {pending > 0 && <span className="pending-dot" title={`${pending} not published`}>{pending}</span>}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>

          <div className="two-col">
            <section className="card">
              <h2 className="card-title">Waiting to be published</h2>
              {data.pending.length === 0 ? <Empty icon="check" title="Everything is published" /> : (
                <ul className="simple-list">
                  {data.pending.map((p) => (
                    <li key={p.id}>
                      <a href={`#/e/${p.id}`}>
                        <SiteBadge site={p.site} />
                        <span className="grow">
                          <strong>{p.title}</strong>
                          <span className="muted small">{collection(p.collection)?.label} · {ago(p.updatedAt)}{p.updatedBy ? ` by ${p.updatedBy}` : ''}</span>
                        </span>
                        <StatusBadge status={p.status} />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="card">
              <h2 className="card-title">Recent activity</h2>
              {data.recent.length === 0 ? <Empty icon="activity" title="No activity yet" /> : (
                <ul className="activity">
                  {data.recent.map((a, i) => (
                    <li key={i}>
                      <span><strong>{a.user_name ?? 'System'}</strong> {ACTION_LABEL[a.action] ?? a.action}{' '}
                        {a.entry_id && a.action !== 'deleted' ? <a href={`#/e/${a.entry_id}`}>{a.detail ?? 'an entry'}</a> : <em>{a.detail ?? collection(a.collection ?? '')?.label}</em>}
                      </span>
                      <span className="muted small">{collection(a.collection ?? '')?.label} · {ago(a.created_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
