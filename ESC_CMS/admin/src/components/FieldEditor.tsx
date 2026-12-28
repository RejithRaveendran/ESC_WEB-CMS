import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Field, Lang } from '../lib/types';
import { Button, Icon } from './ui';
import { MediaPicker } from './MediaLibrary';
import { resolveUrl } from '../lib/format';

type Errors = Record<string, string>;
type Ctx = { errors: Errors; previewBase: string | null };

const LANG_LABEL: Record<Lang, string> = { en: 'English', de: 'Deutsch' };

/** Empty value for a field, used for new entries and new rows. */
export function emptyValue(f: Field): unknown {
  const base = (): unknown => {
    switch (f.type) {
      case 'number': return null;
      case 'boolean': return false;
      case 'tags':
      case 'list':
      case 'repeater':
      case 'blocks': return [];
      default: return '';
    }
  };
  return f.i18n ? { en: base(), de: base() } : base();
}

export function emptyData(fields: Field[]): Record<string, unknown> {
  return Object.fromEntries(fields.map((f) => [f.name, emptyValue(f)]));
}

// ---------------------------------------------------------------- top-level field

export function FieldEditor({ field, value, onChange, path, ctx }: { field: Field; value: unknown; onChange: (v: unknown) => void; path: string; ctx: Ctx }) {
  const id = 'f-' + path.replace(/\W/g, '-');
  const err = ctx.errors[path] || ctx.errors[path + '.en'] || ctx.errors[path + '.de'];

  let body: ReactNode;
  if (field.i18n && field.type === 'list') {
    const v = (value as { en?: string[]; de?: string[] }) ?? {};
    body = <PairedList en={v.en ?? []} de={v.de ?? []} onChange={(en, de) => onChange({ en, de })} />;
  } else if (field.i18n) {
    const v = (value as Record<Lang, unknown>) ?? { en: emptyValue({ ...field, i18n: false }), de: emptyValue({ ...field, i18n: false }) };
    const wide = field.type === 'richtext';
    body = (
      <div className={`i18n ${wide ? 'i18n-stacked' : ''}`}>
        {(['en', 'de'] as Lang[]).map((lang) => (
          <div key={lang} className="i18n-col">
            <div className="lang-tag">
              <span className={`flag flag-${lang}`}>{lang.toUpperCase()}</span> {LANG_LABEL[lang]}
              {lang === 'de' && isBlank(v.de) && !isBlank(v.en) && <span className="missing">translation missing</span>}
            </div>
            <ValueEditor field={field} id={`${id}-${lang}`} value={v[lang]} onChange={(nv) => onChange({ ...v, [lang]: nv })} ctx={ctx} path={`${path}.${lang}`} />
          </div>
        ))}
      </div>
    );
  } else {
    body = <ValueEditor field={field} id={id} value={value} onChange={onChange} ctx={ctx} path={path} />;
  }

  return (
    <div className={`field ${err ? 'has-error' : ''}`} data-path={path}>
      <label className="field-label" htmlFor={field.i18n ? `${id}-en` : id}>
        {field.label}
        {field.required && <span className="req" title="Required">*</span>}
        {field.i18n && <span className="chip">EN / DE</span>}
      </label>
      {field.help && <div className="field-help">{field.help}</div>}
      {body}
      {err && <div className="field-error">{err === 'Required' ? 'This field is required' : err}</div>}
    </div>
  );
}

function isBlank(v: unknown) {
  return v === '' || v === null || v === undefined || (Array.isArray(v) && v.length === 0) || v === '<p></p>' || v === '<br>';
}

// ---------------------------------------------------------------- single-language value

