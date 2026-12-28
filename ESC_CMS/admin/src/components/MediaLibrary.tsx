import { useRef, useState } from 'react';
import type { Media } from '../lib/types';
import { ApiError, api, del, get, put } from '../lib/api';
import { Button, Empty, ErrorBox, Icon, Modal, Spinner, useApp, useAsync } from './ui';
import { bytes, dateTime } from '../lib/format';

export function MediaLibrary({ onPick }: { onPick?: (m: Media) => void }) {
  const { toast, schema, user } = useApp();
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Media | null>(null);
  const [uploading, setUploading] = useState(0);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { data, error, loading, setData } = useAsync(() => get<{ items: Media[] }>(`/media?q=${encodeURIComponent(q)}`), [q]);
  const items = data?.items ?? [];
  const imagesOnly = !!onPick;

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files);
    setUploading(list.length);
    const added: Media[] = [];
    for (const f of list) {
      if (f.size > schema.maxUploadMb * 1024 * 1024) {
        toast(`${f.name} is larger than ${schema.maxUploadMb} MB`, 'error');
        setUploading((n) => n - 1);
        continue;
      }
      const fd = new FormData();
      fd.append('file', f);
      try {
        const r = await api<{ item: Media }>('POST', '/media', fd);
        added.push(r.item);
      } catch (e) {
        toast(`${f.name}: ${(e as Error).message}`, 'error');
      }
      setUploading((n) => n - 1);
    }
    if (added.length) {
      setData({ items: [...added.reverse(), ...items] });
      toast(added.length === 1 ? 'File uploaded' : `${added.length} files uploaded`);
      setSelected(added[0]);
    }
  };

  const shown = imagesOnly ? items.filter((m) => m.mime.startsWith('image/')) : items;

  return (
    <div className={`media-lib ${selected ? 'with-panel' : ''}`}>
      <div className="media-main">
        <div className="toolbar">
          <div className="search">
            <Icon name="search" size={16} />
            <input className="input" placeholder="Search files" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button variant="primary" icon="plus" busy={uploading > 0} onClick={() => fileRef.current?.click()}>
            {uploading > 0 ? `Uploading ${uploading}…` : 'Upload'}
          </Button>
          <input ref={fileRef} type="file" hidden multiple accept={imagesOnly ? 'image/*' : 'image/*,video/mp4,application/pdf'}
            onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ''; }} />
        </div>
        <div className={`dropzone ${drag ? 'drag' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}>
          <ErrorBox error={error} />
          {loading && !data ? <Spinner /> : shown.length === 0 ? (
            <Empty icon="image" title={q ? 'No files match your search' : 'No files yet'}>Drag files here or click Upload. JPG, PNG, WebP, GIF{imagesOnly ? '' : ', MP4 and PDF'} up to {schema.maxUploadMb} MB.</Empty>
          ) : (
            <div className="media-grid">
              {shown.map((m) => (
                <button type="button" key={m.id} className={`media-card ${selected?.id === m.id ? 'selected' : ''}`}
                  onClick={() => setSelected(m)} onDoubleClick={() => onPick?.(m)}>
                  <div className="media-thumb">
                    {m.mime.startsWith('image/') ? <img src={m.url} alt={m.altEn} loading="lazy" /> : <Icon name={m.mime === 'application/pdf' ? 'file' : 'page'} size={30} />}
                  </div>
                  <div className="media-name" title={m.name}>{m.name}</div>
                  <div className="media-meta">{m.width ? `${m.width}×${m.height} · ` : ''}{bytes(m.size)}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {selected && (
        <MediaDetails key={selected.id} item={selected} canDelete={user.role !== 'editor'} onPick={onPick}
          onClose={() => setSelected(null)}
          onSaved={(m) => { setData({ items: items.map((x) => (x.id === m.id ? m : x)) }); setSelected(m); }}
          onDeleted={(id) => { setData({ items: items.filter((x) => x.id !== id) }); setSelected(null); }} />
      )}
    </div>
  );
}

function MediaDetails({ item, onClose, onSaved, onDeleted, onPick, canDelete }: {
  item: Media; onClose: () => void; onSaved: (m: Media) => void; onDeleted: (id: number) => void; onPick?: (m: Media) => void; canDelete: boolean;
}) {
  const { toast } = useApp();
  const [altEn, setAltEn] = useState(item.altEn);
  const [altDe, setAltDe] = useState(item.altDe);
  const [busy, setBusy] = useState(false);
  const [usedIn, setUsedIn] = useState<string[] | null>(null);
  const changed = altEn !== item.altEn || altDe !== item.altDe;

  const save = async () => {
    setBusy(true);
    try {
      const r = await put<{ item: Media }>(`/media/${item.id}`, { altEn, altDe });
      onSaved(r.item);
      toast('Description saved');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${item.name}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await del(`/media/${item.id}`);
      onDeleted(item.id);
      toast('File deleted');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setUsedIn((e.body.usedIn as string[]) ?? []);
      else toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="media-panel">
      <div className="panel-head">
        <strong>File details</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close details"><Icon name="x" /></button>
      </div>
      <div className="panel-preview">
        {item.mime.startsWith('image/') ? <img src={item.url} alt={item.altEn} /> : <Icon name="file" size={40} />}
      </div>
      <dl className="meta-list">
        <dt>Name</dt><dd>{item.name}</dd>
        <dt>Size</dt><dd>{bytes(item.size)}{item.width ? ` · ${item.width}×${item.height} px` : ''}</dd>
        <dt>Uploaded</dt><dd>{dateTime(item.createdAt)}</dd>
      </dl>
      <div className="copy-row">
        <input className="input input-sm" readOnly value={item.url} onFocus={(e) => e.target.select()} aria-label="File address" />
        <Button small icon="copy" onClick={() => navigator.clipboard?.writeText(item.url).then(() => toast('Address copied'))}>Copy</Button>
      </div>
      <label className="field-label">Description for screen readers (EN)</label>
      <input className="input" value={altEn} onChange={(e) => setAltEn(e.target.value)} placeholder="What does the image show?" />
      <label className="field-label">Bildbeschreibung (DE)</label>
      <input className="input" value={altDe} onChange={(e) => setAltDe(e.target.value)} placeholder="Was zeigt das Bild?" />
      <div className="panel-actions">
        {onPick && <Button variant="primary" icon="check" onClick={() => onPick(item)}>Use this file</Button>}
        <Button busy={busy && changed} disabled={!changed} onClick={save}>Save description</Button>
        {canDelete && <Button variant="danger" icon="trash" disabled={busy} onClick={remove}>Delete</Button>}
      </div>
      {usedIn && (
        <div className="error-box">
          <div>
            <strong>This file is still used on the website:</strong>
            <ul>{usedIn.map((u) => <li key={u}>{u}</li>)}</ul>
            Replace it in those entries first, then delete it.
          </div>
        </div>
      )}
    </aside>
  );
}

export function MediaPicker({ onPick, onClose }: { onPick: (m: Media) => void; onClose: () => void }) {
  return (
    <Modal title="Choose an image" onClose={onClose} wide>
      <MediaLibrary onPick={onPick} />
    </Modal>
  );
}
