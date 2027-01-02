import { expect, test } from '@playwright/test';

const api = 'http://127.0.0.1:4173/api';

// Each case resets the database. Keep investigating after an isolated failure.
test.describe.configure({ mode: 'default' });

test.beforeEach(async ({ request }) => {
  expect((await request.post(`${api}/test/reset`)).ok()).toBeTruthy();
});

test('Short Practice keeps its original topic selection through SQLite submission and reload', async ({ request }) => {
  const categories = ['Syllogisms', 'Probability', 'Logical Puzzles'];
  const start = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'DM', categories, questionCount: 1, mode: 'untimed' },
  });
  expect(start.status()).toBe(201);
  const url = `${api}/attempts/${(await start.json()).id}`;
  expect((await request.post(url + '/submit')).ok()).toBe(true);
  const saved = await (await request.get(url)).json();
  expect(saved.review).toHaveLength(1);
  expect(saved.practiceFilter).toEqual({ all: false, categories });
});

test('Practice visit history accepts only validated saved positions and survives reloading the attempt', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'QR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json();
  expect(attempt.visitedIndexes).toEqual([0]);
  const url = `${api}/attempts/${attempt.id}`;
  for (const currentIndex of [3, 1, 3]) {
    const saved = await request.patch(url, { data: { currentIndex, visitedIndexes: [2] } });
    expect(saved.ok()).toBeTruthy();
  }
  expect((await request.patch(url, { data: { currentIndex: 4 } })).ok()).toBeFalsy();
  expect(await (await request.get(url)).json()).toMatchObject({ currentIndex: 3, visitedIndexes: [0, 3, 1], responses: {} });
  expect((await request.post(`${url}/submit`)).ok()).toBeTruthy();
  await request.patch(url, { data: { currentIndex: 2 } });
  expect(await (await request.get(url)).json()).toMatchObject({ status: 'submitted', visitedIndexes: [0, 3, 1] });
});

test('API accepts only loopback authority and loopback or absent origins', async ({ request }) => {
  const normal = await request.get(`${api}/health`);
  expect(normal.ok()).toBeTruthy();

  const loopbackOrigin = await request.get(`${api}/health`, { headers: { Origin: 'http://localhost:5173' } });
  expect(loopbackOrigin.ok()).toBeTruthy();

  const loopbackAuthority = await request.get(`${api}/health`, {
    headers: { Host: '[::1]:4173', 'X-Forwarded-Host': 'localhost:5173, 127.0.0.1:4173', Origin: 'https://[::1]:5173' },
  });
  expect(loopbackAuthority.ok()).toBeTruthy();

  const externalHost = await request.get(`${api}/health`, { headers: { Host: 'public-tunnel.example' } });
  expect(externalHost.status()).toBe(403);

  const forwardedExternalHost = await request.get(`${api}/health`, { headers: { 'X-Forwarded-Host': 'public-tunnel.example' } });
  expect(forwardedExternalHost.status()).toBe(403);

  const externalOrigin = await request.get(`${api}/health`, { headers: { Origin: 'https://public-tunnel.example' } });
  expect(externalOrigin.status()).toBe(403);

  const malformedOrigin = await request.get(`${api}/health`, { headers: { Origin: 'null' } });
  expect(malformedOrigin.status()).toBe(403);

  for (const host of [
    'public-tunnel.example@127.0.0.1',
    'localhost/path',
    'localhost?forwarded=public-tunnel.example',
    'localhost#public-tunnel.example',
    'localhost:99999',
    'localhost.',
    '127.0.0.1.public-tunnel.example',
  ]) {
    expect((await request.get(`${api}/health`, { headers: { Host: host } })).status()).toBe(403);
    expect((await request.get(`${api}/health`, { headers: { 'X-Forwarded-Host': host } })).status()).toBe(403);
  }

  for (const origin of [
    'http://public-tunnel.example@localhost:5173',
    'http://localhost:5173/path',
    'http://localhost:5173?forwarded=public-tunnel.example',
    'http://localhost:5173#public-tunnel.example',
    'http://localhost:99999',
    'https://localhost.public-tunnel.example',
  ]) {
    expect((await request.get(`${api}/health`, { headers: { Origin: origin } })).status()).toBe(403);
  }
});

