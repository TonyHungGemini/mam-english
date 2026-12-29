import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AZURE_PREFIX,
  AZURE_DEFAULT_VOICE,
  AZURE_FREE_VOICE,
  AZURE_VOICES,
  AZURE_OUTPUT_FORMAT,
  isAzureVoice,
  azureVoiceId,
  azureVoice,
  azureVoiceLabel,
  azureVoiceLang,
  normalizeRegion,
  regionValid,
  escapeXml,
  buildSsml,
  mapAzureStatus,
  azureTts,
} from '../js/azure.js';

const mp3Bytes = new Uint8Array([9, 8, 7, 6]);

function audioResponse(status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    arrayBuffer: async () => mp3Bytes.buffer.slice(0),
  };
}

test('azure voice catalogue has unique Neural and HD voices with metadata', () => {
  assert.ok(AZURE_VOICES.length >= 8);
  assert.equal(new Set(AZURE_VOICES.map((v) => v.id)).size, AZURE_VOICES.length);
  for (const v of AZURE_VOICES) {
    assert.match(v.id, /^en-(US|GB)-[A-Za-z0-9]+(:DragonHD(?:Flash)?LatestNeural|Neural)$/);
    assert.ok(['nam', 'nu'].includes(v.gender));
    assert.ok(v.name && v.vi && v.tier);
    assert.ok(['Neural', 'HD', 'Flash'].includes(v.tier));
  }
  assert.ok(AZURE_VOICES.some((v) => v.id === AZURE_DEFAULT_VOICE));
  assert.ok(AZURE_VOICES.some((v) => v.id === AZURE_FREE_VOICE && v.tier === 'Neural'));
  assert.ok(AZURE_VOICES.some((v) => v.tier === 'Neural'), 'a standard Neural voice works on the free F0 tier');
  assert.ok(AZURE_VOICES.some((v) => v.tier === 'HD'));
  assert.equal(AZURE_OUTPUT_FORMAT, 'audio-24khz-96kbitrate-mono-mp3');
});

test('azure voice prefix helpers read and label voices', () => {
  const id = 'en-US-Ava:DragonHDLatestNeural';
  const key = AZURE_PREFIX + id;
  assert.equal(isAzureVoice(key), true);
  assert.equal(isAzureVoice('Kore'), false);
  assert.equal(isAzureVoice('piper:en_US-ryan-medium'), false);
  assert.equal(azureVoiceId(key), id);
  assert.equal(azureVoiceId('Kore'), '');
  assert.equal(azureVoice(key).id, id);
  assert.equal(azureVoice('khong-co'), null);
  assert.match(azureVoiceLabel(key), /^Ava — /);
  assert.equal(azureVoiceLabel('khong-co'), 'khong-co');
  assert.equal(azureVoiceLang(id), 'en-US');
  assert.equal(azureVoiceLang('en-GB-Sonia:DragonHDLatestNeural'), 'en-GB');
  assert.equal(azureVoiceLang('bad'), 'en-US');
});

test('SSML wraps text in the voice with XML escaping', () => {
  assert.equal(escapeXml(`a & b <c> "d" 'e'`), 'a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;');
  const ssml = buildSsml('en-GB-Sonia:DragonHDLatestNeural', 'Tom & Jerry <3');
  assert.match(ssml, /^<speak version="1\.0" xmlns="http:\/\/www\.w3\.org\/2001\/10\/synthesis" xml:lang="en-GB">/);
  assert.ok(ssml.includes('<voice name="en-GB-Sonia:DragonHDLatestNeural">Tom &amp; Jerry &lt;3</voice>'));
  assert.ok(ssml.endsWith('</speak>'));
});

test('region helpers normalise and validate', () => {
  assert.equal(normalizeRegion('  EastUS '), 'eastus');
  assert.equal(regionValid('southeastasia'), true);
  assert.equal(regionValid('east-us'), false);
  assert.equal(regionValid(''), false);
  assert.equal(regionValid('https://evil'), false);
});

test('azureTts posts SSML with key and region and returns an mp3 blob', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return audioResponse(200);
  };
  const blob = await azureTts({
    key: ' azkey ',
    region: 'SoutheastAsia',
    voice: 'en-US-Ava:DragonHDLatestNeural',
    text: 'Hello there.',
    fetchImpl,
  });
  assert.equal(blob.type, 'audio/mpeg');
  assert.equal(blob.size, 4);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1');
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.headers['Ocp-Apim-Subscription-Key'], 'azkey');
  assert.equal(calls[0].opts.headers['Content-Type'], 'application/ssml+xml');
  assert.equal(calls[0].opts.headers['X-Microsoft-OutputFormat'], AZURE_OUTPUT_FORMAT);
  assert.ok(calls[0].opts.body.includes('<voice name="en-US-Ava:DragonHDLatestNeural">Hello there.</voice>'));
});

test('azureTts maps http errors to friendly codes', async () => {
  const cases = [
    [401, 'invalid', /Khoá Azure/],
    [403, 'invalid', /Khoá Azure/],
    [429, 'quota', /bận|hết lượt/],
    [400, 'voice', /chưa dùng được/],
    [503, 'server', /bận/],
    [418, 'unknown', /chưa đọc được/],
  ];
  for (const [status, code, re] of cases) {
    await assert.rejects(
      () =>
        azureTts({
          key: 'k',
          region: 'eastus',
          text: 'Hi',
          fetchImpl: async () => audioResponse(status),
        }),
      (e) => e.code === code && re.test(e.userMessage)
    );
  }
  assert.equal(mapAzureStatus(401).code, 'invalid');
});

test('azureTts validates inputs and stops on network failure', async () => {
  const fetchImpl = async () => audioResponse(200);
  await assert.rejects(() => azureTts({ key: '', region: 'eastus', text: 'Hi', fetchImpl }), (e) => e.code === 'nokey');
  await assert.rejects(() => azureTts({ key: 'k', region: '', text: 'Hi', fetchImpl }), (e) => e.code === 'nokey');
  await assert.rejects(() => azureTts({ key: 'k', region: 'east us!', text: 'Hi', fetchImpl }), (e) => e.code === 'region');
  await assert.rejects(() => azureTts({ key: 'k', region: 'eastus', text: '   ', fetchImpl }), (e) => e.code === 'empty');
  await assert.rejects(
    () =>
      azureTts({
        key: 'k',
        region: 'eastus',
        text: 'Hi',
        fetchImpl: async () => {
          throw new Error('offline');
        },
      }),
    (e) => e.code === 'network'
  );
});
