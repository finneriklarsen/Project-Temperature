import { useEffect, useRef, useState } from 'react';
import { Logo, Toasts } from './components/ui';
import { isNative, tap } from './lib/platform';
import { useApp, useSecretTaps } from './lib/store';
import type { Questionnaire } from './lib/types';
import { AdminGate, AdminPanel } from './screens/Admin';
import { Assessment } from './screens/Assessment';
import { Auth } from './screens/Auth';
import { Home } from './screens/Home';
import { Intro } from './screens/Intro';
import { Landing } from './screens/Landing';
import { Previous } from './screens/Previous';
import { Employees } from './screens/Employees';
import { StakeholderSurvey } from './screens/StakeholderSurvey';
import { ChangeImpactSurvey } from './screens/ChangeImpactSurvey';
import { BusinessReadinessSurvey } from './screens/BusinessReadinessSurvey';
import type { ChangeImpactSurvey as CSurvey } from './lib/changeImpact';
import type { ReadinessSurvey } from './lib/readiness';
import type { StakeholderSurvey as SSurvey } from './lib/stakeholder';
import { Profile } from './screens/Profile';

/** A user survey to open, and which kind it is. */
export type OpenSurvey = { kind: 'stakeholder'; s: SSurvey } | { kind: 'change_impact'; s: CSurvey } | { kind: 'readiness'; s: ReadinessSurvey };

const wantsApp = () => isNative || /[?&]app\b/.test(location.search) || location.hash.startsWith('#app');

export function App() {
  const { ready, profile, config, live, toast, setAdminGate } = useApp();
  const [mode, setMode] = useState<'site' | 'app'>(wantsApp() ? 'app' : 'site');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('mpt.theme') || ''; } catch { return ''; } });

  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('mpt.theme', theme); } catch { /* ignore */ }
  }, [theme]);
  useEffect(() => { document.title = config.appName; }, [config.appName]);
  const lastLive = useRef(0);
  useEffect(() => { if (live && Date.now() - lastLive.current > 4000) { lastLive.current = Date.now(); toast('Updated live by an admin', 'info'); } }, [live]);
  useEffect(() => {
    const f = () => setMode(wantsApp() ? 'app' : 'site');
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f);
  }, []);
  // Hidden admin shortcut on the website and desktop: Ctrl/Cmd + Shift + A.
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); if (profile) setAdminGate(true); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [profile]);

  if (!ready) return <div className="boot"><Logo size={48} /></div>;

  const banner = config.announcement.on && config.announcement.text
    ? <Banner tone={config.announcement.tone} text={config.announcement.text} /> : null;

  let body;
  if (mode === 'site') body = <Landing goApp={m => { setAuthMode(m); location.hash = 'app'; setMode('app'); scrollTo(0, 0); }} />;
  else if (!profile) body = <Auth key={authMode} initial={authMode} onBack={isNative ? undefined : () => { history.replaceState(null, '', location.pathname + location.search.replace(/[?&]app\b/, '')); setMode('site'); }} />;
  else if (config.maintenance.on && !profile.is_admin) body = <div className="maint"><Logo size={56} /><h2>{config.appName}</h2><p>{config.maintenance.text}</p></div>;
  else body = <Shell theme={theme} setTheme={setTheme} onSite={isNative ? undefined : () => { location.hash = ''; setMode('site'); }} />;

  return <>{banner}{body}<AdminGate /><AdminPanel /><Toasts /></>;
}

/** Announcement banner. Publishes its height as --bh so the fixed website nav can sit below it instead of under it. */
function Banner({ tone, text }: { tone: string; text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current, root = document.documentElement; if (!el) return;
    const set = () => root.style.setProperty('--bh', el.offsetHeight + 'px');
    set(); const ro = new ResizeObserver(set); ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty('--bh'); };
  }, []);
  return <div ref={ref} className={'banner ' + tone}>{text}</div>;
}

type Tab = 'intro' | 'new' | 'previous' | 'employees' | 'profile';
const ICONS: Record<Tab, JSX.Element> = {
  intro: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>,
  new: <path d="M12 5v14M5 12h14" />,
  previous: <><path d="M4 6h16M4 12h16M4 18h10" /></>,
  employees: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.9-3.6 3.4-5.6 6.5-5.6s5.6 2 6.5 5.6" /><circle cx="17" cy="9" r="2.8" /><path d="M16.5 14.5c2.6.1 4.3 1.9 5 4.8" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
};

function Shell({ theme, setTheme, onSite }: { theme: string; setTheme: (t: string) => void; onSite?: () => void }) {
  const { config, setAdminGate, profile } = useApp();
  const [tab, setTab] = useState<Tab>('new');
  const [open, setOpen] = useState<{ q: Questionnaire; step?: 'setup' | 'questions' | 'results'; views?: string[] } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [survey, setSurvey] = useState<OpenSurvey | null>(null);
  const closeSurvey = () => { setSurvey(null); setTab('previous'); setRefresh(r => r + 1); };
  const secret = useSecretTaps(() => setAdminGate(true));
  const tabs: [Tab, string][] = [['intro', 'Introduction'], ['new', 'New'], ['previous', 'Previous questionnaires'], ...(profile?.is_admin ? [['employees', 'Employees'] as [Tab, string]] : []), ['profile', 'Profile']];

  return (
    <div className={"shell" + (open || survey ? " in-assess" : "") + (!open && !survey && tab === 'intro' ? " in-intro" : "") + (!open && !survey && tab === 'employees' ? " in-employees" : "")}>
      <aside className="side">
        <div className="brand" onClick={secret}><Logo /><span>{config.appName}</span></div>
        <nav className={'tabbar n' + tabs.length}>
          {tabs.map(([t, l]) => (
            <button key={t} className={tab === t && !open && !survey ? 'on' : ''} onClick={() => { setOpen(null); setSurvey(null); setTab(t); tap(); }}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[t]}</svg>
              <span>{t === 'previous' ? <><span className="lg-only">Previous questionnaires</span><span className="sm-only">Previous</span></> : l}</span>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          {profile?.is_admin && <button className="link" onClick={() => setAdminGate(true)}>Admin</button>}
          {onSite && <button className="link" onClick={onSite}>Website</button>}
        </div>
      </aside>
      <header className="m-head"><span className="brand" onClick={secret}><Logo size={24} /><span>{config.appName}</span></span></header>
      <main className="main">
        {survey
          ? survey.kind === 'stakeholder'
            ? <StakeholderSurvey key={survey.s.id} initial={survey.s} onClose={closeSurvey} />
            : survey.kind === 'change_impact'
              ? <ChangeImpactSurvey key={survey.s.id} initial={survey.s} onClose={closeSurvey} />
              : <BusinessReadinessSurvey key={survey.s.id} initial={survey.s} onClose={closeSurvey} />
          : open
          ? <Assessment key={open.q.id} initial={open.q} startStep={open.step} views={open.views} onClose={() => { setOpen(null); setTab('previous'); setRefresh(r => r + 1); }} />
          : <div key={tab} className="tab-page">
              {tab === 'intro' && <Intro />}
              {tab === 'new' && <Home open={(q, step, views) => setOpen({ q, step, views })} openSurvey={setSurvey} />}
              {tab === 'previous' && <Previous refreshKey={refresh} open={(q, step) => setOpen({ q, step })} openSurvey={setSurvey} />}
              {tab === 'employees' && profile?.is_admin && <Employees />}
              {tab === 'profile' && <Profile theme={theme} setTheme={setTheme} />}
            </div>}
      </main>
    </div>
  );
}
