import { useEffect, useMemo, useState } from 'react';
import { backend } from '../backend';
import { RagBar, Ring, Sheet, fmtDate } from '../components/ui';
import { progress, ragCounts, selectGroups } from '../lib/bank';
import { useApp } from '../lib/store';
import { normName, uid, uniqueName } from '../backend/types';
import { LockIcon } from './Assessment';
import type { Questionnaire } from '../lib/types';
import { scored, type StakeholderSurvey } from '../lib/stakeholder';

const TYPE_LABEL = { e2e: 'End to end', phase: 'Phase or stage', focus: 'Focus area' };

export function Previous({ open, refreshKey, openSurvey }: { open: (q: Questionnaire, step?: 'setup' | 'questions' | 'results') => void; refreshKey: number; openSurvey: (s: StakeholderSurvey) => void }) {
  const { bank, config, toast } = useApp();
  const [list, setList] = useState<Questionnaire[] | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'recent' | 'name'>('recent');
  const [menu, setMenu] = useState<Questionnaire | null>(null);
  const [renaming, setRenaming] = useState('');
  const [confirm, setConfirm] = useState<'lock' | 'delete' | null>(null);

  const load = () => backend.listQuestionnaires().then(setList).catch(e => { toast(e.message, 'err'); setList([]); });
  const [surveys, setSurveys] = useState<StakeholderSurvey[]>([]);
  const [delSurvey, setDelSurvey] = useState<StakeholderSurvey | null>(null);
  const loadSurveys = () => backend.listStakeholderSurveys().then(setSurveys).catch(() => setSurveys([]));
  useEffect(() => { load(); loadSurveys(); }, [refreshKey]);
  const shownSurveys = surveys.filter(x => x.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.updated_at.localeCompare(a.updated_at)));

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
                <div><b>{q.locked && <LockIcon />}{q.name}</b><small>{q.locked ? 'Locked · ' : ''}{TYPE_LABEL[q.survey_type]} · {p.done}/{p.total} answered · {fmtDate(q.updated_at)}</small><RagBar c={ragCounts(gs, q.answers, config.scoring)} /></div>
              </button>
              <button className="icon-btn" aria-label={`More for ${q.name}`} onClick={() => { setMenu(q); setRenaming(q.name); setConfirm(null); }}>⋯</button>
            </div>
          );
        })}
      </div>
      {shownSurveys.length > 0 && <>
        <h4 className="sh-prev-h">Stakeholder surveys</h4>
        <div className="list">
          {shownSurveys.map(x => {
            const n = x.stakeholders.length, d = x.stakeholders.filter(scored).length;
            return (
              <div key={x.id} className="card qcard">
                <button className="qmain" onClick={() => openSurvey(x)}>
                  <Ring pct={n ? Math.round((d / n) * 100) : 0} />
                  <div><b>{x.name}</b><small>Stakeholder Survey · {d}/{n} stakeholders scored · {fmtDate(x.updated_at)}</small></div>
                </button>
                <button className="icon-btn" aria-label={`Delete ${x.name}`} title="Delete" onClick={() => setDelSurvey(x)}>⋯</button>
              </div>
            );
          })}
        </div>
      </>}
      <Sheet open={!!delSurvey} onClose={() => setDelSurvey(null)} title={delSurvey?.name || ''}>
        <button className="btn wide" onClick={() => { delSurvey && openSurvey(delSurvey); setDelSurvey(null); }}>Open</button>
        <button className="btn wide danger" onClick={async () => { try { await backend.deleteStakeholderSurvey(delSurvey!.id); toast('Deleted.', 'ok'); setDelSurvey(null); loadSurveys(); } catch (e: any) { toast(e.message, 'err'); } }}>Delete for good</button>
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
