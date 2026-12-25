// Makes one made-up Change Impact Survey with random scores and answers, for trying out the results.
// Usage: node scripts/gen-change-impact-sample.mjs [seed] > sample.json
// The people are the made-up employees (all @example.com) of two groups, so each group is large enough for a risk profile.
import { readFileSync } from 'node:fs';

const seed = Number(process.argv[2] ?? 2026);
let a = seed >>> 0;
const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list, weights) => { let r = rnd() * weights.reduce((x, y) => x + y, 0); return list[weights.findIndex(w => (r -= w) < 0)]; };
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.floor(rnd() * 16); return (c === 'x' ? r : (r & 3) | 8).toString(16); });

// One answer per question for a significant, a measurable and a minor impact. Questions are in bank order.
const ANSWERS = {
  people: [
    ['Everyone in the team, plus the two teams we hand work to every day.', 'Mostly the people who process requests; managers less so.', 'Only a few people who enter data now and then.'],
    ['Yes, some roles are covered by an agreement, so we need to consult first.', 'Possibly. HR is still checking which roles are covered.', 'No, none of our positions are unionized.'],
    ['People expect some manual roles to go, and nobody has told them otherwise.', 'No jobs go, but temporary contracts may not be renewed.', 'No.'],
    ['Yes, we will need system owners and data specialists we do not have today.', 'One or two new coordinator roles at most.', 'No new jobs in our area.'],
    ['Yes, a large part of our daily work moves to the shared service team.', 'Some reporting work moves to another team.', 'No, the work stays where it is.'],
    ['Yes, every location works differently today and the new design assumes one way.', 'Slightly. Two sites have local steps that need to be kept.', 'No, all locations work the same way.'],
    ['Roles change from doing the work to checking what the system has done.', 'A few tasks move between people, but the core of the job stays.', 'Very little changes in daily responsibilities.'],
    ['Yes, two executives own parts of this and their priorities are not the same.', 'Not directly, though leaders will need regular updates.', 'No.'],
    ['Yes, we hear different messages about dates and scope from different leaders.', 'Mostly aligned, but the priorities between projects are unclear.', 'No, leaders are saying the same thing.'],
    ['Team leads will manage by dashboard and lose some approval rights.', 'Managers get new approval steps but keep their teams.', 'No change in management.'],
    ['They have to stop using their own spreadsheets and trust the shared data.', 'They need to record work at the time it is done, not at the end of the week.', 'Nothing noticeable.'],
    ['Teams have to share problems early instead of fixing them locally.', 'More discipline in following the standard steps.', 'Keep doing what already works.'],
    ['Data analysis, the new system and handling exceptions without a manual to follow.', 'Basic training in the new screens and reports.', 'A short introduction is enough.'],
    ['Big change: today people know the process by heart, tomorrow they need system skills.', 'Some refresher training on data quality.', 'No real change.'],
    ['Yes, people need to accept one standard way of working instead of their own.', 'A little more openness to new tools would help.', 'No, the mind-set fits already.'],
    ['Yes, earlier projects were stopped halfway, so people wait to see if this one lasts.', 'Some skepticism in the longer-serving teams.', 'None that we can see.'],
    ['Reporting lines move from the local manager to a regional lead.', 'A dotted line to the project team during rollout.', 'No changes.'],
    ['Yes, two teams are merged and accountability for the results is not settled.', 'Small adjustments in who is accountable for data.', 'No structural changes.'],
    ['Customers will notice slower answers in the first weeks and a new contact route.', 'Customers get a new form, which we need to explain.', 'Customers will not notice.'],
    ['Vendors have to send invoices and orders in a new format from day one.', 'A few vendors need new contact details.', 'No effect on vendors.'],
  ],
  process: [
    ['Almost every step from request to approval is redesigned.', 'The main steps stay, but approvals and handovers change.', 'Processes stay as they are.'],
    ['Not clear yet. Nobody has been named as process owner.', 'The project writes them down and the team leads sign them off.', 'Through the normal procedure updates.'],
    ['Yes, we will run old and new side by side for months, with double entry.', 'Yes, for a few weeks between the two rollout waves.', 'No, it changes in one go.'],
    ['Across three departments and all of our locations.', 'Mainly in our own department.', 'Only at one step in one team.'],
    ['Manual checks and paper approvals go; a new exception process is added.', 'One approval step goes and a data check is added.', 'None.'],
    ['Yes, local teams lose this work to a central team.', 'Partly. Reporting is centralized and the rest stays local.', 'No.'],
    ['Weekly work becomes daily, and month-end has to close two days earlier.', 'Some reports move from monthly to weekly.', 'Timing stays the same.'],
    ['Inputs come from the new system only, and half of our current reports disappear.', 'New mandatory fields on the way in; reports look different.', 'No changes.'],
    ['All targets need to be reset, because today they measure the old process.', 'One or two new measures for data quality.', 'Same metrics as today.'],
    ['Quality will drop at first, because the data we bring over has many errors.', 'It should improve once people are used to it.', 'No effect expected.'],
    ['Yes, most of our manual entry is automated.', 'Partly, the matching step is automated.', 'No.'],
    ['Yes, exceptions the old system handled now need to be fixed by hand.', 'One check becomes manual for the first months.', 'No.'],
    ['Yes, several steps move to people who have never done them before.', 'A few approvals move from managers to team leads.', 'No, the same people do the same steps.'],
  ],
  technology: [
    ['Our main system is replaced and four smaller tools go with it.', 'One tool is replaced; the others get new connections.', 'Only a small update to a tool we already use.'],
    ['Everything moves to one portal, and the shared folders are closed.', 'Reports move to a new dashboard.', 'Same places as today.'],
    ['New screens, new devices on the floor and new logins for everyone.', 'New screens, but on the same laptops.', 'Hardly at all.'],
    ['Yes, scanners and licenses, and they are not ordered yet.', 'A few extra licenses.', 'No.'],
    ['We do not know who looks after the new system after go-live.', 'IT takes it over from the project after a handover period.', 'Through the existing IT support.'],
    ['Yes, at least five systems connect to the old one, and two have no documentation.', 'Yes, the finance and reporting connections need changes.', 'No.'],
    ['They need new skills and will get many more calls in the first months.', 'Some training and a few more tickets at the start.', 'No extra load.'],
    ['Business users have to run their own reports, which IT did for them until now.', 'They need a short course on the new reports.', 'No effect.'],
    ['There is no plan for the old data or for switching the old system off.', 'Read-only for a year, then switched off.', 'Nothing is retired.'],
    ['Yes, the tools we keep are used for exceptions only, so habits have to change.', 'Slightly, some fields get a new meaning.', 'No.'],
  ],
  policy: [
    ['Approval limits, data access and record keeping all need to be rewritten.', 'The approval policy needs an update.', 'None that we know of.'],
    ['Yes, we have no policy for automated decisions or shared data.', 'Maybe a short guideline on data ownership.', 'No.'],
    ['Yes, personal data moves to a new system and audit rules apply from day one.', 'The privacy team needs to review one data flow.', 'No.'],
    ['Who may approve what changes completely, and local exceptions are no longer allowed.', 'Clearer rules on when to escalate.', 'No new rules.'],
    ['All work instructions have to be rewritten before training can start.', 'Two procedures need an update.', 'No changes to procedures.'],
    ['Nobody has decided this yet, and people are asking.', 'Team leads follow up first, then compliance.', 'As today, through the line manager.'],
  ],
};
const LEVELS = [9, 5, 1], READINESS = ['Not ready', 'Partly ready', 'Ready'];
const GROUPS = 2, PER_GROUP = 6;

