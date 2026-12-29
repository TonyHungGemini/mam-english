import { STORIES } from './content.js';
import { TALKS } from './talks.data.js';
import { makeRevisitItem, shortHash } from './text.js';
import { DEFAULT_TTS_VOICE } from './tts.js';

export const STORAGE_KEY = 'mam_state_v1';
export const INTERVALS = [1, 3, 7, 14, 30, 60];
const MAX_DONE_DATES = 400;
const MAX_CHATS = 80;
const MAX_STORIES = 60;

function pad(n) {
  return String(n).padStart(2, '0');
}

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDate(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateStr, n) {
  const dt = parseDate(dateStr);
  dt.setDate(dt.getDate() + n);
  return todayStr(dt);
}

export function daysBetween(a, b) {
  const ta = Date.UTC(parseDate(a).getFullYear(), parseDate(a).getMonth(), parseDate(a).getDate());
  const tb = Date.UTC(parseDate(b).getFullYear(), parseDate(b).getMonth(), parseDate(b).getDate());
  return Math.round((tb - ta) / 86400000);
}

export function dateLabelVi(dateStr) {
  const dt = parseDate(dateStr);
  const days = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return `${days[dt.getDay()]}, ${dt.getDate()}/${dt.getMonth() + 1}`;
}

export function defaultState() {
  return {
    version: 1,
    profile: {
      name: '',
      level: 2,
      topics: ['daily', 'farm', 'family'],
      goalMin: 5,
      onboarded: false,
      createdAt: '',
    },
    settings: {
      aiKey: '',
      aiModel: 'gemini-flash-latest',
      azureKey: '',
      azureRegion: '',
      voiceURI: '',
      rate: 0.95,
      ttsVoice: DEFAULT_TTS_VOICE,
      reminderTime: '20:00',
    },
    progress: { doneDates: [], totalMinutes: 0, sessions: 0, talkDone: {} },
    seen: {},
    recentTitles: [],
    phrases: [],
    lines: [],
    stories: [],
    chats: [],
    chatScene: 'free',
    session: null,
    updatedAt: '',
  };
}

function getStorage() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* ignore */
  }
  return null;
}

function mergeState(base, saved) {
  const out = { ...base };
  if (!saved || typeof saved !== 'object') return out;
  out.profile = { ...base.profile, ...(saved.profile || {}) };
  out.settings = { ...base.settings, ...(saved.settings || {}) };
  out.progress = { ...base.progress, ...(saved.progress || {}) };
  out.progress.doneDates = Array.isArray(out.progress.doneDates) ? out.progress.doneDates : [];
  const talkDone = out.progress.talkDone;
  out.progress.talkDone = talkDone && typeof talkDone === 'object' && !Array.isArray(talkDone) ? talkDone : {};
  out.seen = saved.seen && typeof saved.seen === 'object' ? saved.seen : {};
  out.recentTitles = Array.isArray(saved.recentTitles) ? saved.recentTitles : [];
  out.phrases = Array.isArray(saved.phrases) ? saved.phrases : [];
  out.lines = Array.isArray(saved.lines) ? saved.lines : [];
  out.stories = (Array.isArray(saved.stories) ? saved.stories : []).map(cleanArchiveEntry).filter(Boolean);
  out.chats = Array.isArray(saved.chats) ? saved.chats : [];
  out.chatScene = typeof saved.chatScene === 'string' ? saved.chatScene : 'free';
  out.session = saved.session && typeof saved.session === 'object' ? saved.session : null;
  out.updatedAt = saved.updatedAt || '';
  return out;
}

export function loadState() {
  const st = getStorage();
  if (!st) return defaultState();
  try {
    const raw = st.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return mergeState(defaultState(), JSON.parse(raw));
  } catch {
    return defaultState();
  }
}

export function saveState(state) {
  state.updatedAt = new Date().toISOString();
  const st = getStorage();
  if (!st) return;
  try {
    st.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* hết dung lượng: bỏ qua, app vẫn chạy trong phiên */
  }
}

export function exportBackup(state) {
  const copy = { ...state, settings: { ...state.settings, aiKey: '', azureKey: '' } };
  return JSON.stringify(copy, null, 2);
}

