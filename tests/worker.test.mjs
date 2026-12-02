import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../worker.mjs';

const first = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const second = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const privateId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const hidden = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const publicQuiz = (uuid, answers, visibility = 1) => ({
  uuid, visibility, title: 'Europa', creator_username: 'Beispiel', questions: [
    { question: '<b>Wie heißt die Hauptstadt von Frankreich?</b>', choices: answers.map(answer => ({ answer })) },
  ],
});

test('requires a public quiz and matches text and optionally a complete shuffled option set', async t => {
  const hits = [first, second, privateId, hidden, first].map(id => ({
    card: { uuid: id, visibility: id === hidden ? 0 : 1 },
  }));
  const quizzes = new Map([
    [first, publicQuiz(first, ['Paris', 'Lyon'])],
    [second, publicQuiz(second, ['Paris', 'Rom'])],
    [privateId, publicQuiz(privateId, ['Paris', 'Lyon'], 0)],
  ]);
  const fetch = t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://create.kahoot.it');
    const id = url.pathname.split('/').pop();
    assert.notEqual(id, hidden, 'hidden search hits are never fetched');
    return Response.json(id ? quizzes.get(id) : { entities: hits });
  });
  const load = path => worker.fetch(new Request(`http://localhost${path}`), {});
  const params = new URLSearchParams({ q: 'Wie heißt die Hauptstadt von Frankreich?' });
  let response = await load(`/api/matches?${params}`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).matches.map(match => match.id), [first, second]);

  params.append('option', 'Lyon');
  params.append('option', 'Paris');
  response = await load(`/api/matches?${params}`);
  assert.deepEqual((await response.json()).matches.map(match => match.id), [first]);

  response = await load(`/api/quiz?id=${privateId}`);
  assert.equal(response.status, 404);
  response = await load(`/api/quiz?id=${first}`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).questions[0].choices.length, 2);
  const count = fetch.mock.callCount();
  assert.equal((await load('/api/matches?q=12345678')).status, 400);
  assert.equal((await load('/api/quiz?id=https://example.com')).status, 400);
  assert.equal(fetch.mock.callCount(), count, 'reject invalid input before external reads');
});

test('reports upstream failures and rejects redirects without following them', async t => {
  let upstreamStatus = 429;
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({}, { status: upstreamStatus, headers: { location: 'https://example.com' } }));
  for (upstreamStatus of [429, 302]) {
    const response = await worker.fetch(new Request('http://localhost/api/matches?q=What+is+this'), {});
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /Katalog/);
  }
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[1].redirect), ['manual', 'manual']);
});
