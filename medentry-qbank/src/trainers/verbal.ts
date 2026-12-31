import type { Answers, Score, ScoringProps } from './model.js';
import { additionalReports } from './additionalReports.js';

function randomSource(seed: number) {
  // All text, order and answers are reproducible on resume, retry and review.
  let state = seed >>> 0;
  const index = (length: number) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ state >>> 15, 1 | state);
    x ^= x + Math.imul(x ^ x >>> 7, 61 | x);
    return Math.floor(((x ^ x >>> 14) >>> 0) * length / 0x100000000);
  };
  return {
    index,
    pick: <T>(items: readonly T[]) => items[index(items.length)],
    shuffle<T>(items: readonly T[]) {
      const result = [...items];
      for (let i = result.length - 1; i > 0; i--) {
        const j = index(i + 1);
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    },
  };
}

const towns = ['Eastbridge', 'Haverton', 'Mayfield', 'Dunford', 'Wintermere', 'Ridgemont', 'Athelby', 'Kingston', 'Fairhaven', 'Dalston', 'Grenville', 'Warwick'];
const names = ['Anna', 'Jonah', 'Amir', 'Suki', 'Lin', 'Max', 'Rani', 'Iris', 'Rosa', 'Eve', 'Marcus', 'Owen'];

// The two columns are independently necessary evidence. Present the general
// rules first and the observations later, so a prompt requires reading across
// the passage rather than spotting a pair of adjacent keywords.
interface Evidence {
  rule: string;
  observation: string;
  prompt: string;
  challenge: string;
  reason: string;
}

type Clue = Omit<Evidence, 'rule'>;
interface Story {
  lead: string;
  facts: Evidence[];
  detail: string[];
  distractions: string[];
  background: string[];
  clues: Clue[];
}

