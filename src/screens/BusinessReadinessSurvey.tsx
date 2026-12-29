import { useState } from 'react';
import { backend } from '../backend';
import { ThemeIcon } from '../components/RiskGauges';
import { Choice, PeopleGrid, PersonCard, SurveyPage, type PersonProps } from '../components/survey';
import { READINESS, type Readiness } from '../lib/changeImpact';
import {
  OVERALL_ID, PERSON_LEVELS, RATINGS, asked, average, bankOf, isAnswered, isScored, mustOpen, ownView, readinessMissing, readinessResult, readyApproach, readyLevel, rulesOf, scoredSections,
  type Participant, type Rating, type ReadinessSurvey as Survey,
} from '../lib/readiness';
import { useApp } from '../lib/store';

const cls = (r: Readiness) => 'e-' + r.replace(/\s+/g, '-');
const DOT: Record<Readiness, string> = { Ready: 'G', 'Partly ready': 'A', 'Not ready': 'R' };
const WHO = { Employee: 'Everyone\'s questions', Manager: 'Extra questions for managers' };
const Tag = ({ r, label }: { r: Readiness; label?: string }) => <span className={'sh-eng ' + cls(r)}>{label}{r}</span>;

export function BusinessReadinessSurvey({ initial, onClose }: { initial: Survey; onClose: () => void }) {
  const { surveyQuestions } = useApp(), bank = bankOf(surveyQuestions);
  return <SurveyPage<Survey, Participant> initial={initial} listKey="respondents" kind="readiness" label="Business Readiness Survey" noun="person" tabLabel="People interviewed"
    save={backend.saveReadinessSurvey} Card={ParticipantCard} Summary={Summary} onClose={onClose}
    intro={list => `Add each person you interview and answer each question with Yes, Partly, No, Don't know or Not applicable. Managers get extra questions. Readiness is the average, from 1 to 5. ${list.length ? `${list.filter(p => p.level && !mustOpen(p, bank).length).length} of ${list.length} have every must-have question answered.` : ''}`} />;
}

function ParticipantCard(props: PersonProps<Participant>) {
  const { surveyQuestions, config } = useApp();
  const { p, set } = props, bank = bankOf(surveyQuestions), { score } = average([p], bank.filter(isScored));
  const level = score === null ? null : readyLevel(score, config.scoring), mine = bank.filter(q => asked(p, q));
  return <PersonCard {...props} kind="readiness" noun="person" missing={readinessMissing(p, bank)}
    pills={<>{p.level && <span className="sh-pill">{p.level}</span>}{level ? <Tag r={level} /> : <span className="sh-pill">Readiness: –</span>}</>}
    scoring={<>
      <Choice label="Employee or manager" how="Managers include team leads, process owners and heads of function." className="two" value={p.level} set={level => set({ level })} options={PERSON_LEVELS.map(v => ({ v, text: v, sub: WHO[v] }))} />
      <div className="sh-factor calc">
        <div className="sh-f-h"><b>Readiness</b><small>Calculated from the answers below: Yes = 5, Partly = 3, No and Don't know = 1. Not applicable is not counted.</small></div>
        <div className="sh-interest">{level ? <><b>{score!.toFixed(1)}</b><Tag r={level} /></> : <span className="mut small">Answer the questions below</span>}</div>
      </div>
    </>}
    guide={{
      show: q => asked(p, q), done: mine.filter(q => isAnswered(p, q)).length, isDone: q => isAnswered(p, q),
      tags: q => { const r = rulesOf(q); return <>{r.must && <em className="br-must">Must-have</em>}{r.managers && <em>Managers</em>}{r.from && <em>Ask from {r.from}</em>}</>; },
      ask: q => rulesOf(q).open ? null : (
        <div className="sh-levels br-ask" role="radiogroup" aria-label={q.q}>
          {RATINGS.map((r: Rating) => {
            const on = p.ratings?.[q.id] === r;
            return <button key={r} role="radio" aria-checked={on} className={'sh-lv r-' + r.replace(/\W+/g, '-') + (on ? ' on' : '')}
              onClick={() => { const { [q.id]: _, ...rest } = p.ratings || {}; set({ ratings: on ? rest : { ...rest, [q.id]: r } }); }}><span>{r}</span></button>;
          })}
        </div>
      ),
    }} />;
}