test('API rejects foreign attempt mutations and indices outside the active section', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'VR', questionCount: 2, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  const attempt = await created.json() as { id: string; questionIds: { VR: string[] } };
  const foreignId = 'foreign-question-id';

  for (const data of [
    { response: { questionId: foreignId, value: 'A' } },
    { toggleFlag: foreignId },
    { flag: { questionId: foreignId, flagged: false } },
    { flag: null },
    { flag: { questionId: attempt.questionIds.VR[0], flagged: 'false' } },
    { flag: { questionId: attempt.questionIds.VR[0], flagged: true }, toggleFlag: attempt.questionIds.VR[0] },
    { reviewMeta: { questionId: foreignId, note: 'must not persist' } },
    { currentIndex: -1 },
    { currentIndex: 2 },
    { currentIndex: 0.5 },
  ]) {
    const rejected = await request.patch(`${api}/attempts/${attempt.id}`, { data });
    expect(rejected.status()).toBe(400);
  }

  const unchanged = await request.get(`${api}/attempts/${attempt.id}`);
  expect(await unchanged.json()).toMatchObject({ currentIndex: 0, responses: {}, flags: [], reviewMeta: {} });

  const validQuestionId = attempt.questionIds.VR[0];
  for (const flagged of [true, true, false, false]) {
    const replay = await request.patch(`${api}/attempts/${attempt.id}`, {
      data: { flag: { questionId: validQuestionId, flagged } },
    });
    expect(replay.ok()).toBeTruthy();
    expect(await replay.json()).toMatchObject({ flags: flagged ? [validQuestionId] : [] });
  }
  const valid = await request.patch(`${api}/attempts/${attempt.id}`, {
    data: {
      currentIndex: 1,
      response: { questionId: validQuestionId, value: 'A' },
      toggleFlag: validQuestionId,
      reviewMeta: { questionId: validQuestionId, note: 'in scope' },
    },
  });
  expect(valid.ok()).toBeTruthy();
  const persisted = {
    currentIndex: 1,
    visitedIndexes: [0, 1],
    responses: { [validQuestionId]: 'A' },
    flags: [validQuestionId],
    reviewMeta: { [validQuestionId]: { note: 'in scope' } },
  };
  expect(await valid.json()).toMatchObject(persisted);
  const rejected = await request.patch(`${api}/attempts/${attempt.id}`, {
    data: {
      response: { questionId: validQuestionId, value: 'B' },
      flag: { questionId: validQuestionId, flagged: false },
      reviewMeta: { questionId: validQuestionId, note: 'replacement' },
      currentIndex: 2,
    },
  });
  expect(rejected.status()).toBe(400);
  expect(await (await request.get(`${api}/attempts/${attempt.id}`)).json()).toMatchObject(persisted);
});

test('API rejects impossible answer payloads atomically while preserving valid partial DM progress', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'DM', questionCount: 2, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  const attempt = await created.json() as { id: string; questionIds: { DM: string[] } };
  const [statementQuestionId, nextQuestionId] = attempt.questionIds.DM;

  for (const value of [
    'Yes',
    {},
    { s1: 'Maybe' },
    { s1: 'Yes', unknown: 'No' },
    ['Yes'],
  ]) {
    const rejected = await request.patch(`${api}/attempts/${attempt.id}`, {
      data: {
        response: { questionId: statementQuestionId, value },
        toggleFlag: nextQuestionId,
        currentIndex: 1,
        reviewMeta: { questionId: statementQuestionId, note: 'must not persist' },
      },
    });
    expect(rejected.status()).toBe(400);
    expect(await rejected.json()).toEqual({ error: 'Choose a valid answer' });
  }

  const unchanged = await request.get(`${api}/attempts/${attempt.id}`);
  expect(await unchanged.json()).toMatchObject({ currentIndex: 0, responses: {}, flags: [], reviewMeta: {} });

  const partial = await request.patch(`${api}/attempts/${attempt.id}`, {
    data: { response: { questionId: statementQuestionId, value: { s1: 'Yes', s2: 'No' } } },
  });
  expect(partial.ok()).toBeTruthy();
  expect(await partial.json()).toMatchObject({ responses: { [statementQuestionId]: { s1: 'Yes', s2: 'No' } } });

  const value = { s1: 'No' };
  for (const response of [null, false, [], 'answer', {}, { value }, { questionId: statementQuestionId },
    ...['', ' ', 0, null, [statementQuestionId]].map(questionId => ({ questionId, value }))]) {
    const rejected = await request.patch(`${api}/attempts/${attempt.id}`, {
      data: {
        response, currentIndex: 1, elapsedSeconds: 18,
        flag: { questionId: nextQuestionId, flagged: true },
        reviewMeta: { questionId: statementQuestionId, note: 'must not persist' },
      },
    });
    expect(rejected.status()).toBe(400);
    expect(await rejected.json()).toEqual({ error: 'Choose a valid answer' });
  }
  const after = await request.get(`${api}/attempts/${attempt.id}`);
  expect(await after.json()).toMatchObject({
    currentIndex: 0, elapsedSeconds: 0, flags: [], reviewMeta: {},
    responses: { [statementQuestionId]: { s1: 'Yes', s2: 'No' } },
  });

  const unknownOption = await request.patch(`${api}/attempts/${attempt.id}`, {
    data: { response: { questionId: nextQuestionId, value: 'unknown-option' } },
  });
  expect(unknownOption.status()).toBe(400);
  expect(await unknownOption.json()).toEqual({ error: 'Choose a valid answer' });
});

