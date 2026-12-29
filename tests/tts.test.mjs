import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TTS_MODELS,
  DEFAULT_TTS_MODEL,
  DEFAULT_TTS_VOICE,
  TTS_VOICES,
  VOICE_GROUPS,
  voicesByGender,
  voiceLabel,
  ttsCacheKey,
  b64ToBytes,
  wavFromPcm,
  geminiTts,
} from '../js/tts.js';

function audioResponse(mime, bytes) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { mimeType: mime, data: Buffer.from(bytes).toString('base64') } }],
          },
        },
      ],
    }),
  };
}

function errorResponse(status, message) {
  return { ok: false, status, json: async () => ({ error: { message } }) };
}

const fourBytes = new Uint8Array([1, 2, 3, 4]);

test('voice catalogue is complete and grouped by gender', () => {
  assert.ok(TTS_VOICES.length >= 6);
  assert.ok(TTS_VOICES.every((v) => v.id && v.vi && (v.gender === 'nam' || v.gender === 'nu')));
  assert.equal(new Set(TTS_VOICES.map((v) => v.id)).size, TTS_VOICES.length);
  assert.deepEqual(VOICE_GROUPS.map((g) => g.id), ['nam', 'nu']);
  assert.ok(voicesByGender('nam').length >= 6);
  assert.ok(voicesByGender('nu').length >= 4);
  assert.equal(voicesByGender('nam').length + voicesByGender('nu').length, TTS_VOICES.length);
  assert.match(voiceLabel('Kore'), /^Kore — /);
  assert.match(voiceLabel('Orus'), /^Orus — /);
  assert.equal(voiceLabel('Unknown'), 'Unknown');
  assert.ok(TTS_MODELS.includes(DEFAULT_TTS_MODEL));
  assert.equal(DEFAULT_TTS_VOICE, 'Kore');
});

test('ttsCacheKey ignores case and extra whitespace, differs per voice', () => {
  assert.equal(ttsCacheKey('Hello   world.', 'Kore'), ttsCacheKey('hello world.', 'Kore'));
  assert.notEqual(ttsCacheKey('Hello world.', 'Kore'), ttsCacheKey('Hello world.', 'Leda'));
});

test('b64ToBytes decodes base64', () => {
  assert.deepEqual([...b64ToBytes(Buffer.from([9, 8, 7]).toString('base64'))], [9, 8, 7]);
});

test('wavFromPcm writes a valid 44-byte header', () => {
  const wav = wavFromPcm(fourBytes, 24000);
  assert.equal(wav.length, 48);
  const view = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(view.getUint32(4, true), 40);
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
  assert.equal(view.getUint32(24, true), 24000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint16(34, true), 16);
  assert.deepEqual([...wav.slice(44)], [1, 2, 3, 4]);
});

test('geminiTts sends the voice config and returns the wav blob', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return audioResponse('audio/wav', fourBytes);
  };
  const blob = await geminiTts({ key: 'abc', text: 'Hi there.', fetchImpl });
  assert.equal(blob.type, 'audio/wav');
  assert.equal(blob.size, 4);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, new RegExp(`models/${DEFAULT_TTS_MODEL}:generateContent\\?key=abc$`));
  assert.equal(calls[0].opts.method, 'POST');
  const body = JSON.parse(calls[0].opts.body);
  assert.equal(body.contents[0].parts[0].text, 'Hi there.');
  assert.deepEqual(body.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, DEFAULT_TTS_VOICE);
});

test('geminiTts wraps raw PCM into wav', async () => {
  const fetchImpl = async () => audioResponse('audio/L16;codec=pcm;rate=24000', new Uint8Array(8));
  const blob = await geminiTts({ key: 'abc', models: ['gemini-2.5-flash-preview-tts'], text: 'Hi', fetchImpl });
  const buf = new Uint8Array(await blob.arrayBuffer());
  assert.equal(buf.length, 52);
  assert.equal(String.fromCharCode(...buf.slice(0, 4)), 'RIFF');
});

test('geminiTts tries the next model when the first is out of quota', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    if (url.includes('flash-tts:')) return errorResponse(429, 'You exceeded your current quota');
    return audioResponse('audio/wav', fourBytes);
  };
  const blob = await geminiTts({ key: 'abc', models: TTS_MODELS, text: 'Hi', fetchImpl });
  assert.equal(seen.length, 2);
  assert.match(seen[1], /lite-tts/);
  assert.equal(blob.size, 4);
});

test('geminiTts tries the next model when the voice is rejected', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    if (url.includes('flash-tts:')) return errorResponse(400, 'Requested value X is not found');
    return audioResponse('audio/wav', fourBytes);
  };
  const blob = await geminiTts({ key: 'abc', models: TTS_MODELS, voice: 'X', text: 'Hi', fetchImpl });
  assert.equal(seen.length, 2);
  assert.equal(blob.size, 4);
});

test('geminiTts reports quota after every model fails', async () => {
  const fetchImpl = async () => errorResponse(429, 'You exceeded your current quota');
  await assert.rejects(
    () => geminiTts({ key: 'abc', models: TTS_MODELS, text: 'Hi', fetchImpl }),
    (e) => e.code === 'quota' && /hết lượt miễn phí/.test(e.userMessage)
  );
});

test('geminiTts needs a key and some text', async () => {
  const fetchImpl = async () => audioResponse('audio/wav', fourBytes);
  await assert.rejects(() => geminiTts({ key: '', text: 'Hi', fetchImpl }), (e) => e.code === 'nokey');
  await assert.rejects(() => geminiTts({ key: 'abc', text: '   ', fetchImpl }), (e) => e.code === 'empty');
});

test('geminiTts stops on network failure instead of burning other models', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    throw new Error('offline');
  };
  await assert.rejects(
    () => geminiTts({ key: 'abc', models: TTS_MODELS, text: 'Hi', fetchImpl }),
    (e) => e.code === 'network'
  );
  assert.equal(calls, 1);
});