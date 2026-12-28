export type Lang = 'en' | 'de';
export type SiteKey = 'esc' | 'dvgw' | 'shared';
export type Role = 'admin' | 'publisher' | 'editor';

export type FieldType =
  | 'text' | 'textarea' | 'richtext' | 'image' | 'date' | 'month' | 'number'
  | 'select' | 'boolean' | 'tags' | 'list' | 'repeater' | 'blocks';

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  i18n?: boolean;
  required?: boolean;
  help?: string;
  options?: string[];
  optionLabels?: Record<string, string>;
  fields?: Field[];
};

export type Collection = {
  key: string;
  site: SiteKey;
  label: string;
  singular: string;
  singleton: boolean;
  sortable: boolean;
  titleField: string | null;
  slugField: string | null;
  description?: string;
  slugHelp?: string;
  export?: string;
  viewUrl?: { site: SiteKey; path: string };
  fields: Field[];
};

export type Site = { key: SiteKey; label: string; url: string | null };

export type FormInfo = { label: string; titleFields: string[]; fields: Record<string, string> };

export type Schema = {
  collections: Collection[];
  sites: Site[];
  forms: Record<string, Record<string, FormInfo>>;
  exports: Record<string, string[]>;
  maxUploadMb: number;
};

export type User = {
  id: number;
  email: string;
  name: string;
  role: Role;
  sites: SiteKey[];
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export type Status = 'draft' | 'published' | 'changed';

export type EntrySummary = {
  id: number;
  collection: string;
  site: SiteKey;
  slug: string;
  title: string;
  status: Status;
  sort: number;
  updatedAt: string;
  updatedBy: string | null;
};

export type Data = Record<string, unknown>;

export type Entry = EntrySummary & {
  data: Data;
  hasPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
};

export type Media = {
  id: number;
  url: string;
  file: string;
  name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  altEn: string;
  altDe: string;
  createdAt: string;
};

export type Submission = {
  id: number;
  reference: string;
  site: SiteKey;
  form: string;
  data: Record<string, string>;
  status: 'new' | 'in_progress' | 'done' | 'spam';
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type WebsiteUpdate = { ok: boolean; problems: string[] };

export type Revision = { id: number; note: string; created_at: string; user_name: string | null };

export type AuditItem = {
  id?: number;
  action: string;
  collection: string | null;
  entry_id: number | null;
  detail: string | null;
  created_at: string;
  user_name: string | null;
  ip?: string;
};