test('API derives retry correctness from the persisted historical review snapshot', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  const attempt = await created.json() as {
    id: string;
    questionIds: { VR: string[] };
  };
  const questionId = attempt.questionIds.VR[0];

  const submittedResponse = await request.patch(`${api}/attempts/${attempt.id}`, {
    data: { response: { questionId, value: 'C' } },
  });
  expect(submittedResponse.ok()).toBeTruthy();
  const submitted = await request.post(`${api}/attempts/${attempt.id}/submit`);
  expect(submitted.ok()).toBeTruthy();
  const completed = await submitted.json() as { review: Array<{ id: string; correct: unknown }> };
  const historical = completed.review.find((question) => question.id === questionId);
  expect(historical).toBeDefined();

  const fixtureCorrect = historical!.correct;
  const originalResponse = fixtureCorrect;
  const resetResponse = await request.post(`${api}/test/reset`);
  expect(resetResponse.ok()).toBeTruthy();

  const recreated = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' },
  });
  const historicalAttempt = await recreated.json() as { id: string; questionIds: { VR: string[] } };
  const historicalQuestionId = historicalAttempt.questionIds.VR[0];
  expect(historicalQuestionId).toBe(questionId);
  expect((await request.patch(`${api}/attempts/${historicalAttempt.id}`, {
    data: { response: { questionId, value: originalResponse } },
  })).ok()).toBeTruthy();
  expect((await request.post(`${api}/attempts/${historicalAttempt.id}/submit`)).ok()).toBeTruthy();

  const changedCorrect = originalResponse === 'A' ? 'B' : 'A';
  expect((await request.post(`${api}/test/review-correct/${historicalAttempt.id}`, {
    data: { questionId, correct: changedCorrect },
  })).ok()).toBeTruthy();

  const retried = await request.post(`${api}/attempts/${historicalAttempt.id}/retry`);
  expect(retried.status()).toBe(201);
  const retryAttempt = await retried.json() as { mode: string; questionIds: { VR: string[] } };
  expect(retryAttempt.mode).toBe('untimed');
  expect(retryAttempt.questionIds.VR).toEqual([questionId]);
});

test('SQLite History withholds a contradicted score and recovers when its review is readable again', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  const { id, questions } = await created.json();
  const questionId = questions[0].id;
  const [first, second] = questions[0].options;
  const url = `${api}/attempts/${id}`;
  expect((await request.patch(url, { data: { response: { questionId, value: first.id } } })).ok()).toBe(true);
  expect((await request.post(url + '/submit')).ok()).toBe(true);
  const original = await (await request.get(url)).json();
  const key = original.review[0].correct;
  const history = async () => {
    const data = await (await request.get(`${api}/bootstrap`)).json();
    return data.attempts.find((item: { id: string }) => item.id === id);
  };
  const setKey = async (correct: string) => {
    expect((await request.post(`${api}/test/review-correct/${id}`, { data: { questionId, correct } })).ok()).toBe(true);
  };
  expect((await history()).score).toEqual(original.score);
  await setKey(key === first.id ? second.id : first.id);
  expect(await history()).not.toHaveProperty('score');
  await setKey('not-an-option');
  expect(await history()).not.toHaveProperty('score');
  const unreadable = await (await request.get(url)).json();
  expect(unreadable).not.toHaveProperty('review');
  expect(unreadable).not.toHaveProperty('score');
  await setKey(key);
  expect((await history()).score).toEqual(original.score);
  expect((await (await request.get(url)).json()).responses).toEqual(original.responses);
});

