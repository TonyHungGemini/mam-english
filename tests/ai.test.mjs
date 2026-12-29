import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_MODEL,
  AI_MODELS,
  AIError,
  mapHttpError,
  callGemini,
  parseJsonLoose,
  buildStorySystem,
  buildStoryPrompt,
  sanitizeStory,
  buildGlossSystem,
  sanitizeGloss,
  buildChatSystem,
  chatReply,
  testKey,
} from '../js/ai.js';

const GOOD_STORY = {
  title: 'The Lost Key',
  titleVi: 'Chiếc chìa khoá thất lạc',
  body: 'Mai could not find her key. She looked under the table and behind the old door.\n\nHer little son smiled. He had put it in his pocket and forgot.',
  chunks: [
    { en: 'could not find', vi: 'không tìm thấy', note: 'nói tự nhiên hơn không thấy' },
    { en: 'in his pocket', vi: 'trong túi áo', note: 'đồ vật nhỏ hay ở đây' },
    { en: 'made up words', vi: 'bịa từ', note: 'không có trong truyện' },
  ],
  questions: [
    { q: 'What could Mai not find?', options: ['Her key', 'Her son', 'Her bag'], answer: 0, why: 'Câu đầu nói Mai không tìm thấy chìa khoá.' },
    { q: 'Where was the key?', options: ['Under the table', 'Behind the door', 'In the pocket'], answer: 2, why: 'Người con đã bỏ nó vào túi.' },
    { q: 'Bad question', options: ['Only one'], answer: 5, why: 'invalid' },
  ],
};

test('constants are sane', () => {
  assert.equal(DEFAULT_MODEL, 'gemini-flash-latest');
  assert.ok(AI_MODELS.includes(DEFAULT_MODEL));
  assert.ok(AI_MODELS.includes('gemini-flash-lite-latest'));
  assert.equal(new Set(AI_MODELS).size, AI_MODELS.length);
});

test('mapHttpError maps statuses to Vietnamese messages', () => {
  assert.equal(mapHttpError(400, 'API key not valid').code, 'auth');
  assert.equal(mapHttpError(401).code, 'auth');
  assert.equal(mapHttpError(403).code, 'auth');
  assert.equal(mapHttpError(404).code, 'model');
  assert.equal(mapHttpError(429).code, 'quota');
  assert.equal(mapHttpError(503).code, 'server');
  assert.equal(mapHttpError(418).code, 'unknown');
  for (const st of [400, 401, 403, 404, 429, 500]) {
    assert.match(mapHttpError(st, 'api key').message, /[à-ỹ]/);
  }
});

