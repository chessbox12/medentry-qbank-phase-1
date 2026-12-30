import { describe, expect, it } from 'vitest';
import { studyPrompts, studyReply } from '../../src/studyGuide.js';
import { trainerIds } from '../../src/trainers/model.js';

describe('local study guide', () => {
  it.each(trainerIds)('opens the %s exercise and supports a follow-up example', id => {
    const reply = studyReply('Help me with ' + id);
    const example = studyReply('Show me an example', id);
    expect(reply.links[0].to).toBe('/ucat/skill-trainers/' + id + '-trainer');
    expect(example.links).toEqual(reply.links);
    expect(example.text).not.toEqual(reply.text);
  });
  it('keeps practice, full mocks, trainers and subtest history separate', () => {
    const first = (text: string) => studyReply(text).links[0].to;
    expect(first(studyPrompts[0])).toBe('/ucat/qbank/history/full-exam');
    expect(first('review a subtest mock')).toBe('/ucat/qbank/history/subtest');
    expect(first('How do I review a subtest?')).toBe('/ucat/qbank/history/subtest');
    expect(first('How do I continue a subtest mock?')).toBe('/ucat/qbank/history/subtest');
    expect(first('How do I view a graph of my trainer scores?')).toBe('/ucat/skill-trainers');
    expect(first('review my trainer rounds')).toBe('/ucat/skill-trainers');
    expect(first('review my practice mistakes')).toBe('/ucat/qbank/history');
    expect(first('Where are my bookmarks?')).toBe('/library/bookmarks');
    expect(first('Open error log')).toBe('/ucat/analytics/error-log');
    expect(first(studyPrompts[1])).toBe('/ucat/skill-trainers/inference-trainer');
  });
  it.each([
    ['Calculate 15% of 240', ' = 36'], ['What is 2.5 percent of 120?', ' = 3'], ['12 × -3', ' = -36'],
    ['1 ÷ 3', ' ≈ 0.333333333333'], ['0.1 + 0.2', ' = 0.3'], ['45 / 0', 'undefined'],
    ['-8 - -6', ' = -2'], ['7*9', ' = 63'],
    ['99999999 * 99999999', ' = 9999999800000001'], ['-1/-4', ' = 0.25'],
    ['What is the ratio of 2 to 3?', 'get 2 to 3'], ['ratio of 21 to 49', 'get 3 to 7'],
    ['ratio of 0 to 0', 'undefined'], ['0.000001 / 99999999', '≈ 1.00000e-14'],
  ])('evaluates the bounded calculation %s', (q, result) => {
    expect(studyReply(q).text).toContain(result);
  });
  it('does not echo arbitrary prompts, resolve supplied URLs or claim access to scores', () => {
    const input = 'https://example.test/other-path?q=88';
    for (const text of [input, '<img src=x>', '7+3;example()', 'a'.repeat(10_000), '']) {
      const reply = studyReply(text);
      expect(reply.links.every(link => /^\/(?:ucat|library)\//.test(link.to))).toBe(true);
      expect(reply.text).toContain('I can explain');
    }
    expect(studyReply('my scaled score').text).toContain('cannot establish');
  });
});
