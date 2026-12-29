import { AIError, mapHttpError } from './ai.js';
import { shortHash } from './text.js';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
export const DEFAULT_TTS_MODEL = TTS_MODELS[0];
export const DEFAULT_TTS_VOICE = 'Kore';

export const TTS_VOICES = [
  { id: 'Orus', gender: 'nam', vi: 'trầm, chắc' },
  { id: 'Charon', gender: 'nam', vi: 'điềm tĩnh, kể chuyện' },
  { id: 'Fenrir', gender: 'nam', vi: 'hào hứng, sống động' },
  { id: 'Puck', gender: 'nam', vi: 'tươi, nhanh nhảu' },
  { id: 'Iapetus', gender: 'nam', vi: 'trong, rõ chữ' },
  { id: 'Enceladus', gender: 'nam', vi: 'trầm, thì thầm' },
  { id: 'Algieba', gender: 'nam', vi: 'êm, mượt' },
  { id: 'Alnilam', gender: 'nam', vi: 'vững, dứt khoát' },
  { id: 'Kore', gender: 'nu', vi: 'vững, rõ ràng' },
  { id: 'Leda', gender: 'nu', vi: 'trẻ trung, tươi' },
  { id: 'Zephyr', gender: 'nu', vi: 'sáng, trong' },
  { id: 'Aoede', gender: 'nu', vi: 'nhẹ nhàng, tự nhiên' },
  { id: 'Callirrhoe', gender: 'nu', vi: 'dễ chịu, thoải mái' },
];

export const VOICE_GROUPS = [
  { id: 'nam', label: 'Giọng nam' },
  { id: 'nu', label: 'Giọng nữ' },
];

export function voicesByGender(gender) {
  return TTS_VOICES.filter((v) => v.gender === gender);
}

export function voiceLabel(id) {
  const v = TTS_VOICES.find((x) => x.id === id);
  return v ? `${v.id} — ${v.vi}` : String(id || DEFAULT_TTS_VOICE);
}

export function ttsCacheKey(text, voice) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return `${voice || DEFAULT_TTS_VOICE}|${shortHash(t)}`;
}

export function b64ToBytes(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Gắn header WAV 44 byte cho dữ liệu PCM 16-bit mono. */
export function wavFromPcm(pcm, rate = 24000) {
  const len = pcm.length;
  const out = new Uint8Array(44 + len);
  const view = new DataView(out.buffer);
  const tag = (off, s) => {
    for (let i = 0; i < s.length; i++) out[off + i] = s.charCodeAt(i);
  };
  tag(0, 'RIFF');
  view.setUint32(4, 36 + len, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, len, true);
  out.set(pcm, 44);
  return out;
}

async function ttsOnce({ key, model, voice, text, timeoutMs, signal, fetchImpl }) {
  const url = `${ENDPOINT}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(String(key).trim())}`;
  const body = {
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  };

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
    if (ctrl.signal.aborted) throw new AIError('timeout', 'Giọng đọc về hơi lâu. Thử lại nhé.');
    throw new AIError('network', 'Chưa kết nối được tới Google để lấy giọng đọc.');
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
    if (res.status === 400) mapped.code = 'invalid';
    const message =
      mapped.code === 'quota'
        ? 'Giọng người thật hết lượt miễn phí trong ngày — Mầm chuyển sang giọng trong máy.'
        : mapped.code === 'model' || mapped.code === 'invalid'
          ? 'Giọng đọc này chưa dùng được — Mầm chuyển sang giọng trong máy.'
          : mapped.message;
    throw new AIError(mapped.code, message);
  }

  const inline = (data?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData)?.inlineData;
  if (!inline?.data) throw new AIError('empty', 'Giọng đọc chưa sinh ra được. Thử lại nhé.');

  const mime = String(inline.mimeType || '');
  const bytes = b64ToBytes(inline.data);
  if (mime.includes('wav')) return new Blob([bytes], { type: 'audio/wav' });
  const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
  return new Blob([wavFromPcm(bytes, rate)], { type: 'audio/wav' });
}

/**
 * Sinh giọng đọc. Thử lần lượt các mô hình khi mô hình trước báo hết lượt
 * hoặc không nhận giọng này — mỗi mô hình có hạn mức miễn phí riêng.
 */
export async function geminiTts({
  key,
  models = [DEFAULT_TTS_MODEL],
  voice = DEFAULT_TTS_VOICE,
  text,
  timeoutMs = 30000,
  signal,
  fetchImpl = fetch,
}) {
  const content = String(text || '').trim();
  if (!content) throw new AIError('empty', 'Chưa có nội dung để đọc.');
  if (!String(key || '').trim()) {
    throw new AIError('nokey', 'Chưa có khoá AI. Thêm khoá Gemini trong Cài đặt nhé.');
  }
  const list = (Array.isArray(models) ? models : [DEFAULT_TTS_MODEL]).map((m) => String(m).trim()).filter(Boolean);
  if (!list.length) list.push(DEFAULT_TTS_MODEL);

  let last = null;
  for (const model of list) {
    try {
      return await ttsOnce({ key, model, voice, text: content, timeoutMs, signal, fetchImpl });
    } catch (e) {
      if (e?.code === 'aborted' || e?.code === 'nokey' || e?.code === 'network') throw e;
      last = e;
    }
  }
  throw last || new AIError('empty', 'Giọng đọc chưa sinh ra được. Thử lại nhé.');
}