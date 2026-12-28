import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Collection, Data, Entry, Revision, WebsiteUpdate } from '../lib/types';
import { ApiError, del, get, post, put } from '../lib/api';
import { Button, ErrorBox, Icon, Modal, PageHeader, SiteBadge, Spinner, StatusBadge, useApp } from '../components/ui';
import { FieldEditor, emptyData } from '../components/FieldEditor';
import { ago, dateTime } from '../lib/format';
import { navigate, setDirty } from '../lib/router';

type Props = { col: Collection; entryId?: number; isNew?: boolean };

/** Loads the entry (or singleton, or a blank one for "new") and renders the editor. */
export function EntryEditorPage({ col, entryId, isNew }: Props) {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEntry(null);
    setError(null);
    if (isNew) return;
    const url = col.singleton ? `/collections/${col.key}/singleton` : `/entries/${entryId}`;
    get<{ entry: Entry }>(url).then((r) => setEntry(r.entry)).catch((e: Error) => setError(e.message));
  }, [col.key, col.singleton, entryId, isNew]);

  if (error) return <ErrorBox error={error} />;
  if (!isNew && !entry) return <Spinner />;
  return <Editor key={entry?.id ?? 'new'} col={col} initial={entry} onEntry={setEntry} />;
}

function Editor({ col, initial, onEntry }: { col: Collection; initial: Entry | null; onEntry: (e: Entry) => void }) {
  const { toast, site, canPublish, refreshCounts } = useApp();
  const blank = useMemo(() => emptyData(col.fields), [col]);
  const [data, setData] = useState<Data>(() => ({ ...blank, ...(initial?.data ?? {}) }));
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(!!initial);
  const [saved, setSaved] = useState(() => JSON.stringify({ d: { ...blank, ...(initial?.data ?? {}) }, s: initial?.slug ?? '' }));
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const entry = initial;

  const dirty = JSON.stringify({ d: data, s: slug }) !== saved;
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty]);

  // Suggest an ID from the title for new entries.
  useEffect(() => {
    if (slugTouched || col.singleton || !col.titleField) return;
    const t = data[col.titleField];
    const title = typeof t === 'string' ? t : (t as { en?: string })?.en ?? '';
    setSlug(slugify(title));
  }, [data, col, slugTouched]);

  const accept = useCallback((e: Entry, message: string) => {
    const d = { ...blank, ...e.data };
    setData(d);
    setSlug(e.slug);
    setSaved(JSON.stringify({ d, s: e.slug }));
    setErrors({});
    setBanner(null);
    onEntry(e);
    refreshCounts();
    toast(message);
  }, [blank, onEntry, refreshCounts, toast]);

  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.status === 422 && Object.keys(e.fields).length) {
      setErrors(e.fields);
      setBanner(e.message);
      setTimeout(() => document.querySelector('.has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    } else {
      setBanner((e as Error).message);
    }
  };

  const save = async (): Promise<Entry | null> => {
    setBusy('save');
    try {
      if (!entry) {
        const r = await post<{ entry: Entry }>(`/collections/${col.key}/entries`, { slug, data });
        setDirty(false);
        accept(r.entry, `${col.singular} created as a draft`);
        navigate(`/e/${r.entry.id}`);
        return r.entry;
      }
      const r = await put<{ entry: Entry }>(`/entries/${entry.id}`, { slug, data, updatedAt: entry.updatedAt });
      accept(r.entry, 'Draft saved');
      return r.entry;
    } catch (e) {
      fail(e);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    let target = entry;
    if (dirty || !target) target = await save();
    if (!target) return;
    setBusy('publish');
    try {
      const r = await post<{ entry: Entry; website?: WebsiteUpdate }>(`/entries/${target.id}/publish`);
      accept(r.entry, 'Published. The website is updated.');
      reportWebsite(r.website);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const reportWebsite = (w?: WebsiteUpdate) => {
    if (w && !w.ok) toast(`Saved, but the website could not be updated: ${w.problems.join('; ')}. Ask an administrator.`, 'error');
  };

  const action = async (name: string, confirmText: string, fn: () => Promise<{ entry: Entry; website?: WebsiteUpdate }>, okText: string) => {
    if (!window.confirm(confirmText)) return;
    setBusy(name);
    try {
      const r = await fn();
      accept(r.entry, okText);
      reportWebsite(r.website);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!entry || !window.confirm(`Delete "${entry.title}" permanently? It will disappear from the website.`)) return;
    setBusy('delete');
    try {
      const r = await del<{ website?: WebsiteUpdate }>(`/entries/${entry.id}`);
      reportWebsite(r.website);
      setDirty(false);
      refreshCounts();
      toast(`${col.singular} deleted`);
      navigate(`/c/${col.key}`);
    } catch (e) {
      fail(e);
      setBusy(null);
    }
  };

  // Ctrl/Cmd+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!busy) save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const siteInfo = site(col.site);
  const previewBase = col.site === 'shared' ? site('esc')?.url ?? null : siteInfo?.url ?? null;
  const title = entry ? entry.title : `New ${col.singular.toLowerCase()}`;

  // Link to the live page, e.g. news.html?article=<id>. Placeholders come from the entry's own fields.
  const viewBase = col.viewUrl ? site(col.viewUrl.site)?.url : null;
  const viewHref = entry?.hasPublished && col.viewUrl && viewBase
    ? new URL(col.viewUrl.path.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(k === 'slug' ? entry.slug : String(data[k] ?? ''))), viewBase).toString()
    : null;

  return (
    <div className="editor">
      <PageHeader
        eyebrow={<>
          <SiteBadge site={col.site} />
          {col.singleton ? siteInfo?.label : <a href={`#/c/${col.key}`}>{col.label}</a>}
        </>}
        title={col.singleton ? col.label : title}
        description={col.singleton ? col.description : undefined}
      >
        {entry && <StatusBadge status={dirty && entry.hasPublished ? 'changed' : entry.status} />}
      </PageHeader>

      <div className="editor-bar">
        <div className="editor-state">
          {dirty ? <span className="unsaved"><span className="dot" /> Unsaved changes</span>
            : entry ? <span className="muted">Saved {ago(entry.updatedAt)}{entry.updatedBy ? ` by ${entry.updatedBy}` : ''}{entry.publishedAt ? ` · published ${ago(entry.publishedAt)}` : ''}</span>
            : <span className="muted">Not saved yet</span>}
        </div>
        <div className="editor-actions">
          {viewHref && <a className="btn btn-ghost btn-sm" href={viewHref} target="_blank" rel="noreferrer"><Icon name="external" size={15} /> View on website</a>}
          {entry && <Button variant="ghost" icon="history" small onClick={() => setHistory(true)}>History</Button>}
          {entry && !col.singleton && canPublish && entry.hasPublished && (
            <Button variant="ghost" small busy={busy === 'unpublish'} onClick={() => action('unpublish', 'Take this off the website? It stays here as a draft.', () => post(`/entries/${entry.id}/unpublish`), 'Removed from the website')}>Unpublish</Button>
          )}
          {entry && entry.status === 'changed' && !dirty && (
            <Button variant="ghost" small busy={busy === 'discard'} onClick={() => action('discard', 'Throw away your changes and go back to the published version?', () => post(`/entries/${entry.id}/discard`), 'Changes discarded')}>Discard changes</Button>
          )}
          <Button icon="check" busy={busy === 'save'} disabled={!!busy || (!dirty && !!entry)} onClick={save}>Save draft</Button>
          {canPublish && (
            <Button variant="primary" icon="globe" busy={busy === 'publish'} disabled={!!busy || (!dirty && entry?.status === 'published')} onClick={publish}>
              {entry?.hasPublished ? 'Publish changes' : 'Publish'}
            </Button>
          )}
        </div>
      </div>

      {banner && <ErrorBox error={banner} />}
      {!canPublish && <div className="info-box"><Icon name="eye" size={16} /> You can save drafts. A publisher or administrator puts your changes live.</div>}

      <div className="form-card">
        {!col.singleton && (
          <div className={`field ${errors.slug ? 'has-error' : ''}`}>
            <label className="field-label" htmlFor="f-slug">ID <span className="req">*</span></label>
            <div className="field-help">{col.slugHelp ?? 'Used in links and by the website. Lower-case letters, numbers and dashes.'}{entry?.hasPublished ? ' Changing it on a published entry can break existing links.' : ''}</div>
            <input id="f-slug" className="input input-mono" value={slug} onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }} />
            {errors.slug && <div className="field-error">{errors.slug}</div>}
          </div>
        )}
        {col.fields.map((f) => (
          <FieldEditor key={f.name} field={f} value={data[f.name]} path={f.name} ctx={{ errors, previewBase }}
            onChange={(v) => setData((d) => ({ ...d, [f.name]: v }))} />
        ))}
      </div>

      {entry && !col.singleton && canPublish && (
        <div className="danger-zone">
          <div>
            <strong>Delete this {col.singular.toLowerCase()}</strong>
            <div className="muted small">Removes it from the CMS and the website. This cannot be undone.</div>
          </div>
          <Button variant="danger" icon="trash" busy={busy === 'delete'} onClick={remove}>Delete</Button>
        </div>
      )}

      {history && entry && (
        <HistoryModal entry={entry} onClose={() => setHistory(false)}
          onRestored={(e) => { setHistory(false); accept(e, 'Older version restored as a draft'); }} />
      )}
    </div>
  );
}

