import { useEffect, useMemo, useState } from 'react';
import { Wheel } from '../components/Wheel';
import { AreaGauges } from '../components/AreaGauges';
import { Logo } from '../components/ui';
import { buildBank } from '../lib/bank';
import { useApp, useSecretTaps } from '../lib/store';
import type { Score } from '../lib/types';

// Illustrative overall scores for the landing page gauges.
const SAMPLE = [
  { ar: 'Business Solutions', name: 'Business Solutions', score: 3.9, answered: 0, total: 0 },
  { ar: 'Technology', name: 'Technology', score: 3.1, answered: 0, total: 0 },
  { ar: 'Implementation', name: 'Implementation', score: 2.2, answered: 0, total: 0 },
  { ar: 'Project Management', name: 'Project Management', score: 4.5, answered: 0, total: 0 },
];

const STEPS = [
  ['Select', 'Choose an end to end review, a phase or a focus area, then the phases and teams in scope.'],
  ['Score', 'Answer three questions per deliverable with Red, Amber or Green, and note what you observed.'],
  ['Report', 'Get the RAG status grid, a confidence wheel per phase and prioritized observations instantly.'],
];
const FEATURES = [
  ['303 expert questions', 'A complete bank across seven phases and twelve workstreams, from scoping to support.'],
  ['Confidence wheels', 'One wheel per phase shows every deliverable at a glance, ready to drop into a board pack.'],
  ['Full RAG grid', 'Every area, phase and deliverable on one page, so gaps are as visible as the scores.'],
  ['Every review on record', 'Name each questionnaire and reopen it any time from Previous questionnaires.'],
  ['Excel export', 'Questionnaire, RAG status and observations in one workbook, formatted and colored.'],
  ['iPhone, Android and web', 'Start on a laptop in the workshop, finish on your phone. Your account syncs everywhere.'],
];

/** The user surveys; the last flag is false for one that is not available yet. */
const SURVEYS: [string, string, boolean][] = [
  ['Stakeholder Survey', 'Find out who your key stakeholders are, how much influence they have and how engaged they feel.', true],
  ['Change Impact Survey', 'See how the change affects people, process, technology and policy, and how ready each group is.', true],
  ['Business Readiness Survey', 'Check that the business is ready for go-live.', false],
];

export function Landing({ goApp }: { goApp: (m: 'login' | 'signup') => void }) {
  const { config, questions, profile, setAdminGate } = useApp();
  const secret = useSecretTaps(() => profile && setAdminGate(true));
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const f = () => setScrolled(scrollY > 12); addEventListener('scroll', f, { passive: true });
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && e.target.classList.add('seen')), { threshold: 0.15 });
    document.querySelectorAll('.reveal').forEach(el => io.observe(el));
    return () => { removeEventListener('scroll', f); io.disconnect(); };
  }, []);

  // Sample answers for the hero wheel (illustrative only).
  const { groups, answers } = useMemo(() => {
    const b = buildBank(questions), a: Record<string, Score> = {};
    b.groups.filter(g => g.ph === 'Build').forEach((g, i) => g.qs.forEach((id, j) => { a[id] = ([5, 5, 3, 5, 1, 3, 5][(i * 3 + j) % 7]) as Score; }));
    return { groups: b.groups, answers: a };
  }, [questions]);

  return (
    <div className="site">
      <nav className={'site-nav' + (scrolled ? ' solid' : '')}>
        <a className="brand" href="#top"><Logo size={22} tile={false} /><span>{config.appName}</span></a>
        <div className="nav-links"><a href="#how">How it works</a><a href="#surveys">Surveys</a><a href="#features">Features</a><a href="#teams">For teams</a></div>
        <div className="nav-cta">
          {profile ? <button className="btn p" onClick={() => goApp('login')}>Open app</button>
            : <><button className="btn ghost" onClick={() => goApp('login')}>Log in</button><button className="btn p" onClick={() => goApp('signup')}>{config.landing.cta}</button></>}
        </div>
      </nav>

      <header className="hero" id="top">
        <div className="hero-copy">
          <h1 className="fade-up">{config.landing.title}</h1>
          <p className="lead fade-up d1">{config.landing.subtitle}</p>
          <div className="row fade-up d2">
            <button className="btn p lg" onClick={() => goApp(profile ? 'login' : 'signup')}>{profile ? 'Open app' : config.landing.cta}</button>
            <a className="btn ghost lg" href="#how">See how it works</a>
          </div>
          <a className="hero-surveys fade-up d3" href="#surveys">
            <b>Plus three user surveys with anonymous group results</b>
            <span>{SURVEYS.map(([t, , live]) => <em key={t}>{t}{!live && <small> · coming soon</small>}</em>)}</span>
          </a>
          <p className="mut small fade-up d3">Works on iPhone, Android and in your browser.</p>
        </div>
        <div className="hero-art hero-gauges fade-in">
          <AreaGauges areas={SAMPLE} scoring={config.scoring} compact />
          <p className="caption">Overall status per area · sample data</p>
        </div>
      </header>

      <section className="band" id="how">
        <div className="wrap">
          <h2 className="reveal">Three steps from workshop to board pack</h2>
          <div className="steps3">
            {STEPS.map(([t, d], i) => (
              <div key={t} className="step reveal" style={{ transitionDelay: `${i * 90}ms` }}>
                <span className="num">{i + 1}</span><h3>{t}</h3><p>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="wrap wheel-sec" id="wheel">
        <div className="wheel-copy reveal">
          <h2>A confidence wheel for every phase</h2>
          <p className="lead">Every deliverable in the phase on one wheel, grouped by area, so the weak spots stand out before the steering committee asks.</p>
        </div>
        <div className="hero-art reveal">
          <div className="hero-wheel"><Wheel phase="Build" groups={groups} answers={answers} scoring={config.scoring} accent={config.accent} /></div>
          <p className="caption">Confidence wheel, Build phase · sample data</p>
        </div>
      </section>

      <section className="wrap" id="surveys">
        <h2 className="reveal">Three surveys for the people behind the project</h2>
        <p className="lead reveal">The questionnaire measures the project. The user surveys show how people experience it.</p>
        <div className="feat">
          {SURVEYS.map(([t, d, live], i) => (
            <div key={t} className="fcard reveal" style={{ transitionDelay: `${i * 80}ms` }}><h3>{t}</h3><p>{d}</p>{!live && <em className="soon-tag">Coming soon</em>}</div>
          ))}
        </div>
        <p className="mut reveal anon">Group results are anonymous. They show no names, and appear only when at least five people in a group have answered.</p>
      </section>

      <section className="wrap" id="features">
        <h2 className="reveal">Everything an assurance review needs</h2>
        <div className="feat">
          {FEATURES.map(([t, d], i) => (
            <div key={t} className="fcard reveal" style={{ transitionDelay: `${(i % 3) * 80}ms` }}><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>
      </section>

      <section className="cta-band" id="teams">
        <div className="wrap row-b">
          <div className="reveal"><h2>Bring consistent assurance to every project</h2><p>Accounts for your whole team, with a secure email sign-in and every questionnaire kept on record.</p></div>
          <button className="btn dark lg reveal" onClick={() => goApp(profile ? 'login' : 'signup')}>{profile ? 'Open app' : config.landing.cta}</button>
        </div>
      </section>

      <footer className="site-foot">
        <div className="wrap row-b">
          <span className="brand" onClick={secret}><Logo size={18} tile={false} /><span>{config.appName}</span></span>
          <span className="mut small">© {new Date().getFullYear()} {config.appName}. All rights reserved.</span>
        </div>
      </footer>
    </div>
  );
}
