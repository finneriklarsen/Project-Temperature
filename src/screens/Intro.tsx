import { useState } from 'react';
import { Flow, type FlowData } from '../components/Flow';
import { PHASES, PHASE_COL } from '../lib/bank';
import { tap } from '../lib/platform';
import scoping from '../data/flows/scoping.json';
import { SCOPING_CHECK, SCOPING_MISSING, SCOPING_CARRIED, SCOPING_SOURCED } from '../data/flows/scoping-check';
import hld from '../data/flows/hld.json';
import { HLD_CHECK, HLD_MISSING, HLD_CARRIED, HLD_SOURCED } from '../data/flows/hld-check';
import dd from '../data/flows/dd.json';
import { DD_CHECK, DD_MISSING, DD_CARRIED, DD_SOURCED } from '../data/flows/dd-check';
import build from '../data/flows/build.json';
import { BUILD_CHECK, BUILD_MISSING, BUILD_CARRIED, BUILD_SOURCED } from '../data/flows/build-check';

const FLOWS: Record<string, { data: FlowData; check?: typeof SCOPING_CHECK; missing?: string[]; carried?: string[] | null; sourced?: string[] | null }> = {
  Scoping: { data: scoping as FlowData, check: SCOPING_CHECK, missing: SCOPING_MISSING, carried: SCOPING_CARRIED, sourced: SCOPING_SOURCED },
  'High Level Design': { data: hld as FlowData, check: HLD_CHECK, missing: HLD_MISSING, carried: HLD_CARRIED, sourced: HLD_SOURCED },
  'Detailed Design': { data: dd as FlowData, check: DD_CHECK, missing: DD_MISSING, carried: DD_CARRIED, sourced: DD_SOURCED },
  Build: { data: build as FlowData, check: BUILD_CHECK, missing: BUILD_MISSING, carried: BUILD_CARRIED, sourced: BUILD_SOURCED },
};
const name = (ph: string) => PHASE_COL[ph].replace(/^[A-Z]\.\s*/, '');

export function Intro() {
  const [ph, setPh] = useState(PHASES[0]);
  const flow = FLOWS[ph];
  return (
    <section className="pad page intro">
      <h1>Introduction</h1>
      <p className="mut">See what each phase takes in and produces, team by team. Pick a phase to view its flowchart.</p>
      <div className="chips scroll-x intro-tabs" role="tablist">
        {PHASES.map(p => (
          <button key={p} role="tab" aria-selected={ph === p} className={'tag' + (ph === p ? ' on' : '')} onClick={() => { setPh(p); tap(); }}>{name(p)}</button>
        ))}
      </div>
      {flow
        ? <><h2 className="intro-h">{name(ph)}: inputs and outputs</h2><Flow key={ph} data={flow.data} check={flow.check} missing={flow.missing} carried={flow.carried} sourced={flow.sourced}
          prevName={PHASES[PHASES.indexOf(ph) - 1] && name(PHASES[PHASES.indexOf(ph) - 1])} nextName={PHASES[PHASES.indexOf(ph) + 1] && name(PHASES[PHASES.indexOf(ph) + 1])} title={`${name(ph)} flowchart`} /></>
        : <div className="card pad intro-empty"><h3>{name(ph)}</h3><p className="mut">The flowchart for this phase is coming soon.</p></div>}
    </section>
  );
}
