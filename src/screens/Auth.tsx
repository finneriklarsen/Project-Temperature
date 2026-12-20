import { useRef, useState, type FormEvent } from 'react';
import { backend } from '../backend';
import { Logo } from '../components/ui';
import { useApp } from '../lib/store';

type Mode = 'login' | 'signup' | 'verify' | 'reset';

export function Auth({ initial = 'login', onBack }: { initial?: Mode; onBack?: () => void }) {
  const { config, toast } = useApp();
  const [mode, setMode] = useState<Mode>(initial);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const go = (m: Mode) => { setErr(''); setMode(m); };
  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await f(); } catch (e: any) { setErr(e.message || 'Something went wrong.'); } finally { setBusy(false); }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'signup') run(async () => {
      if (!config.features.signups) throw new Error('New sign-ups are paused right now.');
      if (pass.length < 8) throw new Error('Use at least 8 characters for your password.');
      const r = await backend.signUp(email, pass, name);
      if (r.demoCode) setDemoCode(r.demoCode);
      go('verify');
    });
    if (mode === 'login') run(async () => {
      try { await backend.signIn(email, pass); }
      catch (e: any) {
        if (e.code === 'email_not_confirmed' || /confirm/i.test(e.message)) {
          const r = await backend.resendConfirmation(email);
          if (r.demoCode) setDemoCode(r.demoCode);
          go('verify'); return;
        }
        throw e;
      }
    });
    if (mode === 'verify') run(async () => { await backend.verifyEmail(email, code.join('')); toast('Email confirmed. Welcome!', 'ok'); });
    if (mode === 'reset') run(async () => { await backend.resetPassword(email); toast('If that email has an account, a reset link is on its way.', 'ok'); go('login'); });
  };

  const setDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, '');
    if (d.length > 1) { const n = d.slice(0, 6).split(''); setCode([...n, ...Array(6 - n.length).fill('')]); boxes.current[Math.min(5, n.length)]?.focus(); return; }
    const n = [...code]; n[i] = d; setCode(n);
    if (d && i < 5) boxes.current[i + 1]?.focus();
  };

  const T = {
    login: ['Welcome back', 'Log in to continue your assurance reviews.'],
    signup: ['Create your account', 'We will email you a code to confirm your address.'],
    verify: ['Check your email', `Enter the 6-digit code we sent to ${email || 'your email'}. You can also tap the link in the email.`],
    reset: ['Reset password', 'We will email you a link to choose a new password.'],
  }[mode];

  return (
    <div className="auth">
      <div className="auth-art" aria-hidden><div className="orb o1" /><div className="orb o2" /></div>
      <form className="auth-card fade-up" key={mode} onSubmit={submit}>
        {onBack && <button type="button" className="link back" onClick={onBack}>← Back</button>}
        <div className="brand"><Logo size={36} /><span>{config.appName}</span></div>
        <h1>{T[0]}</h1>
        <p className="mut">{T[1]}</p>

        {mode === 'signup' && <label className="field"><span>Full name</span><input id="name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} required /></label>}
        {mode !== 'verify' && <label className="field"><span>Email</span><input id="email" type="email" inputMode="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>}
        {(mode === 'login' || mode === 'signup') && (
          <label className="field"><span>Password</span><input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={pass} onChange={e => setPass(e.target.value)} required minLength={mode === 'signup' ? 8 : 1} /></label>
        )}
        {mode === 'verify' && (
          <>
            <div className="otp">
              {code.map((c, i) => (
                <input key={i} ref={el => { boxes.current[i] = el; }} value={c} inputMode="numeric" autoComplete={i ? 'off' : 'one-time-code'} aria-label={`Digit ${i + 1}`}
                  onChange={e => setDigit(i, e.target.value)} onKeyDown={e => { if (e.key === 'Backspace' && !c && i) boxes.current[i - 1]?.focus(); }} />
              ))}
            </div>
            {demoCode && (
              <div className="demo-inbox fade-up">
                <b>Demo inbox</b><span>Your confirmation code is <code>{demoCode}</code>. With Supabase connected, this arrives by email.</span>
              </div>
            )}
          </>
        )}

        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn p wide" disabled={busy || (mode === 'verify' && code.join('').length < 6)}>
          {busy ? <span className="spin" /> : { login: 'Log in', signup: 'Create account', verify: 'Confirm email', reset: 'Send reset link' }[mode]}
        </button>

        <div className="auth-foot">
          {mode === 'login' && <><button type="button" className="link" onClick={() => go('signup')}>Create an account</button><button type="button" className="link" onClick={() => go('reset')}>Forgot password?</button></>}
          {mode === 'signup' && <button type="button" className="link" onClick={() => go('login')}>I already have an account</button>}
          {mode === 'verify' && <><button type="button" className="link" onClick={() => run(async () => { const r = await backend.resendConfirmation(email); if (r.demoCode) setDemoCode(r.demoCode); toast('A new code is on its way.', 'ok'); })}>Resend code</button><button type="button" className="link" onClick={() => go('login')}>Use another email</button></>}
          {mode === 'reset' && <button type="button" className="link" onClick={() => go('login')}>Back to log in</button>}
        </div>
      </form>
    </div>
  );
}
