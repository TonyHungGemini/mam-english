import { countWords, findSentence, containsPhrase, shortHash } from './text.js';

export const DEFAULT_MODEL = 'gemini-flash-latest';
export const AI_MODELS = [
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
];

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export class AIError extends Error {
  constructor(code, userMessage) {
    super(userMessage);
    this.name = 'AIError';
    this.code = code;
    this.userMessage = userMessage;
  }
}

export function mapHttpError(status, detail = '') {
  const d = String(detail).toLowerCase();
  if (status === 400 && (d.includes('api key') || d.includes('api_key'))) {
    return { code: 'auth', message: 'Khoá API chưa đúng. Mở Cài đặt, dán lại khoá Gemini nhé.' };
  }
  if (status === 401 || status === 403) {
    return { code: 'auth', message: 'Khoá API chưa đúng hoặc chưa được bật cho dịch vụ này.' };
  }
  if (status === 404) {
    return { code: 'model', message: 'Không tìm thấy mô hình này. Thử lại “gemini-flash-latest” trong Cài đặt nhé.' };
  }
  if (status === 429) {
    return { code: 'quota', message: 'Gia sư đang nghỉ một chút (hết lượt miễn phí tạm thời). Thử lại sau ít phút nhé.' };
  }
  if (status >= 500) {
    return { code: 'server', message: 'Máy chủ AI đang bận. Thử lại sau một lát nhé.' };
  }
  return { code: 'unknown', message: 'Gia sư chưa trả lời được. Thử lại nhé.' };
}

const RETRY_CODES = new Set(['server', 'quota', 'model', 'timeout']);

async function callModel({
  key,
  model,
  system = '',
  contents,
  json = false,
  temperature = 0.9,
  maxTokens = 1024,
  timeoutMs = 30000,
  signal,
  fetchImpl = fetch,
}) {
  const url = `${ENDPOINT}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(String(key).trim())}`;
  const body = {
    contents,
    generationConfig: { temperature, maxOutputTokens: maxTokens },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (json) body.generationConfig.responseMimeType = 'application/json';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort('timeout'), timeoutMs);
  const onAbort = () => ctrl.abort('external');
  if (signal) {
    if (signal.aborted) ctrl.abort('external');
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch {
    if (signal?.aborted) throw new AIError('aborted', 'Đã dừng.');
    if (ctrl.signal.aborted) throw new AIError('timeout', 'Gia sư trả lời hơi lâu. Thử lại nhé.');
    throw new AIError('network', 'Chưa kết nối được tới Google. Kiểm tra mạng rồi thử lại nhé.');
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* body không phải JSON */
  }
  if (!res.ok) {
    const mapped = mapHttpError(res.status, data?.error?.message || '');
    throw new AIError(mapped.code, mapped.message);
  }
  const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) {
    const reason = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason || '';
    if (reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT') {
      throw new AIError('safety', 'Nội dung bị bộ lọc an toàn chặn. Thử chủ đề khác nhé.');
    }
    throw new AIError('empty', 'Gia sư trả lời trống. Thử lại nhé.');
  }
  return text;
}

/**
 * Gọi Gemini với mô hình đã chọn; nếu mô hình đó quá tải, treo quá lâu, hết lượt
 * hoặc đã bị gỡ thì tự thử các mô hình kế tiếp trong AI_MODELS — mỗi mô hình có
 * hạn mức riêng. timeoutMs là tổng thời gian chờ của cả lần gọi.
 */
export async function callGemini({ key, model, signal, timeoutMs = 30000, ...rest }) {
  if (!String(key || '').trim()) {
    throw new AIError('nokey', 'Chưa có khoá AI. Thêm khoá Gemini miễn phí trong Cài đặt nhé.');
  }
  const want = String(model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const list = [...new Set([want, ...AI_MODELS])];
  const deadline = Date.now() + timeoutMs;
  let last = null;
  for (let i = 0; i < list.length; i++) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) break;
    // Mô hình đầu chỉ được nửa thời gian để còn chỗ cho mô hình dự phòng.
    const budget = i === list.length - 1 ? remaining : Math.min(remaining, Math.ceil(timeoutMs / 2));
    try {
      return await callModel({ key, model: list[i], signal, timeoutMs: budget, ...rest });
    } catch (e) {
      if (!(e instanceof AIError) || !RETRY_CODES.has(e.code) || signal?.aborted) throw e;
      last = e;
    }
  }
  throw last || new AIError('timeout', 'Gia sư trả lời hơi lâu. Thử lại nhé.');
}

