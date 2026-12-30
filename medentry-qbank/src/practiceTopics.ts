import type { ReviewQuestion } from './types.js';

// The third entry is the premise the prediction requires. The others are
// stronger claims or details that could be false without defeating it.
const argumentsByTopic = [
  ['Moving the last bus to 10 pm will let staff who finish work at 9:45 pm catch it.',
    'Every passenger on the bus works late.', 'At least some of those staff can reach the stop by 10 pm.',
    'The first bus leaves before 6 am.', 'The later service will cost less to run.',
    'If none of the staff can reach the bus in fifteen minutes, the change cannot help them.'],
  ['The gallery will attract new visitors by putting its exhibition guide online.',
    'The gallery owns its web server.', 'Some people who would otherwise stay away will be persuaded to visit by the online guide.',
    'Every current visitor reads the guide.', 'The exhibition will be extended.',
    'The guide must bring in someone who would not have come anyway. Existing visitors can ignore it.'],
  ['The station has one ticket machine. Adding an identical machine will allow the station to process more purchases per minute during the morning rush.',
    'Both machines will always have equal queues.', 'The two machines can process purchases at the same time.',
    'All customers pay in cash.', 'The new machine is faster than the old one.',
    'Each machine works at the same speed. If only one can process payments at a time, adding a machine cannot raise the maximum processing rate.'],
  ['The office processes the same number of applications each month. Replacing its paper forms with shorter online forms will reduce the total checking time by removing several checks.',
    'No applicant will ever make a mistake.', 'Any extra checks needed for the online system will take less time than the checks it removes.',
    'The number of applicants will fall.', 'All staff prefer the new forms.',
    'If the new checks consumed all the time saved, total checking time would not fall.'],
  ['The club can fund the entire trip from a single bake sale, provided it sells all 200 cakes.',
    'Every club member will buy a cake.', 'The money left after paying the sale costs will cover the cost of the trip.',
    'The club has held a bake sale before.', 'The trip is less expensive than last year.',
    'Selling out is insufficient unless the net proceeds cover the full cost.'],
  ['A new footbridge will reduce afternoon traffic by allowing some parents to walk to school instead of driving.',
    'All children live on the same side of the river.', 'Some parents who currently drive will use the bridge to walk instead.',
    'The bridge will also allow bicycles.', 'The school will finish later.',
    'If no driver switches to walking, the proposed reduction cannot follow from that change.'],
  ['Extending library hours on Saturdays will increase the number of distinct people who use the library each week.',
    'The library is closed on Sundays.', 'Some people using the extra hours would not otherwise visit that week.',
    'Every Saturday visitor will stay longer.', 'Most visitors borrow more than one book.',
    'If the same visitors merely change their visiting time, the weekly count of distinct people cannot rise.'],
  ['The theatre can keep ticket prices unchanged and cover the rent increase entirely by selling more seats.',
    'Tickets are cheaper than at every other theatre.', 'There is enough unsold capacity to generate the extra income required.',
    'Every performance is a musical.', 'The theatre has recently increased prices.',
    'If even selling every spare seat would fall short, extra ticket sales alone cannot pay the rent increase.'],
  ['The school can start its sports day an hour earlier without moving the venue or changing the date.',
    'It will be cooler in the morning.', 'The existing venue can be used at the proposed earlier time.',
    'The final event will finish before midday.', 'The school has hosted the event before.',
    'A venue unavailable at the earlier time rules out the proposal, irrespective of the weather or finish time.'],
  ['Giving shoppers a discount for bringing their own cups will reduce the number of disposable cups used each day.',
    'The shop sells only hot drinks.', 'The offer will change the cup choice of at least some customers who would use disposable cups.',
    'The shop will make a larger profit.', 'Every shopper already owns a reusable cup.',
    'If the discount only rewards customers who already bring cups, the proposed change cannot displace disposable cups.'],
  ['Adding captions to the training videos will allow recruits who cannot hear the narration to follow its instructions.',
    'All recruits have the same reading speed.', 'The captions will convey the instructions given in the narration.',
    'Recruits will never pause the videos.', 'Every video has a different narrator.',
    'If the instructions are missing from the captions, the captions cannot replace the narration for these recruits.'],
  ['Using the spare warehouse for storage will remove the need to rent any additional space this winter.',
    'The warehouse was built this year.', 'All the stock that needs extra space this winter will fit in the usable warehouse space.',
    'The warehouse is closer than the rented space.', 'Demand will remain exactly the same as last year.',
    'The claim is about avoiding all extra rental space. Even a small overflow would defeat it.'],
];

