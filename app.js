import {
  esc,
  splitParagraphs,
  planTokens,
  sentenceAt,
  pickBestLine,
  wordOverlap,
  findSentence,
  shortHash,
} from './js/text.js';
import { LEVELS, TOPICS, TIPS, SCENES, levelInfo, topicLabel } from './js/content.js';
import { TALKS, TALK_COUNT, TALK_TOPICS, getTalk } from './js/talks.data.js';
import {
  STORAGE_KEY,
  todayStr,
  addDays,
  daysBetween,
  dateLabelVi,
  defaultState,
  loadState,
  saveState,
  exportBackup,
  importBackup,
  computeStats,
  computeWeekSummary,
  markDayDone,
  addMinutes,
  markTalkDone,
  talkDoneCount,
  addPhrase,
  findPhrase,
  removePhrase,
  duePhrases,
  reviewPhrase,
  revisitGapDays,
  buildRevisitItems,
  addLine,
  removeLine,
  archiveStory,
  findArchivedStory,
  removeArchivedStory,
  recordStorySeen,
  pickOfflineStory,
  pushChat,
  chatHistoryForAI,
} from './js/store.js';
import { AIError, AI_MODELS, DEFAULT_MODEL, generateStory, explainWord, chatReply, testKey } from './js/ai.js';
import {
  speechSupported,
  getEnglishVoices,
  speak,
  stopSpeaking,
  recognitionSupported,
  recognizeOnce,
  recognizeErrorMessage,
} from './js/speech.js';
import {
  TTS_MODELS,
  VOICE_GROUPS,
  DEFAULT_TTS_VOICE,
  voiceLabel,
  voicesByGender,
  ttsCacheKey,
  geminiTts,
} from './js/tts.js';
import {
  PIPER_VOICES,
  PIPER_PREFIX,
  DEFAULT_LOCAL_VOICE,
  isLocalVoice,
  localVoiceId,
  localVoiceLabel,
  speechEngine,
  fallbackAfterGemini,
} from './js/piper-voices.js';
import { piperSupported, piperSynth, piperStored } from './js/piper.js';
import {
  AZURE_PREFIX,
  AZURE_VOICES,
  AZURE_REGIONS,
  AZURE_DEFAULT_VOICE,
  AZURE_FREE_VOICE,
  AZURE_TEST_TEXT,
  VOICE_TEST_TEXT,
  EDGE_VOICE_IDS,
  isAzureVoice,
  azureVoiceId,
  azureVoice,
  azureVoiceLabel,
  azureTts,
  isEdgeBundledVoice,
  edgeClipBundled,
  edgeBundledTts,
  normalizeRegion,
  regionValid,
} from './js/azure.js';
import { icon } from './js/icons.js';
import {
  REMINDER_DEFAULT_TIME,
  REMINDER_FILE,
  normalizeReminderTime,
  buildReminderIcs,
} from './js/reminder.js';

let S = loadState();
let currentScreen = 'home';
let onboard = null;
let chatBusy = false;
let sessionBusy = false;
let glossSeq = 0;
let installEvt = null;
let glossCache = {};

const uiState = { notebookQuery: '', notebookFilter: 'all', talkTopic: 'all' };

const GLOSS_KEY = 'mam_gloss_v1';

function loadGlossCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(GLOSS_KEY) || '{}');
    glossCache = raw && typeof raw === 'object' ? raw : {};
  } catch {
    glossCache = {};
  }
}

function saveGlossCache() {
  try {
    const keys = Object.keys(glossCache);
    if (keys.length > 300) {
      for (const k of keys.slice(0, keys.length - 300)) delete glossCache[k];
    }
    localStorage.setItem(GLOSS_KEY, JSON.stringify(glossCache));
  } catch {
    /* ignore */
  }
}

function persist() {
  saveState(S);
}

function $(sel, root = document) {
  return root.querySelector(sel);
}

function $$(sel, root = document) {
  return [...root.querySelectorAll(sel)];
}

function hasAI() {
  return !!(S.settings.aiKey && String(S.settings.aiKey).trim());
}

function hasAzure() {
  return !!(S.settings.azureKey && String(S.settings.azureKey).trim() && normalizeRegion(S.settings.azureRegion));
}

/* ------------------------------ Giọng đọc ------------------------------ */

const TTS_CACHE_NAME = 'mam-tts-v1';
const TTS_CACHE_MAX = 20;
const TTS_MEM_MAX = 30;
const ttsCache = new Map();
let ttsEl = null;
let ttsFinish = null;
let ttsCtrl = null;
let voiceSeq = 0;
let geminiDownDay = '';
let geminiDownNotedDay = '';
let azureDownDay = '';
let azureDownNotedDay = '';
let edgeMissNotedDay = '';

function stopTts() {
  if (ttsCtrl) {
    try {
      ttsCtrl.abort('stop');
    } catch {
      /* ignore */
    }
    ttsCtrl = null;
  }
  if (ttsEl) {
    const el = ttsEl;
    ttsEl = null;
    const finish = ttsFinish;
    ttsFinish = null;
    try {
      el.pause();
      el.src = '';
    } catch {
      /* ignore */
    }
    if (finish) finish(false);
  }
}

function stopVoice() {
  voiceSeq++;
  stopTts();
  stopSpeaking();
}

function memSetTts(ckey, url) {
  ttsCache.set(ckey, url);
  const keys = [...ttsCache.keys()];
  while (keys.length > TTS_MEM_MAX) {
    const old = keys.shift();
    try {
      URL.revokeObjectURL(ttsCache.get(old));
    } catch {
      /* ignore */
    }
    ttsCache.delete(old);
  }
}

function cacheRequest(ckey) {
  return new Request(`/__tts/${encodeURIComponent(ckey)}`);
}

function cacheStore() {
  try {
    return typeof caches === 'undefined' ? null : caches;
  } catch {
    return null;
  }
}

/** Audio đã đọc được ghi nhớ lại để không tốn lượt miễn phí mỗi ngày. */
async function cachedTtsUrl(ckey) {
  const hit = ttsCache.get(ckey);
  if (hit) return hit;
  const store = cacheStore();
  if (!store) return '';
  try {
    const c = await store.open(TTS_CACHE_NAME);
    const res = await c.match(cacheRequest(ckey));
    if (!res) return '';
    const url = URL.createObjectURL(await res.blob());
    memSetTts(ckey, url);
    return url;
  } catch {
    return '';
  }
}

async function saveTtsBlob(ckey, blob) {
  const url = URL.createObjectURL(blob);
  memSetTts(ckey, url);
  const store = cacheStore();
  if (!store) return url;
  try {
    const c = await store.open(TTS_CACHE_NAME);
    await c.put(cacheRequest(ckey), new Response(blob, { headers: { 'Content-Type': blob.type || 'audio/wav' } }));
    const keys = await c.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - TTS_CACHE_MAX))) await c.delete(k);
  } catch {
    /* hết dung lượng: vẫn dùng được trong phiên này */
  }
  return url;
}

function playTtsUrl(url, rate) {
  return new Promise((resolve) => {
    stopTts();
    const a = new Audio(url);
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      if (ttsFinish === finish) ttsFinish = null;
      if (ttsEl === a) ttsEl = null;
      resolve(ok);
    };
    ttsEl = a;
    ttsFinish = finish;
    a.playbackRate = Math.min(1.5, Math.max(0.5, Number(rate) || 0.95));
    a.addEventListener('ended', () => finish(true));
    a.addEventListener('error', () => finish(false));
    a.play().catch(() => finish(false));
  });
}

function offline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function speakMachine(text, speed) {
  return speak(text, { rate: speed, voiceURI: S.settings.voiceURI });
}

/**
 * Tạo (hoặc lấy lại từ bộ nhớ) giọng miễn phí Piper cho một đoạn.
 * onState: 'preparing' kèm nhãn tiến độ tải / tạo giọng.
 */
async function localSpeechUrl(content, voiceId, { seq, onState } = {}) {
  const ckey = ttsCacheKey(content, PIPER_PREFIX + voiceId);
  const hit = await cachedTtsUrl(ckey);
  if (hit) return hit;
  if (seq !== voiceSeq) return '';
  onState?.('preparing', 'Đang chuẩn bị giọng miễn phí…');
  try {
    const res = await piperSynth(voiceId, content, {
      onProgress: (p) => {
        if (seq !== voiceSeq) return;
        if (p.phase === 'download') {
          const pct = p.total ? Math.min(99, Math.floor((p.loaded / p.total) * 100)) : null;
          onState?.('preparing', pct !== null ? `Đang tải giọng miễn phí ${pct}%…` : 'Đang tải giọng miễn phí…');
        } else if (p.phase === 'load') {
          onState?.('preparing', 'Đang mở giọng miễn phí…');
        } else if (p.phase === 'synth') {
          onState?.('preparing', 'Đang tạo giọng đọc…');
        }
      },
    });
    if (seq !== voiceSeq) return '';
    const blob = new Blob([res.wav], { type: 'audio/wav' });
    return await saveTtsBlob(ckey, blob);
  } catch (e) {
    if (seq !== voiceSeq) return '';
    toast(e?.message || 'Giọng miễn phí chưa đọc được.');
    return '';
  }
}

/**
 * Đọc bằng giọng người thật: giọng miễn phí Piper chạy trong máy (không giới hạn lượt)
 * hoặc Gemini (khi còn lượt). Hết lượt / lỗi / mất mạng thì tự rơi về giọng miễn phí,
 * cuối cùng mới đến giọng máy.
 * onState: 'preparing' (kèm nhãn) khi đang lấy giọng, 'playing' khi đang phát.
 */
async function speakText(text, { rateMul = 1, onState } = {}) {
  stopVoice();
  const seq = voiceSeq;
  const content = String(text || '').trim();
  if (!content) return false;
  const speed = (Number(S.settings.rate) || 0.95) * rateMul;
  const voice = S.settings.ttsVoice || DEFAULT_TTS_VOICE;
  const local = piperSupported();
  const online = !offline();
  const day = todayStr();
  if (geminiDownDay !== day) geminiDownDay = '';
  if (azureDownDay !== day) azureDownDay = '';
  const fallbackId = isLocalVoice(voice) ? localVoiceId(voice) : DEFAULT_LOCAL_VOICE;
  let stored = null;
  const localReady = async () => {
    if (stored === null) stored = local ? await piperStored(fallbackId) : false;
    return stored;
  };

  const engine = speechEngine({
    voice,
    hasAI: hasAI(),
    hasAzure: hasAzure(),
    hasEdge: isAzureVoice(voice) && isEdgeBundledVoice(azureVoiceId(voice)),
    online,
    geminiDown: geminiDownDay === day,
    azureDown: azureDownDay === day,
    localSupported: local,
    localStored: await localReady(),
  });

  if (engine === 'local') {
    const localUrl = await localSpeechUrl(content, fallbackId, { seq, onState });
    if (seq !== voiceSeq) return false;
    onState?.('playing');
    if (!localUrl) return speakMachine(content, speed);
    return playTtsUrl(localUrl, speed);
  }
  if (engine === 'machine') {
    onState?.('playing');
    return speakMachine(content, speed);
  }

  const isAz = engine === 'azure';
  const cloudName = isAz ? 'Azure' : 'Gemini';
  const ckey = ttsCacheKey(content, voice);
  let url = await cachedTtsUrl(ckey);
  if (!url) {
    onState?.('preparing');
    const ctrl = new AbortController();
    ttsCtrl = ctrl;
    try {
      let blob = null;
      if (isAz) {
        if (edgeClipBundled(ckey)) {
          try {
            blob = await edgeBundledTts({ key: ckey, signal: ctrl.signal });
          } catch (e) {
            if (e?.code === 'aborted') throw e;
            blob = null;
          }
        }
        if (!blob) {
          if (hasAzure() && online && azureDownDay !== day) {
            blob = await azureTts({
              key: S.settings.azureKey,
              region: S.settings.azureRegion,
              voice: azureVoiceId(voice),
              text: content,
              signal: ctrl.signal,
            });
          } else {
            throw new AIError(
              'noclip',
              !edgeClipBundled(ckey)
                ? 'Câu này chưa có giọng Edge lưu sẵn — Mầm đọc bằng giọng máy nhé.'
                : 'Chưa tải được giọng Edge lúc này — Mầm đọc bằng giọng máy nhé.'
            );
          }
        }
      } else {
        blob = await geminiTts({
          key: S.settings.aiKey,
          models: TTS_MODELS,
          voice,
          text: content,
          signal: ctrl.signal,
        });
      }
      if (seq !== voiceSeq) return false;
      url = await saveTtsBlob(ckey, blob);
    } catch (e) {
      if (seq !== voiceSeq) return false;
      if (e?.code !== 'aborted') {
        const hard = ['quota', 'model', 'invalid', 'voice'].includes(e?.code);
        if (hard) {
          if (isAz) azureDownDay = day;
          else geminiDownDay = day;
        }
        if (ttsCtrl === ctrl) ttsCtrl = null;
        const fb = fallbackAfterGemini({ online, localSupported: local, localStored: await localReady() });
        const edgeFree = e?.code === 'noclip' && !hasAzure();
        if (fb === 'local') {
          if (!(await localReady())) {
            const ok = confirm(
              edgeFree
                ? 'Câu này chưa có giọng Edge lưu sẵn (giọng Edge miễn phí chỉ có cho truyện, cụm từ và đoạn giao tiếp offline). Tải giọng Piper (~60 MB, chỉ một lần) để đọc mọi câu không giới hạn lượt nhé?'
                : `Giọng ${cloudName} đang hết lượt hoặc chưa dùng được. Tải giọng miễn phí (~60 MB, chỉ một lần) để Mầm đọc tiếp không giới hạn lượt nhé?`
            );
            if (!ok) {
              toast(
                edgeFree
                  ? 'Mầm dùng giọng máy cho câu này. Có thể chọn giọng Piper trong Cài đặt để đọc mọi câu miễn phí.'
                  : 'Mầm dùng giọng máy cho đoạn này. Có thể chọn giọng miễn phí trong Cài đặt.'
              );
              onState?.('playing');
              return speakMachine(content, speed);
            }
          }
          if (edgeFree) {
            if (edgeMissNotedDay !== day) {
              edgeMissNotedDay = day;
              toast('Câu này chưa có giọng Edge lưu sẵn — Mầm đọc bằng giọng miễn phí trong máy.');
            }
          } else if (isAz ? azureDownNotedDay !== day : geminiDownNotedDay !== day) {
            if (isAz) azureDownNotedDay = day;
            else geminiDownNotedDay = day;
            toast(
              hard
                ? `Hết lượt giọng ${cloudName} hôm nay — Mầm chuyển sang giọng miễn phí trong máy.`
                : `Giọng ${cloudName} chưa dùng được lúc này — Mầm chuyển sang giọng miễn phí trong máy.`
            );
          }
          const localUrl = await localSpeechUrl(content, fallbackId, { seq, onState });
          if (seq !== voiceSeq) return false;
          onState?.('playing');
          if (!localUrl) return speakMachine(content, speed);
          return playTtsUrl(localUrl, speed);
        }
        toast(e?.userMessage || 'Chưa lấy được giọng đọc.');
      }
    } finally {
      if (ttsCtrl === ctrl) ttsCtrl = null;
    }
  }
  if (seq !== voiceSeq) return false;

  onState?.('playing');
  if (!url) return speakMachine(content, speed);
  return playTtsUrl(url, speed);
}

function toast(msg, { ms = 2600 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 260);
  }, ms);
}

function autoGrow(ta) {
  if (!ta) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 130) + 'px';
}

/* ------------------------------ Sheets ------------------------------ */

function closeSheet() {
  const w = document.querySelector('.sheet-wrap');
  stopVoice();
  if (w) {
    w.classList.remove('open');
    setTimeout(() => w.remove(), 200);
  }
}

function openSheet(html, { onMount, className = '' } = {}) {
  closeSheet();
  const root = document.getElementById('overlay-root');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-backdrop"></div><div class="sheet ${className}" role="dialog" aria-modal="true">${html}</div>`;
  root.appendChild(wrap);
  wrap.querySelector('.sheet-backdrop').addEventListener('click', closeSheet);
  wrap.querySelectorAll('[data-close-sheet]').forEach((b) => b.addEventListener('click', closeSheet));
  if (onMount) onMount(wrap.querySelector('.sheet'));
  requestAnimationFrame(() => wrap.classList.add('open'));
  return wrap;
}

/* ------------------------------ Header / Router ------------------------------ */

function updateHeader() {
  const chip = document.getElementById('chip-streak');
  if (chip) {
    const st = computeStats(S, todayStr());
    chip.innerHTML = `${icon('flame', 15)} <span>${st.streak} ngày</span>`;
    chip.classList.toggle('zero', st.streak === 0);
  }
  document.getElementById('topbar')?.classList.toggle('hide', currentScreen === 'session' || !S.profile.onboarded);
  document.getElementById('bottom-nav')?.classList.toggle('hide', currentScreen === 'session' || !S.profile.onboarded);
  $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.go === currentScreen));
}

function show(screen) {
  if (screen !== 'session') stopVoice();
  currentScreen = screen;
  $$('.screen').forEach((el) => el.classList.toggle('active', el.id === `screen-${screen}`));
  updateHeader();
  if (screen === 'home') renderHome();
  else if (screen === 'talk') renderTalk();
  else if (screen === 'chat') renderChat();
  else if (screen === 'notebook') renderNotebook();
  else if (screen === 'garden') renderGarden();
  else if (screen === 'session') renderSession();
  window.scrollTo(0, 0);
}

/* ------------------------------ Onboarding ------------------------------ */