export function importBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Tệp sao lưu không đọc được.');
  }
  if (!data || typeof data !== 'object' || !data.profile || !Array.isArray(data.phrases)) {
    throw new Error('Tệp này không phải bản sao lưu của Mầm.');
  }
  return mergeState(defaultState(), data);
}

export function computeStreaks(doneDates, today) {
  const set = new Set(doneDates || []);
  let current = 0;
  let cursor = set.has(today) ? today : addDays(today, -1);
  while (set.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  const sorted = [...set].sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const d of sorted) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }
  return { current, best };
}

export function markDayDone(state, today) {
  const list = state.progress.doneDates;
  if (list.includes(today)) return false;
  list.push(today);
  list.sort();
  if (list.length > MAX_DONE_DATES) list.splice(0, list.length - MAX_DONE_DATES);
  return true;
}

export function addMinutes(state, minutes) {
  const m = Math.max(0, Math.round(minutes));
  state.progress.totalMinutes = (state.progress.totalMinutes || 0) + m;
  state.progress.sessions = (state.progress.sessions || 0) + 1;
  return m;
}

/** Ghi nhận đã luyện xong một đoạn giao tiếp; trả về true nếu đây là lần đầu. */
export function markTalkDone(state, id, today = todayStr()) {
  const key = String(id || '').trim();
  if (!key) return false;
  if (!state.progress.talkDone || typeof state.progress.talkDone !== 'object') state.progress.talkDone = {};
  const first = !state.progress.talkDone[key];
  state.progress.talkDone[key] = today;
  return first;
}

export function talkDoneCount(state) {
  const done = state.progress?.talkDone || {};
  return TALKS.filter((t) => done[t.id]).length;
}

export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

/** Ngày Thứ Hai đầu tuần chứa `dateStr`. */
export function startOfWeek(dateStr) {
  const dt = parseDate(dateStr);
  return addDays(dateStr, -((dt.getDay() + 6) % 7));
}

/** Tổng kết tuần từ Thứ Hai đến hôm nay: ngày học, cụm từ mới/gặp lại, đoạn giao tiếp, truyện đọc. */
export function computeWeekSummary(state, today = todayStr()) {
  const start = startOfWeek(today);
  const end = addDays(start, 6);
  const done = new Set(state.progress?.doneDates || []);
  const inWeek = (d) => typeof d === 'string' && d >= start && d <= today;
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    days.push({ date, label: WEEKDAY_SHORT[i], done: done.has(date), today: date === today, future: date > today });
  }
  const phrases = Array.isArray(state.phrases) ? state.phrases : [];
  const talkDone = state.progress?.talkDone && typeof state.progress.talkDone === 'object' ? state.progress.talkDone : {};
  const stories = Array.isArray(state.stories) ? state.stories : [];
  return {
    start,
    end,
    today,
    days,
    daysDone: days.filter((d) => !d.future && d.done).length,
    daysElapsed: days.filter((d) => !d.future).length,
    newPhrases: phrases.filter((p) => inWeek(p.addedAt)).length,
    reviewed: phrases.filter((p) => inWeek(p.lastMet)).length,
    talks: Object.values(talkDone).filter(inWeek).length,
    stories: stories.filter((e) => inWeek(e?.lastReadAt || e?.readAt)).length,
    streak: computeStreaks(state.progress?.doneDates, today).current,
  };
}