function ValueEditor({ field, id, value, onChange, ctx, path }: { field: Field; id: string; value: unknown; onChange: (v: unknown) => void; ctx: Ctx; path: string }) {
  switch (field.type) {
    case 'text':
      return <input id={id} className="input" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
    case 'textarea':
      return <AutoTextarea id={id} value={String(value ?? '')} onChange={onChange} />;
    case 'richtext':
      return <RichText id={id} value={String(value ?? '')} onChange={onChange} />;
    case 'image':
      return <ImageInput id={id} value={String(value ?? '')} onChange={onChange} previewBase={ctx.previewBase} />;
    case 'date':
      return <input id={id} type="date" className="input input-narrow" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
    case 'month':
      return <input id={id} type="month" className="input input-narrow" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
    case 'number':
      return <input id={id} type="number" className="input input-narrow" value={value === null || value === undefined ? '' : String(value)}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />;
    case 'select':
      return (
        <select id={id} className="input input-narrow" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          <option value="">— Choose —</option>
          {(field.options ?? []).map((o) => <option key={o} value={o}>{field.optionLabels?.[o] ?? o}</option>)}
        </select>
      );
    case 'boolean':
      return (
        <label className="toggle">
          <input id={id} type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
          <span className="toggle-track" /> <span>{value ? 'Yes' : 'No'}</span>
        </label>
      );
    case 'tags':
      return <TagsInput id={id} value={(value as string[]) ?? []} onChange={onChange} />;
    case 'list':
      return <ListInput value={(value as string[]) ?? []} onChange={onChange} />;
    case 'repeater':
      return <Repeater field={field} value={(value as Record<string, unknown>[]) ?? []} onChange={onChange} ctx={ctx} path={path} />;
    case 'blocks':
      return <BlocksInput value={(value as Block[]) ?? []} onChange={onChange} />;
  }
}

// ---------------------------------------------------------------- inputs

function AutoTextarea({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight + 2, 520) + 'px';
  }, [value]);
  return <textarea ref={ref} id={id} className="input textarea" rows={3} value={value} onChange={(e) => onChange(e.target.value)} />;
}

function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length) return arr;
  const copy = arr.slice();
  const [x] = copy.splice(from, 1);
  copy.splice(to, 0, x);
  return copy;
}

function RowTools({ i, n, onMove, onRemove }: { i: number; n: number; onMove: (to: number) => void; onRemove: () => void }) {
  return (
    <div className="row-tools">
      <button type="button" className="icon-btn" disabled={i === 0} onClick={() => onMove(i - 1)} aria-label="Move up"><Icon name="up" size={15} /></button>
      <button type="button" className="icon-btn" disabled={i === n - 1} onClick={() => onMove(i + 1)} aria-label="Move down"><Icon name="down" size={15} /></button>
      <button type="button" className="icon-btn danger" onClick={onRemove} aria-label="Remove"><Icon name="trash" size={15} /></button>
    </div>
  );
}

function ListInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="list">
      {value.map((item, i) => (
        <div className="list-row" key={i}>
          <span className="row-num">{i + 1}</span>
          <input className="input" value={item} onChange={(e) => onChange(value.map((x, k) => (k === i ? e.target.value : x)))} />
          <RowTools i={i} n={value.length} onMove={(to) => onChange(moveItem(value, i, to))} onRemove={() => onChange(value.filter((_, k) => k !== i))} />
        </div>
      ))}
      <Button small variant="ghost" icon="plus" onClick={() => onChange([...value, ''])}>Add item</Button>
    </div>
  );
}

/** Bilingual list: each row holds the English and German text side by side. */
function PairedList({ en, de, onChange }: { en: string[]; de: string[]; onChange: (en: string[], de: string[]) => void }) {
  const n = Math.max(en.length, de.length);
  const rows = Array.from({ length: n }, (_, i) => [en[i] ?? '', de[i] ?? '']);
  const emit = (r: string[][]) => onChange(r.map((x) => x[0]), r.map((x) => x[1]));
  return (
    <div className="list">
      {n > 0 && (
        <div className="paired-head">
          <span /><span><span className="flag flag-en">EN</span> English</span><span><span className="flag flag-de">DE</span> Deutsch</span><span />
        </div>
      )}
      {rows.map((r, i) => (
        <div className="list-row paired" key={i}>
          <span className="row-num">{i + 1}</span>
          <input className="input" value={r[0]} aria-label={`Item ${i + 1} English`} onChange={(e) => emit(rows.map((x, k) => (k === i ? [e.target.value, x[1]] : x)))} />
          <input className={`input ${!r[1] && r[0] ? 'input-missing' : ''}`} value={r[1]} aria-label={`Item ${i + 1} German`} onChange={(e) => emit(rows.map((x, k) => (k === i ? [x[0], e.target.value] : x)))} />
          <RowTools i={i} n={n} onMove={(to) => emit(moveItem(rows, i, to))} onRemove={() => emit(rows.filter((_, k) => k !== i))} />
        </div>
      ))}
      <Button small variant="ghost" icon="plus" onClick={() => emit([...rows, ['', '']])}>Add item</Button>
    </div>
  );
}