function renderOnboarding() {
  const root = document.getElementById('overlay-root');
  if (!onboard) {
    onboard = { step: 0, name: '', level: 2, topics: [], goalMin: 5, key: '', busy: false, err: '' };
  }
  const o = onboard;
  const builders = [onbWelcome, onbLevel, onbTopics, onbGoal, onbAI, onbDone];
  const body = builders[o.step]();
  const dots =
    o.step > 0 && o.step < 5
      ? `<div class="onb-steps">${[1, 2, 3, 4]
          .map((i) => `<i class="${i < o.step ? 'done' : i === o.step ? 'now' : ''}"></i>`)
          .join('')}</div>`
      : '';
  root.innerHTML = `<div class="onboard ${o.step === 0 ? 'onb-welcome' : ''}">
    <div class="onboard-inner">
      ${o.step > 0 && o.step < 5 ? `<button class="icon-btn onb-back" id="onb-back" aria-label="Quay lại">${icon('chevronLeft', 22)}</button>` : ''}
      ${dots}
      ${body}
    </div>
  </div>`;
  bindOnboarding();
}

function onbWelcome() {
  const o = onboard;
  return `
    <div class="onb-hero onb-logo">${icon('sprout', 74, 1.5)}</div>
    <p class="eyebrow">CHÀO BẠN</p>
    <h1 class="onb-title">Mầm</h1>
    <p class="onb-lead">Tiếng Anh không lớn lên nhờ nhớ quy tắc. Nó lớn lên khi bạn gặp nó đủ nhiều — trong những câu chuyện bạn thật sự muốn nghe.</p>
    <p class="onb-sub">Mỗi ngày một truyện ngắn, vài cụm từ thật. Không ngữ pháp, không học thuộc.</p>
    <label class="field"><span>Gọi bạn là gì? <em>(không bắt buộc)</em></span>
      <input id="onb-name" type="text" maxlength="24" placeholder="Ví dụ: Tony" autocomplete="off" value="${esc(o.name)}">
    </label>
    <button class="btn btn-primary" id="onb-next">Bắt đầu</button>`;
}

function onbLevel() {
  const o = onboard;
  return `
    <p class="eyebrow">MỘT PHÚT THÔI</p>
    <h2 class="onb-h">Bạn đang thấy tiếng Anh thế nào?</h2>
    <p class="onb-p">Chọn câu gần đúng nhất — bao giờ muốn đổi cũng được.</p>
    <div class="pick-list">${LEVELS.map(
      (l) => `<button class="pick ${o.level === l.id ? 'on' : ''}" data-level="${l.id}">
        <span class="pick-tag">${l.tag}</span>
        <span class="pick-main"><b>${l.label}</b><em>${l.desc}</em></span>
      </button>`
    ).join('')}</div>
    <button class="btn btn-primary" id="onb-next">Tiếp tục</button>`;
}

function onbTopics() {
  const o = onboard;
  return `
    <p class="eyebrow">CHỦ ĐỀ</p>
    <h2 class="onb-h">Chuyện gì khiến bạn muốn đọc?</h2>
    <p class="onb-p">Chọn một hoặc vài chủ đề. Truyện AI sẽ xoay quanh những thứ này.</p>
    <div class="topic-grid">${TOPICS.map(
      (t) => `<button class="pick pick-topic ${o.topics.includes(t.id) ? 'on' : ''}" data-topic="${t.id}">${t.label}</button>`
    ).join('')}</div>
    <button class="btn btn-primary" id="onb-next" ${o.topics.length ? '' : 'disabled'}>Tiếp tục</button>`;
}

function onbGoal() {
  const o = onboard;
  return `
    <p class="eyebrow">MỖI NGÀY</p>
    <h2 class="onb-h">Mỗi ngày một chút thôi nhé?</h2>
    <p class="onb-p">Ít mà đều còn hơn nhiều mà quên. Chọn khoảng thời gian bạn thấy thoải mái.</p>
    <div class="goal-row">${[5, 10, 15]
      .map((g) => `<button class="pick pick-goal ${o.goalMin === g ? 'on' : ''}" data-goal="${g}"><b>${g}</b><span>phút</span></button>`)
      .join('')}</div>
    <button class="btn btn-primary" id="onb-next">Tiếp tục</button>`;
}

function onbAI() {
  const o = onboard;
  return `
    <p class="eyebrow">GIA SƯ AI <span class="optional">tuỳ chọn</span></p>
    <h2 class="onb-h">Thêm một gia sư AI?</h2>
    <p class="onb-p">Với khoá Gemini miễn phí của Google, Mầm sẽ viết <b>truyện riêng cho bạn</b> mỗi ngày, giải nghĩa <b>bất kỳ từ nào</b> trong câu, và <b>trò chuyện</b> như một người bạn.</p>
    <ol class="howto">
      <li>Mở <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a></li>
      <li>Đăng nhập Google → bấm <b>Create API key</b> → sao chép</li>
      <li>Dán vào đây:</li>
    </ol>
    <label class="field"><span>Khoá Gemini</span>
      <input id="onb-key" type="password" placeholder="AIza…" autocomplete="off" spellcheck="false" value="${esc(o.key)}">
    </label>
    <p class="ai-msg ${o.err ? 'err' : o.busy ? 'busy' : ''}" id="onb-ai-msg">${
      o.busy ? 'Đang kiểm tra kết nối…' : esc(o.err)
    }</p>
    <p class="privacy">${icon('lock', 14)} Khoá chỉ lưu trên máy này, không gửi đi đâu ngoài Google.</p>
    <button class="btn btn-primary" id="onb-ai-connect" ${o.busy ? 'disabled' : ''}>Kết nối &amp; tiếp tục</button>
    <button class="btn btn-ghost" id="onb-ai-skip" ${o.busy ? 'disabled' : ''}>Để sau — dùng 16 truyện có sẵn</button>`;
}

function onbDone() {
  const o = onboard;
  const topics = o.topics.map((id) => topicLabel(id)).join(' · ');
  return `
    <div class="onb-hero">${plantSvg(1, { big: true })}</div>
    <p class="eyebrow">SẴN SÀNG</p>
    <h2 class="onb-h">Vườn đã sẵn sàng.</h2>
    <p class="onb-p">${levelInfo(o.level).tag} · ${esc(topics)} · ${o.goalMin} phút mỗi ngày${o.key ? ' · đã bật gia sư AI' : ''}.</p>
    <button class="btn btn-primary" id="onb-finish">Vào Mầm</button>`;
}

function bindOnboarding() {
  const root = document.getElementById('overlay-root');
  const o = onboard;
  if (!o) return;
  const nameInput = $('#onb-name', root);
  const keyInput = $('#onb-key', root);
  if (root._onbHandlersBound) {
    /* handlers re-bound each render below */
  }
  $('#onb-back', root)?.addEventListener('click', () => {
    if (o.busy) return;
    o.err = '';
    o.step = Math.max(0, o.step - 1);
    renderOnboarding();
  });
  $$('[data-level]', root).forEach((b) =>
    b.addEventListener('click', () => {
      o.level = Number(b.dataset.level);
      renderOnboarding();
    })
  );
  $$('[data-topic]', root).forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.topic;
      o.topics = o.topics.includes(id) ? o.topics.filter((x) => x !== id) : [...o.topics, id];
      renderOnboarding();
    })
  );
  $$('[data-goal]', root).forEach((b) =>
    b.addEventListener('click', () => {
      o.goalMin = Number(b.dataset.goal);
      renderOnboarding();
    })
  );

  const next = $('#onb-next', root);
  const goNext = () => {
    if (o.step === 0) {
      o.name = (nameInput?.value || '').trim().slice(0, 24);
      o.step = 1;
    } else if (o.step === 2 && !o.topics.length) {
      toast('Chọn ít nhất một chủ đề nhé.');
      return;
    } else {
      o.step += 1;
    }
    renderOnboarding();
  };
  next?.addEventListener('click', goNext);
  nameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      goNext();
    }
  });

  const connect = async () => {
    if (o.busy) return;
    o.key = (keyInput?.value || '').trim();
    if (!o.key) {
      o.err = 'Bạn chưa dán khoá. Hoặc bấm “Để sau” để dùng truyện có sẵn nhé.';
      renderOnboarding();
      return;
    }
    o.busy = true;
    o.err = '';
    renderOnboarding();
    try {
      await testKey({ key: o.key, model: DEFAULT_MODEL });
      o.busy = false;
      o.step = 5;
    } catch (e) {
      o.busy = false;
      o.err = e?.userMessage || 'Chưa kết nối được. Kiểm tra lại khoá hoặc mạng nhé.';
    }
    renderOnboarding();
  };
  $('#onb-ai-connect', root)?.addEventListener('click', connect);
  keyInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      connect();
    }
  });
  $('#onb-ai-skip', root)?.addEventListener('click', () => {
    if (o.busy) return;
    o.key = '';
    o.err = '';
    o.step = 5;
    renderOnboarding();
  });
  $('#onb-finish', root)?.addEventListener('click', () => {
    S.profile.name = o.name;
    S.profile.level = o.level;
    S.profile.topics = o.topics;
    S.profile.goalMin = o.goalMin;
    S.profile.onboarded = true;
    S.profile.createdAt = S.profile.createdAt || todayStr();
    if (o.key) {
      S.settings.aiKey = o.key;
      S.settings.aiModel = DEFAULT_MODEL;
    }
    persist();
    const hadKey = !!o.key;
    onboard = null;
    root.innerHTML = '';
    show('home');
    if (hadKey) toast('Đã bật gia sư AI.');
  });
}

/* ------------------------------ Home ------------------------------ */

function tipForDate(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  const idx = Math.abs(Math.floor(d.getTime() / 86400000)) % TIPS.length;
  return TIPS[idx];
}

function renderHome() {
  const root = document.getElementById('screen-home');
  const today = todayStr();
  const st = computeStats(S, today);
  const name = (S.profile.name || '').trim();
  const hour = new Date().getHours();
  const greeting = hour < 11 ? 'Chào buổi sáng' : hour < 14 ? 'Chào buổi trưa' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  const goal = S.profile.goalMin || 5;
  const sess =
    S.session && !S.session.finished && S.session.date === today && S.session.type !== 'talk' ? S.session : null;
  const tip = tipForDate(today);
  const recent = S.phrases.slice(0, 3);
  const talkDone = talkDoneCount(S);

  let hero;
  if (st.doneToday) {
    hero = `<section class="hero card hero-done">
      <div class="hero-deco">${icon('sprout', 150, 1.1)}</div>
      <p class="eyebrow">HÔM NAY</p>
      <h1 class="hero-title">Bạn đã tưới vườn xong.</h1>
      <p class="hero-sub">Chuỗi ${st.streak} ngày — mai gặp lại nhé. Muốn thêm chút nữa thì cứ đọc tiếp.</p>
      <div class="hero-actions">
        <button class="btn btn-primary" id="btn-bonus">${icon('story', 18)} Đọc thêm một truyện</button>
        <button class="btn btn-ghost-light" data-go-chat="1">${icon('chat', 18)} Trò chuyện với gia sư</button>
      </div>
    </section>`;
  } else {
    hero = `<section class="hero card">
      <div class="hero-deco">${icon('sprout', 150, 1.1)}</div>
      <p class="eyebrow">HÔM NAY</p>
      <h1 class="hero-title">Một câu chuyện nhỏ,<br>vài cụm từ thật.</h1>
      <p class="hero-sub">${
        sess
          ? `Bạn đang ở bước ${sess.idx + 1}/${sess.steps.length} — làm tiếp cho trọn nhé.`
          : `Nghe, hiểu, rồi nhặt lấy cách người ta nói — khoảng ${goal} phút thôi.`
      }</p>
      <div class="hero-actions">
        <button class="btn btn-primary" id="btn-start">${sess ? 'Tiếp tục buổi hôm nay' : 'Bắt đầu buổi hôm nay'}</button>
      </div>
      ${st.dueCount ? `<p class="hero-note">${icon('refresh', 14)} Hôm nay có ${st.dueCount} cụm từ chờ gặp lại.</p>` : ''}
    </section>`;
  }

  root.innerHTML = `
    <div class="home-head">
      <p class="hello">${greeting}${name ? `, ${esc(name)}` : ''}</p>
      <p class="date">${dateLabelVi(today)}</p>
    </div>
    ${hero}
    <div class="stat-strip">
      <div class="stat-tile"><span class="stat-ic">${icon('flame', 17)}</span><b>${st.streak}</b><em>ngày liền</em></div>
      <div class="stat-tile"><span class="stat-ic">${icon('book', 17)}</span><b>${st.phraseCount}</b><em>cụm từ</em></div>
      <div class="stat-tile"><span class="stat-ic">${icon('clock', 17)}</span><b>${st.minutes}</b><em>phút</em></div>
    </div>
    <section class="card recent-card talk-entry">
      <div class="card-head"><h3>Luyện giao tiếp</h3><button class="link-btn" data-go-talk="1">Mở</button></div>
      <p class="talk-entry-sub">${talkDone}/${TALK_COUNT} đoạn đã luyện · ${TALK_TOPICS.length} chủ đề thông dụng: nghe cả đoạn hội thoại rồi nhại theo từng câu.</p>
      <div class="phrase-chips">${TALK_TOPICS.slice(0, 4)
        .map((t) => `<button class="chip-phrase" data-go-talk-topic="${esc(t.id)}">${esc(t.label)}</button>`)
        .join('')}</div>
    </section>
    ${
      S.stories.length
        ? `<section class="card recent-card stories-entry">
      <div class="card-head"><h3>Truyện đã đọc</h3><button class="link-btn" data-go-stories="1">Mở</button></div>
      <p class="talk-entry-sub">${S.stories.length} truyện đã cất — đọc lại cả truyện, cụm từ và câu hỏi.</p>
      <div class="phrase-chips">${S.stories
        .slice(0, 3)
        .map((e) => `<button class="chip-phrase" data-open-story="${esc(e.id)}">${esc(e.story.title)}</button>`)
        .join('')}</div>
    </section>`
        : ''
    }
    ${
      recent.length
        ? `<section class="card recent-card">
      <div class="card-head"><h3>Sổ tay gần đây</h3><button class="link-btn" data-go-notebook="1">Mở sổ tay</button></div>
      <div class="phrase-chips">${recent
        .map((p) => `<button class="chip-phrase" data-say="${esc(p.en)}">${esc(p.en)}</button>`)
        .join('')}</div>
    </section>`
        : ''
    }
    <section class="card tip-card">
      <p class="eyebrow">GIA SƯ MÁCH NHỎ</p>
      <p class="tip-text">${esc(tip)}</p>
    </section>`;

  $('#btn-start', root)?.addEventListener('click', () => startSession({ bonus: false }));
  $('#btn-bonus', root)?.addEventListener('click', () => startSession({ bonus: true }));
  $('[data-go-chat]', root)?.addEventListener('click', () => show('chat'));
  $('[data-go-notebook]', root)?.addEventListener('click', () => show('notebook'));
  $('[data-go-stories]', root)?.addEventListener('click', () => {
    uiState.notebookFilter = 'stories';
    uiState.notebookQuery = '';
    show('notebook');
  });
  $$('[data-open-story]', root).forEach((b) =>
    b.addEventListener('click', () => openStoryReader(b.dataset.openStory))
  );
  $('[data-go-talk]', root)?.addEventListener('click', () => {
    uiState.talkTopic = 'all';
    show('talk');
  });
  $$('[data-go-talk-topic]', root).forEach((b) =>
    b.addEventListener('click', () => {
      uiState.talkTopic = b.dataset.goTalkTopic || 'all';
      show('talk');
    })
  );
}

/* ------------------------------ Luyện giao tiếp ------------------------------ */

let talkPlaySeq = 0;

function talkLevelLabel(level) {
  return level === 1 ? 'Dễ' : level === 2 ? 'Vừa' : 'Khó';
}

function activeTalkSession() {
  const sess = S.session;
  return sess && !sess.finished && sess.type === 'talk' && sess.date === todayStr() ? sess : null;
}

function renderTalk() {
  const root = document.getElementById('screen-talk');
  if (!root) return;
  const done = S.progress.talkDone || {};
  const active = activeTalkSession();
  const filter = TALK_TOPICS.some((t) => t.id === uiState.talkTopic) ? uiState.talkTopic : 'all';
  uiState.talkTopic = filter;
  const list = TALKS.filter((t) => filter === 'all' || t.topic === filter);
  const doneCount = talkDoneCount(S);
  const pct = TALK_COUNT ? Math.round((doneCount / TALK_COUNT) * 100) : 0;

  const chips = [{ id: 'all', label: 'Tất cả' }, ...TALK_TOPICS]
    .map((t) => {
      const count = t.id === 'all' ? TALK_COUNT : TALKS.filter((x) => x.topic === t.id).length;
      return `<button class="chip ${filter === t.id ? 'on' : ''}" type="button" data-talk-topic="${esc(t.id)}">${esc(t.label)}<span class="n">${count}</span></button>`;
    })
    .join('');

  const groups = TALK_TOPICS.filter((t) => list.some((x) => x.topic === t.id));
  const cardsHtml = groups
    .map((t) => {
      const items = list.filter((x) => x.topic === t.id);
      return `<div class="tl-topic-head"><h3>${esc(t.label)}</h3><span class="fine">${items.length} đoạn</span></div>
        <div class="tl-list">${items
          .map((talk) => {
            const isDone = !!done[talk.id];
            const isActive = !!active && active.talkId === talk.id;
            const badge = isActive
              ? `${icon('clock', 12)} Đang luyện`
              : isDone
              ? `${icon('check', 13)} Đã luyện`
              : `${icon('chat', 12)} ${talk.lines.length} dòng`;
            return `<button class="tl-card ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}" type="button" data-talk="${esc(talk.id)}">
              <div class="tl-top">
                <span class="pill">${icon('volume', 12)} ${esc(talkLevelLabel(talk.level))}</span>
                <span class="tl-badge">${badge}</span>
              </div>
              <div class="tl-title">${esc(talk.title)}</div>
              <div class="tl-title-vi">${esc(talk.titleVi)}</div>
              <div class="tl-intro">${esc(talk.intro)}</div>
              <div class="tl-foot">
                <span class="tl-meta">${icon('talk', 13)} ${talk.lines.length} dòng · ${esc(talk.cast.join(' & '))}</span>
                <span class="tl-go">${icon('play', 13)} ${isActive ? 'Tiếp tục' : 'Luyện'}</span>
              </div>
            </button>`;
          })
          .join('')}</div>`;
    })
    .join('');

  root.innerHTML = `
    <div class="page-head">
      <h2 class="page-title">Luyện giao tiếp</h2>
      <p class="page-sub">${TALK_COUNT} đoạn hội thoại theo ${TALK_TOPICS.length} chủ đề thông dụng — nghe cả đoạn, rồi nhại theo từng câu như trẻ con bắt chước người lớn.</p>
    </div>
    <div class="card talk-overview">
      <div class="top"><b>${doneCount}/${TALK_COUNT} đoạn đã luyện</b><span>${TALK_TOPICS.length} chủ đề</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="meta"><span>Nghe cả đoạn</span><span>Nghe chậm</span><span>Nhại theo từng dòng</span><span>Lưu câu hay</span></div>
    </div>
    <div class="chip-row talk-filter">${chips}</div>
    ${cardsHtml}
    <p class="hint-line">Đoạn nào luyện xong rồi, hôm nào rảnh mở lại nhại thêm lần nữa — gặp lại nhiều lần là tự khắc quen miệng.</p>
  `;

  root.querySelectorAll('[data-talk-topic]').forEach((b) => {
    b.addEventListener('click', () => {
      uiState.talkTopic = b.dataset.talkTopic || 'all';
      renderTalk();
    });
  });
  root.querySelectorAll('[data-talk]').forEach((b) => {
    b.addEventListener('click', () => startTalkSession(b.dataset.talk));
  });
  const chipRow = root.querySelector('.talk-filter');
  const onChip = root.querySelector('.talk-filter .chip.on');
  if (chipRow && onChip) {
    const r = onChip.getBoundingClientRect();
    const rr = chipRow.getBoundingClientRect();
    if (r.left < rr.left || r.right > rr.right) chipRow.scrollLeft += r.left - rr.left - 16;
  }
}

