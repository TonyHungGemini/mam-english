import { AIError } from './ai.js';

export const AZURE_PREFIX = 'azure:';
export const AZURE_OUTPUT_FORMAT = 'audio-24khz-96kbitrate-mono-mp3';
export const AZURE_DEFAULT_VOICE = 'en-US-Ava:DragonHDLatestNeural';

export const AZURE_REGIONS = [
  'eastus',
  'eastus2',
  'westus2',
  'westeurope',
  'southeastasia',
  'eastasia',
  'japaneast',
  'australiaeast',
  'centralindia',
  'uksouth',
  'canadacentral',
  'swedencentral',
];

/** Giọng tiếng Anh của Azure Speech: Neural (có trong mức miễn phí F0), HD (DragonHD) và HD Flash. */
export const AZURE_FREE_VOICE = 'en-US-AvaNeural';
export const AZURE_VOICES = [
  { id: 'en-US-AvaNeural', name: 'Ava', gender: 'nu', vi: 'ấm, tự nhiên', tier: 'Neural' },
  { id: 'en-US-EmmaNeural', name: 'Emma', gender: 'nu', vi: 'trong, rõ chữ', tier: 'Neural' },
  { id: 'en-US-AriaNeural', name: 'Aria', gender: 'nu', vi: 'diễn cảm, kể chuyện', tier: 'Neural' },
  { id: 'en-US-JennyNeural', name: 'Jenny', gender: 'nu', vi: 'thân thiện', tier: 'Neural' },
  { id: 'en-US-AndrewNeural', name: 'Andrew', gender: 'nam', vi: 'ấm, thân thiện', tier: 'Neural' },
  { id: 'en-US-BrianNeural', name: 'Brian', gender: 'nam', vi: 'điềm tĩnh', tier: 'Neural' },
  { id: 'en-US-GuyNeural', name: 'Guy', gender: 'nam', vi: 'chắc, rõ', tier: 'Neural' },
  { id: 'en-GB-SoniaNeural', name: 'Sonia', gender: 'nu', vi: 'giọng Anh, thanh lịch', tier: 'Neural' },
  { id: 'en-GB-RyanNeural', name: 'Ryan', gender: 'nam', vi: 'giọng Anh, ấm', tier: 'Neural' },
  { id: 'en-US-Ava:DragonHDLatestNeural', name: 'Ava', gender: 'nu', vi: 'ấm và tự nhiên', tier: 'HD' },
  { id: 'en-US-Emma:DragonHDLatestNeural', name: 'Emma', gender: 'nu', vi: 'trong, rõ chữ', tier: 'HD' },
  { id: 'en-US-Aria:DragonHDLatestNeural', name: 'Aria', gender: 'nu', vi: 'diễn cảm, kể chuyện', tier: 'HD' },
  { id: 'en-US-Jane:DragonHDLatestNeural', name: 'Jane', gender: 'nu', vi: 'nhẹ nhàng', tier: 'HD' },
  { id: 'en-US-Andrew:DragonHDLatestNeural', name: 'Andrew', gender: 'nam', vi: 'ấm, thân thiện', tier: 'HD' },
  { id: 'en-US-Brian:DragonHDLatestNeural', name: 'Brian', gender: 'nam', vi: 'điềm tĩnh', tier: 'HD' },
  { id: 'en-US-Steffan:DragonHDLatestNeural', name: 'Steffan', gender: 'nam', vi: 'chắc chắn, rõ ràng', tier: 'HD' },
  { id: 'en-GB-Sonia:DragonHDLatestNeural', name: 'Sonia', gender: 'nu', vi: 'giọng Anh, thanh lịch', tier: 'HD' },
  { id: 'en-GB-Ryan:DragonHDLatestNeural', name: 'Ryan', gender: 'nam', vi: 'giọng Anh, ấm', tier: 'HD' },
  { id: 'en-US-Tiana:DragonHDFlashLatestNeural', name: 'Tiana', gender: 'nu', vi: 'nhanh, gọn', tier: 'Flash' },
  { id: 'en-US-Tyler:DragonHDFlashLatestNeural', name: 'Tyler', gender: 'nam', vi: 'nhanh, gọn', tier: 'Flash' },
];

