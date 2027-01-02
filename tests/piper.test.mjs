import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  PIPER_PREFIX,
  PIPER_VOICES,
  DEFAULT_LOCAL_VOICE,
  PIPER_CACHE,
  isLocalVoice,
  localVoiceId,
  localVoice,
  localVoiceLabel,
  localVoicesByGender,
  piperPath,
  piperSources,
  piperCacheKey,
  speechEngine,
  fallbackAfterGemini,
  wavFromSamples,
} from '../js/piper-voices.js';

test('free voice catalogue has men and women with unique Piper ids', () => {
  assert.ok(PIPER_VOICES.length >= 4);
  assert.equal(new Set(PIPER_VOICES.map((v) => v.id)).size, PIPER_VOICES.length);
  assert.ok(localVoicesByGender('nam').length >= 2);
  assert.ok(localVoicesByGender('nu').length >= 1);
  for (const v of PIPER_VOICES) {
    assert.match(v.id, /^[a-z]{2}_[A-Z]{2}-[a-z0-9_]+-(x_low|low|medium|high)$/);
    assert.ok(['nam', 'nu'].includes(v.gender));
    assert.ok(v.name && v.vi);
  }
  assert.ok(localVoice(DEFAULT_LOCAL_VOICE), 'default local voice exists in catalogue');
});

test('local voice prefix helpers read and label piper voices', () => {
  const id = 'en_US-ryan-medium';
  const key = PIPER_PREFIX + id;
  assert.equal(isLocalVoice(key), true);
  assert.equal(localVoiceId(key), id);
  assert.equal(localVoice(key).id, id);
  assert.equal(localVoiceId('Kore'), '');
  assert.equal(isLocalVoice('Kore'), false);
  assert.equal(localVoice('khong-co'), null);
  assert.match(localVoiceLabel(key), /^Ryan — nam/);
  assert.equal(localVoiceLabel('khong-co'), 'khong-co');
});

