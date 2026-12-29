// The Business Readiness Survey's built-in question bank, from the questionnaire finalized in Excel.
// Rules: managers = asked of managers only; must = must be Green before go-live (an open question must be answered);
// open = answered in words; from = first phase it can be answered in; step = first step if the answer is not Yes.
import type { QuestionRules, SurveyQuestion } from './stakeholder';

const BANK: { t: string; qs: [id: string, q: string, rules: QuestionRules][] }[] = [
  { t: 'A. Purpose and benefits', qs: [
    ['br-1', 'Do you understand why the project is happening and what it aims to achieve?', { from: 'High Level Design', step: 'Explain the vision and the case for change to this group in their own terms.' }],
    ['br-2', 'Do you know how the change will benefit your area?', { must: true, from: 'High Level Design', step: 'Share the expected benefits for this area and when they should appear.' }],
    ['br-3', 'Has a senior leader in your area taken responsibility for the benefits expected there?', { managers: true, from: 'High Level Design', step: 'Name a senior owner for the benefits in this area.' }],
    ['br-4', 'Are the benefit targets for your area realistic?', { managers: true, from: 'High Level Design', step: 'Review the targets with the area and agree changes.' }],
  ] },
  { t: 'B. Leadership and communication', qs: [
    ['br-5', 'Do the leaders in your area actively support the change?', { must: true, from: 'High Level Design', step: 'Agree with the leaders what they will do and say to support the change.' }],
    ['br-6', 'Do you get enough information about the project to prepare for the change?', { from: 'High Level Design', step: 'Ask what is missing and update the communication plan.' }],
    ['br-7', 'Do you know who to ask if you have questions about the change?', { must: true, from: 'High Level Design', step: 'Name one contact person for this area.' }],
    ['br-8', 'Do you feel that your questions and concerns about the change are taken seriously?', { from: 'High Level Design', step: 'Hold a session to collect concerns, then report back what was done.' }],
    ['br-9', 'Does your area take part in a regular meeting that tracks how ready the business is?', { managers: true, from: 'High Level Design', step: 'Invite this area to the business readiness meeting.' }],
  ] },
  { t: 'C. Change impact and roles', qs: [
    ['br-10', 'Do you know what will change in your daily work?', { must: true, from: 'Detailed Design', step: 'Walk through the change impacts role by role.' }],
    ['br-11', 'Is your own role after go-live clear to you?', { must: true, from: 'Build', step: 'Confirm the role and responsibilities with each person.' }],
    ['br-12', 'Is there an agreed plan to handle the changes that affect your team?', { managers: true, must: true, from: 'Detailed Design', step: 'Agree an action plan for the main impacts on this team.' }],
    ['br-13', 'Will your area have enough people with the right skills after go-live?', { managers: true, must: true, from: 'Detailed Design', step: 'Compare the skills needed with those in place and close the gaps.' }],
    ['br-14', 'Have people who move to a new role or team been told when this happens and on what terms?', { managers: true, must: true, from: 'Implement', step: 'Share the transition plan and terms with the people who move.' }],
    ['br-15', 'Have the required consultations with employees and trade unions been completed?', { managers: true, must: true, from: 'Build', step: 'Confirm with Human Resources which consultations are still open.' }],
  ] },
  { t: 'D. Processes and procedures', qs: [
    ['br-16', 'Are the new processes that you will work with clear to you?', { must: true, from: 'Build', step: 'Show the new processes with examples from this area.' }],
    ['br-17', 'Do the new processes cover all the situations your area deals with, including exceptions?', { managers: true, from: 'Detailed Design', step: 'List the missing situations and agree how to handle each one.' }],
    ['br-18', 'Does each new process in your area have a named owner?', { managers: true, from: 'High Level Design', step: 'Name an owner for each process in this area.' }],
    ['br-19', 'Can you easily find the new procedures for your work?', { must: true, from: 'Test', step: 'Publish the procedures in one place and tell people where.' }],
    ['br-20', 'Are the new procedures easy to follow?', { from: 'Test', step: 'Test the procedures with users and simplify them.' }],
    ['br-21', 'Has your area approved the new procedures?', { managers: true, from: 'Test', step: 'Get the open procedures reviewed and approved by this area.' }],
  ] },
  { t: 'E. Training and skills', qs: [
    ['br-22', 'Have you been told when and how you will be trained?', { must: true, from: 'Build', step: 'Send the training plan to everyone in this area.' }],
    ['br-23', 'Does your team get enough time away from daily work for training and other project tasks?', { managers: true, from: 'Build', step: 'Agree cover or lighter workloads for the training period.' }],
    ['br-24', 'Have you completed the training for your role?', { must: true, from: 'Implement', step: 'Book the missing people on the next session.' }],
    ['br-25', 'Did the training cover the tasks you will do after go-live?', { must: true, from: 'Implement', step: 'Collect the missing tasks and update the training material.' }],
    ['br-26', 'Do you feel confident that you can do your work in the new system?', { must: true, from: 'Implement', step: 'Offer extra practice, starting with the least confident people.' }],
  ] },
  { t: 'F. Systems, access, data and reports', qs: [
    ['br-27', 'Do you know which tools you will stop using and what will replace them?', { from: 'Build', step: 'Share a list of old tools and their replacements.' }],
    ['br-28', 'Have you received the access to the new system that you need for your role?', { must: true, from: 'Implement', step: 'Compare access with roles and fix what is missing.' }],
    ['br-29', 'Have the access rights for your team been checked and approved?', { managers: true, from: 'Implement', step: 'Review the access list for this team and approve it.' }],
    ['br-30', 'Has your area checked that its own data is correct in the new system?', { managers: true, must: true, from: 'Test', step: 'Plan a data check with this area and fix the errors found.' }],
    ['br-31', 'Will your area have the reports it needs from the first day?', { managers: true, must: true, from: 'Test', step: 'List the reports needed on day one and close the gaps.' }],
  ] },
  { t: 'G. Testing by the business', qs: [
    ['br-32', 'Have people from your area tested the new solution with real-life situations?', { managers: true, must: true, from: 'Test', step: 'Schedule testing with users from this area.' }],
    ['br-33', 'Does the new solution do what your area needs?', { managers: true, must: true, from: 'Test', step: 'List what is missing and decide what must be ready for go-live.' }],
    ['br-34', 'Have the problems that matter most to your area been fixed, or is there an agreed workaround?', { managers: true, must: true, from: 'Implement', step: 'Agree a fix or workaround, and a date, for each open problem.' }],
  ] },
  { t: 'H. Go-live and business continuity', qs: [
    ['br-35', 'Do you know when your area goes live and what you have to do before then?', { must: true, from: 'Test', step: 'Send each person the go-live date and a short task list.' }],
    ['br-36', 'Has your area agreed its tasks for the switch to the new system?', { managers: true, from: 'Build', step: 'Go through the cutover plan with this area and confirm its tasks.' }],
    ['br-37', 'Can your area keep serving its customers during the switch to the new system?', { managers: true, must: true, from: 'Test', step: 'Plan cover, extra stock or earlier processing for the switch.' }],
    ['br-38', 'Do you know how to continue your work if the new system is not available?', { must: true, from: 'Test', step: 'Explain and practice the backup procedure.' }],
    ['br-39', 'Does your area agree with the criteria for deciding whether to go live?', { managers: true, from: 'Test', step: 'Review the go/no-go criteria with this area.' }],
  ] },
  { t: 'I. Support after go-live', qs: [
    ['br-40', 'Do you know where to get help after go-live?', { must: true, from: 'Test', step: 'Share the help desk details and the names of the key users.' }],
    ['br-41', 'Are there enough trained key users in your area?', { managers: true, must: true, from: 'Test', step: 'Name and train more key users.' }],
    ['br-42', 'Is it clear how problems in your area will be solved in the first weeks after go-live?', { managers: true, must: true, from: 'Test', step: 'Explain how problems are reported, prioritized and solved.' }],
    ['br-43', 'Can you get extra training after go-live if you need it?', { from: 'Implement', step: 'Plan refresher training and tell people how to join.' }],
  ] },
  { t: 'J. Overall and open questions', qs: [
    ['br-overall', 'Overall, do you think your area is ready to go live?', { must: true, from: 'Test', step: 'Compare this with the calculated result. If they differ a lot, talk to the group.' }],
    ['br-open-1', 'What is the most important thing that still has to happen before your area can go live?', { must: true, open: true, from: 'Test' }],
    ['br-open-2', 'What worries you most about the go-live?', { open: true, from: 'High Level Design' }],
    ['br-open-3', 'Is there anything else you want to tell the project team?', { open: true, from: 'High Level Design' }],
  ] },
];

export const READINESS_QUESTIONS: SurveyQuestion[] = BANK.flatMap((sec, si) => sec.qs.map(([id, q, rules], qi) => ({ id, survey: 'readiness' as const, section: sec.t, ord: (si + 1) * 100 + qi + 1, q, active: true, rules })));