function startTalkSession(id) {
  const talk = getTalk(id);
  if (!talk) return;
  const today = todayStr();
  const active = activeTalkSession();
  if (active && active.talkId === id) {
    show('session');
    return;
  }
  S.session = {
    date: today,
    bonus: true,
    type: 'talk',
    talkId: talk.id,
    title: talk.title,
    startedAt: Date.now(),
    tick: Date.now(),
    elapsedMs: 0,
    story: null,
    steps: ['tread', 'tshadow'],
    idx: 0,
    quizPicks: {},
    revisit: [],
    revisitPicks: {},
    revisitRevealed: {},
    revisitGaps: {},
    added: [],
    lineSaved: false,
    shadowIdx: 0,
    ui: { blind: false },
    finished: false,
    minutes: 0,
  };
  persist();
  show('session');
}

async function playTalk(sess, btn, { rateMul = 1, label = 'Nghe cả đoạn' } = {}) {
  const talk = getTalk(sess.talkId);
  const body = document.getElementById('screen-session');
  if (!talk || !body) return;
  const setBtn = (b, on, text) => {
    if (!b) return;
    b.classList.toggle('playing', on);
    const sp = b.querySelector('span');
    const shown = on ? text || 'Đang đọc…' : label;
    if (sp) sp.textContent = shown;
    else b.textContent = shown;
  };
  const clearLines = () => body.querySelectorAll('.tl-line.playing').forEach((el) => el.classList.remove('playing'));
  if (btn && btn.classList.contains('playing')) {
    talkPlaySeq++;
    stopVoice();
    setBtn(btn, false);
    clearLines();
    return;
  }
  const run = ++talkPlaySeq;
  stopVoice();
  setBtn(btn, true);
  for (let i = 0; i < talk.lines.length; i++) {
    if (run !== talkPlaySeq || !body.isConnected) break;
    clearLines();
    const row = body.querySelector(`.tl-line[data-line="${i}"]`);
    if (row) {
      row.classList.add('playing');
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    const ok = await speakText(talk.lines[i].en, {
      rateMul,
      onState: (st, msg) => {
        if (run === talkPlaySeq && btn?.classList.contains('playing')) {
          setBtn(btn, true, st === 'preparing' ? msg || 'Đang chuẩn bị giọng…' : 'Đang đọc…');
        }
      },
    });
    if (!ok || run !== talkPlaySeq) break;
  }
  if (run === talkPlaySeq) {
    clearLines();
    setBtn(btn, false);
  }
}

function stepTalkRead(sess) {
  const talk = getTalk(sess.talkId);
  if (!talk) {
    return `<p class="eyebrow">LUYỆN GIAO TIẾP</p><h2 class="step-title">Không tìm thấy đoạn này.</h2>
      <div class="sess-foot"><button class="btn btn-primary" id="btn-talk-back">Về Giao tiếp</button></div>`;
  }
  const blind = !!sess.ui.blind;
  const linesHtml = blind
    ? `<button class="blind-cover" type="button" id="blind-cover">${icon('eyeOff', 30)}<span>Đang nghe không nhìn chữ<small>Chạm để hiện chữ</small></span></button>`
    : `<div class="tl-lines">${talk.lines
        .map(
          (l, i) => `<button class="tl-line w${l.who}" type="button" data-line="${i}" data-say="${esc(l.en)}" aria-label="Nghe dòng ${i + 1}">
            <span class="tl-who">${esc(talk.cast[l.who] || `Người ${l.who + 1}`)}</span>
            <span class="tl-en">${esc(l.en)}</span>
            <span class="tl-vi">${esc(l.vi)}</span>
          </button>`
        )
        .join('')}</div>`;
  return `
    <p class="eyebrow">NGHE CẢ ĐOẠN · ${esc(talk.titleVi)}</p>
    <h1 class="story-title">${esc(talk.title)}</h1>
    <p class="talk-intro">${esc(talk.intro)} Nghe cả đoạn trước, rồi chạm từng dòng để nghe lại — hoặc bật “Ẩn chữ” để luyện tai.</p>
    <div class="read-controls">
      <button class="btn btn-soft btn-sm" id="btn-talk-all">${icon('volume', 18)} <span>Nghe cả đoạn</span></button>
      <button class="btn btn-ghost btn-sm" id="btn-talk-slow">${icon('headphones', 18)} <span>Nghe chậm</span></button>
      <button class="btn btn-ghost btn-sm" id="btn-talk-blind">${icon(blind ? 'eye' : 'eyeOff', 18)} <span>${blind ? 'Hiện chữ' : 'Ẩn chữ'}</span></button>
    </div>
    ${linesHtml}
    <div class="sess-foot"><button class="btn btn-primary" id="btn-next">Nghe xong rồi — nhại theo ${icon('chevronRight', 18)}</button></div>`;
}

function bindTalkRead(sess) {
  const root = document.getElementById('screen-session');
  root.querySelector('#btn-talk-back')?.addEventListener('click', () => {
    S.session = null;
    persist();
    show('talk');
  });
  const playBtn = root.querySelector('#btn-talk-all');
  const slowBtn = root.querySelector('#btn-talk-slow');
  playBtn?.addEventListener('click', () => playTalk(sess, playBtn, { rateMul: 1, label: 'Nghe cả đoạn' }));
  slowBtn?.addEventListener('click', () => playTalk(sess, slowBtn, { rateMul: 0.78, label: 'Nghe chậm' }));
  root.querySelector('#btn-talk-blind')?.addEventListener('click', () => {
    sess.ui.blind = !sess.ui.blind;
    if (sess.ui.blind) stopVoice();
    persist();
    renderSession();
  });
  root.querySelector('#blind-cover')?.addEventListener('click', () => {
    sess.ui.blind = false;
    persist();
    renderSession();
  });
}

function stepTalkShadow(sess) {
  const talk = getTalk(sess.talkId);
  if (!talk) return '';
  const total = talk.lines.length;
  const i = Math.max(0, Math.min(Number(sess.shadowIdx) || 0, total - 1));
  const line = talk.lines[i];
  const canMic = recognitionSupported();
  const saved = S.lines.some((l) => l.en.trim().toLowerCase() === line.en.trim().toLowerCase());
  const out = sess.ui.tsOut && sess.ui.tsOut.i === i ? sess.ui.tsOut.text : '';
  const dots = talk.lines
    .map((_, k) => `<span class="pd ${k < i ? 'done' : k === i ? 'now' : ''}"></span>`)
    .join('');
  return `
    <p class="eyebrow">NHẠI THEO · ${esc(talk.titleVi)}</p>
    <h2 class="step-title">Nghe rồi nhại theo từng câu</h2>
    <p class="step-lede">Nghe câu mẫu, rồi nói to theo — như trẻ con bắt chước người lớn. Bấm micro để máy nghe thử, hoặc tự đánh dấu “Đã nhại xong”.</p>
    <div class="tl-prog-head">
      <span class="pill">${icon('mic', 13)} Nhại theo</span>
      <span class="count">Dòng ${i + 1}/${total}</span>
    </div>
    <div class="tl-prog-dots" aria-hidden="true">${dots}</div>
    <div class="card shadow-card">
      <span class="tl-who w${line.who}">${esc(talk.cast[line.who] || `Người ${line.who + 1}`)}</span>
      <p class="ts-en">${esc(line.en)}</p>
      <p class="ts-vi">${esc(line.vi)}</p>
      <div class="shadow-keys">
        <button class="say-btn" type="button" id="btn-ts-play" aria-label="Nghe câu này">${icon('volume', 26)}</button>
        <button class="say-btn" type="button" id="btn-ts-slow" aria-label="Nghe chậm">${icon('headphones', 24)}</button>
        ${canMic ? `<button class="mic-btn" type="button" id="btn-ts-mic" aria-label="Nói theo và nghe thử">${icon('mic', 26)}</button>` : ''}
      </div>
      <p class="mic-result" id="ts-out">${esc(out)}</p>
      ${!canMic ? `<p class="shadow-tip">Cứ nói to theo 2–3 lần rồi bấm “Đã nhại xong” bên dưới.</p>` : ''}
    </div>
    <div class="shadow-actions">
      <button class="btn btn-ghost btn-sm ${saved ? 'saved' : ''}" type="button" id="btn-ts-save">${icon('book', 18)} <span>${saved ? 'Đã lưu câu hay' : 'Lưu câu hay'}</span></button>
      <button class="btn btn-primary btn-sm" type="button" id="btn-ts-next">${i >= total - 1 ? 'Xong đoạn' : 'Đã nhại xong'} ${icon('chevronRight', 17)}</button>
    </div>`;
}

function bindTalkShadow(sess) {
  const root = document.getElementById('screen-session');
  const talk = getTalk(sess.talkId);
  if (!talk) return;
  const total = talk.lines.length;
  const i = Math.max(0, Math.min(Number(sess.shadowIdx) || 0, total - 1));
  const line = talk.lines[i];

  const playOne = async (btn, rateMul) => {
    if (!btn) return;
    if (btn.classList.contains('playing')) {
      stopVoice();
      btn.classList.remove('playing');
      return;
    }
    btn.classList.add('playing');
    await speakText(line.en, { rateMul });
    btn.classList.remove('playing');
  };
  const playBtn = root.querySelector('#btn-ts-play');
  const slowBtn = root.querySelector('#btn-ts-slow');
  playBtn?.addEventListener('click', () => playOne(playBtn, 1));
  slowBtn?.addEventListener('click', () => playOne(slowBtn, 0.75));

  const saveBtn = root.querySelector('#btn-ts-save');
  saveBtn?.addEventListener('click', () => {
    const already = S.lines.some((l) => l.en.trim().toLowerCase() === line.en.trim().toLowerCase());
    if (already) {
      toast('Câu này đã có trong Sổ tay rồi.');
      return;
    }
    addLine(S, line.en, talk.title, sess.date);
    persist();
    saveBtn.classList.add('saved');
    const sp = saveBtn.querySelector('span');
    if (sp) sp.textContent = 'Đã lưu câu hay';
    toast('Đã cất vào Sổ tay.');
  });

  root.querySelector('#btn-ts-next')?.addEventListener('click', () => {
    touchElapsed(sess);
    stopVoice();
    if (i >= total - 1) {
      advanceSession();
      return;
    }
    sess.shadowIdx = i + 1;
    sess.ui.tsOut = null;
    persist();
    renderSession();
    window.scrollTo(0, 0);
  });

  const micBtn = root.querySelector('#btn-ts-mic');
  const out = root.querySelector('#ts-out');
  micBtn?.addEventListener('click', async () => {
    if (micBtn.classList.contains('rec')) return;
    stopVoice();
    micBtn.classList.add('rec');
    if (out) out.textContent = 'Đang nghe… nói to câu trên nào.';
    const res = await recognizeOnce({ timeoutMs: 9000 });
    micBtn.classList.remove('rec');
    let msg;
    if (res.ok) {
      const ratio = wordOverlap(res.transcript, line.en);
      const pct = Math.round(ratio * 100);
      if (ratio >= 0.72) msg = `Nghe tự nhiên lắm! Bạn bắt được ${pct}% câu mẫu.`;
      else if (ratio >= 0.4) msg = `Khá lắm (${pct}%). Nghe lại rồi thử chậm hơn một chút nhé.`;
      else msg = `Không sao — nghe lại câu mẫu rồi thử lần nữa nhé.${res.transcript ? ` (Mình nghe được: “${res.transcript}”)` : ''}`;
    } else {
      msg = recognizeErrorMessage(res.error);
    }
    sess.ui.tsOut = { i, text: msg };
    persist();
    if (out && out.isConnected) out.textContent = msg;
  });
}

/* ------------------------------ Session creation ------------------------------ */

function showLoading(title, sub) {
  const root = document.getElementById('overlay-root');
  let el = document.getElementById('loading-layer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'loading-layer';
    el.className = 'loading-layer';
    root.appendChild(el);
  }
  el.innerHTML = `<div class="loading-card">
    <div class="loading-plant">${icon('sprout', 54, 1.5)}</div>
    <p class="loading-title">${esc(title)}</p>
    <p class="loading-sub">${esc(sub || '')}</p>
  </div>`;
}

function hideLoading() {
  document.getElementById('loading-layer')?.remove();
}

function touchElapsed(sess) {
  const now = Date.now();
  sess.elapsedMs = (sess.elapsedMs || 0) + Math.max(0, now - (sess.tick || now));
  sess.tick = now;
}

async function startSession({ bonus = false } = {}) {
  if (sessionBusy) return;
  const today = todayStr();
  if (!bonus && S.session && !S.session.finished && S.session.date === today && S.session.type !== 'talk') {
    show('session');
    return;
  }
  sessionBusy = true;
  showLoading(
    hasAI() ? 'Gia sư đang viết một câu chuyện riêng cho bạn…' : 'Đang chọn một câu chuyện cho bạn…',
    'Mất chừng vài giây thôi.'
  );

  const revisitItems = buildRevisitItems(S, today, 3);
  let story = null;
  let aiErr = null;
  const topicIds = S.profile.topics?.length ? S.profile.topics : ['daily'];
  const topicId = topicIds[Math.floor(Math.random() * topicIds.length)];
  const topic = TOPICS.find((t) => t.id === topicId) || TOPICS[0];

  if (hasAI()) {
    try {
      story = await generateStory({
        key: S.settings.aiKey,
        model: S.settings.aiModel,
        level: S.profile.level,
        topic,
        revisit: duePhrases(S, today, 2).map((p) => p.en),
        avoidTitles: S.recentTitles.slice(0, 8),
      });
    } catch (e) {
      aiErr = e;
    }
  }
  if (!story) {
    story = { ...pickOfflineStory(S, today) };
    if (aiErr) toast(`${aiErr.userMessage || 'Gia sư AI chưa trả lời được.'} Mình dùng truyện có sẵn nhé.`, { ms: 4200 });
  }
  sessionBusy = false;
  hideLoading();

  recordStorySeen(S, story, today);
  const steps = ['read', 'quiz', 'line', 'harvest'];
  if (revisitItems.length) steps.push('revisit');
  steps.push('talk');
  S.session = {
    date: today,
    bonus,
    type: 'story',
    startedAt: Date.now(),
    tick: Date.now(),
    elapsedMs: 0,
    story,
    steps,
    idx: 0,
    quizPicks: {},
    revisit: revisitItems,
    revisitPicks: {},
    revisitRevealed: {},
    revisitGaps: {},
    added: [],
    lineSaved: false,
    ui: { blind: false, revealed: {}, line: '', lineResult: '' },
    finished: false,
    minutes: 0,
  };
  persist();
  show('session');
}

function startPractice() {
  const today = todayStr();
  const items = buildRevisitItems(S, today, 8);
  if (!items.length) {
    toast('Chưa có cụm từ nào đến hạn — cứ thong thả nhé.');
    return;
  }
  S.session = {
    date: today,
    bonus: true,
    type: 'practice',
    startedAt: Date.now(),
    tick: Date.now(),
    elapsedMs: 0,
    story: null,
    steps: ['revisit'],
    idx: 0,
    quizPicks: {},
    revisit: items,
    revisitPicks: {},
    revisitRevealed: {},
    revisitGaps: {},
    added: [],
    lineSaved: false,
    ui: {},
    finished: false,
    minutes: 0,
  };
  persist();
  show('session');
}

function advanceSession() {
  const sess = S.session;
  if (!sess) return;
  touchElapsed(sess);
  stopVoice();
  if (sess.idx >= sess.steps.length - 1) {
    finishSession();
    return;
  }
  sess.idx += 1;
  persist();
  renderSession();
}

function finishSession() {
  const sess = S.session;
  if (!sess) return;
  touchElapsed(sess);
  sess.finished = true;
  sess.idx = sess.steps.length;
  const minutes = Math.min(Math.max(1, Math.round((sess.elapsedMs || 0) / 60000)), 120);
  sess.minutes = minutes;
  if (!sess.bonus) markDayDone(S, sess.date);
  if (sess.type === 'talk' && sess.talkId) markTalkDone(S, sess.talkId, sess.date);
  if (sess.type === 'story' && sess.story) archiveStory(S, sess.story, sess.date, minutes);
  addMinutes(S, minutes);
  persist();
  renderSession();
}

/* ------------------------------ Session rendering ------------------------------ */

function renderSession() {
  const root = document.getElementById('screen-session');
  const sess = S.session;
  if (!sess) {
    show('home');
    return;
  }
  const step = sess.finished ? 'done' : sess.steps[sess.idx];
  const dots = sess.steps
    .map((_, i) => `<i class="${sess.finished || i < sess.idx ? 'done' : i === sess.idx ? 'now' : ''}"></i>`)
    .join('');

  let body = '';
  if (step === 'read') body = stepRead(sess);
  else if (step === 'quiz') body = stepQuiz(sess);
  else if (step === 'line') body = stepLine(sess);
  else if (step === 'harvest') body = stepHarvest(sess);
  else if (step === 'revisit') body = stepRevisit(sess);
  else if (step === 'talk') body = stepTalk(sess);
  else if (step === 'tread') body = stepTalkRead(sess);
  else if (step === 'tshadow') body = stepTalkShadow(sess);
  else body = stepDone(sess);

  root.innerHTML = `<div class="sess">
    <div class="sess-head">
      <button class="icon-btn" id="sess-exit" aria-label="${sess.finished ? 'Về trang chính' : 'Thoát ra, giữ tiến độ'}">${icon('x', 22)}</button>
      <div class="sess-dots">${dots}</div>
      <span class="sess-count">${sess.finished ? 'Xong' : `${sess.idx + 1}/${sess.steps.length}`}</span>
    </div>
    <div class="sess-body">${body}</div>
  </div>`;
  bindSession(step, sess);
  window.scrollTo(0, 0);
}

function bindSession(step, sess) {
  const root = document.getElementById('screen-session');
  root.querySelector('#sess-exit')?.addEventListener('click', () => {
    touchElapsed(sess);
    if (sess.finished) S.session = null;
    persist();
    stopVoice();
    show(sess.type === 'talk' ? 'talk' : 'home');
  });
  const next = root.querySelector('#btn-next');
  if (next) next.addEventListener('click', advanceSession);

  if (step === 'read') bindRead(sess);
  else if (step === 'quiz') bindQuiz(sess);
  else if (step === 'line') bindLine(sess);
  else if (step === 'harvest') bindHarvest(sess);
  else if (step === 'revisit') bindRevisit(sess);
  else if (step === 'talk') bindTalk(sess);
  else if (step === 'tread') bindTalkRead(sess);
  else if (step === 'tshadow') bindTalkShadow(sess);
  else if (step === 'done') bindDone(sess);
}

function stepRead(sess) {
  const st = sess.story;
  const lvl = levelInfo(st.level || S.profile.level);
  const blind = !!sess.ui.blind;
  const meta = [
    `<span class="pill">${esc(lvl.tag)} · ${esc(lvl.label)}</span>`,
    st.topic ? `<span class="pill">${esc(topicLabel(st.topic))}</span>` : '',
    st.source === 'ai'
      ? `<span class="pill pill-ai">${icon('sparkle', 13)} AI viết cho bạn</span>`
      : `<span class="pill">Truyện có sẵn</span>`,
  ]
    .filter(Boolean)
    .join('');
  return `
    <p class="eyebrow">NGHE &amp; CẢM NHẬN</p>
    <div class="story-meta">${meta}</div>
    <h1 class="story-title">${esc(st.title)}</h1>
    ${st.titleVi ? `<p class="story-sub">${esc(st.titleVi)}</p>` : ''}
    <div class="read-controls">
      <button class="btn btn-soft btn-sm" id="btn-play">${icon('volume', 18)} <span>Nghe cả bài</span></button>
      <button class="btn btn-ghost btn-sm" id="btn-play-slow">Nghe chậm</button>
      <button class="btn btn-ghost btn-sm" id="btn-blind">${icon(blind ? 'eye' : 'eyeOff', 18)} <span>${blind ? 'Hiện chữ' : 'Ẩn chữ'}</span></button>
    </div>
    <div class="story-body ${blind ? 'is-blind' : ''}" id="story-body"></div>
    <p class="hint-line">${
      hasAI()
        ? 'Chạm vào <b>cụm từ gạch chân</b> để xem nghĩa — hoặc chạm <b>bất kỳ từ nào</b> để hiểu ngay trong câu.'
        : 'Chạm vào <b>cụm từ gạch chân</b> để xem nghĩa. Bật gia sư AI để chạm được mọi từ.'
    }</p>
    <div class="sess-foot"><button class="btn btn-primary" id="btn-next">Mình hiểu rồi</button></div>`;
}

function mountStoryBody(sess) {
  const host = document.getElementById('story-body');
  if (!host) return;
  host.innerHTML = '';
  if (sess.ui.blind) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'blind-cover';
    btn.innerHTML = `${icon('eye', 30)}<span>Đang nghe không nhìn chữ<small>Chạm để hiện chữ</small></span>`;
    btn.addEventListener('click', () => {
      sess.ui.blind = false;
      persist();
      renderSession();
    });
    host.appendChild(btn);
    return;
  }
  const ai = hasAI();
  const paras = splitParagraphs(sess.story.body);
  paras.forEach((para, pi) => {
    const p = document.createElement('p');
    const tokens = planTokens(para, sess.story.chunks);
    for (const tk of tokens) {
      if (tk.t === 'chunk') {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tok-chunk';
        b.dataset.ci = String(tk.c);
        b.textContent = tk.v;
        p.appendChild(b);
      } else if (tk.t === 'word' && ai) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tok-word';
        b.dataset.w = tk.v;
        b.dataset.pi = String(pi);
        b.dataset.i = String(tk.i);
        b.textContent = tk.v;
        p.appendChild(b);
      } else {
        p.appendChild(document.createTextNode(tk.v));
      }
    }
    host.appendChild(p);
  });
}

