import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { TrainerId } from './model';
import { catalogue } from './catalogue';

const reading = ['speed reading guide', 'speed-reading-introduction-and-pitfalls/1'] as const;
const guides = {
  inference: ['Verbal Reasoning module', 'module/59'],
  'keyword-scanning': reading,
  'speed-reading': reading,
  syllogisms: ['Syllogisms guide', 'introduction-and-approach-to-syllogisms/1'],
  'venn-diagram': ['Venn diagram guide', 'introduction-venn-diagram-basics/1'],
  arithmetic: ['Mental maths guide', 'mental-maths-shortcuts/1'],
  'graph-table': ['fractions, percentages, decimals and ratios guide', 'fractions/1'],
  'numeric-keypad': ['calculator guide', 'using-the-ucat-calculator-effectively/1'],
} as const;

function Guide({ id }: { id: TrainerId }) {
  const [title, slug] = guides[id];
  return <a href={'https://masterucat.medentry.edu.au/ucat/learn/' + slug} target="_blank" rel="noopener noreferrer"
    title="Opens MedEntry in a new tab. Sign-in may be required.">{title} <ExternalLink size={13} aria-hidden /></a>;
}

function Glossary({ legacy }: { legacy: boolean }) {
  const terms = [
    ['All', 'Every member of the first group belongs to the second.'],
    ['Always', 'True on every occasion.'],
    ['Either', 'Exactly one of the two alternatives holds.'],
    ['Few', 'A small number, below half of the group.'],
    ['Majority', 'Strictly more than half of the group.'],
    ['Many', 'An unspecified number. You cannot assume it exceeds half.'],
    ['Most', 'More than half, with the exact number left open.'],
    ['None', 'The two groups share no members.'],
    ['Nothing', 'There is no item with the stated property.'],
    ['Not all', 'At least one member is an exception.'],
    ['Only', '“Only A are B” puts every B inside A. An A could still lie outside B.'],
    ['Some', legacy ? 'In this earlier round, at least one member qualifies. All may qualify.'
      : 'More than one but fewer than all. At least two members must qualify and at least one must be an exception.'],
    ['Unless', '“A unless B” guarantees A whenever B is false.'],
  ];
  return <dl aria-label="Syllogism terms">{terms.map(([word, meaning]) =>
    <div key={word}><dt>{word}</dt><dd>{meaning}</dd></div>)}</dl>;
}

function GraphHelp() {
  return <>
    <p>Work through each question in two steps.</p>
    <ol>
      <li>Find the relevant data. Check the row, period, units and scale before selecting the cells or bars. Select an item again to remove it.</li>
      <li>Calculate the answer. Estimate its size first, then check your calculation against the estimate. Round only at the end.</li>
    </ol>
    <p>For example, a rise from 80 to 100 is a gain of 20 on a starting value of 80. Divide 20 by 80 to get 25%. The reverse change is a fall of 20% because the starting value is now 100.</p>
    <ul>
      <li>Check whether the chart shows amounts or percentages.</li>
      <li>Look for totals that already include another category.</li>
      <li>Practise conversions with the <Guide id="graph-table" />.</li>
      <li>For longer calculations, see the <Guide id="numeric-keypad" />.</li>
      <li>Review shortcuts in the <Guide id="arithmetic" />.</li>
      <li>Build speed with the <Link to="/ucat/skill-trainers/arithmetic-trainer">arithmetic trainer</Link>.</li>
    </ul>
  </>;
}

export function TrainerTips({ id, legacy }: { id: TrainerId; legacy: boolean }) {
  return <div className="tr-tip-content">
    {id === 'graph-table' ? <GraphHelp /> : <>
      <p>{catalogue[id][3]} See the <Guide id={id} />.</p>
      {id === 'syllogisms' && <Glossary legacy={legacy} />}
    </>}
  </div>;
}
