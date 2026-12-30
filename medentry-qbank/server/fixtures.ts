import type { Definition, PublicQuestion, ResponseValue, ReviewQuestion, Section } from '../src/types.js';

export const BANK_VERSION = 'phase1-fixtures-2026.12.27-timing';

type PrivateQuestion = ReviewQuestion;

const passageA = `A city library introduced a seed-lending programme in 2021. Members borrow packets of vegetable seeds, grow the plants and, where possible, return seeds from the harvest. The scheme began with 180 members and reached 460 members within two years. Librarians stress that returning seeds is encouraged rather than required, because weather and inexperience can affect a crop. Workshops on composting and seed saving are held monthly. Although the programme costs the library about $4,000 each year, a local foundation currently covers half of that amount.`;
const passageB = `Researchers studying urban heat measured temperatures in four neighbourhoods over six weeks. Streets with mature trees were, on average, 2.4°C cooler in the afternoon than nearby streets without tree cover. The difference was smaller after sunset. The researchers caution that tree cover was not the only difference between the sites: building height, road width and traffic also varied. Their next study will use matched streets and a longer monitoring period.`;

export const questions: PrivateQuestion[] = [
  {
    id: 'fx-vr-01', section: 'VR', category: 'Reading Comprehension', groupId: 'vr-a', renderer: 'single', stimulus: passageA,
    prompt: 'Which statement is supported by the passage?',
    options: [
      { id: 'A', text: 'Every member must return seeds after a harvest.' },
      { id: 'B', text: 'Membership declined during the first two years.' },
      { id: 'C', text: 'A foundation pays part of the annual cost.' },
      { id: 'D', text: 'Workshops are held every week.' },
    ],
    correct: 'C', explanation: 'The final sentence states that a local foundation covers half of the annual cost.',
  },
  {
    id: 'fx-vr-02-v2', section: 'VR', category: 'Reading Comprehension', groupId: 'vr-a', renderer: 'single', stimulus: passageA,
    prompt: 'How did membership change within two years of the launch?',
    options: [
      { id: 'A', text: 'It more than doubled.' },
      { id: 'B', text: 'It fell by 180 members.' },
      { id: 'C', text: 'It rose by exactly 460 members.' },
      { id: 'D', text: 'It more than tripled.' },
    ],
    correct: 'A', explanation: 'Membership rose from 180 to 460. Twice 180 is 360 and three times 180 is 540.',
  },
  {
    id: 'fx-vr-03', section: 'VR', category: 'Reading Comprehension', groupId: 'vr-a', renderer: 'single', stimulus: passageA,
    prompt: 'Why does the library not require members to return seeds?',
    options: [{ id: 'A', text: 'Returned seeds cannot be stored.' }, { id: 'B', text: 'A crop may fail for reasons outside a member’s control.' }, { id: 'C', text: 'The foundation prohibits returns.' }, { id: 'D', text: 'Only librarians may save seeds.' }],
    correct: 'B', explanation: 'The passage links the flexible return policy to weather and inexperience affecting crops.',
  },
  {
    id: 'fx-vr-04-v2', section: 'VR', category: 'Reading Comprehension', groupId: 'vr-a', renderer: 'single', stimulus: passageA,
    prompt: 'Which detail about the workshops is missing from the passage?',
    options: [
      { id: 'A', text: 'How often they take place.' },
      { id: 'B', text: 'Whether they cover composting.' },
      { id: 'C', text: 'Whether they cover seed saving.' },
      { id: 'D', text: 'How many members attend.' },
    ],
    correct: 'D', explanation: 'The library holds monthly workshops on composting and seed saving. No attendance figures are given.',
  },
  {
    id: 'fx-vr-05-v2', section: 'VR', category: 'T/F/CT', groupId: 'vr-b', renderer: 'tfct', stimulus: passageB,
    prompt: 'Streets with mature trees were, on average, cooler in the afternoon than nearby streets without tree cover.',
    options: [{ id: 'True', text: 'True' }, { id: 'False', text: 'False' }, { id: "Can't Tell", text: "Can't Tell" }],
    correct: 'True', explanation: 'The average afternoon temperature was 2.4°C lower on streets with mature trees.',
  },
  {
    id: 'fx-vr-06', section: 'VR', category: 'T/F/CT', groupId: 'vr-b', renderer: 'tfct', stimulus: passageB,
    prompt: 'The researchers proved that tree cover alone caused the entire temperature difference.',
    options: [{ id: 'True', text: 'True' }, { id: 'False', text: 'False' }, { id: "Can't Tell", text: "Can't Tell" }],
    correct: 'False', explanation: 'They explicitly caution that several other site characteristics differed.',
  },
  {
    id: 'fx-vr-07-v2', section: 'VR', category: 'T/F/CT', groupId: 'vr-b', renderer: 'tfct', stimulus: passageB,
    prompt: 'The researchers plan to monitor matched streets for more than six weeks in their next study.',
    options: [{ id: 'True', text: 'True' }, { id: 'False', text: 'False' }, { id: "Can't Tell", text: "Can't Tell" }],
    correct: 'True', explanation: 'The original study lasted six weeks. The researchers plan to use matched streets and monitor them for longer.',
  },
  {
    id: 'fx-vr-08-v2', section: 'VR', category: 'T/F/CT', groupId: 'vr-b', renderer: 'tfct', stimulus: passageB,
    prompt: 'The temperature difference was exactly 2.4°C on every afternoon measured.',
    options: [{ id: 'True', text: 'True' }, { id: 'False', text: 'False' }, { id: "Can't Tell", text: "Can't Tell" }],
    correct: "Can't Tell", explanation: 'The average could come from identical daily differences or from varying ones. No daily readings are given.',
  },
  {
    id: 'fx-dm-01', section: 'DM', category: 'Syllogisms', renderer: 'yesno',
    stimulus: 'All red tokens are wooden. No wooden token is transparent. Some square tokens are red.',
    prompt: 'Place Yes if the conclusion follows. Place No if it does not follow.',
    statements: [
      { id: 's1', text: 'No red token is transparent.' },
      { id: 's2', text: 'Some square tokens are wooden.' },
      { id: 's3', text: 'Every square token is red.' },
      { id: 's4', text: 'Some transparent tokens are square.' },
      { id: 's5', text: 'At least one wooden token exists.' },
    ],
    correct: { s1: 'Yes', s2: 'Yes', s3: 'No', s4: 'No', s5: 'Yes' },
    explanation: 'Each conclusion must follow from the three statements without adding assumptions.',
    statementExplanations: {
      s1: 'YES — Red tokens are wooden, and wooden tokens cannot be transparent.',
      s2: 'YES — Some square tokens are red and therefore wooden.',
      s3: 'NO — Only some square tokens are stated to be red.',
      s4: 'NO — Nothing establishes that a transparent square token exists.',
      s5: 'YES — The red square tokens are wooden, so at least one wooden token exists.',
    },
  },
  {
    id: 'fx-dm-02', section: 'DM', category: 'Logical Puzzles', renderer: 'single',
    prompt: 'A clinic schedules Ali before Bea, Bea before Chen, and Dia after Chen. Which order is possible?',
    options: [{ id: 'A', text: 'Bea, Ali, Chen, Dia' }, { id: 'B', text: 'Ali, Chen, Bea, Dia' }, { id: 'C', text: 'Ali, Bea, Chen, Dia' }, { id: 'D', text: 'Dia, Ali, Bea, Chen' }],
    correct: 'C', explanation: 'Only option C satisfies all three ordering rules.',
  },
  {
    id: 'fx-dm-03', section: 'DM', category: 'Probability', renderer: 'single',
    prompt: 'A bag contains 3 blue and 2 gold counters. What is the probability of drawing a gold counter?',
    options: [{ id: 'A', text: '2/3' }, { id: 'B', text: '2/5' }, { id: 'C', text: '3/5' }, { id: 'D', text: '1/5' }],
    correct: 'B', explanation: 'Two of the five counters are gold.',
  },
  {
    id: 'fx-dm-04-v2', section: 'DM', category: 'Venn Diagrams', renderer: 'single',
    prompt: 'In a group of 30 musicians, 16 play violin, 12 play piano and 6 play neither instrument. How many play both?',
    options: [{ id: 'A', text: '2' }, { id: 'B', text: '6' }, { id: 'C', text: '4' }, { id: 'D', text: '8' }],
    correct: 'C', explanation: '30 − 6 = 24 musicians play at least one instrument. The two circles count 16 + 12 = 28, so 28 − 24 = 4 musicians are in the overlap.',
  },
  {
    id: 'fx-dm-05', section: 'DM', category: 'Interpreting Information', renderer: 'yesno',
    stimulus: 'A survey of 120 commuters found that 72 used a train at least once that week, 54 used a bus, and 18 used neither. Some commuters used both services.',
    prompt: 'Place Yes if the conclusion follows. Place No if it does not follow.',
    statements: [
      { id: 's1', text: 'More than half of the commuters used a train.' },
      { id: 's2', text: 'Exactly 18 commuters used no public transport.' },
      { id: 's3', text: 'Every bus user also used a train.' },
      { id: 's4', text: 'At least one commuter used both services.' },
      { id: 's5', text: 'Fewer commuters used a bus than used a train.' },
    ],
    correct: { s1: 'Yes', s2: 'No', s3: 'No', s4: 'Yes', s5: 'Yes' },
    explanation: 'Use only the stated survey totals and the explicit fact that the groups overlap.',
    statementExplanations: {
      s1: 'YES — 72 is more than half of 120.',
      s2: 'NO — The survey says 18 used neither a train nor a bus, not that they used no form of public transport.',
      s3: 'NO — The overlap exists, but the passage does not say that every bus user was in it.',
      s4: 'YES — The final sentence explicitly says that some commuters used both.',
      s5: 'YES — 54 bus users is fewer than 72 train users.',
    },
  },
  {
    id: 'fx-qr-01', section: 'QR', category: 'Tables', renderer: 'table',
    prompt: 'How many more journeys were made by rail in April than in January?',
    table: { caption: 'Journeys by transport mode (thousands)', columns: ['Month', 'Bus', 'Rail', 'Cycle'], rows: [['January', '42', '31', '18'], ['February', '39', '35', '20'], ['March', '45', '37', '22'], ['April', '48', '44', '26']] },
    options: [{ id: 'A', text: '11,000' }, { id: 'B', text: '13,000' }, { id: 'C', text: '15,000' }, { id: 'D', text: '17,000' }],
    correct: 'B', explanation: '44,000 − 31,000 = 13,000 journeys.',
  },
  {
    id: 'fx-qr-02', section: 'QR', category: 'Percentages', renderer: 'single',
    prompt: 'A jacket priced at $120 is reduced by 25%. What is the sale price?',
    options: [{ id: 'A', text: '$30' }, { id: 'B', text: '$80' }, { id: 'C', text: '$90' }, { id: 'D', text: '$95' }],
    correct: 'C', explanation: '25% of $120 is $30, so the sale price is $90.',
  },
  {
    id: 'fx-qr-03-v2', section: 'QR', category: 'Rates', renderer: 'table',
    prompt: 'Which branch processed the most enrolments per hour?',
    table: { caption: 'Enrolments processed', columns: ['Branch', 'Enrolments', 'Hours'], rows: [['North', '120', '4'], ['South', '140', '5'], ['East', '135', '5'], ['West', '99', '3']] },
    options: [{ id: 'A', text: 'North' }, { id: 'B', text: 'South' }, { id: 'C', text: 'East' }, { id: 'D', text: 'West' }],
    correct: 'D', explanation: 'Divide each total by the hours worked. North processed 30 per hour, South 28, East 27 and West 33.',
  },
  {
    id: 'fx-qr-04', section: 'QR', category: 'Ratios', renderer: 'single',
    prompt: 'The ratio of red to blue tiles is 3:5. If there are 40 tiles, how many are red?',
    options: [{ id: 'A', text: '12' }, { id: 'B', text: '15' }, { id: 'C', text: '24' }, { id: 'D', text: '25' }],
    correct: 'B', explanation: 'Red tiles make up 3/8 of 40, which is 15.',
  },
  {
    id: 'fx-sjt-01', section: 'SJT', category: 'Appropriateness', renderer: 'sjt',
    stimulus: 'A student notices that a classmate has accidentally received a confidential email containing another student’s results.',
    prompt: 'The student should advise the classmate to delete the email and notify the sender.',
    options: [{ id: 'A', text: 'A very appropriate thing to do' }, { id: 'B', text: 'Appropriate, but not ideal' }, { id: 'C', text: 'Inappropriate, but not awful' }, { id: 'D', text: 'A very inappropriate thing to do' }],
    correct: 'A', explanation: 'This action limits further disclosure and alerts the person responsible for the error.',
  },
  {
    id: 'fx-sjt-02', section: 'SJT', category: 'Importance', renderer: 'sjt',
    stimulus: 'A team is deciding how to respond after a minor data-entry error delayed a client report.',
    prompt: 'How important is it to identify why the checking process did not catch the error?',
    options: [{ id: 'A', text: 'Very important' }, { id: 'B', text: 'Important' }, { id: 'C', text: 'Of minor importance' }, { id: 'D', text: 'Not important at all' }],
    correct: 'A', explanation: 'Understanding the process failure helps the team prevent recurrence.',
  },
  {
    id: 'fx-sjt-03', section: 'SJT', category: 'Appropriateness', renderer: 'sjt',
    stimulus: 'During a busy shift, a colleague appears overwhelmed and begins missing routine steps.',
    prompt: 'Offer immediate practical help and discreetly check whether they need a break.',
    options: [{ id: 'A', text: 'A very appropriate thing to do' }, { id: 'B', text: 'Appropriate, but not ideal' }, { id: 'C', text: 'Inappropriate, but not awful' }, { id: 'D', text: 'A very inappropriate thing to do' }],
    correct: 'A', explanation: 'Supportive, discreet action protects both the colleague and the quality of work.',
  },
  {
    id: 'fx-sjt-04', section: 'SJT', category: 'Importance', renderer: 'sjt',
    stimulus: 'Temporary Phase 1 fixture: a study group realises that its shared schedule has an incorrect room number for tomorrow’s session.',
    prompt: 'How important is it to correct the shared schedule before the session?',
    options: [{ id: 'A', text: 'Very important' }, { id: 'B', text: 'Important' }, { id: 'C', text: 'Of minor importance' }, { id: 'D', text: 'Not important at all' }],
    correct: 'A', explanation: 'Correcting the shared information promptly helps everyone reach the agreed place.',
  },
  {
    id: 'fx-sjt-05', section: 'SJT', category: 'Appropriateness', renderer: 'sjt',
    stimulus: 'Temporary Phase 1 fixture: a volunteer notices an unlabeled box blocking a frequently used corridor.',
    prompt: 'Move the box to a safe nearby position and tell the coordinator where it was placed.',
    options: [{ id: 'A', text: 'A very appropriate thing to do' }, { id: 'B', text: 'Appropriate, but not ideal' }, { id: 'C', text: 'Inappropriate, but not awful' }, { id: 'D', text: 'A very inappropriate thing to do' }],
    correct: 'A', explanation: 'The action removes an immediate obstruction while keeping the responsible person informed.',
  },
];