function bindRead(sess) {
  const root = document.getElementById('screen-session');
  mountStoryBody(sess);
  const bodyText = splitParagraphs(sess.story.body).join('\n\n');

  const setPlaying = (btn, on, label, text) => {
    if (!btn) return;
    btn.classList.toggle('playing', on);
    const shown = on ? text || 'Đang đọc…' : label;
    const span = btn.querySelector('span');
    if (span) span.textContent = shown;
    else btn.textContent = shown;
  };
  const doPlay = async (btn, rateMul, label) => {
    if (btn.classList.contains('playing')) {
      stopVoice();
      setPlaying(btn, false, label);
      return;
    }
    setPlaying(btn, true, label);
    await speakText(bodyText, {
      rateMul,
      onState: (st, msg) => {
        if (!btn.classList.contains('playing')) return;
        setPlaying(btn, true, label, st === 'preparing' ? msg || 'Đang chuẩn bị giọng…' : 'Đang đọc…');
      },
    });
    setPlaying(btn, false, label);
  };
  const play = root.querySelector('#btn-play');
  const slow = root.querySelector('#btn-play-slow');
  const blind = root.querySelector('#btn-blind');
  play?.addEventListener('click', () => doPlay(play, 1, 'Nghe cả bài'));
  slow?.addEventListener('click', () => doPlay(slow, 0.78, 'Nghe chậm'));
  blind?.addEventListener('click', () => {
    sess.ui.blind = !sess.ui.blind;
    if (sess.ui.blind) stopVoice();
    persist();
    renderSession();
  });

  const host = root.querySelector('#story-body');
  host?.addEventListener('click', (e) => {
    const chunk = e.target.closest('.tok-chunk');
    if (chunk) {
      openChunkSheet(Number(chunk.dataset.ci));
      return;
    }
    const word = e.target.closest('.tok-word');
    if (word) openWordSheet(word.dataset.w, Number(word.dataset.pi), Number(word.dataset.i));
  });
}

/* ---------- Quiz step ---------- */

function quizCard(q, qi, picked) {
  const answered = picked !== undefined && picked !== null;
  const ok = answered && picked === q.answer;
  return `<div class="card q-card">
    <p class="q-text"><span class="q-num">${qi + 1}</span>${esc(q.q)}</p>
    <div class="opts">${q.options
      .map((o, oi) => {
        let cls = '';
        if (answered) {
          if (oi === q.answer) cls = 'correct';
          else if (oi === picked) cls = 'wrong';
        }
        return `<button class="opt ${cls}" data-qi="${qi}" data-oi="${oi}" ${answered ? 'disabled' : ''}>${esc(o)}</button>`;
      })
      .join('')}</div>
    ${
      answered
        ? `<p class="why ${ok ? 'ok' : 'miss'}"><b>${ok ? 'Chuẩn luôn.' : 'Chưa đúng nhé.'}</b> ${esc(q.why)}</p>`
        : ''
    }
  </div>`;
}

function stepQuiz(sess) {
  const qs = sess.story.questions;
  return `
    <p class="eyebrow">BẠN HIỂU GÌ?</p>
    <h2 class="step-title">Không tính điểm — chỉ xem bạn bắt được ý chưa.</h2>
    <div class="quiz-list" id="quiz-list"></div>
    <div class="sess-foot"><button class="btn btn-primary" id="btn-next">Tiếp tục</button></div>`;
}

function repaintQuiz(sess) {
  const root = document.getElementById('screen-session');
  const list = root?.querySelector('#quiz-list');
  if (!list) return;
  const qs = sess.story.questions;
  list.innerHTML = qs.map((q, qi) => quizCard(q, qi, sess.quizPicks[qi])).join('');
  const next = root.querySelector('#btn-next');
  if (next) next.disabled = qs.some((_, qi) => sess.quizPicks[qi] === undefined);
}

function bindQuiz(sess) {
  const root = document.getElementById('screen-session');
  const list = root.querySelector('#quiz-list');
  if (!list) return;
  list.addEventListener('click', (e) => {
    const opt = e.target.closest('.opt');
    if (!opt || opt.disabled) return;
    const qi = Number(opt.dataset.qi);
    const oi = Number(opt.dataset.oi);
    if (sess.quizPicks[qi] !== undefined) return;
    sess.quizPicks[qi] = oi;
    persist();
    repaintQuiz(sess);
  });
  repaintQuiz(sess);
}

/* ---------- Line / shadowing step ---------- */

function stepLine(sess) {
  if (!sess.ui.line) sess.ui.line = pickBestLine(sess.story);
  const line = sess.ui.line;
  const saved = sess.lineSaved || S.lines.some((l) => l.en.trim().toLowerCase() === line.trim().toLowerCase());
  const micOk = recognitionSupported();
  return `
    <p class="eyebrow">CÂU HAY HÔM NAY</p>
    <h2 class="step-title">Nghe rồi nhại theo — như trẻ con bắt chước người lớn.</h2>
    <blockquote class="line-card">${esc(line)}</blockquote>
    <div class="line-actions">
      <button class="btn btn-soft btn-sm" id="btn-line-play">${icon('volume', 18)} <span>Nghe</span></button>
      <button class="btn btn-ghost btn-sm" id="btn-line-slow">Nghe chậm</button>
      ${micOk ? `<button class="btn btn-ghost btn-sm" id="btn-line-mic">${icon('mic', 18)} <span>Nói theo</span></button>` : ''}
      <button class="btn btn-ghost btn-sm ${saved ? 'saved' : ''}" id="btn-line-save">${icon('book', 18)} <span>${saved ? 'Đã lưu' : 'Lưu câu hay'}</span></button>
    </div>
    <p class="mic-result" id="line-result">${esc(sess.ui.lineResult || '')}</p>
    <div class="sess-foot"><button class="btn btn-primary" id="btn-next">Tiếp tục</button></div>`;
}

function bindLine(sess) {
  const root = document.getElementById('screen-session');
  const line = sess.ui.line || pickBestLine(sess.story);
  sess.ui.line = line;
  const playBtn = root.querySelector('#btn-line-play');
  const slowBtn = root.querySelector('#btn-line-slow');
  const setLinePlaying = (btn, on, label, text) => {
    btn.classList.toggle('playing', on);
    const shown = on ? text || 'Đang đọc…' : label;
    const sp = btn.querySelector('span');
    if (sp) sp.textContent = shown;
    else btn.textContent = shown;
  };
  const playLine = async (btn, rateMul, label) => {
    if (btn.classList.contains('playing')) {
      stopVoice();
      setLinePlaying(btn, false, label);
      return;
    }
    setLinePlaying(btn, true, label);
    await speakText(line, {
      rateMul,
      onState: (st, msg) => {
        if (!btn.classList.contains('playing')) return;
        setLinePlaying(btn, true, label, st === 'preparing' ? msg || 'Đang chuẩn bị giọng…' : 'Đang đọc…');
      },
    });
    setLinePlaying(btn, false, label);
  };
  playBtn?.addEventListener('click', () => playLine(playBtn, 1, 'Nghe'));
  slowBtn?.addEventListener('click', () => playLine(slowBtn, 0.75, 'Nghe chậm'));

  const saveBtn = root.querySelector('#btn-line-save');
  saveBtn?.addEventListener('click', () => {
    const already = S.lines.some((l) => l.en.trim().toLowerCase() === line.trim().toLowerCase());
    if (already) {
      toast('Câu này đã có trong Sổ tay rồi.');
      return;
    }
    addLine(S, line, sess.story?.title || '', sess.date);
    sess.lineSaved = true;
    persist();
    saveBtn.classList.add('saved');
    const sp = saveBtn.querySelector('span');
    if (sp) sp.textContent = 'Đã lưu';
    toast('Đã cất vào Sổ tay.');
  });

  const micBtn = root.querySelector('#btn-line-mic');
  const result = root.querySelector('#line-result');
  micBtn?.addEventListener('click', async () => {
    if (micBtn.classList.contains('rec')) return;
    stopVoice();
    micBtn.classList.add('rec');
    const sp = micBtn.querySelector('span');
    if (sp) sp.textContent = 'Đang nghe…';
    if (result) result.textContent = 'Nói theo câu trên nào…';
    const res = await recognizeOnce({ timeoutMs: 9000 });
    micBtn.classList.remove('rec');
    if (sp) sp.textContent = 'Nói theo';
    let msg;
    if (res.ok) {
      const ratio = wordOverlap(res.transcript, line);
      const pct = Math.round(ratio * 100);
      if (ratio >= 0.72) msg = `Nghe tự nhiên lắm! Bạn bắt được ${pct}% câu mẫu.`;
      else if (ratio >= 0.4) msg = `Khá lắm (${pct}%). Nghe lại rồi thử chậm hơn một chút nhé.`;
      else msg = `Không sao — nghe lại câu mẫu rồi thử lần nữa nhé.${res.transcript ? ` (Mình nghe được: “${res.transcript}”)` : ''}`;
    } else {
      msg = recognizeErrorMessage(res.error);
    }
    if (result && document.body.contains(result)) result.textContent = msg;
    sess.ui.lineResult = msg;
    persist();
  });
}

/* ---------- Harvest step ---------- */

function ensureHarvest(sess) {
  if (!sess.story) return;
  let changed = false;
  for (const c of sess.story.chunks) {
    const hint = c.hint || findSentence(sess.story.body, c.en);
    const { phrase, isNew } = addPhrase(S, { en: c.en, vi: c.vi, note: c.note, hint }, sess.date, 'story');
    if (phrase && isNew && !sess.added.includes(phrase.id)) {
      sess.added.push(phrase.id);
      changed = true;
    }
  }
  if (changed) persist();
}

function stepHarvest(sess) {
  ensureHarvest(sess);
  const revealed = sess.ui.revealed || {};
  const cards = sess.story.chunks
    .map(
      (c, i) => `<div class="card chunk-card ${revealed[i] ? 'revealed' : ''}">
        <div class="chunk-top">
          <p class="chunk-en">${esc(c.en)}</p>
          <button class="icon-btn" data-say="${esc(c.en)}" aria-label="Nghe">${icon('volume', 19)}</button>
        </div>
        ${
          revealed[i]
            ? `<p class="chunk-vi">${esc(c.vi)}</p>${c.note ? `<p class="chunk-note">${esc(c.note)}</p>` : ''}`
            : `<button class="chunk-reveal" data-reveal="${i}">Chạm để xem nghĩa</button>`
        }
      </div>`
    )
    .join('');
  return `
    <p class="eyebrow">NHẶT CỤM TỪ</p>
    <h2 class="step-title">Cách người bản xứ nói — thử đoán nghĩa trước rồi mới xem nhé.</h2>
    <div class="chunk-list" id="chunk-list">${cards}</div>
    <p class="hint-line">${icon('book', 15)} Đã cất ${sess.story.chunks.length} cụm từ vào Sổ tay — mai mốt gặp lại.</p>
    <div class="sess-foot"><button class="btn btn-primary" id="btn-next">Tiếp tục</button></div>`;
}

function bindHarvest(sess) {
  const root = document.getElementById('screen-session');
  const list = root.querySelector('#chunk-list');
  if (!list) return;
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-reveal]');
    if (!btn) return;
    const i = Number(btn.dataset.reveal);
    const c = sess.story.chunks[i];
    if (!c) return;
    sess.ui.revealed = sess.ui.revealed || {};
    sess.ui.revealed[i] = true;
    persist();
    const card = btn.closest('.chunk-card');
    if (!card) return;
    btn.remove();
    card.classList.add('revealed');
    const vi = document.createElement('p');
    vi.className = 'chunk-vi';
    vi.textContent = c.vi;
    card.appendChild(vi);
    if (c.note) {
      const n = document.createElement('p');
      n.className = 'chunk-note';
      n.textContent = c.note;
      card.appendChild(n);
    }
  });
}

/* ---------- Revisit step ---------- */

function stepRevisit(sess) {
  return `
    <p class="eyebrow">TÁI NGỘ</p>
    <h2 class="step-title">Gặp lại cho thân quen — không phải để thi.</h2>
    <div class="revisit-list" id="revisit-list"></div>
    <div class="sess-foot"><button class="btn btn-primary" id="btn-next">Tiếp tục</button></div>`;
}