export function computeStats(state, today) {
  const { current, best } = computeStreaks(state.progress.doneDates, today);
  const days = new Set(state.progress.doneDates).size;
  return {
    streak: current,
    best,
    days,
    minutes: state.progress.totalMinutes || 0,
    phraseCount: state.phrases.length,
    lineCount: state.lines.length,
    dueCount: duePhrases(state, today, 999).length,
    doneToday: state.progress.doneDates.includes(today),
  };
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function findPhrase(state, en) {
  const key = String(en || '').trim().toLowerCase();
  return state.phrases.find((p) => p.en.trim().toLowerCase() === key) || null;
}

export function addPhrase(state, chunk, today = todayStr(), source = 'story') {
  const en = String(chunk.en || '').trim();
  const vi = String(chunk.vi || '').trim();
  if (!en || !vi) return { phrase: null, isNew: false };
  const existing = findPhrase(state, en);
  if (existing) {
    if (!existing.vi && vi) existing.vi = vi;
    if (!existing.note && chunk.note) existing.note = chunk.note;
    if (!existing.hint && chunk.hint) existing.hint = chunk.hint;
    return { phrase: existing, isNew: false };
  }
  const phrase = {
    id: makeId('p'),
    en,
    vi,
    note: String(chunk.note || '').trim(),
    hint: String(chunk.hint || '').trim(),
    source,
    addedAt: today,
    met: 0,
    intervalIdx: 0,
    due: addDays(today, 1),
  };
  state.phrases.unshift(phrase);
  return { phrase, isNew: true };
}

export function removePhrase(state, id) {
  const i = state.phrases.findIndex((p) => p.id === id);
  if (i >= 0) state.phrases.splice(i, 1);
}

export function duePhrases(state, today, limit = 50) {
  return state.phrases
    .filter((p) => p.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due) || String(a.addedAt).localeCompare(String(b.addedAt)))
    .slice(0, limit);
}

export function reviewPhrase(state, id, remembered, today = todayStr()) {
  const p = state.phrases.find((x) => x.id === id);
  if (!p) return null;
  p.met = (p.met || 0) + 1;
  if (remembered) {
    p.intervalIdx = Math.min((p.intervalIdx || 0) + 1, INTERVALS.length - 1);
  } else {
    p.intervalIdx = 0;
  }
  p.due = addDays(today, INTERVALS[p.intervalIdx]);
  p.lastMet = today;
  return p;
}

export function revisitGapDays(phrase) {
  return INTERVALS[Math.min(phrase.intervalIdx || 0, INTERVALS.length - 1)];
}

export function buildRevisitItems(state, today = todayStr(), limit = 3, rand = Math.random) {
  return duePhrases(state, today, limit).map((p) => makeRevisitItem(p, state.phrases, rand));
}

export function addLine(state, en, storyTitle = '', today = todayStr()) {
  const text = String(en || '').trim();
  if (!text) return { line: null, isNew: false };
  const existing = state.lines.find((l) => l.en.trim().toLowerCase() === text.toLowerCase());
  if (existing) return { line: existing, isNew: false };
  const line = { id: makeId('l'), en: text, storyTitle, addedAt: today };
  state.lines.unshift(line);
  return { line, isNew: true };
}

export function removeLine(state, id) {
  const i = state.lines.findIndex((l) => l.id === id);
  if (i >= 0) state.lines.splice(i, 1);
}

