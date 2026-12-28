import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Schema, User } from './lib/types';
import { get, post, setCsrf } from './lib/api';
import { AppContext, ErrorBox, Icon, SITE_ICON, Spinner, useApp, useToasts } from './components/ui';
import { match, useRoute } from './lib/router';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { CollectionList } from './pages/CollectionList';
import { EntryEditorPage } from './pages/EntryEditor';
import { MediaPage } from './pages/Media';
import { Inbox } from './pages/Inbox';
import { Users } from './pages/Users';
import { Activity } from './pages/Activity';
import { Account } from './pages/Account';

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    get<{ user: User | null; csrf: string | null }>('/auth/me')
      .then((r) => { setCsrf(r.csrf); setUser(r.user); })
      .catch(() => setUser(null));
    const onOut = () => setUser(null);
    window.addEventListener('cms:signed-out', onOut);
    return () => window.removeEventListener('cms:signed-out', onOut);
  }, []);

  if (user === undefined) return <div className="boot"><Spinner /></div>;
  if (!user) return <Login onSignedIn={setUser} />;
  return <Shell user={user} onSignedOut={() => setUser(null)} />;
}

function Shell({ user, onSignedOut }: { user: User; onSignedOut: () => void }) {
  const [schema, setSchema] = useState<Schema | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inboxCount, setInboxCount] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const { toast, view: toasts } = useToasts();
  const route = useRoute();

  useEffect(() => {
    get<Schema>('/schema').then(setSchema).catch((e: Error) => setError(e.message));
  }, []);

  const refreshCounts = useCallback(() => {
    get<{ newSubmissions: number }>('/dashboard').then((d) => setInboxCount(d.newSubmissions)).catch(() => {});
  }, []);
  useEffect(refreshCounts, [refreshCounts]);
  useEffect(() => setNavOpen(false), [route]);

  const signOut = useCallback(async () => {
    try { await post('/auth/logout'); } catch { /* already signed out */ }
    setCsrf(null);
    onSignedOut();
  }, [onSignedOut]);

  const ctx = useMemo(() => schema && {
    user, schema, toast, signOut, refreshCounts, inboxCount,
    collection: (k: string) => schema.collections.find((c) => c.key === k),
    site: (k: string) => schema.sites.find((s) => s.key === k),
    canPublish: user.role !== 'editor',
  }, [user, schema, toast, signOut, refreshCounts, inboxCount]);

  if (error) return <div className="boot"><ErrorBox error={error} /></div>;
  if (!ctx || !schema) return <div className="boot"><Spinner /></div>;

  return (
    <AppContext.Provider value={ctx}>
      <div className={`shell ${navOpen ? 'nav-open' : ''}`}>
        <aside className="sidebar" aria-label="Main navigation">
          <div className="sidebar-top">
            <a href="#/" className="brand"><span className="brand-mark">ESC</span><span>Content Studio</span></a>
          </div>
          <nav className="nav">
            <NavLink href="/" icon="home" label="Dashboard" route={route} exact />
            {schema.sites.map((s) => {
              const cols = schema.collections.filter((c) => c.site === s.key);
              return (
                <div className="nav-group" key={s.key}>
                  <div className="nav-heading"><Icon name={SITE_ICON[s.key]} size={14} /> {s.label}</div>
                  {cols.map((c) => <NavLink key={c.key} href={`/c/${c.key}`} label={c.label} route={route} />)}
                </div>
              );
            })}
            <div className="nav-group">
              <div className="nav-heading">Tools</div>
              <NavLink href="/media" icon="image" label="Media library" route={route} />
              <NavLink href="/inbox" icon="inbox" label="Inbox" route={route} badge={inboxCount} />
              {user.role === 'admin' && <NavLink href="/users" icon="users" label="Users" route={route} />}
              {user.role === 'admin' && <NavLink href="/activity" icon="activity" label="Activity log" route={route} />}
            </div>
          </nav>
          <div className="sidebar-user">
            <a href="#/account" className="user-chip">
              <span className="avatar">{user.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</span>
              <span><strong>{user.name}</strong><span className="muted small">{user.role === 'admin' ? 'Administrator' : user.role === 'publisher' ? 'Publisher' : 'Editor'}</span></span>
            </a>
            <button type="button" className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out"><Icon name="logout" /></button>
          </div>
        </aside>
        <div className="scrim" onClick={() => setNavOpen(false)} />
        <div className="main">
          <div className="mobile-bar">
            <button type="button" className="icon-btn" onClick={() => setNavOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
            <span className="brand"><span className="brand-mark">ESC</span><span>Content Studio</span></span>
          </div>
          <main className="content"><Routes route={route} /></main>
        </div>
      </div>
      {toasts}
    </AppContext.Provider>
  );
}

function NavLink({ href, label, icon, route, exact, badge }: { href: string; label: string; icon?: string; route: string; exact?: boolean; badge?: number }) {
  const active = exact ? route === href : route === href || route.startsWith(href + '/');
  return (
    <a href={'#' + href} className={`nav-link ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
      {icon && <Icon name={icon} size={17} />}
      <span>{label}</span>
      {!!badge && <span className="nav-badge">{badge}</span>}
    </a>
  );
}

function Routes({ route }: { route: string }) {
  const { collection, user } = useApp();
  let m: Record<string, string> | null;

  if (route === '/') return <Dashboard />;
  if (route === '/media') return <MediaPage />;
  if (route === '/inbox') return <Inbox />;
  if (route === '/account') return <Account />;
  if (route === '/users' && user.role === 'admin') return <Users />;
  if (route === '/activity' && user.role === 'admin') return <Activity />;
  if ((m = match('/c/:key/new', route))) {
    const col = collection(m.key);
    if (col) return <EntryEditorPage key={'new-' + col.key} col={col} isNew />;
  }
  if ((m = match('/c/:key', route))) {
    const col = collection(m.key);
    if (col) return col.singleton ? <EntryEditorPage key={col.key} col={col} /> : <CollectionList key={col.key} col={col} />;
  }
  if ((m = match('/e/:id', route))) return <EntryById id={Number(m.id)} />;
  return <ErrorBox error="Page not found" />;
}

/** Entry URLs only carry the id; look up its collection first. */
function EntryById({ id }: { id: number }) {
  const { collection } = useApp();
  const [col, setCol] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setCol(null);
    get<{ entry: { collection: string } }>(`/entries/${id}`).then((r) => setCol(r.entry.collection)).catch((e: Error) => setError(e.message));
  }, [id]);
  if (error) return <ErrorBox error={error} />;
  const c = col ? collection(col) : null;
  if (!c) return <Spinner />;
  return <EntryEditorPage key={id} col={c} entryId={id} />;
}

