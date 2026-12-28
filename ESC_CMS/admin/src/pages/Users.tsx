import { useState } from 'react';
import type { Role, SiteKey, User } from '../lib/types';
import { ApiError, get, post, put } from '../lib/api';
import { Button, ErrorBox, Modal, PageHeader, SiteBadge, Spinner, useApp, useAsync } from '../components/ui';
import { ago } from '../lib/format';

const ROLES: { key: Role; label: string; text: string }[] = [
  { key: 'editor', label: 'Editor', text: 'Writes and edits drafts. Cannot publish or delete.' },
  { key: 'publisher', label: 'Publisher', text: 'Edits, publishes and deletes content on their websites.' },
  { key: 'admin', label: 'Administrator', text: 'Everything, including users and the activity log.' },
];
const SITES: { key: SiteKey; label: string }[] = [
  { key: 'esc', label: 'ESC Website' },
  { key: 'dvgw', label: 'DVGW Website' },
  { key: 'shared', label: 'Shared content' },
];

export function Users() {
  const { user: me } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<{ items: User[] }>('/users'), []);
  const [editing, setEditing] = useState<User | 'new' | null>(null);

  return (
    <>
      <PageHeader title="Users" description="People who can sign in to Content Studio.">
        <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>Add user</Button>
      </PageHeader>
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Role</th><th className="hide-sm">Websites</th><th className="hide-sm">Last sign-in</th><th /></tr></thead>
            <tbody>
              {data?.items.map((u) => (
                <tr key={u.id} className={u.active ? '' : 'inactive'}>
                  <td><strong>{u.name}</strong>{u.id === me.id && <span className="chip">You</span>}<div className="muted small">{u.email}</div></td>
                  <td>{ROLES.find((r) => r.key === u.role)?.label}{!u.active && <span className="badge badge-draft">Deactivated</span>}</td>
                  <td className="hide-sm">{u.sites.map((s) => <SiteBadge key={s} site={s} />)}</td>
                  <td className="hide-sm muted">{u.lastLoginAt ? ago(u.lastLoginAt) : 'Never'}</td>
                  <td className="right"><Button small onClick={() => setEditing(u)}>Edit</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && <UserModal user={editing === 'new' ? null : editing} isMe={editing !== 'new' && editing.id === me.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function UserModal({ user, isMe, onClose, onSaved }: { user: User | null; isMe: boolean; onClose: () => void; onSaved: () => void }) {
  const { toast } = useApp();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'editor');
  const [sites, setSites] = useState<SiteKey[]>(user?.sites ?? ['esc']);
  const [active, setActive] = useState(user?.active ?? true);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = { name, email, role, sites, active, ...(password ? { password } : {}) };
    try {
      if (user) await put(`/users/${user.id}`, body);
      else await post('/users', body);
      toast(user ? 'User updated' : 'User added');
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={user ? `Edit ${user.name}` : 'Add user'} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="user-form" busy={busy}>{user ? 'Save' : 'Add user'}</Button></>}>
      <form id="user-form" onSubmit={submit} className="stack">
        <ErrorBox error={error} />
        <label className="field-label" htmlFor="u-name">Name</label>
        <input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        <label className="field-label" htmlFor="u-email">E-mail</label>
        <input id="u-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <fieldset className="choice-group" disabled={isMe}>
          <legend className="field-label">Role</legend>
          {ROLES.map((r) => (
            <label key={r.key} className={`choice ${role === r.key ? 'checked' : ''}`}>
              <input type="radio" name="role" checked={role === r.key} onChange={() => setRole(r.key)} />
              <span><strong>{r.label}</strong><span className="muted small">{r.text}</span></span>
            </label>
          ))}
        </fieldset>
        {role !== 'admin' && (
          <fieldset className="choice-group inline">
            <legend className="field-label">Websites this person can edit</legend>
            {SITES.map((s) => (
              <label key={s.key} className="check">
                <input type="checkbox" checked={sites.includes(s.key)} onChange={(e) => setSites(e.target.checked ? [...sites, s.key] : sites.filter((x) => x !== s.key))} />
                {s.label}
              </label>
            ))}
          </fieldset>
        )}
        <label className="field-label" htmlFor="u-pw">{user ? 'New password (leave empty to keep the current one)' : 'Starting password'}</label>
        <input id="u-pw" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required={!user} minLength={10} />
        <div className="field-help">At least 10 characters with letters and numbers. Share it securely; the person can change it under My account.</div>
        {user && !isMe && (
          <label className="check">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Account active (untick to block sign-in)
          </label>
        )}
      </form>
    </Modal>
  );
}
