import type { PublicQuestion } from '../types';
import { QuestionText } from './QuestionText';

export function QuestionTable({ table, className }: {
  table: NonNullable<PublicQuestion['table']>;
  className?: string;
}) {
  return <table className={className}>
    <caption><QuestionText text={table.caption} /></caption>
    <thead><tr>{table.columns.map((column, index) =>
      <th key={index} scope="col"><QuestionText text={column} /></th>
    )}</tr></thead>
    <tbody>{table.rows.map((row, index) =>
      <tr key={index}>{row.map((cell, column) =>
        <td key={column}><QuestionText text={cell} /></td>
      )}</tr>
    )}</tbody>
  </table>;
}