function revisitCard(item, sess) {
  const pick = sess.revisitPicks[item.phraseId];
  const answered = pick !== undefined && pick !== null;
  const revealed = !!sess.revisitRevealed[item.phraseId];
  const gap = sess.revisitGaps?.[item.phraseId];
  const gapText = gap ? `Hẹn gặp lại sau ${gap} ngày.` : '';
  const blankStem = () => esc(item.stem).replace('_____', '<span class="blank">_____</span>');
  let html = '';

  if (item.type === 'cloze' || item.type === 'meaning') {
    const isCloze = item.type === 'cloze';
    const stem = isCloze
      ? `<p class="rev-stem">${blankStem()}</p>`
      : `<p class="rev-stem rev-quote">“${esc(item.stem)}” <span class="rev-q">nghĩa là gì?</span></p>`;
    let opts = '';
    let fb = '';
    if (answered) {
      const ok = pick === item.answer;
      opts = item.options
        .map((o, oi) => {
          let cls = '';
          if (oi === item.answer) cls = 'correct';
          else if (oi === pick) cls = 'wrong';
          return `<button class="opt ${isCloze ? 'opt-en' : ''} ${cls}" data-oi="${oi}" disabled>${esc(o)}</button>`;
        })
        .join('');
      const answerLine = isCloze ? `Đáp án: “${esc(item.en)}” — ${esc(item.vi)}. ` : `Đáp án: ${esc(item.vi)}. `;
      fb = `<p class="why ${ok ? 'ok' : 'miss'}"><b>${ok ? 'Đúng rồi — tự nhiên lắm.' : 'Không sao.'}</b> ${
        ok ? '' : answerLine
      }<span class="gap">${gapText}</span></p>`;
    } else {
      opts = item.options
        .map((o, oi) => `<button class="opt ${isCloze ? 'opt-en' : ''}" data-oi="${oi}">${esc(o)}</button>`)
        .join('');
    }
    html = `${stem}<div class="opts">${opts}</div>${fb}`;
  } else {
    const isCloze = item.stem.includes('_____');
    const stem = isCloze
      ? `<p class="rev-stem">${blankStem()}</p>`
      : `<p class="rev-stem rev-quote">“${esc(item.stem)}”</p>`;
    if (!revealed) {
      html = `${stem}<div class="rev-actions"><button class="btn btn-soft btn-sm" data-reveal-ans="1" data-pid="${item.phraseId}">Xem đáp án</button></div>`;
    } else if (!answered) {
      html = `${stem}<p class="rev-answer">“${esc(item.en)}” — ${esc(item.vi)}</p>
        <div class="rev-actions">
          <button class="btn btn-soft btn-sm" data-self="yes" data-pid="${item.phraseId}">Nhớ ra rồi</button>
          <button class="btn btn-ghost btn-sm" data-self="no" data-pid="${item.phraseId}">Chưa quen</button>
        </div>`;
    } else {
      const ok = pick === 'yes';
      html = `${stem}<p class="rev-answer">“${esc(item.en)}” — ${esc(item.vi)}</p>
        <p class="why ok"><b>${ok ? 'Hay lắm.' : 'Không sao — mai gặp lại nhé.'}</b> <span class="gap">${gapText}</span></p>`;
    }
  }
  return `<div class="card rev-card" data-pid="${item.phraseId}">${html}</div>`;
}

function repaintRevisit(sess) {
  const list = document.getElementById('revisit-list');
  if (list) list.innerHTML = sess.revisit.map((it) => revisitCard(it, sess)).join('');
}

function finishRevisit(sess, pid, ok, pickValue) {
  sess.revisitPicks[pid] = pickValue;
  const p = reviewPhrase(S, pid, ok, sess.date);
  sess.revisitGaps = sess.revisitGaps || {};
  sess.revisitGaps[pid] = p ? revisitGapDays(p) : 1;
  persist();
  repaintRevisit(sess);
}

function bindRevisit(sess) {
  const root = document.getElementById('screen-session');
  const list = root.querySelector('#revisit-list');
  if (!list) return;
  repaintRevisit(sess);
  list.addEventListener('click', (e) => {
    const rev = e.target.closest('[data-reveal-ans]');
    if (rev) {
      const pid = rev.dataset.pid;
      sess.revisitRevealed[pid] = true;
      persist();
      repaintRevisit(sess);
      return;
    }
    const self = e.target.closest('[data-self]');
    if (self) {
      const pid = self.dataset.pid;
      if (sess.revisitPicks[pid] !== undefined) return;
      const ok = self.dataset.self === 'yes';
      finishRevisit(sess, pid, ok, ok ? 'yes' : 'no');
      return;
    }
    const opt = e.target.closest('.opt');
    if (!opt || opt.disabled) return;
    const card = opt.closest('[data-pid]');
    if (!card) return;
    const pid = card.dataset.pid;
    if (sess.revisitPicks[pid] !== undefined) return;
    const item = sess.revisit.find((it) => it.phraseId === pid);
    if (!item) return;
    const oi = Number(opt.dataset.oi);
    finishRevisit(sess, pid, oi === item.answer, oi);
  });
}

/* ---------- Talk step ---------- */

function stepTalk(sess) {
  const ai = hasAI();
  const last = sess.idx === sess.steps.length - 1;
  return `
    <p class="eyebrow">NÓI VÀI CÂU NÀO</p>
    <h2 class="step-title">${ai ? 'Sai cũng được — gia sư sẽ tự nói cách tự nhiên hơn.' : 'Viết vài câu về hôm nay — không ai chấm điểm cả.'}</h2>
    <div class="card prompt-card">
      <p class="prompt-q">Thử kể lại câu chuyện hôm nay bằng 1–2 câu tiếng Anh của bạn.</p>
      <button class="starter-chip" id="btn-starter" type="button">Today I read a story about…</button>
    </div>
    ${
      ai
        ? ''
        : `<div class="card ai-nudge sm">
      <p>Gia sư AI chưa bật. Thêm khoá Gemini miễn phí để được trả lời và góp ý nhẹ nhàng.</p>
      <button class="btn btn-soft btn-sm" id="btn-add-key" type="button">${icon('key', 16)} Thêm khoá</button>
    </div>`
    }
    <div class="talk-thread" id="talk-thread"></div>
    <div class="composer talk-composer">
      <textarea class="compo-input" rows="1" placeholder="${ai ? 'Viết hoặc nói vài câu tiếng Anh…' : 'Viết 1–2 câu tiếng Anh…'}"></textarea>
      ${recognitionSupported() ? `<button class="icon-btn compo-mic" type="button" aria-label="Nói">${icon('mic', 20)}</button>` : ''}
      <button class="icon-btn primary compo-send" type="button" aria-label="Gửi">${icon('send', 18)}</button>
    </div>
    <div class="sess-foot"><button class="btn btn-primary" id="btn-next">${last ? (sess.bonus ? 'Hoàn tất' : 'Hoàn tất hôm nay') : 'Tiếp tục'}</button></div>`;
}

function bindTalk(sess) {
  const root = document.getElementById('screen-session');
  refreshChatUI();
  bindComposer(root.querySelector('.sess-body'));
  const input = root.querySelector('.sess-body .compo-input');
  root.querySelector('#btn-starter')?.addEventListener('click', () => {
    if (!input) return;
    input.value = 'Today I read a story about ';
    input.focus();
    autoGrow(input);
  });
  root.querySelector('#btn-add-key')?.addEventListener('click', () => openSettings('ai'));
}

/* ---------- Done step ---------- */

function stepDone(sess) {
  const st = computeStats(S, sess.date);
  if (sess.type === 'talk') {
    const talk = getTalk(sess.talkId);
    const total = talk ? talk.lines.length : 0;
    return `
      <div class="done-wrap">
        <div class="done-plant">${plantSvg(st.streak, { big: true })}</div>
        <p class="eyebrow">LUYỆN GIAO TIẾP</p>
        <h2 class="done-title">Xong đoạn “${esc(sess.title || talk?.title || '')}”!</h2>
        <p class="done-sub">Bạn vừa nghe và nhại xong cả đoạn. Hôm nào rảnh mở lại nhại thêm lần nữa cho quen miệng nhé.</p>
        <div class="done-stats">
          <div><b>${total}</b><span>dòng đã nhại</span></div>
          <div><b>${sess.minutes || 1}</b><span>phút</span></div>
        </div>
        <div class="done-actions">
          <button class="btn btn-primary" id="btn-go-talk">Học đoạn khác</button>
          <button class="btn btn-ghost" id="btn-go-home">Về trang chính</button>
        </div>
      </div>`;
  }
  const newCount = (sess.added || []).length;
  const revisited = (sess.revisit || []).length;
  const isPractice = sess.type === 'practice';
  const title = isPractice ? 'Gặp lại xong rồi!' : sess.bonus ? 'Đọc thêm xong rồi!' : 'Hôm nay bạn đã tưới vườn xong.';
  const sub = isPractice
    ? 'Càng gặp nhiều lần, chúng càng thành của bạn.'
    : sess.bonus
    ? 'Vườn vẫn vui vì được gặp bạn thêm lần nữa.'
    : `Chuỗi ${st.streak} ngày — mai gặp lại nhé.`;
  return `
    <div class="done-wrap">
      <div class="done-plant">${plantSvg(st.streak, { big: true })}</div>
      <p class="eyebrow">${isPractice || sess.bonus ? 'THÊM MỘT CHÚT' : 'HÔM NAY'}</p>
      <h2 class="done-title">${title}</h2>
      <p class="done-sub">${sub}</p>
      <div class="done-stats">
        ${isPractice ? '' : `<div><b>${newCount}</b><span>cụm từ mới</span></div>`}
        <div><b>${revisited}</b><span>cụm từ gặp lại</span></div>
        <div><b>${sess.minutes || 1}</b><span>phút</span></div>
      </div>
      <div class="done-actions">
        <button class="btn btn-primary" id="btn-go-home">Về trang chính</button>
        ${isPractice || sess.bonus ? '' : `<button class="btn btn-ghost" id="btn-bonus">Đọc thêm một truyện</button>`}
      </div>
    </div>`;
}

function bindDone() {
  const root = document.getElementById('screen-session');
  root.querySelector('#btn-go-home')?.addEventListener('click', () => {
    S.session = null;
    persist();
    show('home');
  });
  root.querySelector('#btn-go-talk')?.addEventListener('click', () => {
    S.session = null;
    persist();
    show('talk');
  });
  root.querySelector('#btn-bonus')?.addEventListener('click', () => startSession({ bonus: true }));
}

/* ------------------------------ Chat engine ------------------------------ */

function typingEl() {
  const d = document.createElement('div');
  d.className = 'msg-row ai';
  d.innerHTML = `<div class="msg typing"><span class="dot"></span><span class="dot"></span><span class="dot"></span><em>Gia sư đang soạn…</em></div>`;
  return d;
}

function messageEl(m) {
  if (m.role === 'note') {
    const d = document.createElement('div');
    d.className = `msg-note ${m.kind === 'error' ? 'err' : ''}`;
    const span = document.createElement('span');
    span.textContent = m.text;
    d.appendChild(span);
    if (m.retry) {
      const b = document.createElement('button');
      b.className = 'link-btn';
      b.textContent = 'Thử lại';
      b.addEventListener('click', retryChat);
      d.appendChild(b);
    }
    if (m.kind === 'nokey') {
      const b = document.createElement('button');
      b.className = 'link-btn';
      b.textContent = 'Thêm khoá';
      b.addEventListener('click', () => openSettings('ai'));
      d.appendChild(b);
    }
    return d;
  }
  const wrap = document.createElement('div');
  wrap.className = `msg-row ${m.role === 'user' ? 'me' : 'ai'}`;
  const bubble = document.createElement('div');
  bubble.className = 'msg';
  bubble.textContent = m.text;
  wrap.appendChild(bubble);
  if (m.role === 'ai') {
    const tools = document.createElement('div');
    tools.className = 'msg-tools';
    const b = document.createElement('button');
    b.className = 'icon-btn sm';
    b.setAttribute('aria-label', 'Nghe');
    b.innerHTML = icon('volume', 16);
    b.addEventListener('click', async () => {
      if (b.classList.contains('playing')) {
        stopVoice();
        b.classList.remove('playing');
        return;
      }
      b.classList.add('playing');
      await speakText(m.text);
      b.classList.remove('playing');
    });
    tools.appendChild(b);
    wrap.appendChild(tools);
  }
  return wrap;
}

function paintMessages(container, msgs, limit = 80) {
  container.innerHTML = '';
  const list = msgs.slice(-limit);
  for (const m of list) container.appendChild(messageEl(m));
}

function refreshChatUI() {
  const chatList = document.getElementById('chat-list');
  if (chatList) {
    paintMessages(chatList, S.chats, 80);
    if (!S.chats.length) {
      const e = document.createElement('div');
      e.className = 'chat-empty';
      e.textContent = 'Bạn mở lời trước nhé — một câu ngắn thôi cũng được. Viết bằng tiếng Anh hay tiếng Việt đều được.';
      chatList.appendChild(e);
    }
    const t = typingEl();
    t.hidden = !chatBusy;
    chatList.appendChild(t);
    chatList.scrollTop = chatList.scrollHeight;
  }
  const talk = document.getElementById('talk-thread');
  if (talk) {
    paintMessages(talk, S.chats, 6);
    const t = typingEl();
    t.hidden = !chatBusy;
    talk.appendChild(t);
    talk.scrollTop = talk.scrollHeight;
  }
}

async function requestChatReply() {
  if (chatBusy) return;
  chatBusy = true;
  refreshChatUI();
  let lastUserIdx = -1;
  for (let i = S.chats.length - 1; i >= 0; i--) {
    if (S.chats[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  const lastUser = lastUserIdx >= 0 ? S.chats[lastUserIdx] : null;
  const scene = SCENES.find((s) => s.id === S.chatScene) || SCENES[0];
  try {
    if (!lastUser) throw new Error('empty');
    const history = chatHistoryForAI(S.chats.slice(0, lastUserIdx), 12);
    const reply = await chatReply({
      key: S.settings.aiKey,
      model: S.settings.aiModel,
      level: S.profile.level,
      scene,
      history,
      message: lastUser.text,
    });
    pushChat(S, { role: 'ai', text: reply });
  } catch (e) {
    const um = e?.userMessage || 'Gia sư chưa trả lời được. Thử lại nhé.';
    pushChat(S, { role: 'note', kind: 'error', retry: true, text: `Gia sư chưa trả lời được: ${um}` });
  }
  chatBusy = false;
  persist();
  refreshChatUI();
  syncComposers();
}

function syncComposers() {
  $$('.compo-send').forEach((b) => (b.disabled = chatBusy));
  $$('.compo-input').forEach((i) => (i.disabled = chatBusy));
  $$('.compo-mic').forEach((b) => (b.disabled = chatBusy));
}

async function sendChat(text) {
  const t = String(text || '').trim();
  if (!t || chatBusy) return false;
  pushChat(S, { role: 'user', text: t });
  if (!hasAI()) {
    pushChat(S, {
      role: 'note',
      kind: 'nokey',
      text: 'Tin nhắn đã được lưu lại. Bật gia sư AI để được trả lời nhé.',
    });
    persist();
    refreshChatUI();
    return true;
  }
  persist();
  refreshChatUI();
  await requestChatReply();
  return true;
}

async function retryChat() {
  if (chatBusy) return;
  for (let i = S.chats.length - 1; i >= 0; i--) {
    if (S.chats[i].role === 'note' && S.chats[i].retry) {
      S.chats.splice(i, 1);
      break;
    }
  }
  persist();
  await requestChatReply();
}

function bindComposer(root) {
  if (!root) return;
  const input = root.querySelector('.compo-input');
  const send = root.querySelector('.compo-send');
  const mic = root.querySelector('.compo-mic');
  if (!input || !send) return;
  const doSend = async () => {
    const text = input.value.trim();
    if (!text || chatBusy) return;
    input.value = '';
    autoGrow(input);
    send.disabled = true;
    input.disabled = true;
    await sendChat(text);
    if (document.body.contains(input)) {
      input.disabled = chatBusy;
      send.disabled = chatBusy;
      input.focus();
    }
  };
  send.addEventListener('click', doSend);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      doSend();
    }
  });
  input.addEventListener('input', () => autoGrow(input));
  if (mic) {
    mic.addEventListener('click', async () => {
      if (chatBusy || mic.classList.contains('rec')) return;
      stopVoice();
      mic.classList.add('rec');
      const res = await recognizeOnce({ timeoutMs: 9000 });
      mic.classList.remove('rec');
      if (res.ok && res.transcript) {
        input.value = (input.value.trim() ? input.value.trim() + ' ' : '') + res.transcript;
        autoGrow(input);
        input.focus();
      } else if (!res.ok && res.error !== 'no-speech' && res.error !== 'nospeech') {
        toast(recognizeErrorMessage(res.error));
      }
    });
  }
}

/* ------------------------------ Chat screen ------------------------------ */

function renderChat() {
  const root = document.getElementById('screen-chat');
  const ai = hasAI();
  const scene = SCENES.find((s) => s.id === S.chatScene) || SCENES[0];
  root.innerHTML = `
    <div class="chat-wrap">
      <div class="chat-head">
        <div>
          <h2 class="chat-title">Gia sư Mia</h2>
          <p class="chat-sub">${ai ? 'Trò chuyện tự nhiên — sai cũng chẳng sao.' : 'Chưa bật AI — tin nhắn sẽ được lưu lại.'}</p>
        </div>
      </div>
      <div class="scene-row">${SCENES.map(
        (s) => `<button class="chip ${s.id === scene.id ? 'on' : ''}" data-scene="${s.id}" type="button">${esc(s.label)}</button>`
      ).join('')}</div>
      <p class="scene-hint">${esc(scene.hint)}</p>
      ${
        ai
          ? ''
          : `<div class="card ai-nudge">
        <p>Trò chuyện với gia sư cần khoá Gemini miễn phí (lấy trong 1 phút ở aistudio.google.com/apikey).</p>
        <button class="btn btn-soft btn-sm" id="btn-add-key" type="button">${icon('key', 16)} Thêm khoá</button>
      </div>`
      }
      <div class="chat-list" id="chat-list"></div>
      <div class="composer">
        <textarea class="compo-input" rows="1" placeholder="Viết hoặc nói vài câu tiếng Anh…"></textarea>
        ${recognitionSupported() ? `<button class="icon-btn compo-mic" type="button" aria-label="Nói">${icon('mic', 20)}</button>` : ''}
        <button class="icon-btn primary compo-send" type="button" aria-label="Gửi">${icon('send', 18)}</button>
      </div>
    </div>`;
  $$('[data-scene]', root).forEach((b) =>
    b.addEventListener('click', () => {
      S.chatScene = b.dataset.scene;
      persist();
      renderChat();
    })
  );
  root.querySelector('#btn-add-key')?.addEventListener('click', () => openSettings('ai'));
  refreshChatUI();
  syncComposers();
  bindComposer(root);
}

