import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EDGE_CLIPS } from '../js/edgeclips.data.js';
import { edgeCorpusTexts } from '../tools/edge-corpus.mjs';
import { ttsCacheKey } from '../js/tts.js';
import {
  AZURE_PREFIX,
  EDGE_VOICE_IDS,
  AZURE_TEST_TEXT,
  VOICE_TEST_TEXT,
  edgeCacheKey,
  isEdgeBundledVoice,
  edgeBundleSize,
  edgeClipBundled,
  edgeBundledClipPath,
  edgeBundledTts,
} from '../js/azure.js';
import { AIError } from '../js/ai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MP3 = new Uint8Array(2048).fill(9);

function clipRes({ status = 200, bytes = MP3, contentType = 'audio/mpeg' } = {}) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? contentType : null) },
    arrayBuffer: async () => buf,
  };
}

async function expectCode(promise, code) {
  try {
    await promise;
  } catch (e) {
    assert.ok(e instanceof AIError, 'phải là AIError');
    assert.equal(e.code, code);
    return e;
  }
  assert.fail('phải ném lỗi code ' + code);
}

test('manifest Edge TTS đủ toàn bộ nội dung offline cho mọi giọng đóng gói', () => {
  const texts = edgeCorpusTexts();
  assert.ok(texts.length > 300, `corpus quá nhỏ: ${texts.length}`);
  assert.ok(EDGE_VOICE_IDS.length >= 4);
  assert.equal(edgeBundleSize(), texts.length * EDGE_VOICE_IDS.length);
  assert.deepEqual(Object.keys(EDGE_CLIPS).sort(), [...EDGE_VOICE_IDS].sort());
  for (const voice of EDGE_VOICE_IDS) {
    assert.ok(Array.isArray(EDGE_CLIPS[voice]), `thiếu giọng ${voice}`);
    assert.equal(EDGE_CLIPS[voice].length, texts.length);
    for (const text of texts) {
      const key = edgeCacheKey(text, voice);
      assert.equal(key, ttsCacheKey(text, AZURE_PREFIX + voice));
      assert.equal(edgeClipBundled(key), true, `thiếu clip ${key} cho "${text.slice(0, 40)}"`);
      assert.equal(edgeBundledClipPath(key), `audio/edge/${voice}/${key.split('|')[1]}.mp3`);
    }
  }
  assert.ok(edgeClipBundled(edgeCacheKey(AZURE_TEST_TEXT, EDGE_VOICE_IDS[0])));
  assert.ok(edgeClipBundled(edgeCacheKey(VOICE_TEST_TEXT, EDGE_VOICE_IDS[0])));
});

test('mọi clip trong manifest đều có tệp mp3 thật trong audio/edge', () => {
  for (const [voice, hashes] of Object.entries(EDGE_CLIPS)) {
    for (const h of hashes) {
      const rel = `audio/edge/${voice}/${h}.mp3`;
      const st = fs.statSync(path.join(ROOT, rel));
      assert.ok(st.size >= 500, `${rel} quá nhỏ (${st.size} byte)`);
      const head = fs.readFileSync(path.join(ROOT, rel)).subarray(0, 3);
      assert.ok(head[0] === 0xff || head.toString() === 'ID3', `${rel} không phải mp3`);
    }
  }
});

test('isEdgeBundledVoice nhận đúng giọng Edge và từ chối giọng không đóng gói', () => {
  for (const id of EDGE_VOICE_IDS) {
    assert.equal(isEdgeBundledVoice(id), true);
    assert.equal(isEdgeBundledVoice(AZURE_PREFIX + id), true);
  }
  assert.equal(isEdgeBundledVoice(''), false);
  assert.equal(isEdgeBundledVoice(null), false);
  assert.equal(isEdgeBundledVoice('azure:en-US-Ava:DragonHDLatestNeural'), false);
  assert.equal(isEdgeBundledVoice('Kore'), false);
  assert.equal(isEdgeBundledVoice('piper:en_US-ryan-medium'), false);
});

test('khoá không có trong manifest thì báo không có clip đóng gói', () => {
  assert.equal(edgeClipBundled(''), false);
  assert.equal(edgeClipBundled(null), false);
  assert.equal(edgeClipBundled('Kore|abc123'), false);
  assert.equal(edgeClipBundled('azure:en-US-AvaNeural|zzzz'), false);
  assert.equal(edgeClipBundled(`azure:${EDGE_VOICE_IDS[0]}|zzzz`), false);
  assert.equal(edgeClipBundled(`azure:en-US-Ava:DragonHDLatestNeural|${EDGE_CLIPS[EDGE_VOICE_IDS[0]][0]}`), false);
  assert.equal(edgeBundledClipPath('azure:en-US-AvaNeural|zzzz'), '');
});

test('edgeBundledTts tải đúng tệp clip và trả blob audio/mpeg', async () => {
  const key = edgeCacheKey(VOICE_TEST_TEXT, EDGE_VOICE_IDS[0]);
  const calls = [];
  const blob = await edgeBundledTts({
    key,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return clipRes();
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, edgeBundledClipPath(key));
  assert.equal(blob.type, 'audio/mpeg');
  assert.equal(blob.size, MP3.byteLength);
  assert.equal(blob.edgeVoice, EDGE_VOICE_IDS[0]);
  assert.equal(blob.edgeBundled, true);
});

test('edgeBundledTts phân biệt lỗi mạng, tệp rỗng, đã dừng và không có clip', async () => {
  const key = edgeCacheKey(VOICE_TEST_TEXT, EDGE_VOICE_IDS[0]);
  await expectCode(edgeBundledTts({ key, fetchImpl: async () => { throw new TypeError('offline'); } }), 'bundle');
  await expectCode(edgeBundledTts({ key, fetchImpl: async () => clipRes({ status: 404 }) }), 'bundle');
  await expectCode(edgeBundledTts({ key, fetchImpl: async () => clipRes({ bytes: new Uint8Array(8) }) }), 'empty');
  const ac = new AbortController();
  ac.abort();
  await expectCode(edgeBundledTts({ key, signal: ac.signal, fetchImpl: async () => clipRes() }), 'aborted');
  await expectCode(edgeBundledTts({ key: 'azure:en-US-AvaNeural|zzzz', fetchImpl: async () => clipRes() }), 'nokey');
});
