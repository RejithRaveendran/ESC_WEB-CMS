import { useState } from 'react';
import type { User } from '../lib/types';
import { post, setCsrf } from '../lib/api';
import { Button, ErrorBox } from '../components/ui';

export function Login({ onSignedIn }: { onSignedIn: (u: User) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ user: User; csrf: string }>('/auth/login', { email, password });
      setCsrf(r.csrf);
      onSignedIn(r.user);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="brand brand-lg"><span className="brand-mark">ESC</span><span>Content Studio</span></div>
        <p className="muted">Sign in to manage the ESC and DVGW websites.</p>
        <ErrorBox error={error} />
        <label className="field-label" htmlFor="email">E-mail</label>
        <input id="email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        <label className="field-label" htmlFor="password">Password</label>
        <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Button variant="primary" type="submit" busy={busy} className="full">Sign in</Button>
        <p className="muted small center">Forgot your password? Ask an administrator to set a new one.</p>
      </form>
    </div>
  );
}