/* ------------------------------ Gloss sheets ------------------------------ */

function openChunkSheet(ci) {
  const sess = S.session;
  if (!sess?.story) return;
  const c = sess.story.chunks[ci];
  if (!c) return;
  const hint = c.hint || findSentence(sess.story.body, c.en);
  const { phrase, isNew } = addPhrase(S, { en: c.en, vi: c.vi, note: c.note, hint }, sess.date, 'story');
  if (isNew && phrase) {
    if (!sess.added.includes(phrase.id)) sess.added.push(phrase.id);
    persist();
  }
  const html = `
    <div class="gloss">
      <div class="gloss-top">
        <p class="gloss-word">${esc(c.en)}</p>
        <button class="icon-btn" data-say="${esc(c.en)}" aria-label="Nghe">${icon('volume', 20)}</button>
      </div>
      <p class="gloss-vi">${esc(c.vi)}</p>
      ${c.note ? `<p class="gloss-note">${esc(c.note)}</p>` : ''}
      ${hint ? `<p class="gloss-ex"><span>Trong câu:</span> ${esc(hint)}</p>` : ''}
      <div class="gloss-actions">
        <p class="gloss-saved">${icon('check', 15)} ${isNew ? 'Đã cất vào Sổ tay' : 'Đã có trong Sổ tay'}</p>
        <button class="btn btn-ghost btn-sm" data-close-sheet="1" type="button">Đóng</button>
      </div>
    </div>`;
  openSheet(html, { className: 'sheet-gloss' });
}

function wordSheetHtml(word, sent, gloss, loading, error) {
  const head = `<div class="gloss-top">
      <p class="gloss-word">${esc(word)}</p>
      <button class="icon-btn" data-say="${esc(word)}" aria-label="Nghe">${icon('volume', 20)}</button>
    </div>`;
  if (loading) {
    return `<div class="gloss">${head}
      <p class="gloss-loading"><span class="dot"></span><span class="dot"></span><span class="dot"></span> Gia sư đang xem nghĩa trong câu…</p>
    </div>`;
  }
  if (error) {
    return `<div class="gloss">${head}
      <p class="gloss-err">${esc(error)}</p>
      <div class="gloss-actions">
        <button class="btn btn-soft btn-sm" data-retry-word="1" type="button">Thử lại</button>
        <button class="btn btn-ghost btn-sm" data-close-sheet="1" type="button">Đóng</button>
      </div>
    </div>`;
  }
  const inBook = !!findPhrase(S, word);
  return `<div class="gloss">${head}
    <p class="gloss-vi">${esc(gloss.vi)}</p>
    ${gloss.note ? `<p class="gloss-note">${esc(gloss.note)}</p>` : ''}
    ${gloss.example ? `<p class="gloss-ex"><span>Ví dụ:</span> ${esc(gloss.example)} <button class="icon-btn sm" data-say="${esc(gloss.example)}" aria-label="Nghe ví dụ">${icon('volume', 15)}</button></p>` : ''}
    <p class="gloss-ex"><span>Trong câu:</span> ${esc(sent)}</p>
    <div class="gloss-actions">
      ${
        inBook
          ? `<p class="gloss-saved">${icon('check', 15)} Đã có trong Sổ tay</p>`
          : `<button class="btn btn-soft btn-sm" data-add-gloss="1" type="button">${icon('plus', 16)} Cất vào Sổ tay</button>`
      }
      <button class="btn btn-ghost btn-sm" data-close-sheet="1" type="button">Đóng</button>
    </div>
  </div>`;
}

async function openWordSheet(word, paraIdx, charIdx, retry = false) {
  if (!hasAI()) {
    toast('Bật gia sư AI trong Cài đặt để tra từng từ trong câu nhé.');
    return;
  }
  const sess = S.session;
  if (!sess?.story) return;
  const paras = splitParagraphs(sess.story.body);
  const para = paras[paraIdx] || '';
  const sent = sentenceAt(para, charIdx);
  const cacheKey = `${word.toLowerCase()}|${shortHash(sent)}`;
  const seq = ++glossSeq;
  let gloss = glossCache[cacheKey] || null;
  let loading = !gloss;
  let error = '';

  const mount = (sheet) => {
    sheet.dataset.seq = String(seq);
    sheet.innerHTML = wordSheetHtml(word, sent, gloss, loading, error);
    bindWordActions(sheet);
  };
  openSheet(wordSheetHtml(word, sent, gloss, loading, error), { className: 'sheet-gloss', onMount: mount });
  if (!gloss) {
    try {
      const res = await explainWord({
        key: S.settings.aiKey,
        model: S.settings.aiModel,
        word,
        sentence: sent,
        level: S.profile.level,
      });
      gloss = { vi: res.vi, note: res.note, example: res.example };
      glossCache[cacheKey] = gloss;
      saveGlossCache();
    } catch (e) {
      error = e?.userMessage || 'Chưa tra được từ này. Thử lại nhé.';
    }
    loading = false;
    const sheet = document.querySelector('.sheet-wrap .sheet');
    if (sheet && sheet.dataset.seq === String(seq)) {
      sheet.innerHTML = wordSheetHtml(word, sent, gloss, loading, error);
      bindWordActions(sheet);
    }
  }

  function bindWordActions(sheet) {
    sheet.querySelector('[data-retry-word]')?.addEventListener('click', () => openWordSheet(word, paraIdx, charIdx, true));
    sheet.querySelectorAll('[data-close-sheet]').forEach((b) => b.addEventListener('click', closeSheet));
    const addBtn = sheet.querySelector('[data-add-gloss]');
    addBtn?.addEventListener('click', () => {
      if (!gloss) return;
      const s = S.session;
      const { phrase, isNew } = addPhrase(S, { en: word, vi: gloss.vi, note: gloss.note, hint: sent }, todayStr(), 'ai');
      if (isNew && phrase && s && Array.isArray(s.added) && !s.added.includes(phrase.id)) s.added.push(phrase.id);
      persist();
      const actions = sheet.querySelector('.gloss-actions');
      if (actions) {
        actions.querySelector('[data-add-gloss]')?.remove();
        const p = document.createElement('p');
        p.className = 'gloss-saved';
        p.innerHTML = `${icon('check', 15)} Đã cất vào Sổ tay`;
        actions.prepend(p);
      }
      toast(`Đã cất “${word}” vào Sổ tay.`);
    });
  }
}

/* ------------------------------ Notebook ------------------------------ */

function dueText(p, today) {
  if (p.due <= today) return 'Hôm nay gặp lại';
  const d = daysBetween(today, p.due);
  if (d === 1) return 'Mai gặp lại';
  return `${d} ngày nữa gặp lại`;
}

function renderNotebook() {
  const root = document.getElementById('screen-notebook');
  const today = todayStr();
  const st = computeStats(S, today);
  const f = uiState.notebookFilter;
  root.innerHTML = `
    <div class="page-head">
      <p class="eyebrow">SỔ TAY</p>
      <h1 class="page-title">Những cách nói bạn đã nhặt.</h1>
    </div>
    <div class="nb-tools">
      <input id="nb-search" class="search-input" type="search" placeholder="Tìm cụm từ, nghĩa…" value="${esc(uiState.notebookQuery)}">
      <div class="chip-row">
        <button class="chip ${f === 'all' ? 'on' : ''}" data-filter="all" type="button">Tất cả (${S.phrases.length})</button>
        <button class="chip ${f === 'due' ? 'on' : ''}" data-filter="due" type="button">Chờ gặp lại (${st.dueCount})</button>
        <button class="chip ${f === 'lines' ? 'on' : ''}" data-filter="lines" type="button">Câu hay (${S.lines.length})</button>
        <button class="chip ${f === 'stories' ? 'on' : ''}" data-filter="stories" type="button">Truyện đã đọc (${S.stories.length})</button>
      </div>
    </div>
    ${
      st.dueCount > 0 && f !== 'lines' && f !== 'stories'
        ? `<button class="btn btn-soft due-cta" id="btn-practice" type="button">${icon('refresh', 17)} Gặp lại ${st.dueCount} cụm từ đến hạn</button>`
        : ''
    }
    <div id="nb-list"></div>`;
  renderNotebookList();
  bindNotebook();
}

function renderNotebookList() {
  const host = document.getElementById('nb-list');
  if (!host) return;
  const today = todayStr();
  const q = uiState.notebookQuery.trim().toLowerCase();
  if (uiState.notebookFilter === 'stories') {
    const list = S.stories.filter(
      (e) => !q || e.story.title.toLowerCase().includes(q) || (e.story.titleVi || '').toLowerCase().includes(q)
    );
    host.innerHTML = list.length
      ? list
          .map((e) => {
            const st = e.story;
            const lvl = levelInfo(st.level || S.profile.level);
            const meta = [
              lvl.tag,
              st.topic ? topicLabel(st.topic) : '',
              st.source === 'ai' ? 'AI viết' : 'Truyện có sẵn',
              `đọc ${dateLabelVi(e.readAt)}`,
              e.times > 1 ? `${e.times} lần` : '',
            ]
              .filter(Boolean)
              .join(' · ');
            return `<div class="nb-card nb-story" data-open-story="${esc(e.id)}">
          <div class="nb-main">
            <p class="nb-en">${esc(st.title)}</p>
            ${st.titleVi ? `<p class="nb-vi">${esc(st.titleVi)}</p>` : ''}
            <p class="nb-meta">${esc(meta)}</p>
          </div>
          <div class="nb-actions">
            <button class="icon-btn" data-open-story="${esc(e.id)}" aria-label="Đọc lại">${icon('book', 19)}</button>
            <button class="icon-btn" data-del-story="${esc(e.id)}" aria-label="Xoá">${icon('trash', 19)}</button>
          </div>
        </div>`;
          })
          .join('')
      : `<div class="card empty-card">${
          q
            ? 'Không tìm thấy truyện nào khớp.'
            : 'Chưa có truyện nào được cất. Đọc xong một buổi, truyện sẽ nằm ở đây để xem lại cả truyện, cụm từ và câu hỏi.'
        }</div>`;
    return;
  }
  if (uiState.notebookFilter === 'lines') {
    const lines = S.lines.filter((l) => !q || l.en.toLowerCase().includes(q));
    host.innerHTML = lines.length
      ? lines
          .map(
            (l) => `<div class="nb-card">
          <div class="nb-main">
            <p class="nb-en nb-line">“${esc(l.en)}”</p>
            <p class="nb-meta">${l.storyTitle ? `Từ truyện ${esc(l.storyTitle)} · ` : ''}${esc(l.addedAt)}</p>
          </div>
          <div class="nb-actions">
            <button class="icon-btn" data-say="${esc(l.en)}" aria-label="Nghe">${icon('volume', 19)}</button>
            <button class="icon-btn" data-del-line="${l.id}" aria-label="Xoá">${icon('trash', 19)}</button>
          </div>
        </div>`
          )
          .join('')
      : `<div class="card empty-card">Chưa có câu hay nào. Khi đọc truyện, bấm “Lưu câu hay” để giữ lại nhé.</div>`;
    return;
  }
  let list = S.phrases;
  if (uiState.notebookFilter === 'due') list = list.filter((p) => p.due <= today);
  if (q) {
    list = list.filter(
      (p) =>
        p.en.toLowerCase().includes(q) || p.vi.toLowerCase().includes(q) || (p.note || '').toLowerCase().includes(q)
    );
  }
  if (!list.length) {
    const msg =
      uiState.notebookFilter === 'due'
        ? 'Chưa có cụm từ nào đến hạn — cứ thong thả nhé.'
        : q
        ? 'Không tìm thấy cụm từ nào khớp.'
        : 'Sổ tay còn trống. Những cụm từ bạn chạm vào khi đọc sẽ được cất ở đây.';
    host.innerHTML = `<div class="card empty-card">${msg}</div>`;
    return;
  }
  host.innerHTML = list
    .map(
      (p) => `<div class="nb-card">
      <div class="nb-main">
        <p class="nb-en">${esc(p.en)}</p>
        <p class="nb-vi">${esc(p.vi)}</p>
        ${p.note ? `<p class="nb-note">${esc(p.note)}</p>` : ''}
        ${p.hint ? `<p class="nb-hint">${esc(p.hint)}</p>` : ''}
        <p class="nb-meta">${p.met ? `Đã gặp lại ${p.met} lần` : 'Mới nhặt'} · ${dueText(p, today)}</p>
      </div>
      <div class="nb-actions">
        <button class="icon-btn" data-say="${esc(p.en)}" aria-label="Nghe">${icon('volume', 19)}</button>
        <button class="icon-btn" data-del-phrase="${p.id}" aria-label="Xoá">${icon('trash', 19)}</button>
      </div>
    </div>`
    )
    .join('');
}

function bindNotebook() {
  const root = document.getElementById('screen-notebook');
  const search = root.querySelector('#nb-search');
  search?.addEventListener('input', () => {
    uiState.notebookQuery = search.value;
    renderNotebookList();
  });
  $$('[data-filter]', root).forEach((b) =>
    b.addEventListener('click', () => {
      uiState.notebookFilter = b.dataset.filter;
      renderNotebook();
    })
  );
  root.querySelector('#btn-practice')?.addEventListener('click', startPractice);
  const list = root.querySelector('#nb-list');
  list?.addEventListener('click', (e) => {
    const dp = e.target.closest('[data-del-phrase]');
    if (dp) {
      removePhrase(S, dp.dataset.delPhrase);
      persist();
      toast('Đã xoá cụm từ.');
      renderNotebook();
      return;
    }
    const dl = e.target.closest('[data-del-line]');
    if (dl) {
      removeLine(S, dl.dataset.delLine);
      persist();
      toast('Đã xoá câu hay.');
      renderNotebook();
      return;
    }
    const ds = e.target.closest('[data-del-story]');
    if (ds) {
      removeArchivedStory(S, ds.dataset.delStory);
      persist();
      toast('Đã xoá truyện khỏi kệ.');
      renderNotebook();
      return;
    }
    const os = e.target.closest('[data-open-story]');
    if (os) openStoryReader(os.dataset.openStory);
  });
}

/* ------------------------------ Truyện đã đọc ------------------------------ */

function openStoryReader(id) {
  const entry = findArchivedStory(S, id);
  if (!entry) {
    toast('Không tìm thấy truyện này.');
    return;
  }
  const st = entry.story;
  const lvl = levelInfo(st.level || S.profile.level);
  const meta = [
    `<span class="pill">${esc(lvl.tag)} · ${esc(lvl.label)}</span>`,
    st.topic ? `<span class="pill">${esc(topicLabel(st.topic))}</span>` : '',
    st.source === 'ai'
      ? `<span class="pill pill-ai">${icon('sparkle', 13)} AI viết cho bạn</span>`
      : `<span class="pill">Truyện có sẵn</span>`,
  ]
    .filter(Boolean)
    .join('');
  const bodyHtml = splitParagraphs(st.body)
    .map((para) => {
      const tokens = planTokens(para, st.chunks);
      return `<p>${tokens
        .map((tk) =>
          tk.t === 'chunk'
            ? `<button type="button" class="tok-chunk" data-jump-chunk="${tk.c}">${esc(tk.v)}</button>`
            : esc(tk.v)
        )
        .join('')}</p>`;
    })
    .join('');
  const chunksHtml = st.chunks
    .map(
      (c, i) => `<div class="card chunk-card revealed" data-chunk-card="${i}">
        <div class="chunk-top">
          <p class="chunk-en">${esc(c.en)}</p>
          <button class="icon-btn" data-say="${esc(c.en)}" aria-label="Nghe">${icon('volume', 19)}</button>
        </div>
        <p class="chunk-vi">${esc(c.vi)}</p>
        ${c.note ? `<p class="chunk-note">${esc(c.note)}</p>` : ''}
        ${c.hint ? `<p class="nb-hint">${esc(c.hint)}</p>` : ''}
      </div>`
    )
    .join('');
  const picks = {};
  const quizHtml = () => (st.questions || []).map((q, qi) => quizCard(q, qi, picks[qi])).join('');
  const readLine =
    entry.times > 1
      ? `Đọc lần đầu ${dateLabelVi(entry.readAt)} · đã đọc ${entry.times} lần`
      : `Đọc ngày ${dateLabelVi(entry.readAt)}`;

  const html = `
    <div class="arc">
      <div class="sheet-head">
        <p class="eyebrow">TRUYỆN ĐÃ ĐỌC</p>
        <button class="icon-btn" data-close-sheet="1" aria-label="Đóng">${icon('x', 22)}</button>
      </div>
      <div class="story-meta">${meta}</div>
      <h2 class="story-title">${esc(st.title)}</h2>
      ${st.titleVi ? `<p class="story-sub">${esc(st.titleVi)}</p>` : ''}
      <p class="arc-date">${esc(readLine)}</p>
      <div class="read-controls">
        <button class="btn btn-soft btn-sm" id="arc-play">${icon('volume', 18)} <span>Nghe cả bài</span></button>
        <button class="btn btn-ghost btn-sm" id="arc-play-slow">Nghe chậm</button>
      </div>
      <div class="story-body">${bodyHtml}</div>
      <p class="eyebrow arc-sec">CỤM TỪ TRONG TRUYỆN</p>
      ${st.chunks.length ? `<div class="chunk-list">${chunksHtml}</div>` : '<div class="card empty-card">Truyện này không có cụm từ kèm theo.</div>'}
      <p class="eyebrow arc-sec">CÂU HỎI</p>
      ${
        st.questions.length
          ? `<p class="hint-line">Chạm đáp án để xem lại — không tính điểm.</p><div class="quiz-list" id="arc-quiz">${quizHtml()}</div>`
          : '<div class="card empty-card">Truyện này không có câu hỏi kèm theo.</div>'
      }
      <div class="gloss-actions">
        <button class="btn btn-ghost btn-sm" data-close-sheet="1" type="button">Đóng</button>
      </div>
    </div>`;

  openSheet(html, {
    className: 'sheet-reader',
    onMount(sheet) {
      const text = splitParagraphs(st.body).join('\n\n');
      const setBtn = (btn, on, label, shown) => {
        btn.classList.toggle('playing', on);
        const now = on ? shown || 'Đang đọc…' : label;
        const sp = btn.querySelector('span');
        if (sp) sp.textContent = now;
        else btn.textContent = now;
      };
      const play = async (btn, rateMul, label) => {
        if (btn.classList.contains('playing')) {
          stopVoice();
          setBtn(btn, false, label);
          return;
        }
        setBtn(btn, true, label);
        await speakText(text, {
          rateMul,
          onState: (s, msg) => {
            if (!btn.classList.contains('playing')) return;
            setBtn(btn, true, label, s === 'preparing' ? msg || 'Đang chuẩn bị giọng…' : 'Đang đọc…');
          },
        });
        setBtn(btn, false, label);
      };
      const playBtn = sheet.querySelector('#arc-play');
      const slowBtn = sheet.querySelector('#arc-play-slow');
      playBtn?.addEventListener('click', () => play(playBtn, 1, 'Nghe cả bài'));
      slowBtn?.addEventListener('click', () => play(slowBtn, 0.78, 'Nghe chậm'));
      sheet.querySelector('.story-body')?.addEventListener('click', (e) => {
        const tok = e.target.closest('[data-jump-chunk]');
        if (!tok) return;
        const card = sheet.querySelector(`[data-chunk-card="${Number(tok.dataset.jumpChunk)}"]`);
        if (!card) return;
        card.scrollIntoView({ block: 'center', behavior: 'smooth' });
        card.classList.remove('flash');
        void card.offsetWidth;
        card.classList.add('flash');
        setTimeout(() => card.classList.remove('flash'), 1400);
      });
      sheet.querySelector('#arc-quiz')?.addEventListener('click', (e) => {
        const opt = e.target.closest('.opt');
        if (!opt || opt.disabled) return;
        const qi = Number(opt.dataset.qi);
        if (picks[qi] !== undefined) return;
        picks[qi] = Number(opt.dataset.oi);
        const host = sheet.querySelector('#arc-quiz');
        if (host) host.innerHTML = quizHtml();
      });
    },
  });
}

