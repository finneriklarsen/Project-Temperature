/**
 * Turns a yes/no assurance question into a specific recommended action,
 * e.g. "Has an integrated program plan been developed?" → "Develop an integrated program plan."
 * Rules cover the question forms in the bank; anything else falls back to a plain "Close the gap" action.
 */
const LEMMA: Record<string, string> = {
  addressed: 'address', agreed: 'agree', aligned: 'align', allocated: 'allocate', analyzed: 'analyze', approved: 'approve',
  arranged: 'arrange', articulated: 'articulate', assessed: 'assess', assigned: 'assign', authorized: 'authorize',
  captured: 'capture', carried: 'carry', challenged: 'challenge', checked: 'check', classified: 'classify', collected: 'collect',
  communicated: 'communicate', completed: 'complete', conducted: 'conduct', confirmed: 'confirm', considered: 'consider',
  created: 'create', defined: 'define', designed: 'design', developed: 'develop', documented: 'document', drafted: 'draft',
  established: 'establish', fixed: 'fix', given: 'give', identified: 'identify', included: 'include', incorporated: 'incorporate',
  informed: 'inform', initiated: 'initiate', involved: 'involve', listed: 'list', maintained: 'maintain', mapped: 'map',
  measured: 'measure', obtained: 'obtain', performed: 'perform', prioritized: 'prioritize', reflected: 'reflect', reviewed: 'review',
  scored: 'score', set: 'set', shared: 'share', signed: 'sign', sized: 'size', tested: 'test', tracked: 'track', trained: 'train',
  updated: 'update', used: 'use', validated: 'validate', written: 'write', taken: 'take', put: 'put', made: 'make', built: 'build',
  closed: 'close', accepted: 'accept', planned: 'plan', produced: 'produce', prepared: 'prepare', provided: 'provide',
  determined: 'determine', engaged: 'engage', estimated: 'estimate', executed: 'execute', finalized: 'finalize', implemented: 'implement',
  outlined: 'outline', published: 'publish', received: 'receive', recorded: 'record', resolved: 'resolve', secured: 'secure',
  submitted: 'submit', understood: 'understand', verified: 'verify', walked: 'walk', analysed: 'analyse',
};
// Verbs that follow the subject in "Does the plan include …" questions.
const VERBS = new Set(('include reflect have cover use provide conform capture list fit identify support own address consider define contain ' +
  'align allow enable take ensure meet describe outline set follow incorporate articulate specify detail document link explain map show give ' +
  'refer represent exist account demonstrate incorporate highlight mention consist require clarify state capture establish make outline ' +
  'leverage involve integrate drive build hold reach apply comply cater deliver adhere fulfill').split(' '));
const ADVERB = /^\w+ly$/;
const PRED = /^(being|\w+ed|understood|known|written|held|done|built|taken|shown|drawn|seen|given|in|clear|able|aware|comfortable|explicit|dynamic|future-proof|available|sufficient|adequate|appropriate|consistent|ready|fit|robust|realistic|achievable|complete|accurate|current|effective|on|within|up)$/i;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const low = (s: string) => (/^[A-Z][a-z]/.test(s) && !/^(SAP|TOM|PMO|RACI|IT|UAT|SIT|BCP|DR|CIA|KPI|SoD|RTM|RC)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const thirdPerson = (v: string) => v === 'have' ? 'has' : /(s|sh|ch|x|z)$/.test(v) ? v + 'es' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ies' : v + 's';

function sentence(s: string): string | null {
  s = s.trim().replace(/\s+/g, ' ').replace(/^(If not|At a high-level),\s*/i, '');
  s = s.charAt(0).toUpperCase() + s.slice(1);
  let m: RegExpMatchArray | null;
  // Has/Have X been developed (and agreed) …
  if ((m = s.match(/^(Has|Have) (.+?) been ([\w']+)(?: (and|or|\/) (\w+))?\b(.*)$/i))) {
    const [, aux, subj, p1, conj, p2, rest] = m;
    const v1 = LEMMA[p1.toLowerCase()], v2 = p2 && LEMMA[p2.toLowerCase()];
    // "… been approved by the business" reads better passive: "Make sure X is approved by the business".
    if (v1 && (!p2 || v2) && !/^\s*by\b/i.test(rest)) return `${cap(v1)}${p2 ? ` ${conj === '/' ? 'and' : conj} ${v2}` : ''} ${low(subj)}${rest}`;
    return `Make sure ${low(subj)} ${/^have$/i.test(aux) ? 'are' : 'is'} ${p1}${p2 ? ` ${conj} ${p2}` : ''}${rest}`;
  }
  // Has/Have X incorporated/informed …
  if ((m = s.match(/^(Has|Have) (.+)$/i))) {
    const w = m[2].split(' '), i = w.findIndex((x, k) => k > 0 && /^(\w+ed|had|being)$/i.test(x));
    if (i > 0) return `Make sure ${low(w.slice(0, i).join(' '))} ${/^have$/i.test(m[1]) ? 'have' : 'has'} ${w.slice(i).join(' ').replace(/^being /, 'been ')}`;
    return null;
  }
  // Is/Are there X → Put X in place
  if ((m = s.match(/^(Is|Are) there (.+)$/i))) {
    const body = m[2].replace(/\s+in place\b/i, '');
    return `Put in place ${body}`;
  }
  // Does/Do/Did X verb …
  if ((m = s.match(/^(Does|Do|Did) (.+)$/i))) {
    const w = m[2].split(' '), i = w.findIndex((x, k) => k > 0 && VERBS.has(x.toLowerCase()));
    if (i > 0) {
      let j = i; const adv = i > 1 && ADVERB.test(w[i - 1]) ? 1 : 0;
      const subj = w.slice(0, i - adv).join(' '), verb = /^does$/i.test(m[1]) || /^did$/i.test(m[1]) && !/^(they|we)$/i.test(subj) ? thirdPerson(w[j].toLowerCase()) : w[j].toLowerCase();
      return `Make sure ${low(subj)} ${adv ? w[i - 1] + ' ' : ''}${verb} ${w.slice(j + 1).join(' ')}`.trim();
    }
    return null;
  }
  // Is/Are/Were X understood/clear …
  if ((m = s.match(/^(Is|Are|Was|Were) (.+)$/i))) {
    const w = m[2].split(' ');
    const min = /^(the|a|an|all|each|any|key|clear|critical|appropriate)$/i.test(w[0]) ? 2 : 1;
    const i = w.findIndex((x, k) => k >= min && !/^(need|needs|feed|seed)$/i.test(x) && (ADVERB.test(x) && x.toLowerCase() !== 'only' || PRED.test(x)));
    if (i > 0) return `Make sure ${low(w.slice(0, i).join(' '))} ${/^(are|were)$/i.test(m[1]) ? 'are' : 'is'} ${w.slice(i).join(' ')}`;
    return null;
  }
  return null;
}

export function toAction(question: string): string {
  const parts = question.split('?').map(p => p.trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    if (/^(e\.g\.|i\.e\.)/i.test(p)) { if (out.length) out[out.length - 1] = out[out.length - 1].replace(/\.$/, '') + ` (${p.replace(/^E\.g\./, 'e.g.').replace(/\.$/, '')}).`; continue; }
    if (p === "'") continue;
    const a = sentence(p);
    out.push(a ? a.replace(/\band (is|are) (it|they) /g, 'and ').replace(/\band (has|have) (it|they) been /g, 'and ').replace(/\s+([,.;:])/g, '$1').replace(/\.$/, '') + '.' : `Answer and evidence: ${p.replace(/\.$/, '')}?`);
  }
  return out.join(' ');
}