const FIRST = 8;
/** Readiness overall and per section, the go-live check, what still needs work, and everyone interviewed. */
function Summary({ list }: { list: Participant[] }) {
  const { surveyQuestions, config } = useApp();
  const [more, setMore] = useState(false);
  if (!list.length) return <p className="empty">Add the people you interview to see the summary.</p>;
  const bank = bankOf(surveyQuestions), sc = config.scoring, res = readinessResult(list, bank, sc), all = res.score;
  const people = list.map(p => { const { score } = average([p], bank.filter(isScored)); return { p, score, level: score === null ? null : readyLevel(score, sc), own: ownView(p) }; });
  const placed = people.flatMap(({ p, level, own }) => (level && own ? [{ id: p.id, name: p.name, role: p.role, y: level, x: own, cls: cls(level) }] : []));
  const rows = [...people].sort((a, b) => (a.score ?? 9) - (b.score ?? 9) || a.p.name.localeCompare(b.p.name));
  const open = more ? res.open : res.open.slice(0, FIRST);
  return (
    <div className="sh-sum">
      <section className="card">
        <div className="row-b ci-head">
          <div className="rp-title">
            <h3>Readiness by section</h3>
            <p className="mut small">The average of all answers, from 1 (not ready) to 5 (ready). Green from {sc.greenMin.toFixed(2)}, red up to {sc.redMax.toFixed(2)}, the same limits as the questionnaire.</p>
          </div>
          {all !== null && <Tag r={readyLevel(all, sc)} label={`Overall ${all.toFixed(1)}: `} />}
        </div>
        <ul className="avg-list">
          {scoredSections(bank).map(({ title, qs }) => {
            const x = average(list, qs), level = x.score === null ? null : readyLevel(x.score, sc);
            const parts: [string, number][] = [['Low', x.counts.Yes], ['Medium', x.counts.Partly], ['High', x.counts.No + x.counts["Don't know"]]];
            return (
              <li key={title}>
                <ThemeIcon theme={title} />
                <div className="avg-main">
                  <b>{title}</b>
                  {level && <>
                    <div className="rp-bar" aria-hidden>{parts.map(([c, n]) => n > 0 && <i key={c} className={c} style={{ flexGrow: n }} />)}</div>
                    <small>{RATINGS.slice(0, 4).map(r => `${x.counts[r]} ${r.toLowerCase()}`).join(' · ')}</small>
                  </>}
                </div>
                <b className="avg-n">{x.score?.toFixed(1) ?? '–'}</b>
                {level ? <Tag r={level} /> : <span className="sh-pill">Not answered</span>}
              </li>
            );
          })}
        </ul>
      </section>

      {all !== null && <section className="card">
        <div className="row-b"><h3>Ready to go live?</h3><span className={'sh-pill big ' + (res.goLive ? 'Low' : 'High')}>{res.goLive ? 'Yes' : 'Not yet'}</span></div>
        <p className="mut small">The business is ready when the overall average is Green and every must-have question is Green.</p>
        <ul className="br-check">
          <li><i className={'dot ' + DOT[readyLevel(all, sc)]} />Overall average: {all.toFixed(1)}</li>
          <li><i className={'dot ' + (res.must.green === res.must.total ? 'G' : 'R')} />Must-have questions: {res.must.green} of {res.must.total} are Green{res.must.unanswered > 0 && `, ${res.must.unanswered} not answered yet`}</li>
        </ul>
        {res.open.length > 0 && <>
          <h4>What still needs work</h4>
          <ol className="sp-plan br-open">{open.map(({ q, must, score }) => (
            <li key={q.id}><div className="row-b"><b>{q.q}</b><span className={'sh-eng ' + cls(readyLevel(score!, sc))}>{score!.toFixed(1)}</span></div>
              <small>{must && <em className="br-must">Must-have</em>}{rulesOf(q).step && <>First step: {rulesOf(q).step}</>}</small></li>
          ))}</ol>
          {res.open.length > FIRST && <button className="link" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${res.open.length}`}</button>}
        </>}
      </section>}

      <section className="card">
        <h3>Calculated readiness and own view</h3>
        <p className="mut small">Compares each person's answers with what they said about "{bank.find(q => q.id === OVERALL_ID)?.q || 'being ready overall'}" {placed.length} of {list.length} people placed.</p>
        <PeopleGrid label="Calculated readiness by own view" y="Calculated" x="Own view" rows={[...READINESS].reverse()} cols={READINESS} people={placed} cell={readyApproach} />
      </section>

      <section className="card">
        <h3>Readiness today</h3>
        <div className="sh-engbar ready">
          {READINESS.map(r => <div key={r} className={cls(r)}><b>{people.filter(x => x.level === r).length}</b><span>{r}</span></div>)}
        </div>
      </section>

      <section className="card sh-table-wrap">
        <h3>Everyone interviewed</h3>
        <div className="scroll">
          <table className="sh-table">
            <thead><tr><th>Person</th><th>Level</th><th>Average</th><th>Readiness</th><th>Own view</th><th>Approach</th></tr></thead>
            <tbody>{rows.map(({ p, score, level, own }) => (
              <tr key={p.id}>
                <td><b>{p.name || 'Unnamed'}</b><small>{p.role}</small></td>
                <td>{p.level || '–'}</td>
                <td>{score?.toFixed(1) ?? '–'}</td>
                <td>{level ? <Tag r={level} /> : '–'}</td>
                <td>{own || '–'}</td>
                <td>{level && own ? readyApproach(level, own) : '–'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
