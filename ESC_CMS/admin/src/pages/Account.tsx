import { useState } from 'react';
import { post } from '../lib/api';
import { Button, ErrorBox, PageHeader, useApp } from '../components/ui';

export function Account() {
  const { user, toast } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== again) return setError('The new passwords do not match');
    setBusy(true);
    setError(null);
    try {
      await post('/auth/password', { current, new: next });
      setCurrent(''); setNext(''); setAgain('');
      toast('Password changed');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="My account" description={`${user.name} · ${user.email}`} />
      <form className="card narrow stack" onSubmit={submit}>
        <h2 className="card-title">Change password</h2>
        <ErrorBox error={error} />
        <label className="field-label" htmlFor="pw-cur">Current password</label>
        <input id="pw-cur" className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        <label className="field-label" htmlFor="pw-new">New password</label>
        <input id="pw-new" className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={10} />
        <label className="field-label" htmlFor="pw-again">Repeat new password</label>
        <input id="pw-again" className="input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
        <div><Button variant="primary" type="submit" busy={busy}>Change password</Button></div>
      </form>
    </>
  );
}