/* ------------------------------ Garden ------------------------------ */

function plantSvg(streak, { big = false } = {}) {
  const lvl = Math.max(0, Math.min(7, Number(streak) || 0));
  const groundY = 160;
  const x = 120;
  const h = lvl === 0 ? 10 : 22 + lvl * 12;
  const topY = groundY - h;
  const stem = `M${x} ${groundY} C ${x - 6} ${groundY - h * 0.35}, ${x + 7} ${groundY - h * 0.65}, ${x} ${topY}`;
  const leaves = [];
  const pairs = Math.min(lvl, 5);
  for (let i = 0; i < pairs; i++) {
    const t = (i + 1) / (pairs + 1);
    const y = groundY - h * t * 0.92;
    const side = i % 2 === 0 ? -1 : 1;
    const len = 15 + (i === pairs - 1 ? 2 : 0);
    const cx = x + side * (len + 2);
    const cy = y - 5;
    leaves.push(
      `<ellipse cx="${cx}" cy="${cy}" rx="${len}" ry="6.5" transform="rotate(${side * -24} ${cx} ${cy})" fill="${
        side < 0 ? 'var(--leaf)' : 'var(--leaf-2)'
      }"/>`
    );
  }
  const flower =
    lvl >= 7
      ? `<circle cx="${x}" cy="${topY - 6}" r="7" fill="var(--amber)"/><circle cx="${x}" cy="${topY - 6}" r="2.4" fill="var(--card)"/>`
      : '';
  const seed = lvl === 0 ? `<ellipse cx="${x}" cy="${groundY - 3}" rx="6" ry="4" fill="var(--amber)"/>` : '';
  return `<svg class="plant ${big ? 'plant-big' : 'plant-sm'}" viewBox="0 0 240 190" role="img" aria-label="Cây trong vườn của bạn">
    <circle cx="196" cy="34" r="15" fill="var(--sun)"/>
    <path d="M0 162 Q 60 146 120 158 T 240 154 L 240 190 L 0 190 Z" fill="var(--ground)"/>
    <path d="M0 174 Q 70 162 140 172 T 240 170 L 240 190 L 0 190 Z" fill="var(--ground-2)" opacity=".55"/>
    <path d="${stem}" fill="none" stroke="var(--stem)" stroke-width="4.5" stroke-linecap="round"/>
    ${leaves.join('')}${seed}${flower}
  </svg>`;
}

function renderGarden() {
  const root = document.getElementById('screen-garden');
  const today = todayStr();
  const st = computeStats(S, today);
  const doneSet = new Set(S.progress.doneDates);
  const dow = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dots = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today, -i);
    const dt = new Date(`${d}T00:00:00`);
    dots.push(
      `<div class="day-col ${doneSet.has(d) ? 'on' : ''} ${d === today ? 'today' : ''}"><span class="day-dot"></span><em>${
        d === today ? 'Nay' : dow[dt.getDay()]
      }</em></div>`
    );
  }
  const caption =
    st.streak === 0
      ? 'Hôm nay bắt đầu nhé — cây đang chờ bạn.'
      : st.streak < 7
      ? 'Cây đang mọc rễ — giữ nhịp mỗi ngày nhé.'
      : 'Cây đã ra lá rồi — đẹp lắm!';
  const ws = computeWeekSummary(S, today);
  const md = (s) => `${Number(s.slice(8, 10))}/${Number(s.slice(5, 7))}`;
  const weekDots = ws.days
    .map(
      (d) =>
        `<div class="day-col ${d.done ? 'on' : ''} ${d.today ? 'today' : ''} ${d.future ? 'future' : ''}"><span class="day-dot"></span><em>${d.label}</em></div>`
    )
    .join('');
  const weekNote =
    ws.daysDone === 0
      ? 'Tuần này chưa có ngày nào — hôm nay ghé 5 phút nhé.'
      : ws.daysDone === ws.daysElapsed && ws.daysElapsed < 7
      ? 'Ngày nào từ đầu tuần cũng có mặt — giỏi lắm!'
      : ws.daysDone >= 5
      ? 'Một tuần rất đều tay — cây đang lớn nhanh.'
      : 'Mỗi ngày một chút là đủ — cây vẫn lớn đều.';
  root.innerHTML = `
    <div class="page-head">
      <p class="eyebrow">KHU VƯỜN CỦA BẠN</p>
      <h1 class="page-title">Mỗi ngày một chút,<br>cây tự lớn.</h1>
    </div>
    <div class="card garden-card">
      ${plantSvg(st.streak, { big: true })}
      <div class="garden-caption"><b>${st.streak} ngày liền</b><span>${caption}</span></div>
    </div>
    <div class="stat-grid">
      <div class="stat-card"><b>${st.days}</b><span>ngày đã tưới</span></div>
      <div class="stat-card"><b>${st.phraseCount}</b><span>cụm từ đã gặp</span></div>
      <div class="stat-card"><b>${st.lineCount}</b><span>câu hay đã giữ</span></div>
      <div class="stat-card"><b>${st.minutes}</b><span>phút lắng nghe</span></div>
    </div>
    <div class="card week-card">
      <div class="card-head"><h3>Tổng kết tuần</h3><span class="muted">T2 ${md(ws.start)} – CN ${md(ws.end)}</span></div>
      <div class="days-row week-days">${weekDots}</div>
      <div class="week-grid">
        <div class="week-cell"><b>${ws.daysDone}/${ws.daysElapsed}</b><span>ngày đã học</span></div>
        <div class="week-cell"><b>${ws.newPhrases}</b><span>cụm từ mới</span></div>
        <div class="week-cell"><b>${ws.reviewed}</b><span>lượt gặp lại</span></div>
        <div class="week-cell"><b>${ws.talks}</b><span>đoạn giao tiếp</span></div>
        <div class="week-cell"><b>${ws.stories}</b><span>truyện đã đọc</span></div>
        <div class="week-cell"><b>${ws.streak}</b><span>ngày liền</span></div>
      </div>
      <p class="week-note">${esc(weekNote)}</p>
    </div>
    <div class="card days-card">
      <div class="card-head"><h3>Hai tuần gần đây</h3>${st.best ? `<span class="muted">Dài nhất: ${st.best} ngày</span>` : ''}</div>
      <div class="days-row">${dots.join('')}</div>
    </div>
    <blockquote class="quote-card">“Bạn không cần giỏi hôm nay.<br>Chỉ cần gặp lại vào ngày mai.”</blockquote>`;
}

/* ------------------------------ Settings ------------------------------ */

