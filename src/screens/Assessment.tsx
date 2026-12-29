import { useEffect, useMemo, useRef, useState } from 'react';
import { backend, IS_PREVIEW } from '../backend';
import { Legend, RagGrid } from '../components/RagGrid';
import { svgToPng, Wheel, WheelKey } from '../components/Wheel';
import { Ring, Sheet, fmtDate } from '../components/ui';
import { Detail } from '../components/Detail';
import type { Deliverable } from '../lib/types';
import { AREAS, PHASES, RAG_NAME, areaLabel, progress, resultGroups, selectGroups, status, statusText } from '../lib/bank';
import { exportXlsx } from '../lib/exportXlsx';
import { saveFile, tap } from '../lib/platform';
import { useApp } from '../lib/store';
import type { AiRecs, Questionnaire, Score, SurveyType } from '../lib/types';
import { aiAvailable, currentRecs, flaggedItems, getAiRecs } from '../lib/aiRecs';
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
      toast(q.deck && config.features.pptExport ? 'Questionnaire complete. Building your PowerPoint presentation…' : 'Questionnaire complete. Here is your RAG status.', 'ok');
      setTimeout(() => { setStep('results'); scrollTo({ top: 0, behavior: 'smooth' }); }, 700);
      if (q.deck && config.features.pptExport) setTimeout(() => makeDeck(q), 900);
    }
    prevPct.current = prog.pct;
  }, [prog.pct]);

  // PowerPoint presentation: built on the device, then downloaded (web) or shared (app).
  const [deckBusy, setDeckBusy] = useState(false);
  const makeDeck = async (cur: Questionnaire) => {
    if (IS_PREVIEW) return toast('PowerPoint export works in the installed app and website. Downloads are blocked in this preview.');
    setDeckBusy(true);
    try {
      const groupsNow = resultGroups(bank, cur);
      let recs: AiRecs | null = null;
      if (config.features.aiRecommendations && aiAvailable()) {
        try {
          if (!currentRecs(cur, groupsNow, bank, sc) && flaggedItems(cur, groupsNow, bank, sc).length) toast('Writing AI recommendations for the Red and Amber items…');
          recs = await getAiRecs(cur, groupsNow, bank, sc, saved => setQ(x => ({ ...x, ai_recs: saved.ai_recs })));
        } catch (e: any) { toast('AI recommendations unavailable (' + (e.message || 'error') + '). Using standard recommendations.', 'err'); }
      }
      const { exportPptx } = await import('../lib/exportPptx');
      await exportPptx(cur, groupsNow, bank, sc, recs);
      toast(recs ? 'PowerPoint presentation ready, with AI-written recommendations.' : 'PowerPoint presentation ready.', 'ok');
    } catch (e: any) { toast('Could not create the presentation: ' + (e.message || 'error'), 'err'); } finally { setDeckBusy(false); }
  };

  // Debounced autosave of every change.
  const ro = !!q.locked;
  const [askLock, setAskLock] = useState(false);
  const [focus, setFocus] = useState<Deliverable | null>(null);
  const update = (patch: Partial<Questionnaire>) => {
    if (ro) return;
    setQ(cur => {
      const next = { ...cur, ...patch };
      setSaved('saving'); clearTimeout(timer.current);
      timer.current = window.setTimeout(() => backend.saveQuestionnaire(next).then(() => setSaved('saved')).catch(e => { setSaved('error'); toast(e.message, 'err'); }), 600);
      return next;
    });
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  // Renames are saved straight away so a duplicate name is refused before it sticks.
  const rename = async (name: string) => {
    setEditName(false);
    name = name.trim();
    if (!name || name === q.name) return;
    clearTimeout(timer.current);
    try { const r = await backend.saveQuestionnaire({ ...q, name }); setQ(r); setSaved('saved'); toast('Renamed.', 'ok'); }
    catch (e: any) { toast(e.message, 'err'); }
  };
  const lock = async () => {
    clearTimeout(timer.current);
    try { const r = await backend.saveQuestionnaire({ ...q, locked: true, locked_at: new Date().toISOString() }); setQ(r); setAskLock(false); toast('Locked. This questionnaire can no longer be changed.', 'ok'); }
    catch (e: any) { toast(e.message, 'err'); }
  };

  const steps: [Step, string][] = [['setup', 'Setup'], ['questions', 'Questions'], ['results', 'Results']];
  return (
    <div className="assess">
      <header className="a-head">
        <button className="icon-btn" onClick={onClose} aria-label="Back to list">‹</button>
        <div className="a-title">
          {editName
            ? <input autoFocus defaultValue={q.name} aria-label="Questionnaire name" onBlur={e => rename(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditName(false); }} />
            : <b onClick={() => !ro && setEditName(true)} title={ro ? q.name : 'Tap to rename'}>{ro && <LockIcon />}{q.name}</b>}
          <small className={'save ' + (ro ? 'locked' : saved)}>{ro ? `Locked${q.locked_at ? ' ' + fmtDate(q.locked_at) : ''} · read-only` : saved === 'saving' ? 'Saving…' : saved === 'error' ? 'Not saved – check the message and try again' : 'Saved to Previous questionnaires'}</small>
        </div>
        {!ro && <button className="btn sm" onClick={() => setAskLock(true)}><LockIcon />Lock</button>}
        <Ring pct={prog.pct} size={40} />
      </header>
      {ro && <p className="lockbar"><LockIcon />This questionnaire is locked. You can view and export it, or duplicate it from Previous questionnaires to make changes.</p>}
      <Sheet open={askLock} onClose={() => setAskLock(false)} title={`Lock "${q.name}"?`}>
        <p className="mut">Once locked, answers, remarks, setup and the name can no longer be changed. You can still view results, export to Excel and duplicate it. Only an admin can unlock it.</p>
        <button className="btn p wide" onClick={lock}><LockIcon />Lock questionnaire</button>
        <button className="btn wide" onClick={() => setAskLock(false)}>Cancel</button>
      </Sheet>
      <nav className="seg">
        {steps.map(([s, l]) => <button key={s} className={step === s ? 'on' : ''} onClick={() => { setStep(s); tap(); }}>{l}</button>)}
        <i className="seg-ind" style={{ transform: `translateX(${steps.findIndex(s => s[0] === step) * 100}%)` }} />
      </nav>
      <div className="a-body" key={step}>
        {step === 'setup' && <SetupStep q={q} update={update} ro={ro} next={() => setStep('questions')} />}
        {step === 'questions' && <Questions q={q} update={update} ro={ro} groups={groups} focus={focus} onDone={() => setStep('results')} />}
        {step === 'results' && <Results q={q} groups={resultGroups(bank, q)} views={views} onDeck={() => makeDeck(q)} deckBusy={deckBusy} onEdit={ro ? undefined : g => { setFocus(g); setStep('questions'); }} />}
      </div>
    </div>
  );

}