export function parseJsonLoose(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) throw new AIError('format', 'Gia sư gửi về chưa đúng định dạng.');
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch {
    throw new AIError('format', 'Gia sư gửi về chưa đúng định dạng.');
  }
}

const LEVEL_BRIEF = {
  1: 'A1 (beginner): very simple high-frequency words, short sentences of 5–9 words, 45–65 words in total, mostly present simple or simple past.',
  2: 'A2 (elementary): 65–90 words, simple sentences with basic linking words, everyday vocabulary plus a few genuinely useful new chunks.',
  3: 'B1 (intermediate): 90–120 words, natural everyday English, some phrasal verbs and idioms, varied sentence length.',
  4: 'B2 (upper-intermediate): 110–150 words, rich idiomatic English with humour or nuance, varied rhythm.',
};

export function buildStorySystem(level) {
  return [
    'You are a veteran English tutor with 30+ years of experience helping Vietnamese adults acquire English naturally — the way children learn: through interesting input, not grammar rules or rote memorisation.',
    `Write ONE short, vivid micro-story in natural English at this level — ${LEVEL_BRIEF[level] || LEVEL_BRIEF[2]}`,
    'Rules:',
    '- Tell a real little story with a small arc or a gentle twist. Be specific, warm and a bit funny. No textbook dialogue, no moralising, no grammar explanations.',
    '- Use natural everyday English that people actually say and write.',
    '- Choose EXACTLY 3 chunks (natural phrases of 2–5 words, never single words) from the story that a Vietnamese learner would love to reuse. Each chunk must appear VERBATIM in the story body.',
    '- For each chunk: vi = short natural Vietnamese meaning IN THIS CONTEXT; note = one short Vietnamese line about how it feels or when people say it (no grammar jargon).',
    '- Write EXACTLY 2 comprehension questions in simple English about what happened (never about grammar). Each has 3 short options and one correct answer index (0, 1 or 2); why = one short Vietnamese sentence explaining why, based on the story.',
    'Return ONLY valid JSON with exactly these keys: title (English, short), titleVi (Vietnamese), body (story text; two short paragraphs separated by \\n\\n), chunks (array of exactly 3 objects {en, vi, note}), questions (array of exactly 2 objects {q, options, answer, why}).',
  ].join('\n');
}

export function buildStoryPrompt({ level, topic, revisit = [], avoidTitles = [] }) {
  const lines = [];
  if (topic) lines.push(`Topic: ${topic.label} — lean into this setting: ${topic.hint}.`);
  if (level) lines.push(`Target level: ${level}.`);
  if (revisit.length) {
    lines.push(
      `If it fits naturally, weave in these phrases the learner met before (verbatim, at most two; skip any that feel forced): ${revisit
        .map((r) => `"${r}"`)
        .join(', ')}.`
    );
  }
  if (avoidTitles.length) {
    lines.push(`Do not reuse these recent titles or plots: ${avoidTitles.map((t) => `"${t}"`).join('; ')}.`);
  }
  lines.push('Write the story and return the JSON now.');
  return lines.join('\n');
}

export function sanitizeStory(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new AIError('format', 'Gia sư gửi về chưa đúng định dạng.');
  }
  const title = String(raw.title || '').trim();
  const titleVi = String(raw.titleVi || '').trim();
  const body = String(raw.body || '')
    .replace(/\r/g, '')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join('\n\n');
  if (!title || countWords(body) < 20) {
    throw new AIError('format', 'Câu chuyện AI viết chưa đủ rõ.');
  }
  const chunks = (Array.isArray(raw.chunks) ? raw.chunks : [])
    .map((c) => ({
      en: String(c?.en || '').trim(),
      vi: String(c?.vi || '').trim(),
      note: String(c?.note || '').trim(),
    }))
    .filter((c) => c.en && c.vi && containsPhrase(body, c.en))
    .slice(0, 3)
    .map((c) => ({ ...c, hint: findSentence(body, c.en) }));
  if (chunks.length < 2) {
    throw new AIError('format', 'Câu chuyện AI viết thiếu cụm từ cần thiết.');
  }
  const questions = (Array.isArray(raw.questions) ? raw.questions : [])
    .map((q) => ({
      q: String(q?.q || '').trim(),
      options: (Array.isArray(q?.options) ? q.options : []).map((o) => String(o || '').trim()).filter(Boolean).slice(0, 3),
      answer: Number(q?.answer),
      why: String(q?.why || '').trim(),
    }))
    .filter((q) => q.q && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length)
    .slice(0, 2);
  if (!questions.length) {
    throw new AIError('format', 'Câu chuyện AI viết thiếu câu hỏi.');
  }
  return {
    id: 'ai_' + shortHash(title + '|' + body),
    source: 'ai',
    level: null,
    topic: null,
    title,
    titleVi,
    body,
    chunks,
    questions,
    wordCount: countWords(body),
  };
}

