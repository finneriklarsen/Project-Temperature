import { PHASES, PHASE_COL, ROMAN, ROW_ORDER, areaLabel, status, statusText, type Bank, type Scoring } from '../lib/bank';
import type { Score } from '../lib/types';

/** Always shows every area, phase and deliverable (as in the workbook's RAG Status tab). */
export function RagGrid({ bank, answers, scoring, inScope }: { bank: Bank; answers: Record<string, Score>; scoring: Scoring; inScope: Set<string> }) {
  return (
    <div className="scroll rag-wrap">
      <table className="rag">
        <thead><tr><th className="corner" />{PHASES.map(p => <th key={p}>{PHASE_COL[p]}</th>)}</tr></thead>
        <tbody>
          {ROW_ORDER.map((a, i) => (
            <tr key={a}>
              <th className="rowh"><b>{i + 1}. {areaLabel(a)}</b>{bank.subs(a).map((s, j) => <small key={s}>{ROMAN[j]}. {s}</small>)}</th>
              {PHASES.map(p => (
                <td key={p}>
                  {bank.groups.filter(g => g.ph === p && g.ar === a).map(g => {
                    const st = status(g, answers, scoring);
                    return (
                      <div key={g.k} className={'chip' + (inScope.has(g.k) ? '' : ' out')} title={statusText(g, answers, scoring)}>
                        <i className={'dot ' + (st || '')} />{g.d}
                      </div>
                    );
                  })}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Legend() {
  return (
    <div className="legend">
      <span><i className="dot R" />Red (1)</span><span><i className="dot A" />Amber (3)</span>
      <span><i className="dot G" />Green (5)</span><span><i className="dot" />Not scored</span>
    </div>
  );
}
