import { useState } from 'react';
import { Flow, type FlowData } from '../components/Flow';
import type { Fit } from '../data/flows/fit';
import { PHASES, PHASE_COL } from '../lib/bank';
import { tap } from '../lib/platform';
import scoping from '../data/flows/scoping.json';
import * as scopingC from '../data/flows/scoping-check';
import hld from '../data/flows/hld.json';
import * as hldC from '../data/flows/hld-check';
import dd from '../data/flows/dd.json';
import * as ddC from '../data/flows/dd-check';
import build from '../data/flows/build.json';
import * as buildC from '../data/flows/build-check';
import sit from '../data/flows/sit.json';
import * as sitC from '../data/flows/sit-check';
import uat from '../data/flows/uat.json';
import * as uatC from '../data/flows/uat-check';
import impl from '../data/flows/impl.json';
import * as implC from '../data/flows/impl-check';
import support from '../data/flows/support.json';
import * as supportC from '../data/flows/support-check';

type Page = { label: string; data: FlowData; check: Record<string, Fit>; missing: string[]; carried: string[] | null; sourced: string[] | null };
const page = (label: string, data: unknown, c: Record<string, unknown>, k: string): Page => ({
  label, data: data as FlowData, check: c[k + '_CHECK'] as Record<string, Fit>, missing: c[k + '_MISSING'] as string[],
  carried: c[k + '_CARRIED'] as string[] | null, sourced: c[k + '_SOURCED'] as string[] | null,
});

/** Flowchart pages per phase, in handover order. Test is split into System Integration Test and UAT. */
const FLOWS: Record<string, Page[]> = {
  Scoping: [page('Planning & Scoping', scoping, scopingC, 'SCOPING')],
  'High Level Design': [page('High Level Design', hld, hldC, 'HLD')],
  'Detailed Design': [page('Detailed Design', dd, ddC, 'DD')],
  Build: [page('Build', build, buildC, 'BUILD')],
  Test: [page('System Integration Test', sit, sitC, 'SIT'), page('UAT', uat, uatC, 'UAT')],
  Implement: [page('Implement', impl, implC, 'IMPL')],
  Support: [page('Support', support, supportC, 'SUPPORT')],
};
const ORDER = PHASES.flatMap(p => FLOWS[p] || []);
const name = (ph: string) => (ph === 'Implement' ? 'Implement' : PHASE_COL[ph].replace(/^[A-Z]\.\s*/, ''));

export function Intro() {
  const [ph, setPh] = useState(PHASES[0]);
  const [sub, setSub] = useState(0);
  const pages = FLOWS[ph] || [];
  const pg = pages[Math.min(sub, pages.length - 1)];
  const i = pg ? ORDER.indexOf(pg) : -1;
  return (
    <section className="pad page intro">
      <h1>Introduction</h1>
      <p className="mut">See what each phase takes in and produces, team by team. Pick a phase to view its flowchart.</p>
      <div className="chips scroll-x intro-tabs" role="tablist">
        {PHASES.map(p => (
          <button key={p} role="tab" aria-selected={ph === p} className={'tag' + (ph === p ? ' on' : '')} onClick={() => { setPh(p); setSub(0); tap(); }}>{name(p)}</button>
        ))}
      </div>
      {pages.length > 1 && (
        <div className="chips intro-sub" role="tablist" aria-label={`${name(ph)} pages`}>
          {pages.map((p, j) => <button key={p.label} role="tab" aria-selected={p === pg} className={'tag sm' + (p === pg ? ' on' : '')} onClick={() => { setSub(j); tap(); }}>{j + 1}. {p.label}</button>)}
        </div>
      )}
      {pg
        ? <><h2 className="intro-h">{pg.label}: inputs and outputs</h2>
          <Flow key={pg.label} data={pg.data} check={pg.check} missing={pg.missing} carried={pg.carried} sourced={pg.sourced}
            prevName={ORDER[i - 1]?.label} nextName={ORDER[i + 1]?.label} title={`${pg.label} flowchart`} /></>
        : <div className="card pad intro-empty"><h3>{name(ph)}</h3><p className="mut">The flowchart for this phase is coming soon.</p></div>}
    </section>
  );
}
