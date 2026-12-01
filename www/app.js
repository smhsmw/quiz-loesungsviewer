'use strict';

const form = document.querySelector('#search');
const questionInput = document.querySelector('#question');
const optionsInput = document.querySelector('#options');
const status = document.querySelector('#status');
const matches = document.querySelector('#matches');
const quizSection = document.querySelector('#quiz');
const heading = document.querySelector('#result-heading');
const results = document.querySelector('#results');
let currentRequest;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function image(url) {
  const img = document.createElement('img');
  img.src = url;
  img.alt = 'Quizbild';
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  return img;
}

function questionImage(question) {
  const img = image(question.image);
  if (!question.pinAreas?.length && !question.pinEllipses?.length) return img;
  const wrap = node('div', '', 'pin-visual');
  const svgNS = 'http://www.w3.org/2000/svg';
  const overlay = document.createElementNS(svgNS, 'svg');
  overlay.setAttribute('viewBox', '0 0 100 100');
  overlay.setAttribute('preserveAspectRatio', 'none');
  overlay.setAttribute('aria-hidden', 'true');
  for (const area of question.pinAreas || []) {
    const shape = document.createElementNS(svgNS, 'polygon');
    shape.setAttribute('points', area.map(({ x, y }) => `${x},${y}`).join(' '));
    overlay.append(shape);
  }
  for (const area of question.pinEllipses || []) {
    const shape = document.createElementNS(svgNS, 'ellipse');
    shape.setAttribute('cx', area.x);
    shape.setAttribute('cy', area.y);
    shape.setAttribute('rx', area.radiusX);
    shape.setAttribute('ry', area.radiusY);
    overlay.append(shape);
  }
  img.alt = 'Quizbild mit grün markiertem Lösungsbereich';
  wrap.append(img, overlay);
  return wrap;
}

function renderQuiz(quiz) {
  const title = node('h3', quiz.title);
  title.id = 'quiz-title';
  title.tabIndex = -1;
  const top = node('header', '', 'quiz-top');
  const source = node('a', 'Quiz bei Kahoot öffnen');
  source.href = `https://create.kahoot.it/details/${encodeURIComponent(quiz.id)}`;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  top.append(title, node('p', [quiz.creator, `${quiz.questions.length} Fragen`].filter(Boolean).join(' · '), 'muted'), source);
  const questions = node('ol', '', 'questions');
  quiz.questions.forEach((question, index) => {
    const item = node('li', '', 'question');
    item.append(node('p', `${index + 1} · ${question.typeLabel}`, 'question-type'),
      node('h3', question.text || 'Frage ohne Text'));
    if (question.image) item.append(questionImage(question));
    if (question.details) item.append(node('p', question.details, 'small muted'));
    if (question.options.length && question.type !== 'typed' && question.type !== 'puzzle') {
      const options = node('ul', '', 'answers');
      for (const option of question.options) {
        const label = option.text || 'Bildantwort';
        const row = node('li', option.correct ? `✓ Richtig · ${label}` : label,
          option.correct ? 'answer correct' : 'answer');
        if (option.image) row.append(image(option.image));
        options.append(row);
      }
      item.append(options);
    }
    if (question.solution && (question.type === 'typed' || question.type === 'puzzle' ||
        !question.options.some(option => option.correct))) {
      item.append(node('p', `Lösung\n${question.solution}`, 'solution'));
    }
    questions.append(item);
  });
  quizSection.replaceChildren(top, questions);
  quizSection.hidden = false;
  title.focus();
}

function startRequest(message) {
  currentRequest?.abort();
  currentRequest = new AbortController();
  status.textContent = message;
  quizSection.hidden = true;
  quizSection.replaceChildren();
  results.setAttribute('aria-busy', 'true');
  return currentRequest;
}

async function request(path, params, controller) {
  try {
    const response = await fetch(`api/${path}?${params}`, { signal: controller.signal });
    const data = await response.json().catch(() => null);
    if (!data) throw new Error('Der Abruf hat keine Daten geliefert. Versuche es erneut.');
    if (!response.ok) throw new Error(data.error || 'Abruf fehlgeschlagen.');
    return controller.signal.aborted ? null : data;
  } catch (error) {
    if (!controller.signal.aborted) status.textContent = error.message || 'Abruf fehlgeschlagen.';
    return null;
  } finally {
    if (currentRequest === controller) results.removeAttribute('aria-busy');
  }
}

async function openQuiz(id) {
  const controller = startRequest('Quiz wird geladen …');
  const data = await request('quiz', new URLSearchParams({ id }), controller);
  if (!data) return;
  try {
    renderQuiz(QuizFormat.formatQuiz(data));
    status.textContent = 'Die Fragen stehen in der Reihenfolge des öffentlichen Quiz.';
  } catch {
    status.textContent = 'Die Quizdaten konnten nicht gelesen werden.';
  }
}

function renderMatches(data) {
  status.textContent = data.matches.length
    ? `${data.matches.length} passende Quizze gefunden. Prüfe Titel und Autor, bevor du eines öffnest.`
    : 'Kein Treffer unter den geprüften öffentlichen Quizzen. Versuche eine andere sichtbare Frage oder füge den öffentlichen Quizlink ein.';
  if (data.partial) status.textContent += ' Einige Kandidaten waren vorübergehend nicht erreichbar.';
  for (const match of data.matches) {
    const card = node('article', '', 'candidate');
    const info = node('div');
    info.append(node('h3', match.title || 'Quiz ohne Titel'), node('p',
      [match.creator, `${match.total} Fragen`, `Treffer bei Frage ${match.position}`].filter(Boolean).join(' · '), 'muted small'));
    const open = node('button', 'Öffnen', 'secondary');
    open.type = 'button';
    open.setAttribute('aria-label', `${match.title || 'Quiz'} öffnen (${match.creator || 'Autor unbekannt'}, ${match.total} Fragen)`);
    open.addEventListener('click', () => openQuiz(match.id));
    card.append(info, open);
    matches.append(card);
  }
  heading.focus();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const query = questionInput.value.trim();
  matches.replaceChildren();
  if (/^https?:\/\//i.test(query)) {
    let url;
    try { url = new URL(query); } catch { /* The same message covers invalid quiz links. */ }
    const id = url?.origin === 'https://create.kahoot.it'
      ? /^\/details\/(?:[^/]+\/)?([\da-f-]{36})\/?$/i.exec(url.pathname)?.[1] : null;
    if (id) return openQuiz(id);
    const controller = startRequest('Verwende einen öffentlichen Kahoot-Link zur Quiz-Detailseite.');
    controller.abort();
    results.removeAttribute('aria-busy');
    return;
  }
  const params = new URLSearchParams({ q: query });
  for (const option of optionsInput.value.split('\n').map(text => text.trim()).filter(Boolean)) {
    params.append('option', option);
  }
  const controller = startRequest('Öffentliche Quizze werden durchsucht …');
  const data = await request('matches', params, controller);
  if (data) renderMatches(data);
});

document.querySelector('#example').addEventListener('click', () => {
  questionInput.value = 'What does vexillology study?';
  optionsInput.value = '';
  form.requestSubmit();
});