test('API does not change submitted untimed duration', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  const attempt = await created.json() as { id: string };

  const active = await request.patch(`${api}/attempts/${attempt.id}`, { data: { elapsedSeconds: 17 } });
  expect(active.ok()).toBeTruthy();
  expect((await active.json()).elapsedSeconds).toBe(17);

  const submittedResponse = await request.post(`${api}/attempts/${attempt.id}/submit`);
  expect(submittedResponse.ok()).toBeTruthy();
  const submitted = await submittedResponse.json() as { elapsedSeconds: number; submittedAt: string; score: unknown };

  const ignoredMutation = await request.patch(`${api}/attempts/${attempt.id}`, { data: { elapsedSeconds: 999 } });
  expect(ignoredMutation.ok()).toBeTruthy();
  expect((await ignoredMutation.json()).elapsedSeconds).toBe(17);

  const persistedResponse = await request.get(`${api}/attempts/${attempt.id}`);
  expect(persistedResponse.ok()).toBeTruthy();
  const persisted = await persistedResponse.json() as { elapsedSeconds: number; submittedAt: string; score: unknown };
  expect(persisted.elapsedSeconds).toBe(17);
  expect(persisted.submittedAt).toBe(submitted.submittedAt);
  expect(persisted.score).toEqual(submitted.score);
});

test('API rejects mismatched activity and mock-definition contracts', async ({ request }) => {
  const invalid = [
    { activityType: 'unknown', definitionId: 'phase1-full-rehearsal' },
    { activityType: 'practice', section: 'VR', definitionId: 'phase1-full-rehearsal' },
    { activityType: 'subtest', definitionId: 'phase1-full-rehearsal' },
    { activityType: 'full', definitionId: 'phase1-vr-mock' },
    { activityType: 'subtest', definitionId: 'phase1-vr-mock', section: 'DM' },
    { activityType: 'full', definitionId: 'phase1-full-rehearsal', section: 'VR' },
    { activityType: 'subtest', definitionId: 'phase1-vr-mock', mode: 'untimed' },
    { activityType: 'practice', section: 'VR', categories: 'Reading Comprehension' },
    { activityType: 'practice', section: 'VR', retryQuestionIds: 'fx-vr-01' },
  ];

  for (const data of invalid) expect((await request.post(`${api}/attempts`, { data })).status()).toBe(400);
  const bootstrap = await request.get(`${api}/bootstrap`);
  expect((await bootstrap.json()).attempts).toEqual([]);

  const valid = await request.post(`${api}/attempts`, { data: { activityType: 'subtest', definitionId: 'phase1-vr-mock' } });
  expect(valid.status()).toBe(201);
  expect(await valid.json()).toMatchObject({ activityType: 'subtest', definitionId: 'phase1-vr-mock', section: 'VR', mode: 'timed' });
});

test('API records a lazily observed timed expiry at its deadline', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, { data: { activityType: 'subtest', definitionId: 'phase1-vr-mock' } });
  expect(created.status()).toBe(201);
  const active = await created.json() as { id: string };

  const forcedExpiry = await request.post(`${api}/test/expire/${active.id}`);
  expect(forcedExpiry.ok()).toBeTruthy();
  const { deadline } = await forcedExpiry.json() as { deadline: number };
  const expiredResponse = await request.get(`${api}/attempts/${active.id}`);
  expect(expiredResponse.ok()).toBeTruthy();
  const expired = await expiredResponse.json() as { status: string; submittedAt: string; updatedAt: string };

  expect(expired.status).toBe('submitted');
  expect(expired.submittedAt).toBe(new Date(deadline).toISOString());
  expect(expired.updatedAt).toBe(expired.submittedAt);
});

test('Practice holds a quit set across a deadline and still denies late answers', async ({ request }) => {
  const data = { activityType: 'practice', section: 'VR', mode: 'timed', questionCount: 1 };
  const a = await (await request.post(`${api}/attempts`, { data })).json();
  expect((await request.post(`${api}/test/expire/${a.id}`)).ok()).toBeTruthy();
  const quit = { reserveQuestions: true, currentIndex: 0 };
  const questionId = a.questionIds.VR[0];
  const saveUrl = `${api}/attempts/${a.id}`;
  expect((await request.patch(saveUrl, { data: { ...quit, response: { questionId, value: 'A' } } })).status()).toBe(400);
  const held = await request.patch(saveUrl, { data: quit });
  expect(held.ok()).toBeTruthy();
  expect(await held.json()).toMatchObject({ status: 'active', responses: {}, flags: [], mode: 'timed' });
  const next = await (await request.post(`${api}/attempts`, { data })).json();
  expect(next.questionIds.VR).toHaveLength(1);
  expect(next.questionIds.VR).not.toContain(questionId);
});