export async function generateStory(opts) {
  const { key, model, level, topic, revisit = [], avoidTitles = [], signal, fetchImpl } = opts;
  const text = await callGemini({
    key,
    model,
    signal,
    fetchImpl,
    json: true,
    temperature: 0.95,
    maxTokens: 2600,
    timeoutMs: 60000,
    system: buildStorySystem(level),
    contents: [{ role: 'user', parts: [{ text: buildStoryPrompt({ level, topic, revisit, avoidTitles }) }] }],
  });
  const story = sanitizeStory(parseJsonLoose(text));
  story.level = level;
  story.topic = topic?.id || '';
  return story;
}

export function buildGlossSystem(level) {
  return [
    'You are a warm English tutor for a Vietnamese learner. Explain one word or phrase exactly as it is used in the given sentence.',
    `Learner level: ${level || 2}.`,
    'Return ONLY JSON: {"vi": "...", "note": "...", "example": "..."}',
    '- vi: short, natural Vietnamese meaning of the word IN THIS SENTENCE.',
    '- note: one short Vietnamese line about the nuance or when people say it. No grammar jargon.',
    '- example: ONE new, short, natural English sentence using the word the same way.',
  ].join('\n');
}

export function sanitizeGloss(raw, fallbackWord = '') {
  const vi = String(raw?.vi || '').trim();
  if (!vi) throw new AIError('format', 'Không đọc được nghĩa trả về.');
  return {
    word: fallbackWord,
    vi,
    note: String(raw?.note || '').trim(),
    example: String(raw?.example || '').trim(),
  };
}

export async function explainWord({ key, model, word, sentence, level, signal, fetchImpl }) {
  const text = await callGemini({
    key,
    model,
    signal,
    fetchImpl,
    json: true,
    temperature: 0.5,
    maxTokens: 1024,
    timeoutMs: 30000,
    system: buildGlossSystem(level),
    contents: [
      {
        role: 'user',
        parts: [{ text: `Word: "${word}"\nSentence: "${sentence}"` }],
      },
    ],
  });
  return sanitizeGloss(parseJsonLoose(text), word);
}

export function buildChatSystem({ level = 2, scene } = {}) {
  return [
    'You are Mia, a warm, curious English conversation partner for a Vietnamese adult learner.',
    `Learner level: ${LEVEL_BRIEF[level] || LEVEL_BRIEF[2]}`,
    'How you talk:',
    '- Reply like a real friend: 1–3 short, natural sentences at the learner\'s level. Never lecture.',
    '- React to what they mean first. If they make a mistake, naturally use the correct form in your reply (recast it). Never point the mistake out, never explain grammar, never use grammar terms.',
    '- End with exactly one short, easy follow-up question.',
    '- If they write in Vietnamese or seem stuck, give a tiny English hint (a few words they could say) and keep the conversation going.',
    '- If you use a useful new phrase, you may add a very short Vietnamese meaning in parentheses — at most once per reply.',
    scene?.prompt ? `Scene: ${scene.prompt}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function chatReply({ key, model, level, scene, history = [], message, signal, fetchImpl }) {
  const contents = history
    .filter((h) => h.text)
    .map((h) => ({ role: h.role === 'ai' || h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] }));
  contents.push({ role: 'user', parts: [{ text: message }] });
  const text = await callGemini({
    key,
    model,
    signal,
    fetchImpl,
    temperature: 0.9,
    maxTokens: 1024,
    timeoutMs: 40000,
    system: buildChatSystem({ level, scene }),
    contents,
  });
  return text.trim();
}

export async function testKey({ key, model, fetchImpl }) {
  const text = await callGemini({
    key,
    model,
    fetchImpl,
    temperature: 0,
    maxTokens: 64,
    timeoutMs: 30000,
    contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: OK' }] }],
  });
  return text.trim();
}
