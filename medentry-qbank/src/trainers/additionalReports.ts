// The fixed questions refer to the opening, context and conclusion respectively.
// Each alternative supplies the evidence for one further question.
function recall(paragraph: number, prompt: string, answer: string, ...distractors: [string, string, string]) {
  return { paragraph, prompt, answer, options: [answer, ...distractors] };
}

export const additionalReports = [
  {
    location: 'Upland',
    questions: [
      recall(0, 'Why was the telescope covered?', 'The students were testing what they could see unaided', 'The lens was being cleaned', 'The roof was leaking', 'The students had finished for the night'),
      recall(0, 'What did the students add to their charts?', 'Fainter stars they could see', 'The outline of the school', 'The names of the planets', 'The positions of the lamps'),
      recall(1, 'What made the teacher suspect that the lamps mattered?', 'The two groups faced different directions', 'One lamp went out during the first count', 'A student brought a brighter torch', 'The lamps came on after the first count'),
      recall(2, 'Why did the class plan to repeat the test?', 'A change in the clouds might have affected the result', 'The students had lost their charts', 'A lamp had been replaced', 'The groups had counted different parts of the sky'),
    ],
    terms: ['star', 'student', 'chart', 'lamp', 'count', 'sky', 'telescope', 'roof', 'school', 'group', 'class', 'teacher', 'square', 'playground', 'cloud', 'eye', 'night', 'result'],
    phrases: ['star chart', 'bright star', 'evening class', 'first count', 'thin cloud'],
    start: 'On the roof of a school in Upland, the telescope stayed under its cover. The evening class was testing how many stars students could see with the naked eye. Each star chart showed four bright stars forming a square. Students drew in any fainter stars they could see inside it.',
    context: 'When the teacher collected the star charts after the first count, one group had drawn twice as many stars as the other. Both groups had studied the same square of sky. Only the group with the lower count had faced the playground lamps.',
    question: 'How did the class keep the light from the lamps out of view for the second count?',
    alternatives: [
      ['By putting up a screen', 'For the second count the students stretched a dark sheet between two poles. The screen was just high enough to hide the lamps without blocking the square of sky.'],
      ['By switching off the lamps', 'The teacher called the caretaker, who switched off the playground lamps for ten minutes while the students made a second count from their original positions.'],
      ['By using cardboard tubes', 'For the second count each student looked through a wide cardboard tube. The rim cut out the light from the lamps while leaving all four bright stars in view.'],
      ['By moving behind a wall', 'The students moved to the far end of the roof for the second count. From there a low brick wall hid the lamps from both groups.'],
    ],
    end: 'The counts were much closer the second time. By then a thin cloud had drifted across the square, so the evening class decided to check the result on a clearer night.',
    followUp: [
      'On the next clear night the teacher took a spare star chart up to the roof and made a count before the students arrived.',
      'One student noticed a fifth bright star just outside the square. Several members of the class had included it in their first count.',
      'The school now lends out star charts at weekends. A note on the cover explains how to find the four bright stars from the playground.',
    ],
  },
  {
    location: 'Cairnwick',
    questions: [
      recall(0, 'What did the baker want to find out?', 'Which parts of the oven browned dough fastest', 'How much flour the bakery used', 'How long the rolls stayed fresh', 'Which shape customers preferred'),
      recall(1, 'Why did the apprentices use a drawing?', 'To record the original position of each roll', 'To calculate the cost of each batch', 'To choose a shape for the rolls', 'To plan a larger oven'),
      recall(1, 'What did the apprentices agree to keep the same for every roll?', 'The weight of the dough', 'The colour of the crust', 'The distance from the door', 'The number of marks on the base'),
      recall(2, 'What change did the bakery make after the test?', 'Turning the trays halfway through baking', 'Making the rolls smaller', 'Fitting a new oven door', 'Baking only one tray at a time'),
    ],
    terms: ['roll', 'oven', 'tray', 'baker', 'bakery', 'batch', 'crust', 'door', 'corner', 'apprentice', 'dough', 'weight', 'drawing', 'square', 'position', 'colour', 'test', 'bread'],
    phrases: ['bread roll', 'oven door', 'back corner', 'first batch', 'empty tray'],
    start: 'The first batch of bread rolls at the Cairnwick bakery usually included one roll with a crust so dark that the baker kept it for breakfast. She suspected a hot spot near the oven door. Two apprentices offered to find out where in the oven the dough browned fastest.',
    context: 'The apprentices weighed out equal portions of dough so that every bread roll began at the same weight. On a drawing of an empty tray they marked a square for each position. They needed a way to identify each roll after tipping the trays onto a rack.',
    question: 'How did the apprentices identify the rolls once they were on the rack?',
    alternatives: [
      ['By patterns of seeds', 'They pressed poppy seeds into the dough in different patterns. A copy of each pattern went into the corresponding square on the drawing before the trays went into the oven.'],
      ['By cuts in the dough', 'The apprentices made a different arrangement of shallow cuts on top of each roll. They drew the cuts in the matching square and found them easy to recognise after baking.'],
      ['By numbered paper discs', 'Each roll went into the oven on a little disc of baking paper bearing the number of its square. The discs stuck to the bases until the rolls cooled.'],
      ['By a photograph', 'Just before emptying each tray the apprentices took a photograph. The outlines of the baked rolls differed enough for them to match each roll on the rack to its image.'],
    ],
    end: 'The darkest crusts came from a back corner, well away from the oven door. Since the test the bakery has turned the trays halfway through baking, giving the first batch a more even colour.',
    followUp: [
      'The baker pinned the drawing above the scales. A brown stain on one of the squares marks the position of her usual breakfast roll.',
      'Next the apprentices tried a batch of small pies. The pastry in the same back corner of the oven took on colour first.',
      'A new apprentice has suggested testing the other oven. Its door opens at the side and an empty tray fits across it with little room to spare.',
    ],
  },
  {
    location: 'Mosslea',
    questions: [
      recall(0, 'Why did the coach focus on the handovers?', 'The runners were fast individually but lost time as a team', 'The team had dropped the baton in every race', 'The track had been shortened', 'The fastest runner had left the team'),
      recall(1, 'What marked the ends of the section being timed?', 'Two white lines', 'A pair of flags', 'Two starting blocks', 'A row of cones'),
      recall(1, 'When did the coach stop the watch?', 'When the baton crossed the second line', 'When the first runner entered the section', 'When the last runner left the track', 'When the waiting runner began to move'),
      recall(2, 'Why was the quickest handover left out of the results?', 'The exchange happened beyond the permitted area', 'The watch stopped early', 'The runners changed lanes', 'The baton touched the ground'),
    ],
    terms: ['runner', 'race', 'team', 'track', 'relay', 'baton', 'time', 'coach', 'handover', 'line', 'watch', 'pair', 'section', 'practice', 'club', 'finish', 'exchange', 'result'],
    phrases: ['relay team', 'white line', 'running club', 'short race', 'second line'],
    start: 'At the Mosslea running club the four fastest runners over a short race formed a relay team. Each could beat her opposite number from the neighbouring club, yet the relay team regularly finished behind its rivals. The coach wondered how much time the runners lost passing the baton.',
    context: 'At practice the coach drew two white lines across the track. Each pair had to pass the baton within that section. The coach started a watch as the baton crossed the first white line and stopped it as the baton crossed the second line.',
    question: 'What did the runners vary between attempts?',
    alternatives: [
      ['The signal to start moving', 'On the first attempt the waiting runner set off at a shout from her partner. On the next she watched for a raised hand instead. The pair repeated both signals several times.'],
      ['The hand receiving the baton', 'The waiting runner reached back with her left hand on one attempt and her right on the next. Each pair tried both ways before giving up the track to the others.'],
      ['The distance between runners at the start', 'The waiting runner set off when her partner reached a chalk mark. Between attempts the coach moved the mark to vary the gap between the two runners at that instant.'],
      ['The order of the runners', 'After three attempts the partners swapped places. The runner who had carried the baton into the section now waited to receive it, giving each runner a turn in both roles.'],
    ],
    end: 'The quickest handover took place just beyond the second line. The coach excluded that exchange from the results. Even so, by the finish of practice every pair had improved its time for a legal handover.',
    followUp: [
      'For the next practice the running club borrowed a second watch. A volunteer at the finish recorded a time for the whole relay team.',
      'The runners could see both white lines clearly on the dry track. After a shower the second line almost disappeared under a pool of water.',
      'At the final meeting each pair demonstrated a handover to younger members of the club. Several stayed to run a short race against the coach.',
    ],
  },
  {
    location: 'Elmwick',
    questions: [
      recall(0, 'What mistake did visitors often make?', 'They waited on the wrong side of the square', 'They paid for the same journey twice', 'They got off at the wrong market', 'They arrived after the final bus'),
      recall(0, 'What did the two buses have in common?', 'They carried the same route number', 'They left at the same time', 'They stopped at the same shelter', 'They took the same time to reach the market'),
      recall(1, 'Why did the designer recruit newcomers?', 'They had no local knowledge to guide them', 'They were willing to travel early', 'They could remember the old timetable', 'They had suggested the new design'),
      recall(2, 'What remained difficult with the revised map?', 'Finding the correct shelter after dark', 'Reading the route number in daylight', 'Working out the fare', 'Identifying the market on the map'),
    ],
    terms: ['loop', 'shelter', 'square', 'visitor', 'market', 'route', 'number', 'journey', 'map', 'designer', 'side', 'newcomer', 'volunteer', 'stop', 'direction', 'choice', 'dark', 'lighting'],
    phrases: ['bus shelter', 'market square', 'route number', 'revised map', 'short journey'],
    start: 'Two bus shelters face each other across the market square in Elmwick. Buses on both sides carry the same route number and travel round a loop in opposite directions. Visitors heading for the flower market often wait on the wrong side, turning a short journey into a tour of the suburbs.',
    context: 'A designer drew a revised map of the bus stops. To see whether the map could guide someone without local knowledge, she recruited newcomers to the town. Each volunteer stood in the market square and chose a bus shelter for the short journey to the flower market.',
    question: 'What feature did the designer add to the map?',
    alternatives: [
      ['Arrows along the route', 'On the revised map a row of arrows ran along each side of the road. The first arrow beside each stop showed which way a bus would leave the square.'],
      ['Pictures of nearby buildings', 'The designer sketched the buildings behind the two shelters. A clock above a shop door and the steps of a bank were easy to recognise from across the square.'],
      ['Travel times beside the stops', 'Beside each stop the designer printed the journey time to the flower market in minutes. The difference between the two numbers caught the attention of several volunteers.'],
      ['A list of the next stops', 'The designer put a short list beside each shelter on the map. It named the next three stops in order, starting with the first stop beyond the square.'],
    ],
    end: 'In daylight almost every volunteer made the right choice with the revised map. After dark several still struggled to find the correct shelter. The next trial will test better lighting on both sides of the square.',
    followUp: [
      'One newcomer pointed out that the last bus left the flower market well before dark in summer. The designer arranged an evening visit in winter.',
      'The first light went up above the bus shelter nearest the bank. From the opposite side of the square its reflection hid the route number.',
      'A group of visitors tried the revised map on a wet afternoon. One volunteer folded the paper twice to keep the market square in view.',
    ],
  },
  {
    location: 'Larchden',
    questions: [
      recall(0, 'Where did the weaver find the strongest blue?', 'Inside a folded hem', 'Along the top of the curtain', 'On the edge nearest the window', 'In a sketch of the hall'),
      recall(1, 'Why did the weaver keep a strip in a drawer?', 'To preserve an example of the original colour', 'To measure the depth of the drawer', 'To keep it damp', 'To hide a weaving mistake'),
      recall(1, 'What was common to all the strips?', 'They came from one piece of cloth', 'They hung in the same window', 'They had all been washed', 'They were all folded in half'),
      recall(2, 'What could the test establish?', 'How the samples compared after one summer', 'The age of the old curtains', 'The recipe for the original dye', 'How long the new curtains would last'),
    ],
    terms: ['curtain', 'cloth', 'weaver', 'hall', 'hem', 'blue', 'window', 'strip', 'colour', 'drawer', 'sample', 'summer', 'dye', 'piece', 'edge', 'test', 'band', 'light'],
    phrases: ['village hall', 'blue cloth', 'folded hem', 'original colour', 'old curtain'],
    start: 'When the old curtains came down in the village hall at Larchden, a weaver took one home to shorten it. Inside the folded hem she found a band of brilliant blue cloth. The rest of the curtain, including the edge nearest the window, was a pale grey.',
    context: 'Before choosing fabric for the village hall, the weaver cut strips from a single piece of new blue cloth. She kept one strip in a closed drawer as a record of the original colour. The remaining samples spent the summer in the light.',
    question: 'What differed between the samples exposed to light?',
    alternatives: [
      ['The direction the windows faced', 'The weaver hung one strip in each of four windows facing different directions. She chose rooms on the same floor and placed every strip at the same height above the sill.'],
      ['The time spent in daylight', 'Every morning the weaver hung the samples side by side. She took the first strip down at noon, the second in the afternoon and the last just before sunset.'],
      ['The material used as a lining', 'The weaver backed each strip with a different lining, from fine cotton to heavy wool. She hung them in one window with the blue cloth facing outwards.'],
      ['The number of washes', 'All the strips hung side by side in one window. The weaver washed one strip each week and another once a month, leaving a third unwashed throughout the test.'],
    ],
    end: 'In autumn the weaver laid each strip across the one from the drawer. She could compare the changes in colour over one summer. The test could tell her little about the life of a new curtain or the dye in the old curtains.',
    followUp: [
      'A second folded hem yielded a scrap of thread in almost the original colour. The weaver wound it round a card and labelled the card in pencil.',
      'At a meeting in the village hall, residents passed the samples along each row. Several people took a strip to the window for a closer look.',
      'A small piece of blue cloth now hangs beside the old curtain in the entrance. A fold at the top shields one edge from the light.',
    ],
  },
  {
    location: 'Kestrelton',
    questions: [
      recall(0, 'What earned points in the kite contest?', 'Keeping a kite inside a marked area of sky', 'Flying a kite higher than the others', 'Building the lightest frame', 'Launching a kite in the shortest time'),
      recall(1, 'Why did the teams take turns in quick succession?', 'To reduce the effect of changes in the wind', 'To let the judges change places', 'To keep the strings dry', 'To leave time for painting the frames'),
      recall(1, 'Who flew the kites during the trial?', 'The same pilot throughout', 'A different judge for each flight', 'The builder of each kite', 'Two members of each team'),
      recall(2, 'Why did the judges ask for another trial?', 'The leading kites had tied on points', 'One of the flags had fallen', 'A pilot had crossed the field', 'The wind had stopped before the last flight'),
    ],
    terms: ['kite', 'contest', 'flag', 'pilot', 'team', 'field', 'frame', 'point', 'wind', 'judge', 'trial', 'flight', 'sky', 'area', 'turn', 'bench', 'second', 'score'],
    phrases: ['box kite', 'red flag', 'first trial', 'marked area', 'leading kite'],
    start: 'At the annual kite contest in Kestrelton the highest flight rarely wins. From a bench at the edge of the field the judges look up between two red flags on tall poles. A team earns a point for every second its box kite stays in the marked area of sky between them.',
    context: 'For the first trial each team supplied a box kite built on an identical wooden frame. The same pilot flew every kite from a chalk circle on the field. The teams took turns in quick succession to give the wind as little time as possible to change.',
    question: 'Which part of the design did the teams experiment with?',
    alternatives: [
      ['The length of the tail', 'Each team cut a tail from the same roll of striped ribbon. The shortest tail was half the length of the frame, while the longest could wrap around it twice.'],
      ['The position of the string', 'The teams tied the flying string to different points along a loop of cord on the frame. Moving the knot even a little changed the angle of the kite in flight.'],
      ['The fabric covering the frame', 'One team covered the frame in silk and another chose a coarse cotton fabric. A third used the light nylon left over from a tent repair.'],
      ['The size of the openings', 'Each team cut round openings in the paper sides of its kite. The smallest holes were the size of a coin and the largest were wide enough to admit a hand.'],
    ],
    end: 'At the end of the first trial the two leading kites had exactly the same score. To break the tie the judges called for another trial, this time with the red flags closer together.',
    followUp: [
      'A gust snapped the string of a practice kite just before the next flight. The pilot found it resting against the fence at the far end of the field.',
      'One judge moved the bench so that the marked area of sky was clear of a tall tree. The teams agreed to the new position.',
      'After the contest the two leading kites went on display at the school. Beside each wooden frame hung a card showing the points earned in each trial.',
    ],
  },
];