function settingsHtml(focus) {
  const p = S.profile;
  const st = S.settings;
  const voices = getEnglishVoices();
  const voiceOpts = [
    `<option value="">Tự động (giọng hay nhất)</option>`,
    ...voices.map(
      (v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === st.voiceURI ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`
    ),
  ].join('');
  const ttsVoice = st.ttsVoice || DEFAULT_TTS_VOICE;
  const edgeGroup = `<optgroup label="Miễn phí — Edge TTS (Microsoft), không cần khoá">${EDGE_VOICE_IDS.map(
    (id) => azureVoice(id)
  )
    .filter(Boolean)
    .map(
      (v) => `<option value="${esc(AZURE_PREFIX + v.id)}" ${AZURE_PREFIX + v.id === ttsVoice ? 'selected' : ''}>${esc(azureVoiceLabel(v.id))}</option>`
    )
    .join('')}</optgroup>`;
  const localGroup = `<optgroup label="Miễn phí — trong máy, không giới hạn lượt">${PIPER_VOICES.map(
    (v) => `<option value="${esc(PIPER_PREFIX + v.id)}" ${PIPER_PREFIX + v.id === ttsVoice ? 'selected' : ''}>${esc(localVoiceLabel(v.id))}</option>`
  ).join('')}</optgroup>`;
  const geminiGroups = VOICE_GROUPS.map(
    (g) =>
      `<optgroup label="${esc(g.label)} — Gemini${hasAI() ? '' : ' (cần khoá)'}">${voicesByGender(g.id)
        .map((v) => `<option value="${esc(v.id)}" ${v.id === ttsVoice ? 'selected' : ''}>${esc(voiceLabel(v.id))}</option>`)
        .join('')}</optgroup>`
  ).join('');
  const azureGroup = `<optgroup label="Azure — giọng Microsoft${hasAzure() ? '' : ' (cần khoá)'}">${AZURE_VOICES.filter(
    (v) => !isEdgeBundledVoice(v.id)
  )
    .map((v) => `<option value="${esc(AZURE_PREFIX + v.id)}" ${AZURE_PREFIX + v.id === ttsVoice ? 'selected' : ''}>${esc(azureVoiceLabel(v.id))}</option>`)
    .join('')}</optgroup>`;
  const ttsVoiceOpts = edgeGroup + localGroup + geminiGroups + azureGroup;
  const curAzVoice = isAzureVoice(ttsVoice) && azureVoice(azureVoiceId(ttsVoice)) ? azureVoiceId(ttsVoice) : AZURE_DEFAULT_VOICE;
  const reminderTime = normalizeReminderTime(st.reminderTime || REMINDER_DEFAULT_TIME);
  return `
  <div class="sheet-head"><h2>Cài đặt</h2><button class="icon-btn" data-close-sheet="1" type="button" aria-label="Đóng">${icon('x', 22)}</button></div>
  <section class="set-sec ${focus === 'ai' ? 'focus' : ''}" id="sec-ai">
    <h3>${icon('sparkle', 17)} Gia sư AI <span class="badge ${st.aiKey ? 'on' : ''}">${st.aiKey ? 'Đang bật' : 'Chưa bật'}</span></h3>
    <p class="set-note">Khoá Gemini miễn phí giúp Mầm viết truyện riêng mỗi ngày, giải nghĩa từng từ trong câu và trò chuyện như một người bạn. Không có khoá, bạn vẫn dùng đủ 16 truyện có sẵn.</p>
    <a class="howto-link" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Lấy khoá miễn phí tại aistudio.google.com/apikey →</a>
    <label class="field"><span>Khoá Gemini</span>
      <div class="key-row">
        <input id="set-key" type="password" placeholder="AIza…" autocomplete="off" spellcheck="false" value="${esc(st.aiKey)}">
        <button class="icon-btn" id="btn-toggle-key" type="button" aria-label="Hiện hoặc ẩn khoá">${icon('eye', 19)}</button>
      </div>
    </label>
    <label class="field"><span>Mô hình</span>
      <input id="set-model" type="text" list="ai-model-list" value="${esc(st.aiModel || DEFAULT_MODEL)}" autocomplete="off" spellcheck="false">
      <datalist id="ai-model-list">${AI_MODELS.map((m) => `<option value="${esc(m)}"></option>`).join('')}</datalist>
    </label>
    <div class="set-row">
      <button class="btn btn-soft btn-sm" id="btn-ai-save" type="button">${icon('check', 16)} Lưu &amp; kiểm tra</button>
      ${st.aiKey ? `<button class="btn btn-ghost btn-sm" id="btn-ai-clear" type="button">Xoá khoá</button>` : ''}
    </div>
    <p class="set-status" id="ai-test-result"></p>
    <p class="privacy">${icon('lock', 13)} Khoá chỉ nằm trên máy này, chỉ gửi tới Google khi gọi AI.</p>
  </section>
  <section class="set-sec ${focus === 'azure' ? 'focus' : ''}" id="sec-azure">
    <h3>${icon('headphones', 17)} Giọng Azure <span class="badge ${hasAzure() ? 'on' : ''}">${hasAzure() ? 'Đang bật' : 'Chưa bật'}</span></h3>
    <p class="set-note">Azure Speech (Microsoft) có giọng đọc tự nhiên như người thật. Tạo miễn phí tại <b>portal.azure.com</b> → <i>Create a resource</i> → tìm <b>Speech</b> → chọn mức <b>Free F0</b> (không cần thẻ) → mở <i>Keys and Endpoint</i> → lấy <b>Key 1</b> và <b>Location</b>. Bản F0 miễn phí 0,5 triệu ký tự giọng Neural mỗi tháng; giọng HD có thể tính phí riêng (khoảng 22 USD/1 triệu ký tự).</p>
    <a class="howto-link" href="https://portal.azure.com/" target="_blank" rel="noopener">Mở Azure Portal →</a>
    <label class="field"><span>Khoá Azure</span>
      <div class="key-row">
        <input id="set-azure-key" type="password" placeholder="Dán Key 1…" autocomplete="off" spellcheck="false" value="${esc(st.azureKey || '')}">
        <button class="icon-btn" id="btn-toggle-azure-key" type="button" aria-label="Hiện hoặc ẩn khoá">${icon('eye', 19)}</button>
      </div>
    </label>
    <label class="field"><span>Vùng (Location)</span>
      <input id="set-azure-region" type="text" list="azure-region-list" placeholder="eastus" autocomplete="off" spellcheck="false" value="${esc(st.azureRegion || '')}">
      <datalist id="azure-region-list">${AZURE_REGIONS.map((r) => `<option value="${esc(r)}"></option>`).join('')}</datalist>
    </label>
    <label class="field"><span>Giọng Azure</span>
      <select id="set-azure-voice">${AZURE_VOICES.map(
        (v) => `<option value="${esc(v.id)}" ${v.id === curAzVoice ? 'selected' : ''}>${esc(azureVoiceLabel(v.id))}</option>`
      ).join('')}</select>
    </label>
    <div class="set-row">
      <button class="btn btn-soft btn-sm" id="btn-azure-save" type="button">${icon('check', 16)} Lưu &amp; nghe thử</button>
      ${st.azureKey || st.azureRegion ? `<button class="btn btn-ghost btn-sm" id="btn-azure-clear" type="button">Xoá khoá</button>` : ''}
    </div>
    <p class="set-status" id="azure-test-result"></p>
    <p class="privacy">${icon('lock', 13)} Khoá chỉ nằm trên máy này, chỉ gửi tới Microsoft khi chọn giọng Azure. Lưu xong Mầm tự chuyển sang giọng Azure; xoá khoá thì quay lại giọng cũ.</p>
  </section>
  <section class="set-sec">
    <h3>Học tập</h3>
    <label class="field"><span>Tên gọi</span><input id="set-name" type="text" maxlength="24" value="${esc(p.name)}" placeholder="Không bắt buộc"></label>
    <label class="field"><span>Trình độ</span>
      <select id="set-level">${LEVELS.map((l) => `<option value="${l.id}" ${l.id === p.level ? 'selected' : ''}>${l.tag} · ${l.label}</option>`).join('')}</select>
    </label>
    <div class="field"><span>Chủ đề thích</span>
      <div class="chip-wrap">${TOPICS.map(
        (t) => `<button class="chip ${p.topics.includes(t.id) ? 'on' : ''}" data-set-topic="${t.id}" type="button">${t.label}</button>`
      ).join('')}</div>
    </div>
    <label class="field"><span>Mỗi ngày</span>
      <select id="set-goal">${[5, 10, 15].map((g) => `<option value="${g}" ${g === p.goalMin ? 'selected' : ''}>${g} phút</option>`).join('')}</select>
    </label>
  </section>
  <section class="set-sec" id="sec-reminder">
    <h3>${icon('calendar', 17)} Nhắc học hằng ngày</h3>
    <p class="set-note">Mầm chưa gửi được thông báo khi app đóng, nên cách chắc chắn nhất là thêm nhắc vào lịch điện thoại: bấm nút dưới, mở tệp lịch vừa tải rồi chọn thêm vào Lịch. Lịch sẽ nhắc học mỗi ngày vào giờ bạn chọn và nhắc <b>Tổng kết tuần</b> vào Chủ nhật.</p>
    <label class="field"><span>Giờ nhắc</span>
      <input id="set-reminder-time" type="time" value="${esc(reminderTime)}">
    </label>
    <div class="set-row">
      <button class="btn btn-soft btn-sm" id="btn-reminder-ics" type="button">${icon('calendar', 16)} Thêm vào lịch điện thoại</button>
    </div>
    <p class="set-status" id="reminder-status"></p>
    <p class="privacy">${icon('lock', 13)} Tệp lịch chỉ tạo trong máy bạn, không gửi đi đâu. Đổi giờ thì tải lại tệp và xoá sự kiện cũ trong lịch điện thoại nhé.</p>
  </section>
  <section class="set-sec">
    <h3>${icon('volume', 17)} Giọng đọc</h3>
    <p class="set-note">Giọng <b>Edge TTS</b> (Microsoft) miễn phí, không cần khoá: Mầm có sẵn giọng neural đọc mọi truyện, cụm từ và đoạn giao tiếp offline (câu do AI viết mới sẽ tự chuyển sang giọng khác, hoặc dùng khoá Azure nếu có). Giọng <b>miễn phí</b> Piper (mã nguồn mở) đọc mọi câu ngay trong máy: không giới hạn lượt, không cần khoá, chỉ tải giọng (~60 MB) một lần khi nghe lần đầu. Giọng <b>Gemini</b> tự nhiên hơn nhưng khoá miễn phí chỉ có chừng 10–20 lượt mỗi ngày — hết lượt Mầm tự chuyển sang giọng miễn phí trong máy. Giọng <b>Azure</b> (Microsoft) dùng khoá + vùng Azure, hết lượt hoặc lỗi cũng tự chuyển sang giọng miễn phí trong máy.</p>
    <label class="field"><span>Chất giọng</span><select id="set-tts-voice">${ttsVoiceOpts}</select></label>
    <p class="set-status" id="tts-free-status"></p>
    <label class="field"><span>${hasAI() ? 'Giọng máy dự phòng' : 'Giọng tiếng Anh trong máy'}</span><select id="set-voice">${voiceOpts}</select></label>
    <label class="field"><span>Tốc độ: <b id="set-rate-val">${(Number(st.rate) || 0.95).toFixed(2)}×</b></span>
      <input id="set-rate" type="range" min="0.6" max="1.2" step="0.05" value="${Number(st.rate) || 0.95}">
    </label>
    <button class="btn btn-ghost btn-sm" id="btn-voice-test" type="button">${icon('volume', 16)} Nghe thử</button>
  </section>
  <section class="set-sec">
    <h3>${icon('book', 17)} Dữ liệu</h3>
    <p class="set-note">Mọi thứ nằm trên máy này. Sao lưu để mang sang máy khác hoặc để dành.</p>
    <div class="set-row">
      <button class="btn btn-ghost btn-sm" id="btn-export" type="button">${icon('download', 16)} Xuất sao lưu</button>
      <button class="btn btn-ghost btn-sm" id="btn-import" type="button">${icon('upload', 16)} Nhập sao lưu</button>
      <input type="file" id="file-import" accept="application/json,.json" hidden>
    </div>
    <button class="btn btn-ghost btn-sm" id="btn-install" type="button" ${installEvt ? '' : 'hidden'}>${icon('download', 16)} Cài Mầm ra màn hình chính</button>
    <button class="btn btn-danger-ghost btn-sm" id="btn-reset" type="button">${icon('trash', 16)} Xoá toàn bộ dữ liệu</button>
  </section>
  <section class="set-sec about">
    <h3>${icon('sprout', 17)} Giới thiệu</h3>
    <p class="set-note"><b>Mầm</b> · Tiếng Anh tự mọc mỗi ngày. Bản 1.7.<br>Học bằng nghe, đọc và gặp lại — không ngữ pháp, không học thuộc.</p>
  </section>`;
}

function openSettings(focus = '') {
  openSheet(settingsHtml(focus), {
    className: 'sheet-settings',
    onMount: (sheet) => bindSettings(sheet, focus),
  });
  return document.querySelector('#overlay-root .sheet-wrap:last-child .sheet');
}

function bindSettings(sheet, focus) {
  const q = (sel) => sheet.querySelector(sel);
  sheet.querySelectorAll('[data-close-sheet]').forEach((b) => b.addEventListener('click', closeSheet));

  const keyInput = q('#set-key');
  const modelInput = q('#set-model');
  const aiResult = q('#ai-test-result');
  q('#btn-toggle-key')?.addEventListener('click', () => {
    keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
  });
  q('#btn-ai-save')?.addEventListener('click', async () => {
    const key = keyInput.value.trim();
    const model = modelInput.value.trim() || DEFAULT_MODEL;
    if (!key) {
      aiResult.textContent = 'Bạn chưa dán khoá.';
      aiResult.className = 'set-status err';
      return;
    }
    aiResult.textContent = 'Đang kiểm tra kết nối…';
    aiResult.className = 'set-status';
    const t0 = performance.now();
    try {
      await testKey({ key, model });
      S.settings.aiKey = key;
      S.settings.aiModel = model;
      persist();
      const okMsg = `Kết nối tốt — gia sư đã sẵn sàng (${((performance.now() - t0) / 1000).toFixed(1)} giây).`;
      const opened = openSettings(focus);
      const res = opened?.querySelector('#ai-test-result');
      if (res) {
        res.textContent = okMsg;
        res.className = 'set-status ok';
      }
      toast('Đã lưu khoá AI.');
    } catch (e) {
      aiResult.textContent = e?.userMessage || 'Chưa kết nối được. Kiểm tra lại khoá hoặc mạng nhé.';
      aiResult.className = 'set-status err';
    }
  });
  q('#btn-ai-clear')?.addEventListener('click', () => {
    S.settings.aiKey = '';
    persist();
    openSettings('ai');
    toast('Đã xoá khoá AI.');
  });

  const azKeyInput = q('#set-azure-key');
  const azRegionInput = q('#set-azure-region');
  const azVoiceSel = q('#set-azure-voice');
  const azResult = q('#azure-test-result');
  q('#btn-toggle-azure-key')?.addEventListener('click', () => {
    if (azKeyInput) azKeyInput.type = azKeyInput.type === 'password' ? 'text' : 'password';
  });
  azVoiceSel?.addEventListener('change', () => {
    if (!hasAzure()) return;
    S.settings.ttsVoice = AZURE_PREFIX + azVoiceSel.value;
    persist();
    const mainSel = q('#set-tts-voice');
    if (mainSel) mainSel.value = S.settings.ttsVoice;
    refreshFreeStatus();
  });
  q('#btn-azure-save')?.addEventListener('click', async () => {
    const key = azKeyInput?.value.trim() || '';
    const region = normalizeRegion(azRegionInput?.value);
    if (!key) {
      azResult.textContent = 'Bạn chưa dán khoá Azure.';
      azResult.className = 'set-status err';
      return;
    }
    if (!regionValid(region)) {
      azResult.textContent = 'Vùng chưa đúng — ví dụ: eastus hoặc southeastasia.';
      azResult.className = 'set-status err';
      return;
    }
    const chosen = azVoiceSel?.value && azureVoice(azVoiceSel.value) ? azVoiceSel.value : AZURE_DEFAULT_VOICE;
    azResult.textContent = 'Đang kiểm tra kết nối…';
    azResult.className = 'set-status';
    let voiceUsed = chosen;
    let downgraded = false;
    try {
      let blob;
      try {
        blob = await azureTts({ key, region, voice: chosen, text: AZURE_TEST_TEXT });
      } catch (e) {
        const tierIssue = ['voice', 'invalid', 'unknown'].includes(e?.code);
        if (chosen === AZURE_FREE_VOICE || !tierIssue) throw e;
        blob = await azureTts({ key, region, voice: AZURE_FREE_VOICE, text: AZURE_TEST_TEXT });
        voiceUsed = AZURE_FREE_VOICE;
        downgraded = true;
      }
      S.settings.azureKey = key;
      S.settings.azureRegion = region;
      S.settings.ttsVoice = AZURE_PREFIX + voiceUsed;
      persist();
      stopVoice();
      const url = await saveTtsBlob(ttsCacheKey(AZURE_TEST_TEXT, S.settings.ttsVoice), blob);
      const voiceName = azureVoiceLabel(voiceUsed).split(' — ')[0];
      const opened = openSettings('azure');
      const res = opened?.querySelector('#azure-test-result');
      if (res) {
        res.textContent = `Kết nối tốt — Mầm đang dùng giọng ${voiceName}.${
          downgraded ? ' Khoá F0 dùng giọng Neural miễn phí; giọng HD cần mức trả phí.' : ''
        }`;
        res.className = 'set-status ok';
      }
      toast(`Đã lưu khoá Azure — đang dùng giọng ${voiceName}.`);
      playTtsUrl(url, Number(S.settings.rate) || 0.95);
    } catch (e) {
      azResult.textContent = e?.userMessage || 'Chưa kết nối được tới Azure. Kiểm tra lại khoá hoặc vùng nhé.';
      azResult.className = 'set-status err';
    }
  });
  q('#btn-azure-clear')?.addEventListener('click', () => {
    S.settings.azureKey = '';
    S.settings.azureRegion = '';
    if (isAzureVoice(S.settings.ttsVoice) && !isEdgeBundledVoice(azureVoiceId(S.settings.ttsVoice))) {
      S.settings.ttsVoice = DEFAULT_TTS_VOICE;
    }
    persist();
    openSettings('azure');
    toast('Đã xoá khoá Azure.');
  });

  q('#set-name')?.addEventListener('change', (e) => {
    S.profile.name = e.target.value.trim().slice(0, 24);
    persist();
    updateHeader();
  });
  q('#set-level')?.addEventListener('change', (e) => {
    S.profile.level = Number(e.target.value) || 2;
    persist();
  });
  q('#set-goal')?.addEventListener('change', (e) => {
    S.profile.goalMin = Number(e.target.value) || 5;
    persist();
  });
  const reminderTimeInput = q('#set-reminder-time');
  const reminderStatus = q('#reminder-status');
  reminderTimeInput?.addEventListener('change', (e) => {
    S.settings.reminderTime = normalizeReminderTime(e.target.value);
    e.target.value = S.settings.reminderTime;
    persist();
  });
  q('#btn-reminder-ics')?.addEventListener('click', () => {
    const time = normalizeReminderTime(reminderTimeInput?.value || S.settings.reminderTime);
    S.settings.reminderTime = time;
    persist();
    if (reminderTimeInput) reminderTimeInput.value = time;
    const blob = new Blob([buildReminderIcs({ time })], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = REMINDER_FILE;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    if (reminderStatus) {
      reminderStatus.textContent = `Đã tải ${REMINDER_FILE} — mở tệp vừa tải để thêm vào Lịch (nhắc mỗi ngày lúc ${time}, tổng kết tuần vào Chủ nhật).`;
      reminderStatus.className = 'set-status ok';
    }
    toast(`Đã tải lịch nhắc lúc ${time} mỗi ngày.`);
  });
  sheet.querySelectorAll('[data-set-topic]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.setTopic;
      const cur = S.profile.topics;
      if (cur.includes(id)) {
        if (cur.length === 1) {
          toast('Chọn ít nhất một chủ đề nhé.');
          return;
        }
        S.profile.topics = cur.filter((x) => x !== id);
        b.classList.remove('on');
      } else {
        S.profile.topics = [...cur, id];
        b.classList.add('on');
      }
      persist();
    })
  );

  const voiceSel = q('#set-voice');
  const ttsVoiceSel = q('#set-tts-voice');
  const rate = q('#set-rate');
  const rateVal = q('#set-rate-val');
  voiceSel?.addEventListener('change', (e) => {
    S.settings.voiceURI = e.target.value;
    persist();
  });
  ttsVoiceSel?.addEventListener('change', (e) => {
    S.settings.ttsVoice = e.target.value;
    persist();
    refreshFreeStatus();
  });
  const freeStatus = q('#tts-free-status');
  const refreshFreeStatus = async () => {
    if (!freeStatus) return;
    const cur = S.settings.ttsVoice || DEFAULT_TTS_VOICE;
    if (!isLocalVoice(cur)) {
      if (isAzureVoice(cur)) {
        if (isEdgeBundledVoice(azureVoiceId(cur))) {
          freeStatus.textContent = hasAzure()
            ? 'Giọng Edge TTS miễn phí (không cần khoá) đọc sẵn mọi truyện, cụm từ và đoạn giao tiếp offline; câu do AI viết dùng khoá Azure đã lưu.'
            : 'Giọng Edge TTS miễn phí, không cần khoá: đọc mọi truyện, cụm từ và đoạn giao tiếp offline (lần đầu nghe câu nào sẽ tải clip giọng đó về máy). Câu do AI viết sẽ tự chuyển sang giọng miễn phí khác.';
          return;
        }
        freeStatus.textContent = hasAzure()
          ? 'Giọng Azure dùng khoá + vùng đã lưu; hết lượt hoặc lỗi Mầm tự chuyển sang giọng miễn phí trong máy.'
          : 'Giọng Azure cần khoá và vùng Azure — thêm ở mục “Giọng Azure” phía trên nhé.';
        return;
      }
      freeStatus.textContent = piperSupported()
        ? 'Hết lượt Gemini, Mầm tự dùng giọng miễn phí đã tải trong máy (chưa tải thì hỏi trước khi tải).'
        : '';
      return;
    }
    if (!piperSupported()) {
      freeStatus.textContent = 'Trình duyệt này chưa chạy được giọng miễn phí.';
      return;
    }
    const id = localVoiceId(cur);
    const ready = await piperStored(id);
    if (S.settings.ttsVoice !== cur) return;
    freeStatus.textContent = ready
      ? 'Giọng này đã có sẵn trong máy — đọc không giới hạn lượt, không cần mạng.'
      : 'Lần nghe đầu tiên sẽ tải giọng này (~60 MB), sau đó đọc không giới hạn lượt và không cần mạng.';
  };
  refreshFreeStatus();
  rate?.addEventListener('input', () => {
    rateVal.textContent = `${Number(rate.value).toFixed(2)}×`;
  });
  rate?.addEventListener('change', () => {
    S.settings.rate = Number(rate.value) || 0.95;
    persist();
  });
  const testBtn = q('#btn-voice-test');
  const setTestLabel = (on, st, msg) => {
    if (!testBtn) return;
    testBtn.classList.toggle('playing', on);
    testBtn.innerHTML = `${icon('volume', 16)} ${
      on ? (st === 'preparing' ? esc(msg || 'Đang chuẩn bị giọng…') : 'Đang đọc…') : 'Nghe thử'
    }`;
  };
  testBtn?.addEventListener('click', async () => {
    if (testBtn.classList.contains('playing')) {
      stopVoice();
      setTestLabel(false);
      return;
    }
    setTestLabel(true);
    await speakText(VOICE_TEST_TEXT, {
      onState: (st, msg) => {
        if (testBtn.classList.contains('playing')) setTestLabel(true, st, msg);
      },
    });
    setTestLabel(false);
    refreshFreeStatus();
  });

  q('#btn-export')?.addEventListener('click', () => {
    const blob = new Blob([exportBackup(S)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mam-sao-luu-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Đã xuất tệp sao lưu.');
  });
  const fileInput = q('#file-import');
  q('#btn-import')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      const next = importBackup(text);
      if (!confirm('Thay thế dữ liệu hiện tại bằng bản sao lưu này?')) {
        fileInput.value = '';
        return;
      }
      next.settings.aiKey = S.settings.aiKey;
      S = next;
      persist();
      closeSheet();
      show(currentScreen === 'session' ? 'home' : currentScreen);
      updateHeader();
      toast('Đã nhập sao lưu.');
    } catch (e) {
      toast(e?.message || 'Tệp sao lưu không hợp lệ.');
      fileInput.value = '';
    }
  });
  q('#btn-install')?.addEventListener('click', async () => {
    if (!installEvt) return;
    installEvt.prompt();
    try {
      await installEvt.userChoice;
    } catch {
      /* ignore */
    }
    installEvt = null;
  });
  q('#btn-reset')?.addEventListener('click', () => {
    if (!confirm('Xoá toàn bộ dữ liệu trên máy này? Không lấy lại được.')) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    S = defaultState();
    closeSheet();
    onboard = null;
    renderOnboarding();
  });
  if (focus === 'ai') {
    setTimeout(() => q('#sec-ai')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
  }
  if (focus === 'azure') {
    setTimeout(() => q('#sec-azure')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
  }
}

/* ------------------------------ Boot ------------------------------ */

function bindGlobal() {
  document.getElementById('brand-btn')?.addEventListener('click', () => {
    if (currentScreen !== 'session') show('home');
  });
  document.getElementById('btn-settings')?.addEventListener('click', () => openSettings());
  $$('.nav-btn').forEach((b) => b.addEventListener('click', () => show(b.dataset.go)));
  document.addEventListener('click', (e) => {
    const say = e.target.closest('[data-say]');
    if (!say) return;
    const t = say.getAttribute('data-say');
    if (!t) return;
    if (say.classList.contains('playing')) {
      stopVoice();
      say.classList.remove('playing');
      return;
    }
    say.classList.add('playing');
    speakText(t).then(() => say.classList.remove('playing'));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.session && !S.session.finished) {
      touchElapsed(S.session);
      persist();
    }
  });
  window.addEventListener('beforeunload', () => {
    if (S.session && !S.session.finished) {
      touchElapsed(S.session);
      persist();
    }
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvt = e;
    const b = document.getElementById('btn-install');
    if (b) b.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installEvt = null;
  });
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') return;
  let refreshing = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    }).catch(() => {});
  });
}

function init() {
  loadGlossCache();
  const today = todayStr();
  if (S.session && !S.session.finished && S.session.date !== today) S.session = null;
  bindGlobal();
  if (speechSupported()) {
    try {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        if (document.querySelector('.sheet-settings')) openSettings();
      };
    } catch {
      /* ignore */
    }
  }
  if (!S.profile.onboarded) renderOnboarding();
  else show('home');
  updateHeader();
  registerSW();
}

init();