export function isAzureVoice(voice) {
  return String(voice || '').startsWith(AZURE_PREFIX);
}

export function azureVoiceId(voice) {
  const s = String(voice || '');
  return isAzureVoice(s) ? s.slice(AZURE_PREFIX.length) : '';
}

export function azureVoice(voice) {
  const id = azureVoiceId(voice) || String(voice || '');
  return AZURE_VOICES.find((v) => v.id === id) || null;
}

export function azureVoiceLabel(voiceId) {
  const v = azureVoice(voiceId);
  return v ? `${v.name} — ${v.vi} · ${v.tier}` : String(voiceId || AZURE_DEFAULT_VOICE);
}

export function azureVoiceLang(voiceId) {
  const m = /^([a-z]{2}-[A-Z]{2})-/.exec(String(voiceId || ''));
  return m ? m[1] : 'en-US';
}

export function normalizeRegion(region) {
  return String(region || '').trim().toLowerCase();
}

export function regionValid(region) {
  return /^[a-z0-9]{2,30}$/.test(normalizeRegion(region));
}

export function escapeXml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSsml(voiceId, text) {
  const voice = voiceId || AZURE_DEFAULT_VOICE;
  const lang = azureVoiceLang(voice);
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${escapeXml(voice)}">${escapeXml(text)}</voice></speak>`;
}

export function mapAzureStatus(status) {
  if (status === 401 || status === 403) {
    return { code: 'invalid', message: 'Khoá Azure chưa đúng hoặc chưa bật dịch vụ Speech.' };
  }
  if (status === 429) {
    return { code: 'quota', message: 'Giọng Azure đang bận hoặc hết lượt lúc này. Thử lại sau ít phút nhé.' };
  }
  if (status === 400) {
    return { code: 'voice', message: 'Giọng Azure này chưa dùng được ở vùng đã chọn.' };
  }
  if (status >= 500) {
    return { code: 'server', message: 'Máy chủ Azure đang bận. Thử lại sau một lát nhé.' };
  }
  return { code: 'unknown', message: 'Giọng Azure chưa đọc được. Thử lại nhé.' };
}

/** Gọi REST Azure Speech để lấy audio MP3 cho một đoạn văn. */
export async function azureTts({
  key,
  region,
  voice = AZURE_DEFAULT_VOICE,
  text,
  outputFormat = AZURE_OUTPUT_FORMAT,
  timeoutMs = 30000,
  signal,
  fetchImpl = fetch,
}) {
  const content = String(text || '').trim();
  if (!content) throw new AIError('empty', 'Chưa có nội dung để đọc.');
  if (!String(key || '').trim() || !normalizeRegion(region)) {
    throw new AIError('nokey', 'Chưa có khoá hoặc vùng Azure. Thêm trong Cài đặt nhé.');
  }
  const reg = normalizeRegion(region);
  if (!regionValid(reg)) throw new AIError('region', 'Vùng Azure chưa đúng. Ví dụ: eastus hoặc southeastasia.');

  const url = `https://${reg}.tts.speech.microsoft.com/cognitiveservices/v1`;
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
      headers: {
        'Ocp-Apim-Subscription-Key': String(key).trim(),
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': outputFormat,
        'User-Agent': 'mam-english',
      },
      body: buildSsml(voice, content),
      signal: ctrl.signal,
    });
  } catch {
    if (signal?.aborted) throw new AIError('aborted', 'Đã dừng.');
    if (ctrl.signal.aborted) throw new AIError('timeout', 'Giọng đọc về hơi lâu. Thử lại nhé.');
    throw new AIError('network', 'Chưa kết nối được tới Microsoft để lấy giọng đọc.');
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }

  if (!res.ok) {
    const mapped = mapAzureStatus(res.status);
    throw new AIError(mapped.code, mapped.message);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) throw new AIError('empty', 'Giọng đọc chưa sinh ra được. Thử lại nhé.');
  return new Blob([bytes], { type: 'audio/mpeg' });
}