function HistoryModal({ entry, onClose, onRestored }: { entry: Entry; onClose: () => void; onRestored: (e: Entry) => void }) {
  const [revs, setRevs] = useState<Revision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    get<{ revisions: Revision[] }>(`/entries/${entry.id}/revisions`).then((r) => setRevs(r.revisions)).catch((e: Error) => setError(e.message));
  }, [entry.id]);

  const restore = async (r: Revision) => {
    if (!window.confirm(`Restore the version from ${dateTime(r.created_at)}? It becomes the current draft; the website changes only when you publish.`)) return;
    setBusy(r.id);
    try {
      onRestored((await post<{ entry: Entry }>(`/entries/${entry.id}/revisions/${r.id}/restore`)).entry);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <Modal title="Version history" onClose={onClose}>
      <ErrorBox error={error} />
      {!revs ? <Spinner /> : (
        <ol className="history">
          {revs.map((r, i) => (
            <li key={r.id}>
              <div>
                <strong>{r.note}</strong>
                <div className="muted small">{dateTime(r.created_at)}{r.user_name ? ` · ${r.user_name}` : ''}</div>
              </div>
              {i === 0 ? <span className="muted small">Current</span>
                : <Button small busy={busy === r.id} onClick={() => restore(r)}>Restore</Button>}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

function slugify(s: string): string {
  return s.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}
