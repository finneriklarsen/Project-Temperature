import { backend } from '../backend';
import { useApp, useSecretTaps } from '../lib/store';
import { platform } from '../lib/platform';

export function Profile({ theme, setTheme }: { theme: string; setTheme: (t: string) => void }) {
  const { profile, config, setAdminGate } = useApp();
  const secret = useSecretTaps(() => setAdminGate(true), 7);
  return (
    <div className="pad page">
      <h1 className="page-h">Profile</h1>
      <div className="card prof fade-up">
        <div className="avatar">{(profile?.full_name || profile?.email || '?').slice(0, 1).toUpperCase()}</div>
        <div><b>{profile?.full_name || 'Your account'}</b><small>{profile?.email}</small></div>
      </div>
      <h4>Appearance</h4>
      <div className="seg small">
        {[['', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => <button key={v} className={theme === v ? 'on' : ''} onClick={() => setTheme(v)}>{l}</button>)}
      </div>
      <h4>Data</h4>
      <p className="mut small">{backend.mode === 'demo' ? 'Demo mode: your account and questionnaires are stored on this device only.' : 'Your questionnaires are stored securely in the cloud and sync across your devices.'}</p>
      <button className="btn wide" onClick={() => backend.signOut()}>Log out</button>
      <p className="version" onClick={secret}>{config.appName} · version 1.0.0 · {platform}</p>
    </div>
  );
}