function TagsInput({ id, value, onChange }: { id: string; value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const parts = draft.split(',').map((s) => s.trim()).filter(Boolean).filter((s) => !value.includes(s));
    if (parts.length) onChange([...value, ...parts]);
    setDraft('');
  };
  return (
    <div className="tags">
      {value.map((t, i) => (
        <span key={t + i} className="tag">
          {t}
          <button type="button" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label={`Remove ${t}`}><Icon name="x" size={12} /></button>
        </span>
      ))}
      <input id={id} className="tags-input" value={draft} placeholder={value.length ? 'Add…' : 'Type and press Enter'}
        onChange={(e) => setDraft(e.target.value)} onBlur={add}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
          else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
        }} />
    </div>
  );
}

function Repeater({ field, value, onChange, ctx, path }: { field: Field; value: Record<string, unknown>[]; onChange: (v: Record<string, unknown>[]) => void; ctx: Ctx; path: string }) {
  const subs = field.fields ?? [];
  return (
    <div className="repeater">
      {value.map((row, i) => (
        <div className="repeater-row" key={i}>
          <div className="repeater-head">
            <span className="row-num">{i + 1}</span>
            <RowTools i={i} n={value.length} onMove={(to) => onChange(moveItem(value, i, to))} onRemove={() => onChange(value.filter((_, k) => k !== i))} />
          </div>
          <div className="repeater-fields">
            {subs.map((sf) => (
              <FieldEditor key={sf.name} field={sf} value={row[sf.name]} path={`${path}.${i}.${sf.name}`} ctx={ctx}
                onChange={(v) => onChange(value.map((r, k) => (k === i ? { ...r, [sf.name]: v } : r)))} />
            ))}
          </div>
        </div>
      ))}
      <Button small variant="ghost" icon="plus" onClick={() => onChange([...value, emptyData(subs)])}>Add {field.label.toLowerCase().replace(/s$/, '')}</Button>
    </div>
  );
}

type Block = { p?: string; h?: string; ul?: string[] };

