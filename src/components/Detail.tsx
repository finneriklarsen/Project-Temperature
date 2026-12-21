import { RAG_NAME, SCORE_RAG, areaLabel, status, type Bank, type Scoring } from '../lib/bank';
import type { AiRec, Deliverable, Score } from '../lib/types';
import { Sheet } from './ui';

/** Shows the answers and remarks behind one deliverable's RAG status. */
export function Detail({ g, label, answers, remarks, bank, scoring, onClose, onEdit, rec }: {
  g: Deliverable | null; label?: string; answers: Record<string, Score>; remarks: Record<string, string>;
  bank: Bank; scoring: Scoring; onClose: () => void; onEdit?: (g: Deliverable) => void; rec?: AiRec;
}) {
  const st = g ? status(g, answers, scoring) : null;
  const vals = g ? (g.qs.map(i => answers[i]).filter(Boolean) as number[]) : [];
  const sum = vals.reduce((a, b) => a + b, 0), avg = vals.length ? sum / vals.length : 0;
  return (
    <Sheet open={!!g} onClose={onClose} title={(label || g?.d || '').replace(/\s+/g, ' ')}>
      {g && <div className="detail">
        <p className="mut small">{g.ph} · {areaLabel(g.ar)} · {g.sub}</p>
        <div className={'d-score ' + (st || 'N')}>
          <b>{st ? RAG_NAME[st] : 'Not scored'}</b>
          <span>{vals.length ? <>{sum} of {g.qs.length * 5} · average {avg.toFixed(2)}{vals.length < g.qs.length ? ` · ${g.qs.length - vals.length} unanswered` : ''}</> : 'No answers yet'}</span>
        </div>
        <p className="mut small">Green when the average is {scoring.greenMin.toFixed(2)} or more, Red at {scoring.redMax.toFixed(2)} or less, Amber in between.</p>
        <ol className="d-qs">
          {g.qs.map(id => {
            const v = answers[id];
            return (
              <li key={id}>
                <p>{bank.byId.get(id)?.q}</p>
                <span className={'d-ans ' + (v ? SCORE_RAG[v] : 'N')}>{v ? `${v} · ${RAG_NAME[SCORE_RAG[v]]}` : 'Not answered'}</span>
              </li>
            );
          })}
        </ol>
        <h4>Observations / remarks</h4>
        <p className="d-rem">{remarks[g.k] || <span className="mut">No remark entered.</span>}</p>
        {rec && <div className="d-ai">
          <h4>AI recommendations <span className="ai-tag">AI</span></h4>
          <p>{rec.finding}</p>
          <ol>{rec.actions.map((a, i) => <li key={i}>{a.action} <span className="mut small">({a.owner} · {a.timing})</span></li>)}</ol>
          <p className="mut small">Written by AI from the answers above. Check before acting on them.</p>
        </div>}
        {onEdit && <button className="btn wide" onClick={() => onEdit(g)}>Change these answers</button>}
      </div>}
    </Sheet>
  );
}