const employees = JSON.parse(readFileSync(new URL('../src/data/employees-demo.json', import.meta.url), 'utf8'));
const groups = new Map();
for (const e of employees) { const k = [e.team, e.department, e.region, e.sub_region].join('|'); groups.set(k, [...(groups.get(k) || []), e]); }
const shuffle = list => list.map(v => [rnd(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);

const respondents = shuffle([...groups.values()].filter(g => g.length >= PER_GROUP)).slice(0, GROUPS).flatMap(group => {
  // Each group leans its own way, so the results differ between groups.
  const lean = Object.fromEntries(Object.keys(ANSWERS).map(t => [t, pick([[6, 3, 1], [3, 5, 2], [1, 4, 5]], [1, 1, 1])]));
  const ready = pick([[5, 4, 1], [3, 5, 2], [1, 4, 5]], [1, 1, 1]);
  return shuffle(group).slice(0, PER_GROUP).map(e => {
    const scores = Object.fromEntries(Object.keys(ANSWERS).map(t => [t, pick(LEVELS, lean[t])]));
    const answers = {};
    let n = 0;
    for (const [type, list] of Object.entries(ANSWERS)) for (const options of list) {
      n++;
      if (rnd() < 0.2) continue; // Nobody answers everything.
      // Mostly in line with the score for this type, sometimes one step away.
      const at = LEVELS.indexOf(scores[type]) + pick([-1, 0, 1], [1, 6, 1]);
      answers[`ci-${n}`] = options[Math.min(2, Math.max(0, at))];
    }
    return { id: uuid(), name: `${e.first_name} ${e.last_name}`, role: e.team, email: e.email, ...scores, readiness: pick(READINESS, ready), answers, completed_at: '2026-12-25T12:00:00.000Z' };
  });
});
console.log(JSON.stringify({ id: uuid(), name: 'Made-up change impact survey', respondents }, null, 1));
