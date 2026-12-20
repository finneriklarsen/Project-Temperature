import { useEffect, useMemo, useRef, useState } from 'react';
import { backend, IS_PREVIEW } from '../backend';
import { Legend, RagGrid } from '../components/RagGrid';
import { svgToPng, Wheel } from '../components/Wheel';
import { Ring } from '../components/ui';
import { AREAS, PHASES, RAG_NAME, areaLabel, progress, selectGroups, status, statusText } from '../lib/bank';
import { exportXlsx } from '../lib/exportXlsx';
import { saveFile, tap } from '../lib/platform';
import { useApp } from '../lib/store';
import type { Questionnaire, Score, SurveyType } from '../lib/types';
import { Setup, type Draft } from './Setup';

type Step = 'setup' | 'questions' | 'results';

export function Assessment({ initial, startStep = 'questions', views, onClose }: {
  initial: Questionnaire; startStep?: Step; views?: string[]; onClose: () => void;
}) {
  const { bank, config, toast } = useApp();
  const [q, setQ] = useState(initial);
  const [step, setStep] = useState<Step>(startStep);
  const [saved, setSaved] = useState<'saved' | 'saving' | 'error'>('saved');
  const [editName, setEditName] = useState(false);
  const timer = useRef<number>();
  const sc = config.scoring;

  const groups = useMemo(() => selectGroups(bank, q), [bank, q.survey_type, q.phases, q.domains]);
  const prog = progress(groups, q.answers);

  // When the last question is answered, build the RAG status straight away.
  const prevPct = useRef(prog.pct);
  useEffect(() => {
    if (prog.pct === 100 && prevPct.current < 100 && step === 'questions') {
      toast('Questionnaire complete. Here is your RAG status.', 'ok');
      setTimeout(() => { setStep('results'); scrollTo({ top: 0, behavior: 'smooth' }); }, 700);
    }
    prevPct.current = prog.pct;
  }, [prog.pct]);

  // Debounced autosave of every change.
  const update = (patch: Partial<Questionnaire>) => {
    setQ(cur => {
      const next = { ...cur, ...patch };
      setSaved('saving'); clearTimeout(timer.current);
      timer.current = window.setTimeout(() => backend.saveQuestionnaire(next).then(() => setSaved('saved')).catch(() => setSaved('error')), 600);
      return next;
    });
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const steps: [Step, string][] = [['setup', 'Setup'], ['questions', 'Questions'], ['results', 'Results']];
  return (
    <div className="assess">
      <header className="a-head">
        <button className="icon-btn" onClick={onClose} aria-label="Back to list">‹</button>
        <div className="a-title">
          {editName
            ? <input autoFocus defaultValue={q.name} onBlur={e => { update({ name: e.target.value.trim() || q.name }); setEditName(false); }} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            : <b onClick={() => setEditName(true)} title="Tap to rename">{q.name}</b>}
          <small className={'save ' + saved}>{saved === 'saving' ? 'Saving…' : saved === 'error' ? 'Not saved – retrying on next change' : 'Saved to Previous questionnaires'}</small>
        </div>
        <Ring pct={prog.pct} size={40} />
      </header>
      <nav className="seg">
        {steps.map(([s, l]) => <button key={s} className={step === s ? 'on' : ''} onClick={() => { setStep(s); tap(); }}>{l}</button>)}
        <i className="seg-ind" style={{ transform: `translateX(${steps.findIndex(s => s[0] === step) * 100}%)` }} />
      </nav>
      <div className="a-body" key={step}>
        {step === 'setup' && <SetupStep q={q} update={update} next={() => setStep('questions')} />}
        {step === 'questions' && <Questions q={q} update={update} groups={groups} onDone={() => setStep('results')} />}
        {step === 'results' && <Results q={q} groups={groups} views={views} />}
      </div>
    </div>
  );

}

function SetupStep({ q, update, next }: { q: Questionnaire; update: (p: Partial<Questionnaire>) => void; next: () => void }) {
    const [type, setType] = useState<SurveyType | 'results'>(q.survey_type);
    return (
      <div className="pad fade-up">
        <Setup draft={q} setDraft={(d: Draft) => update(d)} type={type} setType={t => { setType(t); if (t !== 'results') update({ survey_type: t }); }} lockName />
        <button className="btn p wide" onClick={next}>Continue to questions</button>
      </div>
    );
  }

function Results({ q, groups, views }: { q: Questionnaire; groups: ReturnType<typeof selectGroups>; views?: string[] }) {
    const { bank, config, toast } = useApp();
    const sc = config.scoring;
    const tabs = [['rag', 'RAG status'], ['wheel', 'Confidence wheel'], ['obs', 'Observations']].filter(([v]) => v === 'rag' || !views || views.includes(v));
    const [view, setView] = useState(tabs.length > 1 && views ? tabs[1][0] : 'rag');
    const phases = PHASES.filter(p => groups.some(g => g.ph === p));
    const [ph, setPh] = useState(phases[0]);
    const svg = useRef<SVGSVGElement>(null);
    const [busy, setBusy] = useState(false);
    const inScope = useMemo(() => new Set(groups.map(g => g.k)), [groups]);
    const order: Record<string, number> = { R: 0, A: 1, G: 2 };
    const obs = groups.filter(g => q.remarks[g.k] || ['R', 'A'].includes(status(g, q.answers, sc) || ''))
      .sort((a, b) => (order[status(a, q.answers, sc) || ''] ?? 3) - (order[status(b, q.answers, sc) || ''] ?? 3));

    const doExport = async () => {
      if (IS_PREVIEW) return toast('Excel export works in the installed app and website. Downloads are blocked in this preview.');
      setBusy(true);
      try { await exportXlsx(q, groups, bank, sc); toast('Excel file ready.', 'ok'); } catch (e: any) { toast('Could not export: ' + (e.message || 'error'), 'err'); } finally { setBusy(false); }
    };
    const shareWheel = async () => {
      if (IS_PREVIEW) return toast('Saving images works in the installed app and website. Downloads are blocked in this preview.');
      if (svg.current) await saveFile(`${q.name} - ${ph} wheel.png`, await svgToPng(svg.current), 'image/png');
    };

    return (
      <div className="pad fade-up">
        <div className="tabs">{tabs.map(([v, l]) => <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{l}</button>)}</div>
        <Legend xl={view === 'rag'} />
        {view === 'rag' && <><p className="mut small">Laid out like the workbook's RAG Status tab, with every area, phase and deliverable. Grey text marks deliverables outside this questionnaire's scope.</p><RagGrid bank={bank} answers={q.answers} scoring={sc} inScope={inScope} /></>}
        {view === 'wheel' && (
          <>
            <div className="chips scroll-x">{phases.map(p => <button key={p} className={'tag' + (ph === p ? ' on' : '')} onClick={() => setPh(p)}>{p}</button>)}</div>
            <div className="wheel-box"><Wheel ref={svg} phase={ph} groups={groups} answers={q.answers} scoring={sc} accent={config.accent} /></div>
            <button className="btn wide" onClick={shareWheel}>Save wheel as image</button>
          </>
        )}
        {view === 'obs' && (obs.length ? obs.map((g, i) => {
          const st = status(g, q.answers, sc);
          return (
            <div key={g.k} className="card obs stagger" style={{ animationDelay: `${i * 35}ms` }}>
              <div className="row-b"><div><b>{g.d}</b><small>{g.ph} · {g.sub}</small></div><span className={'pill ' + (st || '')}>{statusText(g, q.answers, sc)}</span></div>
              <p>{q.remarks[g.k] || <span className="mut">No remark entered.</span>}</p>
            </div>
          );
        }) : <p className="empty">No remarks yet, and no Red or Amber deliverables.</p>)}
        {config.features.interventionCatalogue && <div className="card mut">Intervention catalogue: coming soon.</div>}
        {config.features.excelExport && <button className="btn p wide" onClick={doExport} disabled={busy}>{busy ? <span className="spin" /> : 'Export to Excel'}</button>}
      </div>
    );
  }


function Questions({ q, update, groups, onDone }: { q: Questionnaire; update: (p: Partial<Questionnaire>) => void; groups: ReturnType<typeof selectGroups>; onDone: () => void }) {
  const { bank, config } = useApp();
  const phases = PHASES.filter(p => groups.some(g => g.ph === p));
  const [ph, setPh] = useState(phases[0]);
  const top = useRef<HTMLDivElement>(null);
  if (!groups.length) return <p className="empty">Nothing selected yet. Open Setup to choose phases and domains.</p>;
  const pg = groups.filter(g => g.ph === ph);
  const score = (id: number, v: Score) => {
    tap();
    const a = { ...q.answers };
    if (a[id] === v) delete a[id]; else a[id] = v;
    update({ answers: a });
  };
  const idx = phases.indexOf(ph);
  const next = () => { if (idx < phases.length - 1) { setPh(phases[idx + 1]); top.current?.scrollIntoView({ behavior: 'smooth' }); } else onDone(); };
  return (
    <div className="pad" ref={top}>
      <div className="chips scroll-x phase-tabs">
        {phases.map(p => { const pr = progress(groups.filter(g => g.ph === p), q.answers); return (
          <button key={p} className={'tag' + (ph === p ? ' on' : '') + (pr.pct === 100 ? ' done' : '')} onClick={() => setPh(p)}>{p}<em>{pr.done}/{pr.total}</em></button>
        ); })}
      </div>
      <p className="mut small">Score each question: <b className="t-r">1 Red</b> · <b className="t-a">3 Amber</b> · <b className="t-g">5 Green</b>. Tap again to clear.</p>
      <div key={ph} className="fade-up">
        {AREAS.map(a => {
          const ag = pg.filter(g => g.ar === a);
          if (!ag.length) return null;
          return (
            <section key={a}>
              <h4 className="area-h">{areaLabel(a)}</h4>
              {ag.map((g, i) => {
                const st = status(g, q.answers, config.scoring);
                return (
                  <article key={g.k} className="card deliv stagger" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                    <div className="row-b"><div><b>{g.d}</b><small>{g.sub}</small></div><span className={'pill ' + (st || '')}>{st ? RAG_NAME[st] : 'Not scored'}</span></div>
                    {g.qs.map((id, j) => (
                      <div key={id} className="qrow">
                        <p><span className="qn">{j + 1}</span>{bank.byId.get(id)?.q}</p>
                        <div className="scores" role="group" aria-label={`Score question ${j + 1}`}>
                          {([1, 3, 5] as Score[]).map(v => (
                            <button key={v} className={`s s${v}` + (q.answers[id] === v ? ' on' : '')} aria-pressed={q.answers[id] === v} onClick={() => score(id, v)}>{v}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                    <textarea placeholder="Observations / remarks" defaultValue={q.remarks[g.k] || ''} onChange={e => update({ remarks: { ...q.remarks, [g.k]: e.target.value } })} />
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
      <button className="btn p wide" onClick={next}>{idx < phases.length - 1 ? `Next: ${phases[idx + 1]}` : 'View results'}</button>
    </div>
  );
}