function cleanStory(story) {
  if (!story || typeof story !== 'object') return null;
  const id = String(story.id || '').trim();
  const title = String(story.title || '').trim();
  const body = String(story.body || '').trim();
  if (!id || !title || !body) return null;
  const chunks = (Array.isArray(story.chunks) ? story.chunks : [])
    .map((c) => ({
      en: String(c?.en || '').trim(),
      vi: String(c?.vi || '').trim(),
      note: String(c?.note || '').trim(),
      hint: String(c?.hint || '').trim(),
    }))
    .filter((c) => c.en && c.vi);
  const questions = (Array.isArray(story.questions) ? story.questions : [])
    .map((q) => ({
      q: String(q?.q || '').trim(),
      options: (Array.isArray(q?.options) ? q.options : []).map((o) => String(o || '').trim()).filter(Boolean).slice(0, 4),
      answer: Number(q?.answer),
      why: String(q?.why || '').trim(),
    }))
    .filter((q) => q.q && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
  return {
    id,
    source: story.source === 'ai' ? 'ai' : 'offline',
    level: Number(story.level) || null,
    topic: String(story.topic || ''),
    title,
    titleVi: String(story.titleVi || '').trim(),
    body,
    chunks,
    questions,
    wordCount: Number(story.wordCount) || 0,
  };
}

function cleanArchiveEntry(entry) {
  const story = cleanStory(entry?.story);
  if (!story) return null;
  const readAt = String(entry.readAt || entry.lastReadAt || '');
  return {
    id: story.id,
    story,
    readAt,
    lastReadAt: String(entry.lastReadAt || readAt),
    times: Math.max(1, Number(entry.times) || 1),
    minutes: Math.max(0, Number(entry.minutes) || 0),
  };
}

/** Cất truyện vừa đọc xong vào kệ "Truyện đã đọc" (mới nhất đứng đầu). */
export function archiveStory(state, story, readAt = todayStr(), minutes = 0) {
  if (!Array.isArray(state.stories)) state.stories = [];
  const clean = cleanStory(story);
  if (!clean) return null;
  const list = state.stories;
  const i = list.findIndex((e) => e && e.id === clean.id);
  const mins = Math.max(0, Math.round(Number(minutes) || 0));
  let entry;
  if (i >= 0) {
    const prev = list[i];
    list.splice(i, 1);
    entry = {
      id: clean.id,
      story: clean,
      readAt: prev.readAt || readAt,
      lastReadAt: readAt,
      times: (Number(prev.times) || 1) + 1,
      minutes: Math.max(Number(prev.minutes) || 0, mins),
    };
  } else {
    entry = { id: clean.id, story: clean, readAt, lastReadAt: readAt, times: 1, minutes: mins };
  }
  list.unshift(entry);
  if (list.length > MAX_STORIES) list.splice(MAX_STORIES);
  return entry;
}

export function findArchivedStory(state, id) {
  return (state.stories || []).find((e) => e && e.id === id) || null;
}

export function removeArchivedStory(state, id) {
  if (!Array.isArray(state.stories)) return false;
  const i = state.stories.findIndex((e) => e && e.id === id);
  if (i < 0) return false;
  state.stories.splice(i, 1);
  return true;
}

export function recordStorySeen(state, story, today = todayStr()) {
  const prev = state.seen[story.id] || { last: '', count: 0 };
  state.seen[story.id] = { last: today, count: (prev.count || 0) + 1 };
  if (story.source === 'ai' && story.title) {
    state.recentTitles = [story.title, ...state.recentTitles.filter((t) => t !== story.title)].slice(0, 10);
  }
}

/** Chọn truyện có sẵn phù hợp nhất: ưu tiên đúng cấp + chủ đề, rồi mới nới điều kiện. */
export function pickOfflineStory(state, today = todayStr()) {
  const lvl = Number(state.profile?.level) || 2;
  const topics = state.profile?.topics?.length ? state.profile.topics : ['daily'];
  const seen = state.seen || {};
  const pools = [
    STORIES.filter((s) => s.level === lvl && topics.includes(s.topic)),
    STORIES.filter((s) => s.level === lvl),
    STORIES.filter((s) => Math.abs(s.level - lvl) <= 1),
    STORIES,
  ];
  for (const pool of pools) {
    if (!pool.length) continue;
    const fresh = pool.filter((s) => seen[s.id]?.last !== today);
    const list = fresh.length ? fresh : pool;
    const ranked = [...list].sort((a, b) => {
      const la = seen[a.id]?.last || '';
      const lb = seen[b.id]?.last || '';
      if (la !== lb) return la < lb ? -1 : 1;
      const ca = seen[a.id]?.count || 0;
      const cb = seen[b.id]?.count || 0;
      if (ca !== cb) return ca - cb;
      return shortHash(a.id + today).localeCompare(shortHash(b.id + today));
    });
    return ranked[0];
  }
  return STORIES[0];
}

export function pushChat(state, msg) {
  state.chats.push({ at: new Date().toISOString(), ...msg });
  if (state.chats.length > MAX_CHATS) {
    state.chats.splice(0, state.chats.length - MAX_CHATS);
  }
}

export function chatHistoryForAI(chats, limit = 12) {
  return chats
    .filter((m) => (m.role === 'user' || m.role === 'ai') && !m.kind && String(m.text || '').trim())
    .slice(-limit)
    .map((m) => ({ role: m.role === 'ai' ? 'model' : 'user', text: m.text }));
}
