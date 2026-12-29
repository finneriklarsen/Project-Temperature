import { useEffect, useMemo, useState } from 'react';
import { backend } from '../backend';
import { RagBar, Ring, Sheet, fmtDate } from '../components/ui';
import { progress, ragCounts, resultGroups, selectGroups } from '../lib/bank';
import { useApp } from '../lib/store';
import { normName, uid, uniqueName } from '../backend/types';
import { LockIcon } from './Assessment';
import type { Questionnaire } from '../lib/types';
import { impactScored } from '../lib/changeImpact';
import { bankOf, mustOpen } from '../lib/readiness';
import { SURVEY_LABEL, scored, type SurveyKind } from '../lib/stakeholder';
import type { OpenSurvey } from '../App';

const TYPE_LABEL = { e2e: 'End to end', phase: 'Phase or stage', focus: 'Focus area' };

export function Previous({ open, refreshKey, openSurvey }: { open: (q: Questionnaire, step?: 'setup' | 'questions' | 'results') => void; refreshKey: number; openSurvey: (s: OpenSurvey) => void }) {
  const { bank, config, toast, surveyQuestions } = useApp();
  const [list, setList] = useState<Questionnaire[] | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'recent' | 'name'>('recent');
  const [menu, setMenu] = useState<Questionnaire | null>(null);
  const [renaming, setRenaming] = useState('');
  const [confirm, setConfirm] = useState<'lock' | 'delete' | null>(null);

  const load = () => backend.listQuestionnaires().then(setList).catch(e => { toast(e.message, 'err'); setList([]); });
  const [surveys, setSurveys] = useState<OpenSurvey[]>([]);
  const [delSurvey, setDelSurvey] = useState<OpenSurvey | null>(null);
  const loadSurveys = async () => {
    const [a, b, c] = await Promise.all([backend.listStakeholderSurveys().catch(() => []), backend.listChangeImpactSurveys().catch(() => []), backend.listReadinessSurveys().catch(() => [])]);
    setSurveys([...a.map(s => ({ kind: 'stakeholder' as const, s })), ...b.map(s => ({ kind: 'change_impact' as const, s })), ...c.map(s => ({ kind: 'readiness' as const, s }))]);
  };
  const removeSurvey = (x: OpenSurvey) => (x.kind === 'stakeholder' ? backend.deleteStakeholderSurvey(x.s.id) : x.kind === 'change_impact' ? backend.deleteChangeImpactSurvey(x.s.id) : backend.deleteReadinessSurvey(x.s.id));
  useEffect(() => { load(); loadSurveys(); }, [refreshKey]);
  const shownSurveys = surveys.filter(x => x.s.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (sort === 'name' ? a.s.name.localeCompare(b.s.name) : b.s.updated_at.localeCompare(a.s.updated_at)));

  const shown = useMemo(() => (list || [])
    .filter(q => q.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.updated_at.localeCompare(a.updated_at))), [list, search, sort]);

  const act = async (f: () => Promise<unknown>, msg: string) => { try { await f(); toast(msg, 'ok'); setMenu(null); load(); } catch (e: any) { toast(e.message, 'err'); } };

  return (
    <div className="pad page">
      <h1 className="page-h">Previous questionnaires</h1>
      <div className="search">
        <input type="search" placeholder="Search by name" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search questionnaires" />
        <select value={sort} onChange={e => setSort(e.target.value as any)} aria-label="Sort"><option value="recent">Recent</option><option value="name">A–Z</option></select>
      </div>
      {list === null && <div className="skel-list">{[0, 1, 2].map(i => <div key={i} className="card skel" />)}</div>}
      {list && !shown.length && <p className="empty">{list.length ? 'No questionnaires match that name.' : 'Questionnaires you create are saved here automatically. Start one from the New tab.'}</p>}
      <div className="list">
        {shown.map((q, i) => {
          const gs = selectGroups(bank, q), p = progress(gs, q.answers);
          return (
            <div key={q.id} className="card qcard stagger" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
              <button className="qmain" onClick={() => open(q, p.done ? 'results' : 'questions')}>
                <Ring pct={p.pct} />
                <div><b>{q.locked && <LockIcon />}{q.name}</b><small>{q.locked ? 'Locked · ' : ''}{TYPE_LABEL[q.survey_type]} · {p.done}/{p.total} answered · {fmtDate(q.updated_at)}</small><RagBar c={ragCounts(resultGroups(bank, q), q.answers, config.scoring)} /></div>
              </button>
              <button className="icon-btn" aria-label={`More for ${q.name}`} onClick={() => { setMenu(q); setRenaming(q.name); setConfirm(null); }}>⋯</button>
            </div>
          );
        })}
      </div>
      {([['stakeholder', 'Stakeholder surveys', 'stakeholders'], ['change_impact', 'Change impact surveys', 'people'], ['readiness', 'Business readiness surveys', 'people']] as [SurveyKind, string, string][]).map(([kind, title, who]) => {
        const own = shownSurveys.filter(x => x.kind === kind);
        return own.length > 0 && <section key={kind}>
          <h4 className="sh-prev-h">{title}</h4>
          <div className="list">
            {own.map(x => {
              const [n, d] = x.kind === 'stakeholder' ? [x.s.stakeholders.length, x.s.stakeholders.filter(scored).length] 
                : x.kind === 'change_impact' ? [x.s.respondents.length, x.s.respondents.filter(impactScored).length]
                : [x.s.respondents.length, x.s.respondents.filter(p => p.level && !mustOpen(p, bankOf(surveyQuestions)).length).length];
              return (
                <div key={x.s.id} className="card qcard">
                  <button className="qmain" onClick={() => openSurvey(x)}>
                    <Ring pct={n ? Math.round((d / n) * 100) : 0} />
                    <div><b>{x.s.name}</b><small>{SURVEY_LABEL[kind]} · {d}/{n} {who} scored · {fmtDate(x.s.updated_at)}</small></div>
                  </button>
                  <button className="icon-btn" aria-label={`Delete ${x.s.name}`} title="Delete" onClick={() => setDelSurvey(x)}>⋯</button>
                </div>
              );
            })}
          </div>
        </section>;
      })}
      <Sheet open={!!delSurvey} onClose={() => setDelSurvey(null)} title={delSurvey?.s.name || ''}>
        <button className="btn wide" onClick={() => { delSurvey && openSurvey(delSurvey); setDelSurvey(null); }}>Open</button>
        <button className="btn wide danger" onClick={async () => { try { await removeSurvey(delSurvey!); toast('Deleted.', 'ok'); setDelSurvey(null); loadSurveys(); } catch (e: any) { toast(e.message, 'err'); } }}>Delete for good</button>
        <button className="btn wide" onClick={() => setDelSurvey(null)}>Cancel</button>
      </Sheet>
      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu?.name || ''}>
        {menu && (() => {
          const others = (list || []).filter(x => x.id !== menu.id).map(x => x.name);
          const dup = renaming.trim() && others.some(n => normName(n) === normName(renaming));
          const duplicate = () => { const now = new Date().toISOString(); act(() => backend.saveQuestionnaire({ ...menu, id: uid(), name: uniqueName(menu.name, (list || []).map(x => x.name)), locked: false, locked_at: null, created_at: now, updated_at: now }), 'Duplicated. The copy can be edited.'); };
          if (menu.locked) return <>
            <p className="lockbar" style={{ margin: '6px 0 4px' }}><LockIcon />Locked{menu.locked_at ? ' on ' + fmtDate(menu.locked_at) : ''}. It can be viewed and exported, but not changed.</p>
            <button className="btn wide" onClick={() => { open(menu, 'results'); setMenu(null); }}>View results</button>
            <button className="btn wide" onClick={() => { open(menu, 'questions'); setMenu(null); }}>View answers</button>
            <button className="btn wide" onClick={duplicate}>Duplicate as an editable copy</button>
          </>;
          if (confirm === 'lock') return <>
            <p className="mut">Once locked, answers, remarks, setup and the name can no longer be changed. Only an admin can unlock it.</p>
            <button className="btn p wide" onClick={() => act(() => backend.saveQuestionnaire({ ...menu, locked: true, locked_at: new Date().toISOString() }), 'Locked.')}><LockIcon />Lock questionnaire</button>
            <button className="btn wide" onClick={() => setConfirm(null)}>Cancel</button>
          </>;
          if (confirm === 'delete') return <>
            <p className="mut">Delete this questionnaire and all its answers? This can't be undone.</p>
            <button className="btn wide danger" onClick={() => act(() => backend.deleteQuestionnaire(menu.id), 'Deleted.')}>Delete for good</button>
            <button className="btn wide" onClick={() => setConfirm(null)}>Cancel</button>
          </>;
          return <>
            <button className="btn wide" onClick={() => { open(menu, 'questions'); setMenu(null); }}>Edit answers</button>
            <button className="btn wide" onClick={() => { open(menu, 'setup'); setMenu(null); }}>Edit setup (phases and domains)</button>
            <button className="btn wide" onClick={() => { open(menu, 'results'); setMenu(null); }}>View results</button>
            <label className="field"><span>Rename</span><input value={renaming} onChange={e => setRenaming(e.target.value)} aria-invalid={!!dup} /></label>
            {dup && <p className="field-err">You already have a questionnaire with this name.</p>}
            <button className="btn wide" disabled={!renaming.trim() || renaming.trim() === menu.name || !!dup} onClick={() => act(() => backend.saveQuestionnaire({ ...menu, name: renaming.trim() }), 'Renamed.')}>Save name</button>
            <button className="btn wide" onClick={duplicate}>Duplicate</button>
            <button className="btn wide" onClick={() => setConfirm('lock')}><LockIcon />Lock</button>
            <button className="btn wide danger" onClick={() => setConfirm('delete')}>Delete</button>
          </>;
        })()}
      </Sheet>
    </div>
  );
}
