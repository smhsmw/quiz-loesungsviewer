(function () {
  'use strict';

  const questionTypes = new Map([
    ['true_false', ['true-false', 'Wahr oder falsch']],
    ['multiple_select_quiz', ['multi', 'Mehrfachauswahl']],
    ['open_ended', ['typed', 'Antwort eingeben']],
    ['jumble', ['puzzle', 'Reihenfolge']],
    ['slider', ['slider', 'Schieberegler']],
    ['pin_it', ['pin', 'Bildbereich markieren']],
    ['survey', ['poll', 'Umfrage']],
    ['word_cloud', ['word-cloud', 'Wortwolke']],
    ['brainstorming', ['brainstorm', 'Brainstorming']],
    ['drop_pin', ['drop-pin', 'Pin setzen']],
    ['open_ended_survey', ['open-ended', 'Offene Umfrage']],
    ['scale', ['scale', 'Skala']],
    ['nps_scale', ['nps', 'NPS-Skala']],
    ['content', ['slide', 'Folie']],
  ]);
  const gradedChoices = new Set(['quiz', 'multi', 'true-false', 'typed']);
  const entities = new Map([
    ['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ['nbsp', ' '],
  ]);

  function plainText(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/<br\s*\/?>|<\/p>/gi, '\n')
      .replace(/<\/?(?:b|strong|i|em|u|s|sup|sub|span|p)\b[^>]*>/gi, '')
      .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, entity) => {
        if (entity[0] !== '#') return entities.get(entity.toLowerCase());
        const code = /^#x/i.test(entity) ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
        return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
          ? String.fromCodePoint(code) : whole;
      }).trim();
  }

  function imageUrl(value) {
    const id = value?.id;
    if (typeof id === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) {
      return `https://media.kahoot.it/${id}`;
    }
    if (typeof value !== 'string') return;
    try {
      const url = new URL(value);
      if (url.origin === 'https://media.kahoot.it' && !url.username && !url.password) return url.href;
    } catch {
      // An invalid media URL stays unrendered.
    }
  }

  function classify(block, choices) {
    if (block.type !== 'quiz') {
      return questionTypes.get(block.type) || ['unknown', 'Weiteres Frageformat'];
    }
    if (block.layout === 'TRUE_FALSE') return questionTypes.get('true_false');
    if (block.layout === 'MULTI_SELECT' || choices.filter(choice => choice?.correct === true).length > 1) {
      return questionTypes.get('multiple_select_quiz');
    }
    return ['quiz', 'Einfachauswahl'];
  }

  function pinShapes(block) {
    const { width, height } = block.imageMetadata || {};
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ||
        !Array.isArray(block.choiceShapes) || !block.choiceShapes.length) return null;

    // Positions refer to pixels in the original image, which the viewer displays uncropped.
    const validPoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y) &&
      point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height;
    const relative = ({ x, y }) => ({ x: 100 * x / width, y: 100 * y / height });
    const pinAreas = [];
    const pinEllipses = [];

    for (const shape of block.choiceShapes) {
      if (shape?.type === 'polygon' && Array.isArray(shape.points) &&
          shape.points.length >= 3 && shape.points.every(validPoint)) {
        pinAreas.push(shape.points.map(relative));
      } else if (shape?.type === 'ellipse' && validPoint(shape) &&
          Number.isFinite(shape.radiusX) && shape.radiusX > 0 && shape.radiusX <= width &&
          Number.isFinite(shape.radiusY) && shape.radiusY > 0 && shape.radiusY <= height) {
        pinEllipses.push({
          ...relative(shape), radiusX: 100 * shape.radiusX / width, radiusY: 100 * shape.radiusY / height,
        });
      } else {
        return null;
      }
    }

    return { pinAreas, pinEllipses };
  }

  function formatQuestion(block) {
    const choices = Array.isArray(block.choices) ? block.choices : [];
    const [type, typeLabel] = classify(block, choices);
    const options = choices.flatMap((choice, index) => {
      const text = plainText(choice?.answer);
      const image = imageUrl(choice?.image);
      if (!text && !image) return [];
      const option = { text: text || plainText(choice.image?.altText) || `Bildoption ${index + 1}`,
        correct: gradedChoices.has(type) && choice.correct === true };
      if (image) option.image = image;
      return [option];
    });
    const image = imageUrl(block.image);
    const result = {
      type, typeLabel, text: plainText(block.question) || plainText(block.title), options, solution: null,
    };
    if (image) result.image = image;

    if (type === 'puzzle') {
      // Jumble stores the sequence in array order. The per-choice flags are for choice quizzes.
      if (options.length >= 3 && options.length === choices.length) {
        result.solution = options.map((option, index) => `${index + 1}. ${option.text}`).join('\n');
        for (const option of options) option.correct = true;
      }
    } else if (gradedChoices.has(type)) {
      result.solution = options.filter(option => option.correct).map(option => option.text).join('\n') || null;
    } else if (type === 'slider') {
      const range = block.choiceRange;
      if (Number.isFinite(range?.correct)) {
        result.solution = [range.correct, plainText(range.unit)].filter(value => value !== '').join(' ');
      }
      if (Number.isFinite(range?.start) && Number.isFinite(range.end) && range.start <= range.end) {
        result.details = `Skala: ${range.start}–${range.end}`;
        if (Number.isFinite(range.step) && range.step > 0) result.details += ` · Schrittweite: ${range.step}`;
      }
    } else if (type === 'pin') {
      const shapes = image ? pinShapes(block) : null;
      if (shapes) {
        Object.assign(result, shapes, { solution: 'Markierter Bildbereich' });
      } else {
        result.details = 'Der richtige Bildbereich ist für diese Frage nicht verfügbar.';
      }
    } else if (type === 'slide') {
      const description = plainText(block.description);
      if (description) result.details = description;
    }
    return result;
  }

  function formatQuiz(input) {
    if (typeof input?.uuid !== 'string' || !input.uuid.trim() || !Array.isArray(input.questions)) {
      throw new TypeError('Ungültige Quizdaten.');
    }
    return {
      id: input.uuid,
      title: plainText(input.title),
      creator: plainText(input.creator_username),
      questions: input.questions
        .filter(question => question && typeof question === 'object' && !Array.isArray(question))
        .map(formatQuestion),
    };
  }

  const api = { formatQuiz };
  globalThis.QuizFormat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}());