export const LockIcon = () => (
  <svg className="lock-ic" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

function SetupStep({ q, update, next, ro }: { q: Questionnaire; update: (p: Partial<Questionnaire>) => void; next: () => void; ro: boolean }) {
    const [type, setType] = useState<SurveyType | 'results'>(q.survey_type);
    return (
      <div className={'pad fade-up' + (ro ? ' ro' : '')}>
        <Setup draft={q} setDraft={(d: Draft) => update(d)} type={type} setType={t => { setType(t); if (t !== 'results') update({ survey_type: t }); }} lockName />
        <button className="btn p wide" onClick={next}>Continue to questions</button>
      </div>
    );
  }

function Results({ q, groups, views, onEdit, onDeck, deckBusy }: { q: Questionnaire; groups: ReturnType<typeof selectGroups>; views?: string[]; onEdit?: (g: Deliverable) => void; onDeck: () => void; deckBusy: boolean }) {
    const [pick, setPick] = useState<{ g: Deliverable; label?: string } | null>(null);
    const [phone, setPhone] = useState(() => matchMedia('(max-width: 699px)').matches);
    useEffect(() => { const m = matchMedia('(max-width: 699px)'), f = () => setPhone(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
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
        {view !== 'rag' && <Legend />}
        {view === 'rag' && <><p className="mut small rag-note">Every area, phase and deliverable, arranged as in the workbook's RAG Status tab. Dashed tiles are outside this questionnaire's scope. Everything you have answered counts in the results.</p><RagGrid bank={bank} answers={q.answers} scoring={sc} inScope={inScope} onPick={(g, label) => setPick({ g, label })} /></>}
        {view === 'wheel' && (
          <>
            <div className="chips scroll-x">{phases.map(p => <button key={p} className={'tag' + (ph === p ? ' on' : '')} onClick={() => setPh(p)}>{p}</button>)}</div>
            <div className="wheel-box"><Wheel ref={svg} phase={ph} groups={groups} answers={q.answers} scoring={sc} accent={config.accent} onPick={g => setPick({ g })} numbered={phone} /></div>
            {phone && <WheelKey phase={ph} groups={groups} answers={q.answers} scoring={sc} onPick={g => setPick({ g })} />}
            <button className="btn wide" onClick={shareWheel}>Save wheel as image</button>
          </>
        )}
        {view === 'obs' && (obs.length ? obs.map((g, i) => {
          const st = status(g, q.answers, sc);
          return (
            <div key={g.k} className="card obs stagger" role="button" tabIndex={0} onClick={() => setPick({ g })} onKeyDown={e => e.key === 'Enter' && setPick({ g })} style={{ animationDelay: `${i * 35}ms` }}>
              <div className="row-b"><div><b>{g.d}</b><small>{g.ph} · {g.sub}</small></div><span className={'pill ' + (st || '')}>{statusText(g, q.answers, sc)}</span></div>
              <p>{q.remarks[g.k] || <span className="mut">No remark entered.</span>}</p>
            </div>
          );
        }) : <p className="empty">No remarks yet, and no Red or Amber deliverables.</p>)}
        <p className="mut small tap-hint">Tap any deliverable to see the answers behind its color.</p>
        <Detail g={pick?.g || null} label={pick?.label} answers={q.answers} remarks={q.remarks} bank={bank} scoring={sc}
          rec={pick?.g && config.features.aiRecommendations ? currentRecs(q, groups, bank, sc)?.items.find(r => r.key === pick.g.k) : undefined} onClose={() => setPick(null)}
          onEdit={onEdit && (g => { setPick(null); onEdit(g); })} />
        {config.features.interventionCatalogue && <div className="card mut">Intervention catalog: coming soon.</div>}
        <div className="btn-row">
          {config.features.pptExport && <button className="btn p wide" onClick={onDeck} disabled={deckBusy}>{deckBusy ? <span className="spin" /> : 'Create PowerPoint presentation'}</button>}
          {config.features.excelExport && <button className={'btn wide' + (config.features.pptExport ? '' : ' p')} onClick={doExport} disabled={busy}>{busy ? <span className="spin" /> : 'Export to Excel'}</button>}
        </div>
      </div>
    );
  }


function Questions({ q, update, groups, onDone, ro, focus }: { q: Questionnaire; update: (p: Partial<Questionnaire>) => void; groups: ReturnType<typeof selectGroups>; onDone: () => void; ro: boolean; focus?: Deliverable | null }) {
  const { bank, config } = useApp();
  const phases = PHASES.filter(p => groups.some(g => g.ph === p));
  const [ph, setPh] = useState(focus && phases.includes(focus.ph) ? focus.ph : phases[0]);
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => { const el = document.getElementById('d-' + focus.i); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.classList.add('flash'); }, 350);
    return () => clearTimeout(t);
  }, [focus]);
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
                  <article key={g.k} id={'d-' + g.i} className="card deliv stagger" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                    <div className="row-b"><div><b>{g.d}</b><small>{g.sub}</small></div><span className={'pill ' + (st || '')}>{st ? RAG_NAME[st] : 'Not scored'}</span></div>
                    {g.qs.map((id, j) => (
                      <div key={id} className="qrow">
                        <p><span className="qn">{j + 1}</span>{bank.byId.get(id)?.q}</p>
                        <div className="scores" role="group" aria-label={`Score question ${j + 1}`}>
                          {([1, 3, 5] as Score[]).map(v => (
                            <button key={v} className={`s s${v}` + (q.answers[id] === v ? ' on' : '')} aria-pressed={q.answers[id] === v} disabled={ro} onClick={() => score(id, v)}>{v}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                    <textarea placeholder={ro ? 'No remarks' : 'Observations / remarks'} readOnly={ro} defaultValue={q.remarks[g.k] || ''} onChange={e => update({ remarks: { ...q.remarks, [g.k]: e.target.value } })} />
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
