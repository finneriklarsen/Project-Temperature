/** British → US spellings used in the question bank and UI. Case is preserved (Organisation → Organization). */
const MAP: [string, string][] = [
  ['organisational', 'organizational'], ['organisations', 'organizations'], ['organisation', 'organization'],
  ['realisation', 'realization'], ['realised', 'realized'], ['colours', 'colors'], ['coloured', 'colored'], ['colour', 'color'],
  ['catalogue', 'catalog'], ['authorisation', 'authorization'], ['authorised', 'authorized'],
  ['analysed', 'analyzed'], ['analysing', 'analyzing'], ['analyse', 'analyze'],
  ['prioritisation', 'prioritization'], ['prioritised', 'prioritized'], ['grey', 'gray'],
  ['summarise', 'summarize'], ['stabilise', 'stabilize'], ['levelling', 'leveling'], ['centre', 'center'],
];
const RE = new RegExp(`\\b(${MAP.map(m => m[0]).join('|')})\\b`, 'gi');
const TO = new Map(MAP);
/** Renamed names: data saved under the old name follows the new one. */
const RENAMES: [RegExp, string][] = [
  [/\bProgram Management\b/g, 'Project Management'],
  [/\bTechnical Delivery\b/g, 'Technology'],
  [/\bStakeholder analysis\b/g, 'Stakeholder assessment'],
  [/\b(High Level Change Impact|Training Need) Analysis\b/g, '$1 Assessment'],
  [/\bPost Go-Live Support Model\b/g, 'Hypercare Model'],
  [/\|Post Go Live Support$/g, '|Hypercare'],
  [/\(Sys Integration\)/g, '(System Integration Test)'],
  [/\bRequirements Traceability Matrix\b/g, 'Requirements Catalog'],
  [/\b(Draft|Updated or New) (O|o)perating and BCM procedures\b/g, '$1 $2perating and Business Continuity Management (BCM) procedures'],
  [/\|SoD Report on Roles$/g, '|Segregation of Duties (SoD) Report on Roles'],
  [/^SoD Report on Roles$/g, 'Segregation of Duties (SoD) Report on Roles'],
  [/\bProduction Test & UAT Scenarios\b/g, 'Production Test & User Acceptance Test (UAT) Scenarios'],
  [/(^|\|)SI Test Plan$/g, '$1System Integration Test Plan'],
  [/\bRICEFW Inventory\b/g, 'Development Objects Inventory'],
];
export function toUS(s: string): string {
  for (const [re, to] of RENAMES) s = s.replace(re, to);
  return s.replace(RE, w => {
    const us = TO.get(w.toLowerCase())!;
    return w === w.toUpperCase() ? us.toUpperCase() : w[0] === w[0].toUpperCase() ? us[0].toUpperCase() + us.slice(1) : us;
  });
}
/** Remarks are keyed by phase|area|workstream|deliverable; move ones saved under British names. */
export function usRemarks<T extends { remarks: Record<string, string> }>(q: T): T {
  const keys = Object.keys(q.remarks || {});
  if (!keys.some(k => toUS(k) !== k)) return q;
  return { ...q, remarks: Object.fromEntries(keys.map(k => [toUS(k), q.remarks[k]])) };
}
/** Question text saved before the US spelling change (admin edits, database copies). */
export function usQuestion<T extends { ar: string; sub: string; d: string; q: string }>(q: T): T {
  return { ...q, ar: toUS(q.ar), sub: toUS(q.sub), d: toUS(q.d), q: toUS(q.q) };
}