// Historic attempts store question IDs. Retain the original wording and keys
// for resume and grading only, outside all new practice and rehearsal lists.
export const legacyQuestions: PrivateQuestion[] = [
  {
    id: 'fx-vr-02', section: 'VR', category: 'T/F/CT', groupId: 'vr-a', renderer: 'tfct', stimulus: passageA,
    prompt: 'The programme had more than twice as many members after two years as it had when it began.',
    options: [{ id: 'True', text: 'True' }, { id: 'False', text: 'False' }, { id: "Can't Tell", text: "Can't Tell" }],
    correct: 'True', explanation: 'Twice 180 is 360, and the programme reached 460 members.',
  },
  {
    id: 'fx-vr-04', section: 'VR', category: 'T/F/CT', groupId: 'vr-a', renderer: 'tfct', stimulus: passageA,
    prompt: 'Most programme members attend the monthly workshops.',
    options: [{ id: 'True', text: 'True' }, { id: 'False', text: 'False' }, { id: "Can't Tell", text: "Can't Tell" }],
    correct: "Can't Tell", explanation: 'The passage states that workshops exist but gives no attendance figures.',
  },
  {
    id: 'fx-vr-05', section: 'VR', category: 'Reading Comprehension', groupId: 'vr-b', renderer: 'single', stimulus: passageB,
    prompt: 'What was the main observed difference between the streets?',
    options: [{ id: 'A', text: 'Tree-lined streets were cooler in the afternoon.' }, { id: 'B', text: 'Tree-lined streets had no traffic.' }, { id: 'C', text: 'Streets without trees were cooler after sunset.' }, { id: 'D', text: 'All streets had identical buildings.' }],
    correct: 'A', explanation: 'The study observed an average 2.4°C afternoon difference associated with mature trees.',
  },
  {
    id: 'fx-vr-07', section: 'VR', category: 'Reading Comprehension', groupId: 'vr-b', renderer: 'single', stimulus: passageB,
    prompt: 'What change is planned for the next study?',
    options: [{ id: 'A', text: 'Removing mature trees.' }, { id: 'B', text: 'Monitoring only after sunset.' }, { id: 'C', text: 'Using matched streets for longer.' }, { id: 'D', text: 'Measuring one neighbourhood.' }],
    correct: 'C', explanation: 'The final sentence specifies matched streets and a longer monitoring period.',
  },
  {
    id: 'fx-vr-08', section: 'VR', category: 'T/F/CT', groupId: 'vr-b', renderer: 'tfct', stimulus: passageB,
    prompt: 'The temperature difference was exactly 2.4°C on every afternoon measured.',
    options: [{ id: 'True', text: 'True' }, { id: 'False', text: 'False' }, { id: "Can't Tell", text: "Can't Tell" }],
    correct: 'False', explanation: 'The 2.4°C figure is explicitly described as an average, not a value observed every day.',
  },
  {
    id: 'fx-dm-04', section: 'DM', category: 'Venn Diagrams', renderer: 'single',
    prompt: 'Every violinist is a musician. Some musicians are teachers. Which statement must be true?',
    options: [{ id: 'A', text: 'Every teacher is a violinist.' }, { id: 'B', text: 'Some violinists are teachers.' }, { id: 'C', text: 'Every violinist is a musician.' }, { id: 'D', text: 'No musician is a teacher.' }],
    correct: 'C', explanation: 'Option C repeats the only universal relationship given.',
  },
  {
    id: 'fx-qr-03', section: 'QR', category: 'Charts', renderer: 'table',
    prompt: 'Which quarter had the highest combined total?',
    table: { caption: 'Quarterly enrolments', columns: ['Quarter', 'North', 'South', 'West'], rows: [['Q1', '120', '90', '80'], ['Q2', '140', '105', '95'], ['Q3', '135', '130', '110'], ['Q4', '150', '145', '125']] },
    options: [{ id: 'A', text: 'Q1' }, { id: 'B', text: 'Q2' }, { id: 'C', text: 'Q3' }, { id: 'D', text: 'Q4' }],
    correct: 'D', explanation: 'Q4 totals 420, higher than the total for every other quarter.',
  },
];

