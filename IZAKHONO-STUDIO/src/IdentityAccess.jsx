import React, { useEffect, useState } from 'react';

export default function IdentityAccess() {
  const [status, setStatus] = useState('checking');
  const [user, setUser] = useState(null);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function refreshSession() {
    try {
      const response = await fetch('/api/identity/session', { credentials: 'same-origin', cache: 'no-store' });
      if (response.status === 401) {
        setUser(null);
        setStatus('signed-out');
        return;
      }
      if (!response.ok) {
        setUser(null);
        setStatus('unavailable');
        return;
      }
      const payload = await response.json();
      if (payload.authenticated && payload.user?.id) {
        setUser(payload.user);
        setStatus('signed-in');
      } else {
        setUser(null);
        setStatus('signed-out');
      }
    } catch {
      setUser(null);
      setStatus('unavailable');
    }
  }

  useEffect(() => {
    refreshSession();
  }, []);

  async function signIn(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/identity/v1/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login, password }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(response.status === 401 ? 'The sign-in details were not accepted.' :
          response.status === 429 ? 'Too many attempts. Please wait before trying again.' :
          'Sign-in is currently unavailable.');
        return;
      }
      setPassword('');
      setMessage('Signed in successfully.');
      await refreshSession();
    } catch {
      setMessage('Identity service could not be reached. Please try again later.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/identity/v1/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) throw new Error('logout failed');
      setUser(null);
      setStatus('signed-out');
      setMessage('You have signed out.');
    } catch {
      setMessage('Sign-out could not be confirmed. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="identity-access" aria-labelledby="identity-access-title">
      <div className="identity-access-copy">
        <span className="identity-access-kicker">IZAKHONO IDENTITY</span>
        <h2 id="identity-access-title">Your secure workspace access</h2>
        <p>Sign in to access account-enabled features. Accounts are provisioned by an authorised IZAKHONO operator; public registration is not open.</p>
      </div>
      {status === 'checking' ? (
        <div className="identity-access-status" role="status">Checking your session…</div>
      ) : status === 'signed-in' ? (
        <div className="identity-access-account">
          <div><b>{user?.display_name || user?.login}</b><span>{user?.login}</span></div>
          <button type="button" onClick={signOut} disabled={busy}>{busy ? 'Working…' : 'Sign out'}</button>
        </div>
      ) : (
        <form className="identity-access-form" onSubmit={signIn}>
          <label>
            <span>Email address</span>
            <input type="email" autoComplete="username" required maxLength={120} value={login} onChange={event => setLogin(event.target.value)} />
          </label>
          <label>
            <span>Password</span>
            <input type="password" autoComplete="current-password" required minLength={1} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          <button type="submit" disabled={busy || status === 'unavailable'}>{busy ? 'Signing in…' : 'Sign in securely'}</button>
          {status === 'unavailable' && <span className="identity-access-note">Identity service is not connected yet. Sign-in will become available after the secure service route is configured.</span>}
        </form>
      )}
      {message && <p className="identity-access-message" role="status">{message}</p>}
    </section>
  );
}
