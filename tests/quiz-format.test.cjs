const { before, test } = require('node:test');
const assert = require('node:assert/strict');
let formatQuiz;
before(async () => {
  await import('../www/quiz-format.js');
  ({ formatQuiz } = globalThis.QuizFormat);
});

const quiz = questions => formatQuiz({
  uuid: 'b496ebff-bcdc-43a6-914e-4e86f21d94eb',
  title: '<i>Beispiel</i> &amp; Übung',
  creator_username: 'Fragesteller',
  questions,
});
const choice = (answer, correct) => ({ answer, correct });

test('preserves choice order and uses explicit right answers', () => {
  const { title, creator, questions: [single, multi, truth] } = quiz([
    { type: 'quiz', question: 'Was gilt? <b>3 &lt; 4</b>',
      choices: [choice('Ja', true), choice('Nein', false), choice('', false)] },
    { type: 'quiz', choices: [choice('A', true), choice('B', false), choice('C', true)] },
    { type: 'quiz', layout: 'TRUE_FALSE', choices: [choice('True', false), choice('False', true)] },
  ]);
  assert.equal(title, 'Beispiel & Übung');
  assert.equal(creator, 'Fragesteller');
  assert.equal(single.text, 'Was gilt? 3 < 4');
  assert.equal(single.type, 'quiz');
  assert.deepEqual(single.options, [{ text: 'Ja', correct: true }, { text: 'Nein', correct: false }]);
  assert.equal(multi.type, 'multi');
  assert.equal(multi.solution, 'A\nC');
  assert.equal(truth.type, 'true-false');
  assert.equal(truth.solution, 'False');
});

test('renders typed variants, a numeric zero, and the published puzzle sequence', () => {
  const { questions: [typed, slider, puzzle] } = quiz([
    { type: 'open_ended', choices: [choice('Föhn', true), choice('Foehn', true), choice('Foen', false)] },
    { type: 'slider', choiceRange: { start: -5, end: 5, step: 0.5, correct: 0, unit: '°C' } },
    { type: 'jumble', choices: [choice('Drittens', false), choice('Erstens', false), choice('Zweitens', false)] },
  ]);
  assert.equal(typed.solution, 'Föhn\nFoehn');
  assert.equal(slider.solution, '0 °C');
  assert.equal(slider.details, 'Skala: -5–5 · Schrittweite: 0.5');
  assert.equal(puzzle.solution, '1. Drittens\n2. Erstens\n3. Zweitens');
});

test('does not invent solutions for incomplete puzzles, surveys or unknown formats', () => {
  const { questions } = quiz([
    { type: 'jumble', choices: [choice('A', true), choice('', false), choice('C', true)] },
    { type: 'survey', choices: [choice('A', true)] },
    { type: 'pin_it', image: 'https://media.kahoot.it/test.jpg' },
    { type: 'constructor', choices: [choice('A', true)] },
    { type: 'slider', choiceRange: { start: 5, end: 10 } },
    { type: 'brainstorming', choices: [choice('A', true)] },
  ]);
  assert(questions.every(question => question.solution === null));
  assert(questions.every(question => question.options.every(option => !option.correct)));
  assert.equal(questions[2].image, 'https://media.kahoot.it/test.jpg');
  assert.equal(questions[3].type, 'unknown');
  assert.equal(questions[5].type, 'brainstorm');
});

test('adopts only Kahoot-hosted HTTPS media and preserves a slide description as plain text', () => {
  const imageId = 'c1663424-cf84-4f15-9c52-23ff7ce7cd3d';
  const { questions: [single, slide] } = quiz([
    { type: 'quiz', image: 'https://third-party.test/tracker', choices: [
      { image: { id: imageId, altText: 'Blaue Flagge' }, correct: true },
      { answer: 'Textoption', image: 'javascript:alert(1)', correct: false },
    ] },
    { type: 'content', title: 'Thema', description: '<p>Teil &#49;<br>Teil &#x32;</p>' },
  ]);
  assert.equal(single.image, undefined);
  assert.equal(single.options[0].image, `https://media.kahoot.it/${imageId}`);
  assert.equal(single.options[1].image, undefined);
  assert.equal(single.solution, 'Blaue Flagge');
  assert.equal(slide.text, 'Thema');
  assert.equal(slide.details, 'Teil 1\nTeil 2');
  assert.throws(() => formatQuiz({ uuid: 'valid', questions: 'bad' }), /Ungültige/);
});

test('maps published pin geometry to the original image without guessing missing regions', () => {
  const image = 'https://media.kahoot.it/pin.jpg';
  const imageMetadata = {
    width: 200, height: 100,
    crop: { origin: { x: 0, y: 10 }, target: { x: 150, y: 75 } },
  };
  const { questions: [resolved, invalid] } = quiz([
    { type: 'pin_it', image, imageMetadata, choiceShapes: [
      { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 100, y: 80 }] },
      { type: 'ellipse', x: 100, y: 50, radiusX: 20, radiusY: 15 },
    ] },
    { type: 'pin_it', image, imageMetadata, choiceShapes: [
      { type: 'polygon', points: [{ x: -1, y: 0 }, { x: 200, y: 0 }, { x: 100, y: 80 }] },
    ] },
  ]);
  assert.equal(resolved.solution, 'Markierter Bildbereich');
  assert.deepEqual(resolved.pinAreas, [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 80 }]]);
  assert.deepEqual(resolved.pinEllipses, [{ x: 50, y: 50, radiusX: 10, radiusY: 15 }]);
  assert.equal(invalid.solution, null);
  assert.equal(invalid.pinAreas, undefined);
  assert.match(invalid.details, /nicht verfügbar/);
});