export const definitions: Definition[] = [
  ...(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((section) => ({
    id: `phase1-${section.toLowerCase()}-mock`, type: 'subtest' as const,
    label: `${section} Subtest Mock 1 — Phase 1 Rehearsal`, reference: `#P1${section}`,
    section, description: 'Temporary fixture mock for Phase 1 workflow verification.',
    durationSeconds: section === 'VR' ? 1320 : section === 'DM' ? 2100 : section === 'QR' ? 1560 : 1560,
    available: true, rehearsal: true,
  })),
  {
    id: 'phase1-full-rehearsal', type: 'full', label: 'Full Diagnostic Mock — Phase 1 Rehearsal', reference: '#P1FD',
    description: 'Four-section workflow using isolated temporary fixtures. This is not an official MedEntry mock.',
    durationSeconds: 600, available: true, rehearsal: true,
  },
  {
    id: 'official-definitions-phase2', type: 'full', label: 'Official Full Mock Definitions', reference: 'Phase 2',
    description: 'Unavailable until the authorised question bank and official definitions are integrated in Phase 2.',
    durationSeconds: 0, available: false, rehearsal: false,
  },
];

export function publicQuestion(question: PrivateQuestion) {
  const safe = { ...question } as Partial<PrivateQuestion>;
  delete safe.correct;
  delete safe.explanation;
  delete safe.statementExplanations;
  delete safe.polls;
  safe.assets = safe.assets?.filter((asset) => asset.role === 'question');
  return safe as PublicQuestion;
}

export function questionById(id: string) {
  return questions.find((question) => question.id === id) ?? legacyQuestions.find((question) => question.id === id);
}

export function questionIds(section: Section) {
  return questions.filter((question) => question.section === section).map((question) => question.id);
}

export function responseScore(correct: ResponseValue, response: ResponseValue | undefined) {
  if (response === undefined || response === '' || (typeof response === 'object' && Object.keys(response).length === 0)) return { earned: 0, possible: 1, state: 'unanswered' as const };
  if (typeof correct === 'string') return { earned: response === correct ? 1 : 0, possible: 1, state: response === correct ? 'correct' as const : 'incorrect' as const };
  if (typeof response !== 'object') return { earned: 0, possible: 1, state: 'incorrect' as const };
  const keys = Object.keys(correct);
  const hits = keys.filter((key) => response[key] === correct[key]).length;
  return { earned: hits / keys.length, possible: 1, state: hits === keys.length ? 'correct' as const : hits ? 'partial' as const : 'incorrect' as const };
}
