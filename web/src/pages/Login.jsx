import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { homeFor, useAuth } from '../auth';
import { Blister, ErrorNote, Legend, Mark } from '../components/ui';
import { useAction } from '../lib/hooks';

const GOOGLE_ERRORS = {
  OAUTH_ACCOUNT_NOT_FOUND: "That Google account doesn't match a Dosely user. Ask your admin to add your email first.",
  OAUTH_EMAIL_NOT_VERIFIED: 'Google says that email address isn\u2019t verified yet. Verify it with Google, then try again.',
  OAUTH_ACCOUNT_LINKED_ELSEWHERE: 'This Dosely account is already linked to a different Google account. Use that one, or your password.',
  OAUTH_STATE_INVALID: 'The Google sign-in took too long or was opened twice. Try again.',
  ACCOUNT_INACTIVE: 'This account has been turned off. Ask your admin to turn it back on.',
};

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [google, setGoogle] = useState(false);
  const [googleError, setGoogleError] = useState(null);
  const { busy, error, go } = useAction();

  useEffect(() => {
    api('/status').then((s) => setGoogle(Boolean(s.googleSignIn))).catch(() => {});
    // Google sends the browser back with #token=… or #error=CODE
    const hash = new URLSearchParams(window.location.hash.slice(1));
    window.history.replaceState(null, '', window.location.pathname);
    if (hash.get('token')) login(hash.get('token')).then((me) => me && nav(homeFor(me), { replace: true }));
    else if (hash.get('error')) setGoogleError(GOOGLE_ERRORS[hash.get('error')] || 'Google sign-in didn’t work. Try again or use your password.');
  }, [login, nav]);

  const submit = (e) => {
    e.preventDefault();
    go(async () => {
      const body = id.includes('@') ? { email: id.trim(), password } : { phone: id.trim(), password };
      const out = await api('/auth/login', { method: 'POST', body });
      const me = await login(out.token);
      if (me) nav(homeFor(me), { replace: true });
    });
  };
  const googleHref = `/auth/google?redirect=${encodeURIComponent(window.location.origin + '/app/login')}`;

  return (
    <div className="login">
      <section className="login-left">
        <span className="brand"><Mark />Dosely</span>
        <div>
          <h1>When the pharmacy is short, Dosely finds the rest.</h1>
          <p className="sub" style={{ fontSize: 18, maxWidth: '46ch', marginTop: 18 }}>
            Doctors send the request. The shop dispenses what it has and refers the patient to a nearby shop that holds the remainder.
          </p>
        </div>
        <article className="slip" aria-label="Example request" style={{ flex: '0 0 auto', maxWidth: 520, padding: '26px 30px 28px' }}>
          <div className="slip-head"><span className="rx">Rx</span><span className="meta">Example request</span><span className="urgent">Urgent</span></div>
          <div className="stamp s-blue" style={{ fontSize: 16, top: 22, right: 26 }} aria-hidden="true">Referred</div>
          <p className="drug sm">Azithral 500</p>
          <p className="generic" style={{ marginBottom: 16 }}>30 tablets for one patient</p>
          <Blister total={30} dispensed={15} held={15} />
          <Legend items={[['out', '15 dispensed at the first shop'], ['held', '15 held at a shop nearby']]} />
        </article>
      </section>
      <section className="login-right">
        <div className="capsule" aria-hidden="true" />
        <form className="glass" onSubmit={submit} style={{ position: 'relative', width: 'min(420px, 100%)', padding: 36, borderRadius: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div><h2 style={{ fontSize: 26 }}>Log in</h2><p className="sub" style={{ marginTop: 4 }}>Use the account your admin set up for you.</p></div>
          <div className="field"><label htmlFor="id">Email or mobile number</label>
            <input id="id" className="input" value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" required autoFocus /></div>
          <div className="field"><label htmlFor="pw">Password</label>
            <input id="pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></div>
          <ErrorNote error={error} />
          <button className="btn lg" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
          {google && (
            <>
              <div className="or">or</div>
              <a className="btn ghost lg" href={googleHref}>
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z" /><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" /></svg>
                Continue with Google
              </a>
              <p className="hint">Google works when your Google email matches the one on your Dosely account.</p>
            </>
          )}
          <ErrorNote>{googleError}</ErrorNote>
        </form>
      </section>
    </div>
  );
}