test('expired timed Practice waits for an explicit switch or grading decision', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
  });
  expect(created.status()).toBe(201);
  const active = await created.json() as { id: string };

  expect((await request.post(`${api}/test/expire/${active.id}`)).ok()).toBeTruthy();
  const expiredResponse = await request.get(`${api}/attempts/${active.id}`);
  expect(expiredResponse.ok()).toBeTruthy();
  const expired = await expiredResponse.json() as { status: string; mode: string; deadline: number; submittedAt: string | null };
  expect(expired).toMatchObject({ status: 'active', mode: 'timed', submittedAt: null });
  expect(expired.deadline).toBeLessThanOrEqual(Date.now());

  const switchedResponse = await request.post(`${api}/attempts/${active.id}/switch-to-untimed`);
  expect(switchedResponse.ok()).toBeTruthy();
  const switched = await switchedResponse.json() as { status: string; mode: string; deadline: number | null; elapsedSeconds: number };
  expect(switched).toMatchObject({ status: 'active', mode: 'untimed', deadline: null });
  expect(switched.elapsedSeconds).toBeGreaterThan(0);
  expect((await request.post(`${api}/attempts/${active.id}/switch-to-untimed`)).status()).toBe(400);
});

test('expired timed Practice accepts an in-flight mutation but rejects mutations initiated after its deadline', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
  });
  expect(created.status()).toBe(201);
  const active = await created.json() as { id: string; questionIds: { VR: string[] } };
  const [firstQuestionId, secondQuestionId, thirdQuestionId] = active.questionIds.VR;

  const forcedExpiry = await request.post(`${api}/test/expire/${active.id}`);
  expect(forcedExpiry.ok()).toBeTruthy();
  const { mutationCutoff } = await forcedExpiry.json() as { mutationCutoff: number };

  const initiatedBeforeExpiry = await request.patch(`${api}/attempts/${active.id}`, {
    data: {
      mutationInitiatedAt: mutationCutoff - 1,
      response: { questionId: secondQuestionId, value: 'A' },
      toggleFlag: secondQuestionId,
      currentIndex: 1,
    },
  });
  expect(initiatedBeforeExpiry.ok()).toBeTruthy();
  expect(await initiatedBeforeExpiry.json()).toMatchObject({
    status: 'active',
    mode: 'timed',
    currentIndex: 1,
    responses: { [secondQuestionId]: 'A' },
    flags: [secondQuestionId],
  });

  for (const data of [
    {
      mutationInitiatedAt: mutationCutoff + 1,
      response: { questionId: thirdQuestionId, value: 'B' },
      toggleFlag: thirdQuestionId,
      currentIndex: 2,
      reviewMeta: { questionId: firstQuestionId, note: 'must be rejected atomically' },
    },
    { currentIndex: 2 },
  ]) {
    const rejected = await request.patch(`${api}/attempts/${active.id}`, { data });
    expect(rejected.status()).toBe(400);
    expect(await rejected.json()).toEqual({
      error: 'This timed Practice attempt has expired. Choose untimed mode or submit for grading before changing answers.',
    });
  }

  const unchangedResponse = await request.get(`${api}/attempts/${active.id}`);
  expect(unchangedResponse.ok()).toBeTruthy();
  const unchanged = await unchangedResponse.json() as { updatedAt: string };
  expect(unchanged).toMatchObject({
    status: 'active',
    mode: 'timed',
    currentIndex: 1,
    responses: { [secondQuestionId]: 'A' },
    flags: [secondQuestionId],
    reviewMeta: {},
  });

  const finalSubmissionSnapshot = await request.patch(`${api}/attempts/${active.id}`, {
    data: { mutationInitiatedAt: mutationCutoff + 1, currentIndex: 1 },
  });
  expect(finalSubmissionSnapshot.ok()).toBeTruthy();
  expect(await finalSubmissionSnapshot.json()).toMatchObject({ currentIndex: 1, updatedAt: unchanged.updatedAt });

  const reviewOnly = await request.patch(`${api}/attempts/${active.id}`, {
    data: {
      mutationInitiatedAt: mutationCutoff + 1,
      reviewMeta: { questionId: firstQuestionId, note: 'review metadata remains independent' },
    },
  });
  expect(reviewOnly.ok()).toBeTruthy();
  expect(await reviewOnly.json()).toMatchObject({
    reviewMeta: { [firstQuestionId]: { note: 'review metadata remains independent' } },
  });

  const submitted = await request.post(`${api}/attempts/${active.id}/submit`);
  expect(submitted.ok()).toBeTruthy();
  expect(await submitted.json()).toMatchObject({ status: 'submitted' });
});