function choices(index: number, answer: string, alternatives: string[]) {
  const labels = [...alternatives];
  const position = (index * 3 + 1) % 4;
  labels.splice(position, 0, answer);
  return { correct: 'ABCD'[position], options: labels.map((text, i) => ({ id: 'ABCD'[i], text })) };
}

const earlierArguments = new Map([
  [2, { stimulus: 'Installing a second ticket machine will shorten the queue because two customers can buy tickets at once.',
    explanation: 'The proposed mechanism requires concurrent purchases. A second machine can help even if it is slower.' }],
  [3, { stimulus: 'Replacing paper forms with shorter online forms will reduce the total time spent checking applications.' }],
]);

export const assumptions: ReviewQuestion[] = argumentsByTopic.map(([stimulus, a, answer, b, c, explanation], i) => ({
  id: (earlierArguments.has(i) ? 'assumption-v2-' : 'assumption-v1-') + i,
  section: 'DM', category: 'Recognising Assumptions', renderer: 'single',
  stimulus, prompt: 'Which assumption must the argument make?', explanation,
  ...choices(i, answer, [a, b, c]),
}));

// Retain the original wording for a set opened before the revision.
export const earlierAssumptions = Array.from(earlierArguments, ([i, previous]) => ({
  ...assumptions[i], ...previous, id: 'assumption-v1-' + i,
}));