test('model paths are derived correctly and every voice resolves to two sources', () => {
  assert.equal(piperPath('en_US-ryan-medium'), 'en/en_US/ryan/medium/en_US-ryan-medium.onnx');
  assert.equal(piperPath('en_US-hfc_male-medium'), 'en/en_US/hfc_male/medium/en_US-hfc_male-medium.onnx');
  assert.equal(piperPath('bad'), '');
  assert.deepEqual(piperSources('bad'), []);
  for (const v of PIPER_VOICES) {
    const sources = piperSources(v.id);
    assert.equal(sources.length, 2);
    for (const s of sources) {
      assert.match(s.model, /^https:\/\//);
      assert.ok(s.model.endsWith(`/${v.id}.onnx`));
      assert.equal(s.config, `${s.model}.json`);
    }
  }
});

test('cache keys stay on our origin and name the voice', () => {
  assert.equal(
    piperCacheKey('https://tonyhunggemini.github.io', 'en_US-ryan-medium', 'model'),
    'https://tonyhunggemini.github.io/__piper/en_US-ryan-medium.onnx'
  );
  assert.equal(
    piperCacheKey('http://127.0.0.1:4173', 'en_US-amy-medium', 'config'),
    'http://127.0.0.1:4173/__piper/en_US-amy-medium.onnx.json'
  );
  assert.equal(PIPER_CACHE, 'mam-piper-v1');
});

test('speechEngine prefers Gemini when available, then stored free voice, then machine voice', () => {
  const base = { voice: 'Kore', hasAI: true, online: true, geminiDown: false, localSupported: true, localStored: false };
  assert.equal(speechEngine(base), 'gemini');
  assert.equal(speechEngine({ ...base, hasAI: false }), 'machine');
  assert.equal(speechEngine({ ...base, hasAI: false, localStored: true }), 'local');
  assert.equal(speechEngine({ ...base, online: false, localStored: true }), 'local');
  assert.equal(speechEngine({ ...base, online: false }), 'machine');
  assert.equal(speechEngine({ ...base, geminiDown: true }), 'machine');
  assert.equal(speechEngine({ ...base, geminiDown: true, localStored: true }), 'local');

  const localVoiceKey = PIPER_PREFIX + 'en_US-joe-medium';
  assert.equal(speechEngine({ ...base, voice: localVoiceKey }), 'local');
  assert.equal(speechEngine({ ...base, voice: localVoiceKey, online: false, localStored: true }), 'local');
  assert.equal(speechEngine({ ...base, voice: localVoiceKey, online: false }), 'machine');
  assert.equal(speechEngine({ ...base, voice: localVoiceKey, localSupported: false }), 'machine');

  const azureVoiceKey = 'azure:en-US-Ava:DragonHDLatestNeural';
  assert.equal(speechEngine({ ...base, voice: azureVoiceKey, hasAzure: true }), 'azure');
  assert.equal(speechEngine({ ...base, voice: azureVoiceKey, hasAzure: false }), 'machine');
  assert.equal(speechEngine({ ...base, voice: azureVoiceKey, hasAzure: false, localStored: true }), 'local');
  assert.equal(speechEngine({ ...base, voice: azureVoiceKey, hasAzure: true, azureDown: true }), 'machine');
  assert.equal(speechEngine({ ...base, voice: azureVoiceKey, hasAzure: true, azureDown: true, localStored: true }), 'local');
  assert.equal(speechEngine({ ...base, voice: azureVoiceKey, hasAzure: true, online: false }), 'machine');
  assert.equal(speechEngine({ ...base, voice: azureVoiceKey, hasAzure: true, hasAI: false }), 'azure');

  const edgeVoiceKey = 'azure:en-US-AvaNeural';
  assert.equal(speechEngine({ ...base, voice: edgeVoiceKey, hasEdge: true, hasAzure: false }), 'azure');
  assert.equal(speechEngine({ ...base, voice: edgeVoiceKey, hasEdge: true, hasAzure: false, online: false, localStored: true }), 'azure');
  assert.equal(speechEngine({ ...base, voice: edgeVoiceKey, hasEdge: true, hasAzure: false, azureDown: true }), 'azure');
  assert.equal(speechEngine({ ...base, voice: edgeVoiceKey, hasEdge: false, hasAzure: false }), 'machine');
  assert.equal(speechEngine({ ...base, voice: edgeVoiceKey, hasEdge: false, hasAzure: false, localStored: true }), 'local');
});

test('fallbackAfterGemini only uses the free voice when it can actually run', () => {
  assert.equal(fallbackAfterGemini({ online: true, localSupported: true, localStored: false }), 'local');
  assert.equal(fallbackAfterGemini({ online: false, localSupported: true, localStored: true }), 'local');
  assert.equal(fallbackAfterGemini({ online: false, localSupported: true, localStored: false }), 'machine');
  assert.equal(fallbackAfterGemini({ online: true, localSupported: false, localStored: true }), 'machine');
});

test('wavFromSamples writes a valid 16-bit mono WAV', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 2, -2, NaN]);
  const wav = wavFromSamples(samples, 22050);
  assert.equal(wav.length, 44 + samples.length * 2);
  const view = new DataView(wav.buffer);
  const tag = (off) => String.fromCharCode(...wav.subarray(off, off + 4));
  assert.equal(tag(0), 'RIFF');
  assert.equal(tag(8), 'WAVE');
  assert.equal(tag(12), 'fmt ');
  assert.equal(tag(36), 'data');
  assert.equal(view.getUint32(4, true), 36 + samples.length * 2);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 22050);
  assert.equal(view.getUint32(40, true), samples.length * 2);
  assert.equal(view.getInt16(44, true), 0);
  assert.equal(view.getInt16(46, true), Math.round(0.5 * 32767));
  assert.equal(view.getInt16(48, true), Math.round(-0.5 * 32768));
  assert.equal(view.getInt16(50, true), 32767);
  assert.equal(view.getInt16(52, true), -32768);
  assert.equal(view.getInt16(54, true), 0);
  assert.equal(wavFromSamples(new Float32Array(0)).length, 44);
});

test('vendored Piper engine assets are present', () => {
  const dir = new URL('../tts/piper/', import.meta.url);
  for (const name of ['ort.wasm.min.js', 'ort-wasm-simd.wasm', 'phonemize.js', 'piper_phonemize.wasm', 'piper_phonemize.data']) {
    const path = fileURLToPath(new URL(name, dir));
    assert.ok(statSync(path).size > 1000, `${name} should not be empty`);
  }
  const wasmMagic = readFileSync(fileURLToPath(new URL('ort-wasm-simd.wasm', dir))).subarray(0, 4);
  assert.deepEqual([...wasmMagic], [0x00, 0x61, 0x73, 0x6d]);
});