function inferenceSource(seed: number) {
  const random = randomSource(seed);
  const [a, b, c, d] = random.shuffle(names);
  const town = random.pick(towns);
  const day = random.pick(['Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  const year = 1910 + random.index(90);
  const limit = 6 + random.index(10);
  const landscape = random.pick(['mountain', 'harbour', 'forest', 'desert']);
  const theme = random.pick(['migration', 'industry', 'exploration', 'travel']);
  const workshops = random.pick(['pottery', 'weaving', 'woodcut', 'bookbinding']);
  const route = random.pick(['ridge', 'waterfall', 'valley', 'coastal']);
  const stories: Story[] = [
    {
      lead: `The annual exhibition at ${town} brings together paintings from private collections across the region.`,
      background: [
        'Visitors enter through a courtyard shared with the city library.',
        'The original stone floor is still visible in the entrance hall.',
        'A volunteer at the information desk lends out folding stools.',
      ],
      clues: [
        {
          observation: 'By the time the gallery opened its doors, the queue had already stretched beyond the last of the covered walkways.',
          prompt: 'Which sentence suggests that some visitors waited outdoors without shelter?',
          challenge: 'What suggests that the provision for people waiting under cover proved inadequate?',
          reason: 'The queue extended past the last shelter while the doors were still closed.',
        },
        {
          observation: `The printer had already dispatched the exhibition guides when a lender withdrew ${limit} small sketches from the show.`,
          prompt: 'What suggests the printed guides might list work that visitors cannot see?',
          challenge: 'Which detail casts doubt on the accuracy of a publication at the time of its distribution?',
          reason: 'The withdrawal came too late for the printer to amend the copies already sent out.',
        },
        {
          observation: `The museum doubled the number of evening tours on ${day} and every additional place has since been booked.`,
          prompt: 'Which sentence suggests that extra evening tours have been popular?',
          challenge: 'What suggests that expanding capacity outside normal hours has left no spare places?',
          reason: 'Bookings filled every new place even after the museum doubled its evening tours.',
        },
      ],
      facts: [
        {
          rule: `The curators place every painting completed before ${year} in the west wing.`,
          observation: `${a} lent a ${landscape} scene painted in ${year - 1 - random.index(20)}.`,
          prompt: `Which sentences establish where visitors will find the work lent by ${a}?`,
          challenge: `Which facts show that the ${landscape} scene must be exhibited in the west wing?`,
          reason: `The painting predates ${year}, so it belongs in the west wing.`,
        },
        {
          rule: 'A lender may attend the private opening only if a conservator has signed the condition report for their loan.',
          observation: `The only painting lent by ${b} still has an unsigned condition report.`,
          prompt: `What evidence shows that ${b} is currently ineligible to attend the private opening?`,
          challenge: 'Which sentences identify a lender who currently fails an administrative requirement for admission to the opening?',
          reason: 'A signed report is a necessary condition for a lender to attend. The only relevant report remains unsigned.',
        },
        {
          rule: 'The gallery reproduces all works depicting local landmarks on postcards for the museum shop.',
          observation: `The subject of the portrait supplied by ${c} is the mayor, seated in front of the town’s famous clock tower, a local landmark.`,
          prompt: `Which two sentences imply that the portrait supplied by ${c} will be available as a souvenir?`,
          challenge: 'What evidence shows that the setting of a portrait qualifies it for reproduction on a souvenir?',
          reason: 'The portrait includes a local landmark, which qualifies it for reproduction on a postcard.',
        },
      ],
      detail: [
        `The exhibition opens to the public on ${day}.`,
        `${d}, a volunteer guide, leads a discussion of ${theme} in the eastern gallery.`,
        'Last year the private opening took place in the grounds of the museum.',
        'The shop also stocks miniature reproductions of sculptures from the permanent collection.',
      ],
      distractions: [
        `The frame of the ${landscape} scene was made in ${year + 9}.`,
        `${b} has already signed the agreement allowing the gallery to photograph the loan.`,
        'A portrait of a former mayor appears on the cover of last year’s catalogue.',
      ],
    },
    {
      lead: `The outdoor club at ${town} has revised its arrangements for the coming season.`,
      background: [
        'Its members meet at the old station on the first Monday of each month.',
        'A small committee draws up the programme each autumn.',
        'The club newsletter carries a short report from each trip.',
      ],
      clues: [
        {
          observation: `The last bus leaves the trailhead ${limit + 5} minutes before the scheduled end of the sunset walk.`,
          prompt: 'Which sentence suggests that walkers who stay until the end will need another way home?',
          challenge: 'What suggests that completing a planned outing would rule out one means of returning?',
          reason: 'The last bus will already have left when the sunset walk is due to finish.',
        },
        {
          observation: 'The path beside the quarry is now wide enough for only one walker at a time.',
          prompt: 'What suggests that walkers cannot walk side by side near the quarry?',
          challenge: 'Which detail implies a constraint on the formation of a walking party?',
          reason: 'A path that admits only one walker at a time requires the group to go in single file.',
        },
        {
          observation: `Even after hiring all the tents in the village, the organisers are still looking for beds for ${limit} people on the camping trip.`,
          prompt: 'Which sentence suggests that local tent supplies were insufficient?',
          challenge: 'What suggests that exhausting a local resource failed to solve an accommodation problem?',
          reason: `The organisers hired every local tent and still need sleeping arrangements for ${limit} people.`,
        },
      ],
      facts: [
        {
          rule: `Groups with more than ${limit} walkers must take a second guide.`,
          observation: `The party led by ${a} includes ${limit + 1 + random.index(5)} walkers.`,
          prompt: `What evidence establishes that ${a} cannot guide the party alone?`,
          challenge: 'Which facts demonstrate that a particular party is large enough to require additional supervision?',
          reason: `The party exceeds the threshold of ${limit} walkers, triggering the requirement for another guide.`,
        },
        {
          rule: 'Only members who have completed the navigation course may borrow a satellite receiver.',
          observation: `${b} withdrew from the navigation course and has never completed it.`,
          prompt: `Which sentences establish that ${b} cannot borrow a satellite receiver?`,
          challenge: 'Which facts identify someone whose training history rules out access to an item of equipment?',
          reason: 'Enrolling without completing the course falls short of the requirement for borrowing a receiver.',
        },
        {
          rule: 'The club issues a full refund whenever a walk is cancelled because of flooding.',
          observation: `Floodwater forced ${c} to cancel the ${route} walk on ${day}.`,
          prompt: `What evidence guarantees that the people booked on the ${route} walk will get all their money back?`,
          challenge: 'Which sentences show that conditions on a route triggered a financial obligation for the club?',
          reason: 'The cancellation was caused by flooding, the specific circumstance covered by the refund policy.',
        },
      ],
      detail: [
        'The programme includes a series of overnight trips for experienced members.',
        `${d} demonstrated a new design of folding compass at the last meeting.`,
        'Members who cancel their own bookings in advance can usually claim a credit on a later walk.',
        'The club keeps its maps and emergency equipment in a cupboard at the railway station.',
      ],
      distractions: [
        `Last season the largest group led by ${a} comprised ${limit - 2} walkers.`,
        `${b} holds a certificate in first aid and has previously borrowed a compass.`,
        'The club is considering an insurance scheme to cover the cost of cancellations due to snow.',
      ],
    },
    {
      lead: `A former mill in ${town} now hosts a cooperative studio for artists and craftspeople.`,
      background: [
        'The building stands at a bend in the river.',
        'Workers once brought sacks of grain in through the tall green doors.',
        'One of the old millstones serves as a bench in the courtyard.',
      ],
      clues: [
        {
          observation: 'The new printing press was delivered in sections because its assembled frame was wider than every entrance to the mill.',
          prompt: 'Which sentence suggests the printing press had to be put together inside the building?',
          challenge: 'What suggests that the dimensions of the building dictated where a machine could be assembled?',
          reason: 'An assembled press could not fit through any entrance, so the sections had to be joined inside.',
        },
        {
          observation: `The potters now have to book the shared kiln ${limit} days ahead, even for a slot at midnight.`,
          prompt: 'What suggests there is strong demand for the kiln even late at night?',
          challenge: 'Which sentence implies that working at unusual hours offers little advantage when seeking access to equipment?',
          reason: `Even the midnight slot requires ${limit} days of advance booking.`,
        },
        {
          observation: 'When the roof lights were cleaned, the painters stopped switching on their lamps before lunch.',
          prompt: 'What suggests that cleaning the roof lights improved the natural light in the studio?',
          challenge: 'Which detail suggests that maintenance reduced reliance on artificial lighting?',
          reason: 'After the cleaning, painters managed the morning without their lamps.',
        },
      ],
      facts: [
        {
          rule: 'An artist receives a key to the studio upon completing a safety induction.',
          observation: `The artist ${a} completed the safety induction on ${day}.`,
          prompt: `What evidence shows that ${a} has received a key to the studio?`,
          challenge: 'What evidence identifies an artist who earned a studio key by meeting a safety requirement?',
          reason: 'The safety induction is complete, which triggers the issue of a key.',
        },
        {
          rule: `The studio pays tutors for a class only if at least ${limit} people attend.`,
          observation: `Only ${limit - 1} people turned up to the ${workshops} class taught by ${b}.`,
          prompt: `Which sentences explain why the studio will not pay ${b} for the class?`,
          challenge: 'Which sentences identify a tutor who missed out on payment because of low turnout?',
          reason: `Attendance fell one short of the minimum of ${limit} required for payment.`,
        },
        {
          rule: 'Every artist exhibiting in the spring showcase must contribute a piece to the annual auction.',
          observation: `Among the artists in the spring showcase is ${c}, a photographer whose latest series explores ${theme}.`,
          prompt: `Which two sentences show that ${c} must supply a work for sale?`,
          challenge: 'What evidence shows that participation in an exhibition entails a specific obligation for a photographer?',
          reason: 'Exhibiting in the spring showcase brings an obligation to contribute to the auction.',
        },
      ],
      detail: [
        `The oldest surviving plan of the mill dates from ${year}.`,
        'The ground floor is open to the public on weekends.',
        `${d} has been asked to run a second induction next month.`,
        'Profits from sales in the permanent shop go towards the cost of maintaining the building.',
      ],
      distractions: [
        `${a} also applied for a key to a storage locker at the mill.`,
        `A total of ${limit + 3} students had reserved a place in the ${workshops} class.`,
        'Photographers who volunteer to document the auction receive a small honorarium.',
      ],
    },
    {
      lead: `A group of editors in ${town} is assembling a digital archive of personal letters.`,
      background: [
        'The project began with a donation of family papers to the town library.',
        'Volunteers work at long tables in a former reading room.',
        'The library provides a cupboard for each batch of papers awaiting inspection.',
      ],
      clues: [
        {
          observation: 'Three envelopes filed under different surnames give the same return address and bear the same distinctive handwriting.',
          prompt: 'Which sentence suggests that one person may have addressed envelopes filed under several names?',
          challenge: 'What suggests that the filing system may obscure a common origin for several items?',
          reason: 'Matching handwriting and a shared address suggest a common sender despite the different filing names.',
        },
        {
          observation: 'On the scans of the thinnest sheets, writing from the reverse appears between the lines on the front.',
          prompt: 'What suggests that a reader of the scans might confuse text from opposite sides of a sheet?',
          challenge: 'Which detail suggests that a physical property of the originals complicates interpretation of the digital copies?',
          reason: 'Ink showing through thin paper puts text from both sides in a single image.',
        },
        {
          observation: `Readers in ${limit} countries requested copies during the first week of the project.`,
          prompt: 'Which sentence suggests that the project attracted international interest almost immediately?',
          challenge: 'What suggests that demand extended beyond national borders from an early stage?',
          reason: 'Requests had already arrived from several countries by the end of the first week.',
        },
      ],
      facts: [
        {
          rule: `A letter is available to the public only if it was written before ${year}.`,
          observation: `The envelope supplied by ${a} contained a letter written in ${year + random.index(12)}.`,
          prompt: `What evidence rules out public access to the letter supplied by ${a}?`,
          challenge: 'Which sentences show that a single document falls outside the date range for public consultation?',
          reason: `It was written in or after ${year}, outside the permitted period.`,
        },
        {
          rule: 'The editors commission a translation of every letter written in a language other than English.',
          observation: `The letter discovered by ${b} is written entirely in ${random.pick(['French', 'Italian', 'Welsh', 'Polish'])}.`,
          prompt: `Which sentences explain why a translator will be needed for the discovery made by ${b}?`,
          challenge: 'Which facts establish that the language of a particular document creates extra work for the editorial team?',
          reason: 'The letter falls within the translation policy because it is written in a language other than English.',
        },
        {
          rule: `Collections spanning at least ${limit} years are catalogued separately from the main series.`,
          observation: `The earliest and latest letters in the collection assembled by ${c} are dated ${year - 30} and ${year - 30 + limit + random.index(5)} respectively.`,
          prompt: `What evidence shows that the collection assembled by ${c} qualifies for its own catalogue?`,
          challenge: 'Which facts demonstrate that the time separating two documents affects how a collection is indexed?',
          reason: `The gap between the first and last letters meets the minimum span of ${limit} years.`,
        },
      ],
      detail: [
        'Nearly half of the project budget is devoted to preserving the original paper.',
        `${d} will introduce a new search facility on ${day}.`,
        'Printed copies of the index are available in the local library.',
        `The first online exhibition will explore the theme of ${theme}.`,
      ],
      distractions: [
        `The envelope supplied by ${a} bears a stamp first issued in ${year - 3}.`,
        `${b} has translated several historical novels into English.`,
        `It took ${c} just ${limit - 4} months to assemble the entire collection.`,
      ],
    },
  ];
  return { random, stories };
}

// Reproduce unversioned history exactly, including the order of random draws.
export function inferenceRound(seed: number, level: number) {
  const { random, stories } = inferenceSource(seed);
  const story = random.pick(stories);
  const extras = random.shuffle(story.detail).slice(0, Math.min(4, level));
  // Levels 5–7 replace direct prompts with paraphrases. Levels 8–10 add
  // plausible but irrelevant near-matches to a document, date or policy.
  if (level >= 8) extras.push(...random.shuffle(story.distractions).slice(0, level - 7));
  const paragraphs = [
    [story.lead, ...random.shuffle([...story.facts.map(fact => fact.rule), ...extras.slice(0, 2)])],
    random.shuffle([...story.facts.map(fact => fact.observation), ...extras.slice(2)]),
  ];
  const sentences = paragraphs.flat();
  const questions = random.shuffle(story.facts).map(({ rule, observation, prompt, challenge, reason }, index) => ({
    prompt: index < level - 4 ? challenge : prompt,
    reason,
    answers: [sentences.indexOf(rule), sentences.indexOf(observation)],
  }));
  return { questions, sentences, paragraphBreak: paragraphs[0].length };
}

// The passage, evidence indices and explanation travel together in both modes.
// Store only the seed and version, so review can reconstruct the same exercise.
export function inferenceItems(seed: number, level: number, version?: ScoringProps['inferenceVersion']) {
  if (version === undefined) {
    const { questions, sentences, paragraphBreak } = inferenceRound(seed, level);
    return questions.map(question => ({ ...question, sentences, breaks: [paragraphBreak] }));
  }
  const { random, stories } = inferenceSource(seed);
  const topics = random.shuffle(stories.map((_, topic) => topic)).slice(0, 3);
  const items = topics.map((topic, i) => {
    // Draw new names and dates without repeating a topic in this round.
    const story = i === 0 ? stories[topic] : inferenceSource(random.index(0x100000000)).stories[topic];
    const [first, middle, last] = random.shuffle(story.clues);
    const [intro, policy, report, closing] = random.shuffle(story.detail);
    const background = story.background.slice(0, i === 1 ? 2 : 3);
    const extras = random.shuffle(story.distractions).slice(0, Math.max(0, level - 7));
    const rules = random.shuffle([policy, ...story.facts.map(f => f.rule)]);
    const observations = random.shuffle([report, ...story.facts.map(f => f.observation), ...extras]);
    // Later levels can put the example before its rule. Keep the two
    // paragraphs separated so the answer still requires connecting ideas.
    const reverse = level >= 2 && random.index(3) < Math.min(level - 1, 2);
    const paragraphs = [
      [story.lead, ...background, first.observation],
      reverse ? observations : rules,
      random.shuffle([intro, middle.observation]),
      reverse ? rules : observations,
      random.shuffle([last.observation, closing]),
    ];
    const sentences = paragraphs.flat();
    const breaks = paragraphs.slice(1).map(p => sentences.indexOf(p[0]));
    const pair = i === 0 ? undefined : random.pick(story.facts);
    const fact = pair ?? random.pick(story.clues);
    const evidence = pair ? [pair.rule, pair.observation] : [fact.observation];
    return {
      sentences, breaks, answers: evidence.map(sentence => sentences.indexOf(sentence)),
      prompt: level >= 5 + i ? fact.challenge : fact.prompt,
      reason: fact.reason,
    };
  });
  if (version === 3) {
    // In v2 the single answer was always in paragraph one, three or five.
    // Swap it into any slot after the lead, leaving the paragraph lengths
    // and the two linked passages intact. Draw only after generating all
    // three items so older drafts and the other questions keep their order.
    const { sentences, answers } = items[0];
    const from = answers[0];
    const to = 1 + random.index(sentences.length - 1);
    [sentences[from], sentences[to]] = [sentences[to], sentences[from]];
    answers[0] = to;
  }
  return items;
}

// Original reading material. Keep the observation and the question in the same
// branch so changing a detail can never leave a stale answer in the exercise.
// The first choice is the keyed answer before the seed-specific shuffle.
function recall(paragraph: number, prompt: string, answer: string, ...distractors: [string, string, string]) {
  return { paragraph, prompt, answer, options: [answer, ...distractors] };
}

const reports = [
  {
    location: 'Tern',
    questions: [
      recall(0, 'What do the numbered posts indicate?', 'The edges of study plots', 'The height of the tide', 'The positions of nests', 'The safest walking route'),
      recall(1, 'What had informed the club’s original decisions?', 'Reports from beach visitors', 'The distribution of shells', 'A map of former nesting sites', 'Interviews with fishing crews'),
      recall(2, 'Why might visitors underestimate bird activity?', 'Their visits usually miss the busiest period', 'They are barred from the beach at midday', 'They cannot see across the dunes', 'They tend to count only rare species'),
      recall(2, 'What happened to the plots with most activity at dawn?', 'They were relatively quiet by noon', 'They stayed busy until the evening', 'They were submerged by breakfast', 'They were opened to walkers at noon'),
    ],
    terms: ['shorebird', 'remnant', 'post', 'visitor', 'plot', 'beach', 'club', 'footprint', 'boundary', 'walker', 'dune', 'road', 'breakfast', 'feeding', 'sign', 'dawn', 'movement'],
    phrases: ['wooden post', 'narrow plot', 'bird club', 'nesting area', 'busiest plot'],
    start: 'At the edge of Tern Bay, a line of wooden posts runs from the dunes to the water. Each carries a number. From the road the posts look like the remnants of a fence. In fact they mark the boundaries of a series of narrow plots used to study the movements of shorebirds.',
    context: 'Most visitors arrive after breakfast, when the beach has already been swept clean of footprints. For years the local bird club had relied on accounts from these visitors to decide where to place signs asking walkers to avoid nesting areas.',
    question: 'How did the team locate the birds?',
    alternatives: [
      ['By filming the beach', 'Cameras fixed to the tops of the posts took a photograph every minute. The team joined the images into a film and traced the paths of individual birds across the sand.'],
      ['By counting tracks', 'Before the tide turned, pairs of volunteers counted the tracks crossing each boundary. The distinctive shape of the prints allowed them to distinguish the birds of interest from the gulls that followed fishing boats.'],
      ['By listening for calls', 'Microphones recorded the calls made by feeding birds. A call reached the nearest post a fraction of a second before the others, a difference large enough to estimate its source.'],
      ['By watching from a shelter', 'From a shelter concealed in the dunes, observers used binoculars to note which plots the birds entered. A second observer kept a running record of movements between plots.'],
    ],
    end: 'The busiest plots at dawn were among the quietest by noon. The pattern explains why visitors so rarely saw birds in the places that the club now protects.',
  },
  {
    location: 'Bracken',
    questions: [
      recall(0, 'What is unusual about the display of the press?', 'The smallest press has the largest room', 'The largest press has no barrier', 'Visitors can operate the press', 'The press is concealed behind a screen'),
      recall(1, 'What helped explain the markings on the sheets?', 'A notebook offered at auction', 'An interview with a printer', 'A letter from the poet', 'An instruction plate on the press'),
      recall(1, 'When was the experiment conducted?', 'Shortly before the factory closed', 'At the opening of the museum', 'While the factory was being built', 'After the auction'),
      recall(2, 'Why does the author favour the present display?', 'It reveals the decisions behind the printing', 'It protects the poem from light', 'It takes up less space', 'It allows visitors to take home copies'),
    ],
    terms: ['sheet', 'corner', 'verse', 'wall', 'poem', 'visitor', 'machine', 'line', 'experiment', 'rail', 'apprentice', 'auction', 'factory', 'mark', 'judgement', 'museum', 'example', 'sequence'],
    phrases: ['pencil mark', 'smallest press', 'brass rail', 'tiny pencil mark', 'glass case'],
    start: 'A visitor to the old printing works in Bracken might reasonably wonder why its smallest press occupies the largest room. A brass rail keeps the public well away from the machine. Behind it, a whole wall is covered in sheets bearing the same four lines of verse.',
    context: 'One corner of each sheet bears a tiny pencil mark. An apprentice put it there to distinguish the sheets during an experiment that took place shortly before the factory closed. The marks only made sense after a notebook surfaced at an auction.',
    question: 'Which factor did the apprentice vary?',
    alternatives: [
      ['The texture of the paper', 'The apprentice used papers of different textures, from glossy stock to coarse wrapping sheets. Under a lens, each letter on the rougher stock breaks up into a series of tiny islands.'],
      ['The colour of the ink', 'The apprentice changed the colour of the ink between impressions. The blue and black samples now look almost identical, although the notebook describes the original blue as particularly vivid.'],
      ['The spacing between lines', 'The apprentice widened the gap between successive lines by inserting thin strips of lead. The lines at the foot of the last few pages barely fit inside the margins.'],
      ['The pressure of the press', 'The apprentice increased the pressure of the press a little with each impression. The final pages carry a relief deep enough for a visitor to read the poem by touch.'],
    ],
    end: 'The museum once displayed a single example of the poem in a glass case. Seeing the sequence in full gives a much better sense of how much judgement went into an apparently mechanical task.',
  },
  {
    location: 'Harrowgate',
    questions: [
      recall(0, 'What prompted the investigation?', 'A whisper could be clearer than a loud speech', 'The audience found the play too long', 'The actors had forgotten their lines', 'The theatre had just installed new speakers'),
      recall(1, 'How did listeners signal uncertainty?', 'By underlining their guesses', 'By raising a hand', 'By leaving gaps on the page', 'By asking for a repetition'),
      recall(1, 'What did the director mark on the plan?', 'Where each listener sat', 'Where each actor stood', 'Where the lights were positioned', 'Where each speech began'),
      recall(2, 'Which listeners still struggled with names that sounded alike?', 'Those in the gallery', 'Those behind the stage', 'Those in the orchestra pit', 'Those outside the auditorium'),
    ],
    terms: ['row', 'stage', 'auditorium', 'actor', 'director', 'guess', 'listener', 'plan', 'name', 'balcony', 'gallery', 'exercise', 'speech', 'sheet', 'list', 'production', 'whisper', 'volume', 'conclusion'],
    phrases: ['last row', 'full volume', 'new production', 'unfamiliar name', 'seating plan', 'fresh list'],
    start: 'From the last row of the Harrowgate theatre a whisper on stage is often easier to hear than a speech delivered at full volume. A company preparing a new production decided to investigate. The actors took turns reading a list of unfamiliar names to listeners scattered throughout the auditorium.',
    context: 'The listeners wrote down each name as they heard it. They had been asked to guess if uncertain and to underline any guesses. At the end of the morning the director collected the sheets and marked the location of each listener on a seating plan.',
    question: 'What change did the company test?',
    alternatives: [
      ['Hanging a curtain', 'For the second reading the crew hung a heavy curtain against the rear wall of the stage. It absorbed much of the sound that had previously bounced towards the audience.'],
      ['Raising the actors', 'For the second reading the actors stood on a raised platform. Even listeners in the balcony could now see the movements of their mouths quite clearly.'],
      ['Covering the seats', 'Before the second reading the crew draped blankets across the empty seats. The blankets were intended to reproduce some of the effects of a full audience on the sound in the room.'],
      ['Moving the scenery', 'For the second reading the crew shifted the painted scenery to either side of the stage. Its smooth surfaces formed a shallow funnel facing the centre of the auditorium.'],
    ],
    end: 'Errors became less frequent in the stalls, but listeners in the gallery still struggled with similar sounding names. The director asked the cast to repeat the exercise with a fresh list before drawing any conclusions.',
  },
  {
    location: 'Halden',
    questions: [
      recall(0, 'What feature can be seen from the bridge in summer?', 'A submerged gravel ridge', 'A ruined ferry terminal', 'A group of willow trees', 'A channel for canal boats'),
      recall(1, 'What was the historian looking for?', 'Another account with a more precise date', 'A new route across the river', 'An alternative to the footbridge', 'A way of lowering the water level'),
      recall(1, 'Who wrote the earliest published description mentioned?', 'A travelling naturalist', 'A local historian', 'A ferry passenger', 'A canal engineer'),
      recall(2, 'What did the discovery establish?', 'The island survived into the following century', 'The exact year the island disappeared', 'The ridge was once the island', 'The island was deliberately removed'),
    ],
    terms: ['island', 'river', 'resident', 'gravel', 'footbridge', 'summer', 'surface', 'ridge', 'stand', 'willow', 'historian', 'evidence', 'account', 'decade', 'survived', 'map', 'boat', 'discovery', 'explanation'],
    phrases: ['small island', 'narrow channel', 'travelling naturalist', 'second account', 'local historian', 'gravel ridge'],
    start: 'The earliest maps of the River Halden show a small island that disappears from later editions without explanation. The river is shallow here, and anyone crossing the footbridge in summer can see a ridge of gravel just below the surface. Some residents believe the ridge was once the island.',
    context: 'For decades the only published account of the island came from a travelling naturalist. He described a stand of willows and a narrow channel just wide enough for his boat. A local historian decided to find a second account that could be dated more precisely.',
    question: 'What did the historian find?',
    alternatives: [
      ['A ferry timetable', 'The breakthrough came in the form of a printed ferry timetable. Beside the departure times was a warning to passengers that the island landing could be used only when the river was low.'],
      ['A lease', 'A lease for a neighbouring farm listed the island as an additional parcel of grazing land. It even specified the number of sheep the tenant was permitted to keep there during the summer.'],
      ['A photograph', 'A photograph of the opening of the footbridge supplied the missing evidence. Behind a line of dignitaries stood a cluster of unmistakable willows completely surrounded by water.'],
      ['A survey diary', 'The diary of a surveyor who measured the river for a proposed canal contained a sketch of the island. Its position was given relative to two stone pillars that still stand on the bank.'],
    ],
    end: 'The discovery confirmed that the island survived into the following century. Precisely when it disappeared, and whether it coincided with the gravel ridge, remain open questions.',
  },
  {
    location: 'Westmere',
    questions: [
      recall(0, 'What are borrowers encouraged to return?', 'Part of their harvest', 'An annual membership fee', 'All their unused equipment', 'A sample of garden soil'),
      recall(1, 'Which group was most likely to return seeds?', 'First year members', 'Members with the largest gardens', 'Experienced gardeners', 'Growers of striped beans'),
      recall(1, 'What problem did interviews suggest?', 'Gardeners forgot which plants were part of the scheme', 'Gardeners had moved out of the valley', 'The packets contained the wrong seeds', 'The library had run out of beans'),
      recall(2, 'Why is the rise in returns difficult to interpret?', 'A long growing season also boosted yields', 'The library lost its membership list', 'The harvest failed that year', 'The rules for joining the scheme changed'),
    ],
    terms: ['seed', 'librarian', 'packet', 'borrower', 'harvest', 'spring', 'autumn', 'valley', 'member', 'garden', 'bean', 'plant', 'record', 'gardener', 'season', 'scheme', 'interview', 'membership'],
    phrases: ['vegetable seed', 'striped bean', 'experienced gardener', 'growing season', 'separate record'],
    start: 'A seed library in Westmere lends packets of vegetable seeds each spring. Borrowers are encouraged to return a small portion of their harvest in the autumn. The arrangement has kept several unusual varieties in circulation, including a striped bean once grown in gardens throughout the valley.',
    context: 'The librarians noticed that almost everyone returned seeds in the first year of membership. Among more experienced gardeners the rate was much lower. A series of interviews suggested that many of them had simply lost track of which plants belonged to the scheme.',
    question: 'What did the library give borrowers?',
    alternatives: [
      ['Coloured stakes', 'The next spring each borrower received a set of brightly coloured stakes to place at the ends of the rows. A small groove near the tip of each stake could hold the original seed packet.'],
      ['A garden notebook', 'Each borrower received a notebook with squared pages for drawing a plan of the garden. The inside cover had pockets for storing the empty packets until the end of the season.'],
      ['Printed labels', 'The librarians issued waterproof labels with the name of each variety printed in large type. Borrowers could tie them loosely to the base of the plants once the stems were strong enough.'],
      ['Separate pots', 'The library distributed a set of distinctive clay pots to each household. Gardeners could now grow a few plants for the library separately from the rest of their crop.'],
    ],
    end: 'Returns rose that autumn, although an exceptionally long growing season also produced a bumper harvest. The librarians plan to keep separate records for new and returning members next year.',
  },
  {
    location: 'Ellery',
    questions: [
      recall(0, 'What did the bells signal to workers?', 'The beginning of lunch', 'The start of a shift', 'The arrival of a ship', 'The end of the working day'),
      recall(1, 'Where did the workers’ recollections differ?', 'At the end of the second phrase', 'At the first note', 'Throughout the entire tune', 'At the start of the second phrase'),
      recall(1, 'What might explain the conflicting accounts?', 'A change during repairs to the tower', 'The presence of two different towers', 'A disagreement over the time of day', 'A change in the length of the lunch break'),
      recall(2, 'Which version does the town use at midday?', 'The one recalled by the oldest workers', 'The more recent version', 'An arrangement combining both versions', 'A new tune written by the musician'),
    ],
    terms: ['bell', 'shipyard', 'foundry', 'worker', 'obstacle', 'campaign', 'confidence', 'musician', 'town', 'signal', 'note', 'tune', 'harbour', 'tower', 'version', 'occasion', 'sound', 'phrase', 'sequence', 'performance'],
    phrases: ['lunch break', 'second phrase', 'former worker', 'oldest worker', 'midday performance', 'special occasion'],
    start: 'The bells of Port Ellery used to ring at noon, a signal to workers in the shipyards that their lunch break had begun. When the foundry closed, the bells fell silent. A campaign to restore them faced a curious obstacle. Nobody could agree on the order in which the notes had sounded.',
    context: 'Former workers could sing the tune with great confidence, but their versions differed at the end of the second phrase. A musician who grew up near the harbour suspected that a change had been made during repairs to the tower many years earlier.',
    question: 'Which source helped settle the disagreement?',
    alternatives: [
      ['A radio broadcast', 'An archivist found a recording of a radio broadcast made from the docks. Halfway through an interview with the harbour master the bells can be heard clearly above the sound of the wind.'],
      ['A music box', 'A miniature music box made to commemorate the opening of the shipyards supplied a clue. Its maker had engraved a note on the lid explaining that the pins reproduced the original sequence of bells.'],
      ['A rehearsal score', 'A score used by the local choir in rehearsals contained the tune in the margin. A dated annotation explained that the choir ended each outdoor performance by singing along with the bells.'],
      ['An instruction manual', 'The original instruction manual for the mechanism included a diagram showing the position of every peg on the rotating drum. The musician could read the sequence of notes straight from the diagram.'],
    ],
    end: 'The sequence agreed with the memories of the oldest workers. The town has since adopted it for the midday performance, leaving the more familiar recent version for special occasions.',
  },
];

const reportById = new Map([...reports, ...additionalReports].map(report => [report.location, report]));

export function validReportId(id: string) {
  return reportById.has(id);
}

// Use every topic before repeating one, then keep the most recent two
// thirds out of the draw. A restart also excludes the current draft.
export function nextReport(seed: number, history: readonly ScoringProps[], draft?: ScoringProps) {
  const seen = new Set<string>();
  const remember = (round: ScoringProps) => seen.add(round.reportId ?? randomSource(round.seed).pick(reports).location);
  if (draft) remember(draft);
  for (const round of history) {
    remember(round);
    if (seen.size === reportById.size) break;
  }
  const pool = [...reportById.keys()].filter(id => !seen.has(id));
  return randomSource(seed).pick(pool.length ? pool : [...seen].slice(Math.floor(reportById.size * 2 / 3)));
}

export function readingRound(seed: number, reportId?: string) {
  const random = randomSource(seed);
  // Consume the original topic draw even for pinned reports. This keeps
  // the observation, place names and answer order stable for old seeds.
  const legacy = random.pick(reports);
  const report = reportId === undefined ? legacy : reportById.get(reportId);
  if (!report) throw new Error('Unknown saved reading passage');
  const [answer, observation] = random.pick<(typeof report.alternatives)[number]>(report.alternatives);
  const location = random.pick(towns);
  const paragraphs = [report.start.replace(report.location, location), report.context, observation, report.end];
  const words = paragraphs.join(' ').split(/\s+/);
  const breaks = paragraphs.slice(0, -1).map((_, index) => paragraphs.slice(0, index + 1).join(' ').split(/\s+/).length);
  const questions = random.shuffle([
    ...random.shuffle(report.questions).slice(0, 3).map(item => ({
      prompt: item.prompt, answer: item.answer, choices: random.shuffle(item.options),
      evidence: item.paragraph === 2 ? 3 : item.paragraph,
    })),
    {
      prompt: report.question, answer,
      choices: random.shuffle(report.alternatives.map(([label]) => label)),
      evidence: 2,
    },
  ]);
  return { paragraphs, words, breaks, report, questions };
}

export function readingPace(level: number) {
  return { wpm: 180 + 30 * (level - 1), chunkSize: level < 5 ? 3 : level < 8 ? 4 : 5 };
}

export function readingDurationMs(seed: number, level: number, reportId?: string) {
  return Math.ceil(readingRound(seed, reportId).words.length * 60_000 / readingPace(level).wpm);
}

export function readingFrame(wordCount: number, level: number, elapsedMs: number) {
  const { wpm, chunkSize } = readingPace(level);
  const word = Math.max(0, elapsedMs) * wpm / 60_000;
  const first = Math.floor(word / chunkSize) * chunkSize;
  return { first, end: Math.min(wordCount, first + chunkSize), progress: Math.min(1, word / wordCount) };
}

// A group can wrap over several lines or straddle the gap between paragraphs.
// Leave some text above it without pushing the end of the group below the pane.
export function readingScrollDelta(height: number, firstTop: number, lastBottom: number) {
  const spare = Math.max(0, height - (lastBottom - firstTop));
  const margin = Math.min(48, height / 4, spare / 2);
  if (firstTop >= 0 && lastBottom + margin <= height) return 0;
  return firstTop - Math.min(height / 3, spare - margin);
}

function matches(words: string[], label: string) {
  const components = label.split(' ');
  return words.flatMap((_, start) => {
    const match = components.every((part, offset) => {
      const plural = /[^aeiou]y$/.test(part) ? part.slice(0, -1) + 'ies' :
        /(s|x|z|ch|sh)$/.test(part) ? part + 'es' : part + 's';
      return words[start + offset] === part || (offset === components.length - 1 && words[start + offset] === plural);
    });
    return match ? [start] : [];
  });
}

export function keywordRound(seed: number, level: number, reportId?: string) {
  const random = randomSource(seed ^ 0x7f19);
  const { words, breaks, report } = readingRound(seed, reportId);
  // Longer passages add related follow-up observations. Work out the targets
  // afterwards so repeated terms anywhere in the new text count too.
  const followUp: Record<string, string[]> = {
    Tern: [
      'The bird club has since asked early morning walkers to keep a record of the numbers on the wooden posts nearest to any birds they see.',
      'At high tide some plots disappear completely. Observers now write down the time of the tide and the distance of each sighting from the road.',
      'There was one unexpected benefit to the new signs. Visitors who usually arrived by bicycle began reporting a second nesting area beyond the last dune.',
    ],
    Bracken: [
      'A second notebook reached the museum last winter. The name on its cover belongs to the apprentice who kept the sheets in their original sequence.',
      'Several pages list the cost of paper alongside the hours spent at each machine. A pencil mark beside one entry appears to indicate a cancelled order.',
      'The museum has invited a visiting printer to demonstrate the experiment. Visitors will try to place copies of the sheets in order without looking at the marks.',
    ],
    Harrowgate: [
      'Before the second reading, an actor noticed that a curtain normally drawn across the rear of the stage had been left open during the exercise.',
      'The director asked half the listeners to change seats while the company adjusted the curtain. A new seating plan was printed for the afternoon session.',
      'An assistant then read the first list from the balcony. Several listeners recognised their earlier mistakes and laughed before they had time to write a single name.',
    ],
    Halden: [
      'The historian has begun comparing the maps with records of repairs to the footbridge. One entry mentions a landing place used by residents during a flood.',
      'A line of willows still stands on the far side of the river. Photographs taken from a boat show gravel at the base of the trees.',
      'Next summer a group of residents will measure the depth of the channel at regular intervals. They hope to compare their observations with the earliest account.',
    ],
    Westmere: [
      'Each packet now comes with a small card on which the borrower can record the date of planting and the size of the harvest.',
      'One gardener suggested growing the striped bean beside a familiar variety. This would give the librarians a rough comparison between gardens in different parts of the valley.',
      'The first interviews of the new season are due in spring. Members who have moved away can still send their records to the library by post.',
    ],
    Ellery: [
      'At the first performance several former workers stood outside the shipyard gates. One kept time by tapping the old lunch signal on a metal railing.',
      'The musician recorded the bells from a boat in the harbour. A faint echo of the final note can be heard just before the next phrase begins.',
      'The town now keeps copies of both versions in the tower. Beside them hangs a list of the special occasions on which the second tune is played.',
    ],
  };
  const extra = additionalReports.find(item => item.location === report.location)?.followUp ?? followUp[report.location];
  for (const paragraph of extra.slice(0, Math.floor((level - 1) / 3))) {
    breaks.push(words.length);
    words.push(...paragraph.split(' '));
  }
  const normalised = words.map(word => word.toLowerCase().replace(/[^a-z]/g, ''));
  const terms = random.shuffle(report.terms);
  const phrases = random.shuffle(report.phrases);
  const targets: { label: string; positions: number[]; size: number }[] = [];
  const starts = new Map<number, number>();
  const count = Math.min(6, 3 + Math.floor((level - 1) / 3));
  // Pick at most one multi-word target and never overlap two targets.
  for (const label of [...phrases.slice(0, 1), ...terms]) {
    const positions = matches(normalised, label);
    const size = label.split(' ').length;
    const indices = positions.flatMap(start => Array.from({ length: size }, (_, index) => start + index));
    if (!positions.length || indices.some(index => starts.has(index))) continue;
    targets.push({ label, positions, size });
    for (const start of positions) {
      for (let offset = 0; offset < size; offset++) starts.set(start + offset, start);
    }
    if (targets.length === count) break;
  }
  return { words, breaks, targets: random.shuffle(targets), starts };
}

function legacySelection(data: Answers, key: string, size: number) {
  const values = (data[key] || '').split(',').filter(value => /^\d+$/.test(value));
  return [...new Set(values.map(Number).filter(index => index < size))];
}

// Rendering and scoring must both reject a damaged saved list. Otherwise
// stripping an invalid entry can turn a corrupted answer into full marks.
export function selection(data: Answers, key: string, size = Number.MAX_SAFE_INTEGER) {
  const indices = legacySelection(data, key, size);
  return indices.join(',') === (data[key] ?? '') ? indices : [];
}

export function toggleSelection(selected: number[], index: number, maximum: number) {
  if (selected.includes(index)) return selected.filter(item => item !== index);
  return selected.length >= maximum ? selected : [...selected, index];
}

export function selectEvidence(selected: number[], index: number, required: number) {
  return required === 1 ? [index] : toggleSelection(selected, index, required);
}

export function evidenceSelection(data: Answers, key: string, size: number, required: number, version?: ScoringProps['inferenceVersion']) {
  if (version === undefined) return legacySelection(data, key, size);
  const indices = selection(data, key, size);
  return indices.length > required ? [] : indices;
}

export function exactEvidence(selected: number[], answers: number[]) {
  return selected.length === answers.length && answers.every(index => selected.includes(index));
}

// A saved selection may contain any word of a phrase, or multiple words
// from the same occurrence. Preserve unrelated words as visible mistakes.
export function keywordSelection(starts: ReadonlyMap<number, number>, indices: number[]) {
  return [...new Set(indices.map(i => starts.get(i) ?? i))];
}

export function keywordScore(round: ReturnType<typeof keywordRound>, indices: number[]) {
  const selected = keywordSelection(round.starts, indices);
  const expected = round.targets.flatMap(target => target.positions);
  const correct = expected.filter(start => selected.includes(start)).length;
  const incorrect = selected.filter(start => !expected.includes(start)).length;
  const total = expected.length;
  return {
    correct: Math.max(0, correct - incorrect),
    total,
    explanation: `You found ${correct} of ${total} matches. ${incorrect} incorrect selection${incorrect === 1 ? '' : 's'}. Each incorrect selection cancels one match.`,
  };
}

export function scoreVerbal({ id, seed, level, data, inferenceVersion, reportId }: ScoringProps): Score {
  if (id === 'keyword-scanning') {
    const round = keywordRound(seed, level, reportId);
    return keywordScore(round, selection(data, 'found', round.words.length));
  }
  if (id === 'inference') {
    const questions = inferenceItems(seed, level, inferenceVersion);
    const correct = questions.filter(({ answers, sentences }, i) => {
      const selected = evidenceSelection(data, `question-${i}`, sentences.length, answers.length, inferenceVersion);
      return exactEvidence(selected, answers);
    }).length;
    return { correct, total: questions.length, explanation: `You identified all the evidence for ${correct} of ${questions.length} questions. Each question earns one mark for a complete, correct selection.` };
  }
  const { questions } = readingRound(seed, reportId);
  const correct = questions.filter(({ answer }, i) => data[`question-${i}`] === answer).length;
  return { correct, total: questions.length, explanation: `You answered ${correct} of ${questions.length} questions correctly after reading at ${readingPace(level).wpm} words per minute.` };
}