function BlocksInput({ value, onChange }: { value: Block[]; onChange: (v: Block[]) => void }) {
  const kind = (b: Block) => (b.h !== undefined ? 'h' : b.ul !== undefined ? 'ul' : 'p');
  const setKind = (i: number, k: string) => {
    const b = value[i];
    const text = b.h ?? b.p ?? (b.ul ?? []).join('\n');
    const nb: Block = k === 'h' ? { h: text.split('\n')[0] } : k === 'ul' ? { ul: text.split('\n').filter(Boolean) } : { p: text };
    onChange(value.map((x, j) => (j === i ? nb : x)));
  };
  return (
    <div className="blocks">
      {value.map((b, i) => {
        const k = kind(b);
        return (
          <div className={`block block-${k}`} key={i}>
            <div className="block-head">
              <select className="input input-sm" value={k} onChange={(e) => setKind(i, e.target.value)} aria-label="Block type">
                <option value="p">Paragraph</option>
                <option value="h">Heading</option>
                <option value="ul">Bullet list</option>
              </select>
              {k === 'ul' && <span className="muted small">One bullet per line</span>}
              <RowTools i={i} n={value.length} onMove={(to) => onChange(moveItem(value, i, to))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
            </div>
            {k === 'h' && <input className="input block-h-input" value={b.h ?? ''} onChange={(e) => onChange(value.map((x, j) => (j === i ? { h: e.target.value } : x)))} />}
            {k === 'p' && <AutoTextarea id={`blk-${i}`} value={b.p ?? ''} onChange={(t) => onChange(value.map((x, j) => (j === i ? { p: t } : x)))} />}
            {k === 'ul' && <AutoTextarea id={`blk-${i}`} value={(b.ul ?? []).join('\n')} onChange={(t) => onChange(value.map((x, j) => (j === i ? { ul: t.split('\n') } : x)))} />}
          </div>
        );
      })}
      <div className="block-add">
        <Button small variant="ghost" icon="plus" onClick={() => onChange([...value, { p: '' }])}>Paragraph</Button>
        <Button small variant="ghost" icon="plus" onClick={() => onChange([...value, { h: '' }])}>Heading</Button>
        <Button small variant="ghost" icon="plus" onClick={() => onChange([...value, { ul: [] }])}>Bullet list</Button>
      </div>
    </div>
  );
}

function ImageInput({ id, value, onChange, previewBase }: { id: string; value: string; onChange: (v: string) => void; previewBase: string | null }) {
  const [picking, setPicking] = useState(false);
  const [broken, setBroken] = useState(false);
  const src = resolveUrl(value, previewBase);
  useEffect(() => setBroken(false), [src]);
  return (
    <div className="image-input">
      <div className="image-thumb">
        {value && !broken ? <img src={src} alt="" onError={() => setBroken(true)} /> : <Icon name="image" size={26} />}
      </div>
      <div className="image-side">
        <input id={id} className="input" value={value} placeholder="Choose from the media library or paste a path" onChange={(e) => onChange(e.target.value)} />
        <div className="image-actions">
          <Button small icon="image" onClick={() => setPicking(true)}>Choose image</Button>
          {value && <Button small variant="ghost" icon="x" onClick={() => onChange('')}>Remove</Button>}
          {value && broken && <span className="muted small">Preview not available here</span>}
        </div>
      </div>
      {picking && <MediaPicker onClose={() => setPicking(false)} onPick={(m) => { onChange(m.url); setPicking(false); }} />}
    </div>
  );
}

// ---------------------------------------------------------------- rich text

const TOOLBAR: { cmd: string; arg?: string; icon?: string; label: string; text?: string }[] = [
  { cmd: 'formatBlock', arg: 'P', label: 'Paragraph', text: 'P' },
  { cmd: 'formatBlock', arg: 'H2', label: 'Heading', text: 'H2' },
  { cmd: 'formatBlock', arg: 'H3', label: 'Sub-heading', text: 'H3' },
  { cmd: 'bold', icon: 'bold', label: 'Bold' },
  { cmd: 'italic', icon: 'italic', label: 'Italic' },
  { cmd: 'insertUnorderedList', icon: 'ul', label: 'Bullet list' },
  { cmd: 'insertOrderedList', icon: 'ol', label: 'Numbered list' },
  { cmd: 'link', icon: 'link', label: 'Link' },
  { cmd: 'removeFormat', icon: 'eraser', label: 'Clear formatting' },
];

/** Minimal WYSIWYG editor. The server sanitises the HTML again on save. */
function RichText({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState(false);
  const [picking, setPicking] = useState(false);
  const savedRange = useRef<Range | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && !source && el.innerHTML !== value) el.innerHTML = value;
  }, [value, source]);

  const emit = () => ref.current && onChange(ref.current.innerHTML);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange();
  };
  const restoreSelection = () => {
    ref.current?.focus();
    const r = savedRange.current;
    if (r) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
    }
  };

  const run = (cmd: string, arg?: string) => {
    restoreSelection();
    if (cmd === 'link') {
      const url = window.prompt('Link address (https://…, mailto:… or /page)', 'https://');
      if (!url) return;
      document.execCommand('createLink', false, url);
    } else {
      document.execCommand(cmd, false, arg);
    }
    emit();
  };

  return (
    <div className="rte">
      <div className="rte-toolbar" onMouseDown={(e) => e.preventDefault()}>
        {TOOLBAR.map((t) => (
          <button key={t.label} type="button" className="rte-btn" title={t.label} aria-label={t.label} disabled={source} onClick={() => run(t.cmd, t.arg)}>
            {t.icon ? <Icon name={t.icon} size={16} /> : <span className="rte-text">{t.text}</span>}
          </button>
        ))}
        <button type="button" className="rte-btn" title="Insert image" aria-label="Insert image" disabled={source} onClick={() => { saveSelection(); setPicking(true); }}>
          <Icon name="image" size={16} />
        </button>
        <span className="rte-spacer" />
        <button type="button" className={`rte-btn ${source ? 'active' : ''}`} title="Edit HTML" aria-pressed={source} onClick={() => setSource((s) => !s)}>
          <Icon name="code" size={16} /> <span className="rte-text">HTML</span>
        </button>
      </div>
      {source ? (
        <textarea id={id} className="input textarea rte-source" value={value} onChange={(e) => onChange(e.target.value)} rows={12} spellCheck={false} />
      ) : (
        <div id={id} ref={ref} className="rte-content prose" contentEditable suppressContentEditableWarning
          onInput={emit} onBlur={() => { saveSelection(); emit(); }} onKeyUp={saveSelection} onMouseUp={saveSelection} role="textbox" aria-multiline="true" />
      )}
      {picking && (
        <MediaPicker onClose={() => setPicking(false)} onPick={(m) => {
          setPicking(false);
          restoreSelection();
          const alt = m.altEn.replace(/"/g, '&quot;');
          document.execCommand('insertHTML', false, `<img src="${m.url}" alt="${alt}">`);
          emit();
        }} />
      )}
    </div>
  );
}
