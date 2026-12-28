import type { Status } from './types';

/** Server timestamps are UTC "YYYY-MM-DD HH:MM:SS". */
export function parseTs(ts: string | null | undefined): Date | null {
  if (!ts) return null;
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  return isNaN(d.getTime()) ? null : d;
}

export function ago(ts: string | null | undefined): string {
  const d = parseTs(ts);
  if (!d) return '—';
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function dateTime(ts: string | null | undefined): string {
  const d = parseTs(ts);
  return d ? d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const STATUS_LABEL: Record<Status, string> = {
  draft: 'Draft',
  published: 'Published',
  changed: 'Unpublished changes',
};

export const ACTION_LABEL: Record<string, string> = {
  created: 'created',
  saved: 'saved',
  published: 'published',
  unpublished: 'unpublished',
  deleted: 'deleted',
  restored: 'restored an older version of',
  discarded_changes: 'discarded changes to',
  reordered: 'reordered',
  uploaded: 'uploaded',
  deleted_file: 'deleted file',
  login: 'signed in',
  password_changed: 'changed their password',
  user_created: 'created user',
  user_updated: 'updated user',
  deleted_message: 'deleted message',
};

/** Resolve an image path stored in content to something the browser can show. */
export function resolveUrl(path: string, base: string | null | undefined): string {
  if (!path) return '';
  if (/^(https?:)?\/\//.test(path) || path.startsWith('/uploads/')) return path;
  try {
    return new URL(path, base || window.location.origin).toString();
  } catch {
    return path;
  }
}