function quantitativeSet(n: number): ReviewQuestion[] {
  const result: ReviewQuestion[] = [];
  function add(key: string, category: string, prompt: string, answer: number, alternatives: number[],
    explanation: string, table?: ReviewQuestion['table'], suffix = '') {
    const label = (value: number) => value + suffix;
    result.push({
      id: 'topic-v1-' + key + '-' + n, section: 'QR', category, prompt,
      renderer: table ? 'table' : 'single', ...(table ? { table } : {}), explanation,
      ...choices(n + result.length, label(answer), alternatives.map(label)),
    });
  }
  const sites = ['Hill', 'Quay', 'Park', 'Lake'];
  const data = (caption: string, unit: string, values: number[]) => ({
    caption, columns: ['Site', unit], rows: values.map((v, i) => [sites[i], String(v)]),
  });
  const seats = 82 + 7 * n, off = 15 + n, join = 21 + 2 * n, change = 12 + 3 * n;
  const end = seats - off + join - change;
  add('notes', 'Effective Noteboard Use',
    `A train starts with ${seats} people. At Oak, ${off} leave and ${join} board. At Hill, ${change} leave. How many remain?`,
    end, [end + change, end - join, end + off],
    `Record each change with its sign. ${seats} − ${off} + ${join} − ${change} = ${end}.`);
  const total = 400 + 40 * n;
  const share = 21 + n;
  add('estimate', 'Eyeballing Data',
    `Roughly what percentage of the ${total} visits were made at Quay? Pick the nearest of these estimates.`,
    share, [share - 10, share + 10, share + 20],
    `Quay accounts for about ${share} out of every 100 visits. Divide its entry by ${total} and multiply by 100.`,
    data('Weekly visits', 'Visits', [100, Math.round(total * share / 100), 92 + n, total - 192 - n - Math.round(total * share / 100)]), '%');
  const packs = 120 + 24 * n;
  add('fractions', 'Fractions',
    `A shop sells a quarter of its ${packs} packs on Friday, then a third of the remainder on Saturday. How many packs are left?`,
    packs / 2, [packs / 4, packs * 5 / 12, packs * 3 / 4],
    `After Friday, 3/4 remain. After Saturday, 2/3 of those are left. Multiply ${packs} × 3/4 × 2/3 = ${packs / 2}.`);
  const hours = [7, 9, 6, 11];
  const rates = [28.5, 29.3, 27.1, 28.9].map((_, i, arr) => arr[(i + n) % 4] + n);
  const work = rates.map((r, i) => Math.round(r * hours[i]));
  const actual = work.map((w, i) => w / hours[i]);
  const winner = actual.indexOf(Math.max(...actual));
  result.push({
    id: 'topic-v1-calculator-' + n, section: 'QR', category: 'Rates', renderer: 'table',
    prompt: 'Which site completed the most orders per hour?',
    table: { caption: 'Packing shifts', columns: ['Site', 'Orders', 'Hours'], rows: sites.map((s, i) => [s, String(work[i]), String(hours[i])]) },
    options: sites.map((text, i) => ({ id: 'ABCD'[i], text })), correct: 'ABCD'[winner],
    explanation: 'Divide orders by hours before comparing. ' + sites.map((site, i) => site + ' ' + actual[i].toFixed(2)).join(', ') + '.',
  });
  const crates = 11 + n, capacity = 7 + n;
  add('logic', 'Logical Reasoning Principles',
    `A van holds ${capacity} crates. It must carry ${crates * capacity + 1} crates in total. What is the minimum number of loaded journeys?`,
    crates + 1, [crates, crates - 1, crates + 2],
    `${crates} full loads carry only ${crates * capacity} crates. The last crate needs one more journey.`);
  const mid = 21 + 2 * n;
  const scores = [mid + 9, mid - 3, mid, mid - 7, mid + 1];
  add('median', 'Mean/Median/Mode', `What is the median of these five scores? ${scores.join(', ')}.`,
    mid, [mid - 3, mid + 1, mid + 9], `In order the scores are ${[...scores].sort((a, b) => a - b).join(', ')}. The third score is ${mid}.`);
  const tickets = 32 + n * 3;
  add('mental', 'Mental Maths', `Each ticket costs $19. What is the total cost in dollars for ${tickets} tickets?`,
    tickets * 19, [tickets * 20, tickets * 19 + 10, tickets * 18],
    `Multiply by 20, then subtract one copy of ${tickets}. The total is $${tickets * 20} − $${tickets} = $${tickets * 19}.`);
  const start = 160 + 40 * n, delta = [5, 10, 15, 20][n % 4];
  const after = start * (100 + (n % 2 ? -delta : delta)) / 100;
  add('change', 'Percentage Increase/Decrease',
    `Orders changed from ${start} to ${after}. What was the percentage ${n % 2 ? 'decrease' : 'increase'}?`,
    delta, [delta + 5, delta + 10, delta + 15],
    `The change is ${Math.abs(start - after)}. Divide by the original ${start}, then multiply by 100 to get ${delta}%.`, undefined, '%');
  const price = 142 + n * 17, quantity = 23 + n, estimate = Math.round(price / 10) * 10 * Math.round(quantity / 10) * 10;
  add('round', 'Rounding/estimating',
    `A store orders ${quantity} monitors at $${price} each. Estimate the total in dollars by rounding both numbers to the nearest ten first.`,
    estimate, [estimate - 200, estimate + 200, estimate + 500],
    `The rounded numbers are ${Math.round(quantity / 10) * 10} and ${Math.round(price / 10) * 10}. Their product is ${estimate}.`);
  const speed = 52 + n * 4, minutes = 45 + n * 15;
  add('speed', 'Speed/Time/Distance',
    `A coach travels at a constant ${speed} km/h for ${minutes} minutes. How far does it travel in kilometres?`,
    speed * minutes / 60, [speed * (minutes + 15) / 60, speed * (minutes - 15) / 60, speed * (minutes + 30) / 60],
    `Convert minutes to hours, then multiply by speed. ${speed} × ${minutes}/60 = ${speed * minutes / 60} km.`);
  const bars = [35 + n, 63 + 2 * n, 40 - n, 24 + n];
  const diff = bars[1] - bars[3];
  add('bar', 'Stimulus - Graph (Bar or Line)', 'How many more parcels arrived at Quay than at Lake?',
    diff, [diff - 5, diff + 5, bars[1] + bars[3]], `Subtract the Lake bar from the Quay bar. ${bars[1]} − ${bars[3]} = ${diff}.`,
    data('Parcels delivered', 'Parcels', bars));
  const slices = [17 + n, 28 - n, 24 + n, 31 - n], members = 300 + 100 * n;
  const part = members * slices[2] / 100;
  add('pie', 'Stimulus - Graph (Pie)', `Of ${members} members, how many belong to Park?`,
    part, [part - members / 100, part + members / 100, members - part],
    `The Park slice is ${slices[2]}%. Multiply ${members} by ${slices[2]}/100 to get ${part}.`,
    data('Membership by site', 'Share (%)', slices));
  const packsNeeded = 13 + 3 * n;
  add('text', 'Stimulus - Text only',
    `A printer charges $12 to set up an order, then $4 for each booklet. How many booklets can be ordered for exactly $${12 + 4 * packsNeeded}?`,
    packsNeeded, [packsNeeded + 3, packsNeeded - 3, packsNeeded + 1],
    `Deduct the $12 setup fee, then divide the remaining $${packsNeeded * 4} by $4.`);
  const litres = 5 + n, ml = 125 + 25 * n;
  add('units', 'Unit Conversions', `A tank contains ${litres} litres of water. After ${ml} mL is removed, how many millilitres remain?`,
    1000 * litres - ml, [1000 * litres + ml, 1000 * litres, 1000 * litres - 2 * ml],
    `Convert litres to millilitres before subtracting. ${litres} × 1000 − ${ml} = ${1000 * litres - ml} mL.`);
  return result;
}

export const quantitativeTopics = Array.from({ length: 8 }, (_, i) => quantitativeSet(i));
