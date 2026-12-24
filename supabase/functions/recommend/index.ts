// Supabase Edge Function: AI-written recommendations for the Red and Amber items of a questionnaire.
// The app sends the flagged deliverables with the answers behind them; Claude writes a short
// finding and specific actions for each. The Anthropic API key stays here, never in the app.
//
// Deploy:  supabase functions deploy recommend
// Secret:  supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
// Optional: AI_DAILY_LIMIT (requests per user per day, default 20)
import Anthropic from 'npm:@anthropic-ai/sdk@^1.23.0';
import { betaJSONSchemaOutputFormat } from 'npm:@anthropic-ai/sdk@^1.23.0/helpers/beta/json-schema';
import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = 'claude-opus-5-5';
const CHUNK = 12;          // deliverables per Claude request; chunks run in parallel
const MAX_ITEMS = 150;
const DAILY_LIMIT = Number(Deno.env.get('AI_DAILY_LIMIT') || 20);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

interface Item {
  key: string; deliverable: string; phase: string; area: string; workstream: string;
  status: 'Red' | 'Amber';
  weak: { question: string; answer: 'Red' | 'Amber' }[];
  unanswered: number;
  remark?: string;
}
interface Req { questionnaire: string; reviewType: string; phases: string[]; items: Item[] }

const clip = (s: unknown, n: number) => String(s ?? '').slice(0, n);

function clean(body: any): Req {
  if (!body || !Array.isArray(body.items)) throw new Error('items missing');
  if (body.items.length > MAX_ITEMS) throw new Error(`At most ${MAX_ITEMS} items per request`);
  return {
    questionnaire: clip(body.questionnaire, 120),
    reviewType: clip(body.reviewType, 60),
    phases: (Array.isArray(body.phases) ? body.phases : []).slice(0, 10).map((p: unknown) => clip(p, 60)),
    items: body.items.map((it: any): Item => ({
      key: clip(it.key, 80), deliverable: clip(it.deliverable, 160), phase: clip(it.phase, 60),
      area: clip(it.area, 80), workstream: clip(it.workstream, 80),
      status: it.status === 'Red' ? 'Red' : 'Amber',
      weak: (Array.isArray(it.weak) ? it.weak : []).slice(0, 25).map((w: any) => ({
        question: clip(w.question, 400), answer: w.answer === 'Red' ? 'Red' : 'Amber' })),
      unanswered: Math.max(0, Math.min(999, Number(it.unanswered) || 0)),
      remark: it.remark ? clip(it.remark, 600) : undefined,
    })),
  };
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'finding', 'actions'],
        properties: {
          key: { type: 'string' },
          finding: { type: 'string' },
          actions: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['action', 'owner', 'timing'],
              properties: { action: { type: 'string' }, owner: { type: 'string' }, timing: { type: 'string' } },
            },
          },
        },
      },
    },
  },
} as const;

const SYSTEM = `You are a senior project assurance consultant. You review the results of a project health-check questionnaire and write the recovery plan for the deliverables that scored Red or Amber.

For each deliverable you get its phase, area, workstream, its overall status, the questions that were answered Red or Amber, how many questions are still unanswered, and any reviewer note.

For each deliverable write:
- finding: one or two plain sentences on what the answers show is missing or weak, and why it matters for the project at this phase.
- actions: 2 to 4 specific, practical actions that would move it to Green. Each action starts with a verb, names the concrete output or decision, and is one sentence. Address the weakest answers first and use the reviewer note when there is one. If questions are unanswered, include one action to complete them. Do not repeat the question text back as an action.
- owner: the role that should own the action, e.g. "Test lead", "PMO", "Business process owner".
- timing: when it should be done. Red items need action within 2 weeks; Amber items before the next phase gate.

Use US English. Be concise and concrete; no generic advice like "improve communication". Return one entry per deliverable, using its key exactly as given.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json({ error: 'AI recommendations are not set up yet (ANTHROPIC_API_KEY missing).' }, 503);

  // Who is asking: the signed-in user's token, checked by Supabase Auth.
  const url = Deno.env.get('SUPABASE_URL')!;
  const auth = req.headers.get('Authorization') || '';
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: 'Sign in to use AI recommendations.' }, 401);

  // Daily limit per user, counted in public.ai_requests (service role, bypasses RLS).
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await admin.from('ai_requests').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('kind', 'recommend').gte('created_at', since);
  if ((count ?? 0) >= DAILY_LIMIT) return json({ error: `Daily limit of ${DAILY_LIMIT} AI requests reached. Try again tomorrow.` }, 429);

  let body: Req;
  try { body = clean(await req.json()); } catch (e) { return json({ error: (e as Error).message }, 400); }
  if (!body.items.length) return json({ items: [] });

  await admin.from('ai_requests').insert({ user_id: user.id, items: body.items.length });

  const client = new Anthropic({ apiKey });
  const chunks: Item[][] = [];
  for (let i = 0; i < body.items.length; i += CHUNK) chunks.push(body.items.slice(i, i + CHUNK));

  const results = await Promise.allSettled(chunks.map(async (items) => {
    const res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaJSONSchemaOutputFormat(SCHEMA) },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: `Questionnaire: ${body.questionnaire}\nReview type: ${body.reviewType}\nPhases in scope: ${body.phases.join(', ') || 'all'}\n\nDeliverables:\n${JSON.stringify(items, null, 1)}`,
      }],
    });
    if (res.stop_reason === 'refusal') throw new Error('refused');
    if (res.stop_reason === 'max_tokens') throw new Error('output cut off');
    return res.parsed_output?.items ?? [];
  }));

  const keys = new Set(body.items.map(i => i.key));
  const out = results.flatMap(r => (r.status === 'fulfilled' ? r.value : []))
    .filter(r => keys.has(r.key))
    .map(r => ({ key: r.key, finding: clip(r.finding, 600), actions: r.actions.slice(0, 5).map(a => ({ action: clip(a.action, 300), owner: clip(a.owner, 80), timing: clip(a.timing, 80) })) }));
  const failed = results.filter(r => r.status === 'rejected').length;
  if (failed) console.error('recommend: chunks failed', results.filter(r => r.status === 'rejected').map(r => String((r as PromiseRejectedResult).reason)));
  if (!out.length) return json({ error: 'The AI service did not return recommendations. Try again in a minute.' }, 502);
  return json({ model: MODEL, items: out, partial: failed > 0 });
});
