const publicCatalog = 'https://create.kahoot.it/rest/kahoots/';
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const entities = { amp: '&', apos: "'", quot: '"', nbsp: ' ', lt: '<', gt: '>', ndash: '–', mdash: '—' };

function normalize(value) {
  return String(value ?? '').replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, entity) => {
      if (entity[0] !== '#') return Object.hasOwn(entities, entity.toLowerCase()) ? entities[entity.toLowerCase()] : whole;
      const code = /^#x/i.test(entity) ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ')
    .trim().replace(/[?!]+$/, '').trim().toLowerCase();
}

const signature = options => options.map(normalize).filter(Boolean).sort().join('\n');

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
}

class UpstreamError extends Error {}

async function catalog(path = '') {
  const response = await fetch(publicCatalog + path, {
    headers: { accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(8000),
  });
  if ([401, 403, 404].includes(response.status)) return null;
  if (!response.ok) throw new UpstreamError();
  return response.json();
}

async function publicQuiz(id) {
  const quiz = await catalog(id);
  return quiz?.visibility === 1 && typeof quiz.uuid === 'string' &&
    quiz.uuid.toLowerCase() === id && Array.isArray(quiz.questions)
    ? quiz : null;
}

async function findMatches(url) {
  const query = url.searchParams.get('q')?.trim() || '';
  const options = url.searchParams.getAll('option').map(text => text.trim()).filter(Boolean);
  const observed = normalize(query);
  if (observed.length < 3 || query.length > 200 || /^[\d\s]+$/.test(observed)) {
    return json({ error: 'Gib den sichtbaren Fragetext ein (3 bis 200 Zeichen).' }, 400);
  }
  if (options.length > 6 || options.some(text => text.length > 200)) {
    return json({ error: 'Gib höchstens sechs Antwortoptionen mit je maximal 200 Zeichen ein.' }, 400);
  }
  const search = await catalog('?' + new URLSearchParams({ query, limit: 8, cursor: 0 }));
  if (!Array.isArray(search?.entities)) throw new UpstreamError();
  const ids = [...new Set(search.entities.slice(0, 8).map(hit => hit?.card)
    .filter(card => card?.visibility === 1 && typeof card.uuid === 'string' && uuid.test(card.uuid))
    .map(card => card.uuid.toLowerCase()))];

  const expectedOptions = signature(options);
  const results = await Promise.allSettled(ids.map(publicQuiz));
  const matches = results.flatMap(result => {
    if (result.status !== 'fulfilled' || !result.value) return [];
    const quiz = result.value;
    const questionIndex = quiz.questions.findIndex(question =>
      normalize(question?.question || question?.title) === observed &&
      (!expectedOptions || (Array.isArray(question?.choices) &&
        signature(question.choices.map(choice => choice?.answer)) === expectedOptions)));
    return questionIndex < 0 ? [] : [{
      id: quiz.uuid, title: quiz.title, creator: quiz.creator_username,
      total: quiz.questions.length, position: questionIndex + 1,
    }];
  });
  const partial = results.some(result => result.status === 'rejected');
  if (!matches.length && partial) throw new UpstreamError();
  return json({ matches, partial });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (request.method !== 'GET') return json({ error: 'Methode nicht erlaubt.' }, 405);
    try {
      if (url.pathname === '/api/matches') return await findMatches(url);
      if (url.pathname === '/api/quiz') {
        const id = url.searchParams.get('id')?.toLowerCase() || '';
        if (!uuid.test(id)) return json({ error: 'Die Quiz-ID ist ungültig.' }, 400);
        const quiz = await publicQuiz(id);
        if (!quiz) return json({ error: 'Dieses Quiz ist im öffentlichen Katalog nicht verfügbar.' }, 404);
        return json({ uuid: quiz.uuid, title: quiz.title, creator_username: quiz.creator_username,
          questions: quiz.questions });
      }
      return json({ error: 'Unbekannter Abruf.' }, 404);
    } catch {
      return json({ error: 'Der öffentliche Kahoot-Katalog antwortet gerade nicht. Versuche es erneut.' }, 502);
    }
  },
};