test('parseJsonLoose handles plain, fenced and noisy output', () => {
  assert.deepEqual(parseJsonLoose('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJsonLoose('```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(parseJsonLoose('Here you go:\n{"a":{"b":[1,2]}} thanks!'), { a: { b: [1, 2] } });
  assert.throws(() => parseJsonLoose('no json here'), (e) => e instanceof AIError && e.code === 'format');
  assert.throws(() => parseJsonLoose('{broken'), (e) => e instanceof AIError && e.code === 'format');
});

test('story system prompt covers level, chunks and no-grammar rule', () => {
  const a1 = buildStorySystem(1);
  const b2 = buildStorySystem(4);
  assert.match(a1, /A1/);
  assert.match(b2, /B2/);
  assert.match(a1, /45–65 words/);
  assert.match(b2, /110–150 words/);
  assert.match(a1, /grammar/i);
  assert.match(a1, /VERBATIM/);
  assert.match(a1, /JSON/);
  assert.match(buildStorySystem(9), /A2/);
});

test('buildStoryPrompt includes topic, revisit and avoid lists', () => {
  const p = buildStoryPrompt({
    level: 3,
    topic: { label: 'Vườn & thiên nhiên', hint: 'gardens, weather' },
    revisit: ['packed her bags'],
    avoidTitles: ['Old Title'],
  });
  assert.match(p, /Vườn & thiên nhiên/);
  assert.match(p, /gardens, weather/);
  assert.match(p, /packed her bags/);
  assert.match(p, /Old Title/);
  const min = buildStoryPrompt({});
  assert.ok(!/Topic:/.test(min));
  assert.ok(!/met before/.test(min));
});

test('sanitizeStory keeps valid story, filters bad chunks/questions', () => {
  const st = sanitizeStory(GOOD_STORY);
  assert.match(st.id, /^ai_/);
  assert.equal(st.source, 'ai');
  assert.equal(st.title, 'The Lost Key');
  assert.equal(st.chunks.length, 2, 'chunk missing from body is dropped');
  assert.ok(st.chunks.every((c) => c.hint && c.hint.includes(c.en)));
  assert.equal(st.questions.length, 2, 'invalid question is dropped');
  assert.ok(st.wordCount > 20);
  assert.equal(st.body.split('\n\n').length, 2);
  assert.equal(st.level, null);
});

test('sanitizeStory rejects unusable output', () => {
  assert.throws(() => sanitizeStory(null), (e) => e instanceof AIError && e.code === 'format');
  assert.throws(() => sanitizeStory({ ...GOOD_STORY, body: 'Too short.' }), (e) => e.code === 'format');
  assert.throws(() => sanitizeStory({ ...GOOD_STORY, title: '' }), (e) => e.code === 'format');
  assert.throws(
    () => sanitizeStory({ ...GOOD_STORY, chunks: [{ en: 'could not find', vi: 'x', note: '' }] }),
    (e) => e.code === 'format'
  );
  assert.throws(() => sanitizeStory({ ...GOOD_STORY, questions: [] }), (e) => e.code === 'format');
});

test('gloss helpers validate output', () => {
  assert.match(buildGlossSystem(2), /JSON/);
  assert.deepEqual(sanitizeGloss({ vi: ' chìa khoá ', note: 'n', example: 'e' }, 'key'), {
    word: 'key',
    vi: 'chìa khoá',
    note: 'n',
    example: 'e',
  });
  assert.throws(() => sanitizeGloss({ vi: '' }, 'key'), (e) => e instanceof AIError && e.code === 'format');
});

test('chat system prompt is warm and forbids grammar talk', () => {
  const sys = buildChatSystem({ level: 2, scene: { prompt: 'Role-play: barista.' } });
  assert.match(sys, /Mia/);
  assert.match(sys, /Role-play: barista\./);
  assert.match(sys, /never explain grammar/i);
  assert.match(sys, /follow-up question/i);
  assert.ok(!/Scene:/.test(buildChatSystem({ level: 2, scene: null })));
});

test('callGemini sends config and returns joined text', async () => {
  let captured = null;
  const fetchImpl = async (url, init) => {
    captured = { url, body: JSON.parse(init.body) };
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'Hel' }, { text: 'lo' }] } }] }),
    };
  };
  const out = await callGemini({
    key: 'secret-key',
    model: 'gemini-flash-latest',
    system: 'Be nice',
    contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    json: true,
    temperature: 0.5,
    maxTokens: 100,
    fetchImpl,
  });
  assert.equal(out, 'Hello');
  assert.ok(captured.url.includes('/models/gemini-flash-latest:generateContent'));
  assert.ok(captured.url.includes('key=secret-key'));
  assert.equal(captured.body.systemInstruction.parts[0].text, 'Be nice');
  assert.equal(captured.body.generationConfig.responseMimeType, 'application/json');
  assert.equal(captured.body.generationConfig.temperature, 0.5);
  assert.equal(captured.body.generationConfig.maxOutputTokens, 100);
});

test('callGemini falls back to the next model when the first is overloaded', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    if (url.includes('/models/gemini-flash-latest:')) {
      return { ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) };
    }
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Hello' }] } }] }) };
  };
  const out = await callGemini({
    key: 'k',
    model: 'gemini-flash-latest',
    contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    fetchImpl,
  });
  assert.equal(out, 'Hello');
  assert.equal(seen.length, 2);
  assert.match(seen[1], /\/models\/gemini-flash-lite-latest:/);
});

test('callGemini moves on after a retired model or quota, but not after a bad key', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url.match(/models\/([^:]+):/)[1]);
    if (url.includes('/models/gemini-2.5-flash:')) {
      return { ok: false, status: 404, json: async () => ({ error: { message: 'no longer available' } }) };
    }
    if (url.includes('/models/gemini-flash-latest:')) {
      return { ok: false, status: 429, json: async () => ({ error: { message: 'quota' } }) };
    }
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }) };
  };
  const out = await callGemini({
    key: 'k',
    model: 'gemini-2.5-flash',
    contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    fetchImpl,
  });
  assert.equal(out, 'OK');
  assert.deepEqual(seen, ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest']);

  let calls = 0;
  await assert.rejects(
    callGemini({
      key: 'bad',
      contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
      fetchImpl: async () => {
        calls++;
        return { ok: false, status: 401, json: async () => ({ error: { message: 'bad key' } }) };
      },
    }),
    (e) => e.code === 'auth'
  );
  assert.equal(calls, 1);
});

test('callGemini reports server-busy after every model is overloaded', async () => {
  let calls = 0;
  await assert.rejects(
    callGemini({
      key: 'k',
      contents: [{ role: 'user', parts: [{ text: 'x' }] }],
      fetchImpl: async () => {
        calls++;
        return { ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) };
      },
    }),
    (e) => e.code === 'server' && /bận/.test(e.userMessage)
  );
  assert.equal(calls, AI_MODELS.length);
});

test('callGemini tries the next model when the first one hangs', async () => {
  const seen = [];
  const fetchImpl = (url, init) => {
    const mdl = url.match(/models\/([^:]+):/)[1];
    seen.push(mdl);
    if (mdl === 'gemini-flash-latest') {
      return new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    }
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }) });
  };
  const t0 = Date.now();
  const out = await callGemini({
    key: 'k',
    model: 'gemini-flash-latest',
    timeoutMs: 2400,
    contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    fetchImpl,
  });
  const took = Date.now() - t0;
  assert.equal(out, 'OK');
  assert.deepEqual(seen, ['gemini-flash-latest', 'gemini-flash-lite-latest']);
  assert.ok(took >= 1000 && took < 2400, `first attempt should be cut at half the budget, took ${took}ms`);
});

test('callGemini stops after the total time budget runs out', async () => {
  const seen = [];
  const fetchImpl = (url, init) => {
    seen.push(url.match(/models\/([^:]+):/)[1]);
    return new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  };
  await assert.rejects(
    callGemini({
      key: 'k',
      model: 'gemini-flash-latest',
      timeoutMs: 2400,
      contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
      fetchImpl,
    }),
    (e) => e.code === 'timeout' && /hơi lâu/.test(e.userMessage)
  );
  assert.equal(seen.length, 2, 'only attempts that fit in the 2.4s budget are started');
});

test('callGemini maps errors to AIError', async () => {
  await assert.rejects(callGemini({ key: '', contents: [] }), (e) => e instanceof AIError && e.code === 'nokey');

  await assert.rejects(
    callGemini({
      key: 'k',
      contents: [{ role: 'user', parts: [{ text: 'x' }] }],
      fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'quota' } }) }),
    }),
    (e) => e instanceof AIError && e.code === 'quota'
  );

  await assert.rejects(
    callGemini({
      key: 'k',
      contents: [{ role: 'user', parts: [{ text: 'x' }] }],
      fetchImpl: async () => {
        throw new TypeError('offline');
      },
    }),
    (e) => e instanceof AIError && e.code === 'network'
  );

  await assert.rejects(
    callGemini({
      key: 'k',
      contents: [{ role: 'user', parts: [{ text: 'x' }] }],
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ candidates: [] }) }),
    }),
    (e) => e instanceof AIError && e.code === 'empty'
  );

  await assert.rejects(
    callGemini({
      key: 'k',
      contents: [{ role: 'user', parts: [{ text: 'x' }] }],
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ promptFeedback: { blockReason: 'SAFETY' } }) }),
    }),
    (e) => e instanceof AIError && e.code === 'safety'
  );
});

test('chatReply builds contents from history and appends the new message', async () => {
  let body = null;
  const fetchImpl = async (url, init) => {
    body = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '  Nice to meet you! Where are you from?  ' }] } }] }),
    };
  };
  const reply = await chatReply({
    key: 'k',
    model: 'gemini-flash-latest',
    level: 2,
    scene: { prompt: 'Casual chat.' },
    history: [
      { role: 'user', text: 'Hello' },
      { role: 'model', text: 'Hi!' },
    ],
    message: 'I am from Vietnam.',
    fetchImpl,
  });
  assert.equal(reply, 'Nice to meet you! Where are you from?');
  assert.deepEqual(body.contents, [
    { role: 'user', parts: [{ text: 'Hello' }] },
    { role: 'model', parts: [{ text: 'Hi!' }] },
    { role: 'user', parts: [{ text: 'I am from Vietnam.' }] },
  ]);
  assert.match(body.systemInstruction.parts[0].text, /Casual chat\./);
});

test('testKey returns text and uses low temperature', async () => {
  let body = null;
  const out = await testKey({
    key: 'k',
    model: DEFAULT_MODEL,
    fetchImpl: async (url, init) => {
      body = JSON.parse(init.body);
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }) };
    },
  });
  assert.equal(out, 'OK');
  assert.equal(body.generationConfig.temperature, 0);
  assert.equal(body.generationConfig.maxOutputTokens, 64);
});
