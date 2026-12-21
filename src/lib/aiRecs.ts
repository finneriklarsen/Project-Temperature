// AI-written recommendations for Red and Amber deliverables.
// Asks the "recommend" Supabase Edge Function (Claude), saves the result on the questionnaire,
// and reuses it until the answers or remarks behind the flagged items change.
import { backend } from '../backend';
import type { RecommendItem } from '../backend/types';
import { RAG_NAME, SCORE_RAG, areaLabel, status, type Bank, type Scoring } from './bank';
import type { AiRecs, Deliverable, Questionnaire, Score } from './types';

const TYPE: Record<string, string> = { e2e: 'End to end project', phase: 'Phase or stage', focus: 'Focus area' };

export const aiAvailable = () => typeof backend.recommend === 'function';

export function flaggedItems(q: Questionnaire, groups: Deliverable[], bank: Bank, sc: Scoring): RecommendItem[] {
  const A = q.answers;
  return groups.flatMap(g => {
    const st = status(g, A, sc);
    if (st !== 'R' && st !== 'A') return [];
    const weak = g.qs.filter(id => A[id] && A[id] < 5).sort((a, b) => (A[a] as number) - (A[b] as number))
      .map(id => ({ question: bank.byId.get(id)?.q || '', answer: RAG_NAME[SCORE_RAG[A[id] as Score]] as 'Red' | 'Amber' }));
    const remark = q.remarks[g.k]?.trim();
    return [{ key: g.k, deliverable: g.d, phase: g.ph, area: areaLabel(g.ar), workstream: g.sub, status: st === 'R' ? 'Red' : 'Amber',
      weak, unanswered: g.qs.filter(id => !A[id]).length, ...(remark ? { remark } : {}) } as RecommendItem];
  });
}

/** A short fingerprint of what the recommendations are based on. */
function signature(items: RecommendItem[]) {
  const s = JSON.stringify(items);
  let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36) + ':' + items.length;
}

/** Saved recommendations if they still match the current answers. */
export function currentRecs(q: Questionnaire, groups: Deliverable[], bank: Bank, sc: Scoring): AiRecs | null {
  const r = q.ai_recs;
  return r && r.sig === signature(flaggedItems(q, groups, bank, sc)) ? r : null;
}

/**
 * Returns AI recommendations for the questionnaire's Red and Amber items, from the saved copy when
 * it is still current, otherwise freshly generated (and saved, unless the questionnaire is locked).
 * Returns null when AI is not available here or there is nothing to recommend; throws on a failed request.
 */
export async function getAiRecs(q: Questionnaire, groups: Deliverable[], bank: Bank, sc: Scoring,
  onSaved?: (q: Questionnaire) => void): Promise<AiRecs | null> {
  if (!backend.recommend) return null;
  const items = flaggedItems(q, groups, bank, sc);
  if (!items.length) return null;
  const sig = signature(items);
  if (q.ai_recs?.sig === sig) return q.ai_recs;
  const res = await backend.recommend({ questionnaire: q.name, reviewType: TYPE[q.survey_type] || q.survey_type, phases: q.phases, items });
  const recs: AiRecs = { sig, model: res.model, at: new Date().toISOString(), items: res.items };
  if (!q.locked && !res.partial) {
    try { const saved = await backend.saveQuestionnaire({ ...q, ai_recs: recs }); onSaved?.(saved); } catch { /* keep them for this export only */ }
  }
  return recs;
}