test('API holds the exact unfinished Practice IDs on explicit Quit only and releases on clear', async ({ request }) => {
  const data = { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' };
  const start = () => request.post(`${api}/attempts`, { data });
  const state = async () => (await request.get(`${api}/bootstrap`)).json();
  const first = await (await start()).json();
  const save = (reserveQuestions: boolean, currentIndex: number) =>
    request.patch(`${api}/attempts/${first.id}`, { data: { currentIndex, reserveQuestions } });
  expect((await save(true, 99)).status()).toBe(400);
  expect((await state()).practiceAvailability?.VR).toBeUndefined();
  expect((await save(true, 1)).ok()).toBeTruthy();
  const current = await state();
  expect(current.practiceAvailability.VR.count).toBe(4);
  expect(current.fixtureCounts.VR).toBe(8);
  const second = await (await start()).json();
  expect(new Set([...first.questionIds.VR, ...second.questionIds.VR]).size).toBe(8);
  expect((await request.patch(`${api}/attempts/${second.id}`, { data: { currentIndex: 0, reserveQuestions: true } })).ok()).toBeTruthy();
  expect((await state()).practiceAvailability.VR.count).toBe(0);
  expect((await start()).status()).toBe(400);
  expect((await request.delete(`${api}/attempts/${first.id}`)).ok()).toBeTruthy();
  expect((await (await start()).json()).questionIds.VR).toEqual(first.questionIds.VR);
});

test('A partial VR reservation leaves one complete passage and clearing it restores both', async ({ request }) => {
  const data = { activityType: 'practice', mode: 'untimed', section: 'VR' };
  const first = await (await request.post(`${api}/attempts`, { data: { ...data, questionCount: 1 } })).json();
  const address = `${api}/attempts/${first.id}`;
  expect((await request.patch(address, { data: { reserveQuestions: true, currentIndex: 0 } })).ok()).toBeTruthy();
  const state = await (await request.get(`${api}/bootstrap`)).json();
  expect(state.practiceAvailability.VR.count).toBe(4);
  const next = await (await request.post(`${api}/attempts`, { data })).json();
  expect(next.questions).toHaveLength(4);
  expect(new Set(next.questions.map((q: { stimulus: string }) => q.stimulus)).size).toBe(1);
  expect(next.questions[0].stimulus).not.toBe(first.questions[0].stimulus);
  expect((await request.delete(address)).ok()).toBeTruthy();
  const cleared = await request.delete(address);
  expect(cleared.status()).toBe(404);
  expect(await cleared.json()).toMatchObject({ code: 'ATTEMPT_MISSING' });
  expect((await (await request.post(`${api}/attempts`, { data })).json()).questions).toHaveLength(8);
});

test('Practice retry counts deduplicate missed questions from the current bank without exposing review data', async ({ request }) => {
  const data = { activityType: 'practice', mode: 'untimed', section: 'DM', questionCount: 1 };
  for (let i = 0; i < 2; i++) {
    const attempt = await (await request.post(`${api}/attempts`, { data })).json();
    expect((await request.post(`${api}/attempts/${attempt.id}/submit`)).ok()).toBeTruthy();
  }
  const state = await (await request.get(`${api}/bootstrap`)).json();
  expect(state.retryAvailability.DM.count).toBe(1);
  expect(Object.values(state.retryAvailability.DM.categoryCounts)).toEqual([1]);
  expect(state.retryAvailability.VR.count).toBe(0);
  for (const a of state.attempts) {
    expect(a).not.toHaveProperty('review');
    expect(a).not.toHaveProperty('questions');
  }
});

test('API rechecks the selected bank before starting with reused IDs', async ({ request }) => {
  const input = { activityType: 'practice', section: 'VR', retryQuestionIds: ['fx-vr-01'] };
  const refused = await request.post(`${api}/attempts`, { data: { ...input, expectedBankVersion: 'retired' } });
  expect(refused.status()).toBe(400);
  expect((await refused.json()).error).toMatch(/bank has changed/i);
  const data = await (await request.get(`${api}/bootstrap`)).json();
  expect(data.attempts).toHaveLength(0);
  const started = await request.post(`${api}/attempts`, { data: { ...input, expectedBankVersion: data.bankVersion } });
  expect(started.status()).toBe(201);
  expect((await started.json()).questionIds.VR).toEqual(input.retryQuestionIds);
});

test('API rejects mixed-bank retry IDs before creating an attempt', async ({ request }) => {
  for (const foreign of ['fx-qr-01', 'retired-synthetic']) {
    const response = await request.post(`${api}/attempts`, {
      data: { activityType: 'practice', section: 'DM', retryQuestionIds: ['fx-dm-01', foreign] },
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toMatch(/no longer available/i);
  }
  expect((await (await request.get(`${api}/bootstrap`)).json()).attempts).toHaveLength(0);
});

test('API deduplicates retry question IDs without changing their order', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, {
    data: {
      activityType: 'practice',
      section: 'VR',
      mode: 'untimed',
      retryQuestionIds: ['fx-vr-02-v2', 'fx-vr-01', 'fx-vr-02-v2', 'fx-vr-01'],
    },
  });
  expect(created.status()).toBe(201);
  const attempt = await created.json() as { id: string; questionIds: { VR: string[] } };
  expect(attempt.questionIds.VR).toEqual(['fx-vr-02-v2', 'fx-vr-01']);

  const submittedResponse = await request.post(`${api}/attempts/${attempt.id}/submit`);
  expect(submittedResponse.ok()).toBeTruthy();
  const submitted = await submittedResponse.json() as { score: { possible: number }; review: Array<{ id: string }> };
  expect(submitted.score.possible).toBe(2);
  expect(submitted.review.map((question) => question.id)).toEqual(['fx-vr-02-v2', 'fx-vr-01']);
});

test('submitted Bootstrap chronology does not move after an older review edit', async ({ request }) => {
  const olderResponse = await request.post(`${api}/attempts`, { data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' } });
  const older = await olderResponse.json() as { id: string; questionIds: { VR: string[] } };
  expect((await request.post(`${api}/attempts/${older.id}/submit`)).ok()).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 20));

  const newerResponse = await request.post(`${api}/attempts`, { data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' } });
  const newer = await newerResponse.json() as { id: string };
  expect((await request.post(`${api}/attempts/${newer.id}/submit`)).ok()).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 20));

  expect((await request.patch(`${api}/attempts/${older.id}`, {
    data: { reviewMeta: { questionId: older.questionIds.VR[0], note: 'Edited after the newer result' } },
  })).ok()).toBeTruthy();
  const bootstrap = await (await request.get(`${api}/bootstrap`)).json() as { attempts: Array<{ id: string; updatedAt: string; submittedAt: string }> };

  expect(bootstrap.attempts.slice(0, 2).map((attempt) => attempt.id)).toEqual([newer.id, older.id]);
  const olderHistory = bootstrap.attempts.find((attempt) => attempt.id === older.id)!;
  expect(olderHistory.updatedAt > olderHistory.submittedAt).toBeTruthy();
});

test('SQLite mock timing samples follow active sections and stop at the expiry boundary', async ({ request }) => {
  for (const [activityType, definitionId] of [['subtest', 'phase1-vr-mock'], ['full', 'phase1-full-rehearsal']]) {
    const created = await request.post(`${api}/attempts`, { data: { activityType, definitionId } });
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    const url = `${api}/attempts/${id}`;
    const active = await (await request.get(url)).json();
    expect(active.practiceObservedAt).toBeGreaterThanOrEqual(active.activeStartedAt);
    expect(active.practiceObservedAt).toBeLessThan(active.deadline);
    const { deadline } = await (await request.post(`${api}/test/expire/${id}`)).json();
    const endpoint = activityType === 'full' ? '/section/submit' : '/submit';
    const finished = await (await request.post(url + endpoint)).json();
    expect(finished).not.toHaveProperty('practiceObservedAt');
    if (activityType === 'subtest') {
      expect(finished).toMatchObject({ status: 'submitted', submittedAt: new Date(deadline).toISOString(), elapsedSeconds: 360 });
    } else {
      expect(finished).toMatchObject({ status: 'transition', elapsedSeconds: 180, lockedSections: ['VR'] });
      const next = await (await request.post(url + '/section/begin')).json();
      expect(next).toMatchObject({ status: 'active', currentSection: 1, elapsedSeconds: 180 });
      expect(next.practiceObservedAt).toBeGreaterThanOrEqual(next.activeStartedAt);
      expect(next.deadline - next.activeStartedAt).toBe(180_000);
      expect((await (await request.get(url)).json()).practiceObservedAt).toBeGreaterThanOrEqual(next.practiceObservedAt);
    }
  }
});

test('Full Mock Time Taken counts active sections and excludes transition waiting', async ({ page, request }) => {
  const created = await request.post(`${api}/attempts`, { data: { activityType: 'full', definitionId: 'phase1-full-rehearsal' } });
  expect(created.status()).toBe(201);
  const attempt = await created.json() as { id: string };

  for (let section = 0; section < 4; section += 1) {
    expect((await request.post(`${api}/test/expire/${attempt.id}`)).ok()).toBeTruthy();
    const observed = await (await request.get(`${api}/attempts/${attempt.id}`)).json() as { status: string; elapsedSeconds: number };
    expect(observed.elapsedSeconds).toBe((section + 1) * 180);
    if (section < 3) {
      expect(observed.status).toBe('transition');
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect((await request.post(`${api}/attempts/${attempt.id}/section/begin`)).ok()).toBeTruthy();
    } else {
      expect(observed.status).toBe('submitted');
    }
  }

  await page.goto(`/results/${attempt.id}`);
  await expect(page.locator('.attempt-summary > div', { hasText: 'Time Taken' }).locator('strong')).toHaveText('12 mins, 0 seconds');
});

test('migrated SQLite timing ignores mutable updatedAt when the legacy start field is absent', async ({ request }) => {
  const created = await request.post(`${api}/attempts`, { data: { activityType: 'subtest', definitionId: 'phase1-vr-mock' } });
  expect(created.status()).toBe(201);
  const active = await created.json() as { id: string; questionIds: { VR: string[] } };
  expect((await request.patch(`${api}/attempts/${active.id}`, {
    data: { currentIndex: 1, response: { questionId: active.questionIds.VR[1], value: 'B' } },
  })).ok()).toBeTruthy();
  expect((await request.post(`${api}/test/legacy-timing/${active.id}`, { data: { resetElapsed: true } })).ok()).toBeTruthy();
  expect((await request.post(`${api}/test/expire/${active.id}`)).ok()).toBeTruthy();

  const expiredResponse = await request.get(`${api}/attempts/${active.id}`);
  expect(expiredResponse.ok()).toBeTruthy();
  const expired = await expiredResponse.json() as { status: string; elapsedSeconds: number; timingVersion: number | null };
  expect(expired.status).toBe('submitted');
  expect(expired.elapsedSeconds).toBe(360);
  expect(expired.timingVersion).toBeNull();
});

test('legacy submitted Full Mocks show an honest unavailable timing state', async ({ page, request }) => {
  const created = await request.post(`${api}/attempts`, { data: { activityType: 'full', definitionId: 'phase1-full-rehearsal' } });
  const attempt = await created.json() as { id: string };
  for (let section = 0; section < 3; section += 1) {
    expect((await request.post(`${api}/attempts/${attempt.id}/section/submit`)).ok()).toBeTruthy();
    expect((await request.post(`${api}/attempts/${attempt.id}/section/begin`)).ok()).toBeTruthy();
  }
  expect((await request.post(`${api}/attempts/${attempt.id}/section/submit`)).ok()).toBeTruthy();
  expect((await request.post(`${api}/test/legacy-timing/${attempt.id}`, { data: { resetElapsed: true } })).ok()).toBeTruthy();

  const legacy = await (await request.get(`${api}/attempts/${attempt.id}`)).json() as { elapsedSeconds: number; timingVersion: number | null };
  expect(legacy.elapsedSeconds).toBe(0);
  expect(legacy.timingVersion).toBeNull();
  await page.goto(`/results/${attempt.id}`);
  await expect(page.locator('.attempt-summary > div', { hasText: 'Time Taken' }).locator('strong')).toHaveText('Unavailable for this legacy attempt');
});
