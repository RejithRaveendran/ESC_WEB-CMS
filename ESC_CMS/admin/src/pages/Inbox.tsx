import { useState } from 'react';
import type { FormInfo, Schema, Submission } from '../lib/types';
import { del, get, put } from '../lib/api';
import { Button, Empty, ErrorBox, PageHeader, SiteBadge, Spinner, useApp, useAsync } from '../components/ui';
import { ago, dateTime } from '../lib/format';

const STATUS: Record<Submission['status'], string> = { new: 'New', in_progress: 'In progress', done: 'Done', spam: 'Spam' };

/** The form definition (labels) from schema/forms.php, if it still exists. */
function formInfo(schema: Schema, s: Submission): FormInfo | undefined {
  return schema.forms?.[s.site]?.[s.form];
}

/** e.g. "Acme Valves Pvt Ltd · R. Kumar", built from the form's title fields. */
function titleOf(info: FormInfo | undefined, s: Submission): string {
  const parts = (info?.titleFields ?? ['name']).map((k) => s.data[k]).filter(Boolean);
  return parts.length ? parts.join(' · ') : s.data.email ?? s.reference;
}

export function Inbox() {
  const { toast, refreshCounts, user, schema } = useApp();
  const [site, setSite] = useState('');
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const { data, error, loading, setData } = useAsync(
    () => get<{ items: Submission[] }>(`/submissions?site=${site}&status=${status}`),
    [site, status],
  );
  const items = data?.items ?? [];
  const open = items.find((s) => s.id === openId) ?? null;
  const sites = schema.sites.filter((s) => s.key !== 'shared');

  const update = async (s: Submission, patch: Partial<Submission>) => {
    try {
      await put(`/submissions/${s.id}`, { status: patch.status ?? s.status, notes: patch.notes ?? s.notes });
      setData({ items: items.map((x) => (x.id === s.id ? { ...x, ...patch } : x)) });
      refreshCounts();
      toast('Saved');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const remove = async (s: Submission) => {
    if (!window.confirm(`Delete message ${s.reference} permanently?`)) return;
    try {
      await del(`/submissions/${s.id}`);
      setData({ items: items.filter((x) => x.id !== s.id) });
      setOpenId(null);
      refreshCounts();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <>
      <PageHeader title="Inbox" description="Messages sent through the forms on both websites." />
      <div className="toolbar">
        <select className="input input-narrow" value={site} onChange={(e) => setSite(e.target.value)} aria-label="Website">
          <option value="">All websites</option>
          {sites.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select className="input input-narrow" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : items.length === 0 ? <Empty icon="inbox" title="No messages">Form submissions from the websites appear here.</Empty> : (
        <div className="inbox">
          <ul className="inbox-list">
            {items.map((s) => {
              const info = formInfo(schema, s);
              return (
                <li key={s.id}>
                  <button type="button" className={`inbox-item ${openId === s.id ? 'active' : ''} ${s.status === 'new' ? 'unread' : ''}`} onClick={() => setOpenId(s.id)}>
                    <span className="inbox-top"><SiteBadge site={s.site} /> <span className="muted small">{ago(s.createdAt)}</span></span>
                    <strong>{titleOf(info, s)}</strong>
                    <span className="muted small">{info?.label ?? s.form} · {STATUS[s.status]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="inbox-detail card">
            {!open ? <Empty icon="inbox" title="Select a message" /> : (
              <SubmissionView key={open.id} s={open} info={formInfo(schema, open)} canDelete={user.role !== 'editor'}
                onUpdate={(p) => update(open, p)} onDelete={() => remove(open)} />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function SubmissionView({ s, info, onUpdate, onDelete, canDelete }: {
  s: Submission; info?: FormInfo; onUpdate: (p: Partial<Submission>) => void; onDelete: () => void; canDelete: boolean;
}) {
  const [notes, setNotes] = useState(s.notes);
  const filled = Object.entries(s.data).filter(([, v]) => v !== '');
  return (
    <div className="submission">
      <div className="submission-head">
        <div>
          <h2>{info?.label ?? s.form}</h2>
          <div className="muted small">Reference <strong>{s.reference}</strong> · {dateTime(s.createdAt)}</div>
        </div>
        <select className="input input-narrow" value={s.status} onChange={(e) => onUpdate({ status: e.target.value as Submission['status'] })} aria-label="Status">
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <dl className="meta-list wide">
        {filled.map(([k, v]) => (
          <div key={k} className="meta-pair">
            <dt>{info?.fields[k] ?? k}</dt>
            <dd>{k === 'email' ? <a href={`mailto:${v}`}>{v}</a> : v}</dd>
          </div>
        ))}
      </dl>
      <label className="field-label" htmlFor="notes">Internal notes</label>
      <textarea id="notes" className="input textarea" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="panel-actions">
        <Button disabled={notes === s.notes} onClick={() => onUpdate({ notes })}>Save notes</Button>
        {s.data.email && <a className="btn btn-primary" href={`mailto:${s.data.email}?subject=${encodeURIComponent('Re: ' + s.reference)}`}>Reply by e-mail</a>}
        {canDelete && <Button variant="danger" icon="trash" onClick={onDelete}>Delete</Button>}
      </div>
    </div>
  );
}
