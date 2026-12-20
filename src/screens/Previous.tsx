import { useEffect, useMemo, useState } from 'react';
import { backend } from '../backend';
import { RagBar, Ring, Sheet, fmtDate } from '../components/ui';
import { progress, ragCounts, selectGroups } from '../lib/bank';
import { useApp } from '../lib/store';
import { uid } from '../backend/types';
import type { Questionnaire } from '../lib/types';

const TYPE_LABEL = { e2e: 'End to end', phase: 'Phase or stage', focus: 'Focus area' };

export function Previous({ open, refreshKey }: { open: (q: Questionnaire, step?: 'questions' | 'results') => void; refreshKey: number }) {
  const { bank, config, toast } = useApp();
  const [list, setList] = useState<Questionnaire[] | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'recent' | 'name'>('recent');
  const [menu, setMenu] = useState<Questionnaire | null>(null);
  const [renaming, setRenaming] = useState('');

  const load = () => backend.listQuestionnaires().then(setList).catch(e => { toast(e.message, 'err'); setList([]); });
  useEffect(() => { load(); }, [refreshKey]);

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
                <div><b>{q.name}</b><small>{TYPE_LABEL[q.survey_type]} · {p.done}/{p.total} answered · {fmtDate(q.updated_at)}</small><RagBar c={ragCounts(gs, q.answers, config.scoring)} /></div>
              </button>
              <button className="icon-btn" aria-label={`More for ${q.name}`} onClick={() => { setMenu(q); setRenaming(q.name); }}>⋯</button>
            </div>
          );
        })}
      </div>
      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu?.name || ''}>
        {menu && <>
          <button className="btn wide" onClick={() => { open(menu, 'questions'); setMenu(null); }}>Continue answering</button>
          <button className="btn wide" onClick={() => { open(menu, 'results'); setMenu(null); }}>View results</button>
          <label className="field"><span>Rename</span><input value={renaming} onChange={e => setRenaming(e.target.value)} /></label>
          <button className="btn wide" disabled={!renaming.trim() || renaming === menu.name} onClick={() => act(() => backend.saveQuestionnaire({ ...menu, name: renaming.trim() }), 'Renamed.')}>Save name</button>
          <button className="btn wide" onClick={() => { const now = new Date().toISOString(); act(() => backend.saveQuestionnaire({ ...menu, id: uid(), name: menu.name + ' (copy)', created_at: now, updated_at: now }), 'Duplicated.'); }}>Duplicate</button>
          <button className="btn wide danger" onClick={() => act(() => backend.deleteQuestionnaire(menu.id), 'Deleted.')}>Delete</button>
        </>}
      </Sheet>
    </div>
  );
}
