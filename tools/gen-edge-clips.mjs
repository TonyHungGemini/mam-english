// Sinh toàn bộ clip giọng Microsoft neural (Edge TTS) cho nội dung có sẵn của Mầm và ghi manifest js/edgeclips.data.js.
// Cách chạy: node tools/gen-edge-clips.mjs [--force]   (cần Python có gói edge-tts, đặt EDGE_PYTHON nếu muốn)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EDGE_VOICE_IDS, edgeCacheKey } from '../js/azure.js';
import { edgeCorpusTexts } from './edge-corpus.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUDIO_REL = 'audio/edge';
const MANIFEST = path.join(ROOT, 'js', 'edgeclips.data.js');

function buildJobs() {
  const texts = edgeCorpusTexts();
  const byVoice = {};
  const jobs = [];
  const seenKeys = new Set();
  for (const voice of EDGE_VOICE_IDS) {
    const hashes = [];
    byVoice[voice] = hashes;
    for (const text of texts) {
      const key = edgeCacheKey(text, voice);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const hash = key.split('|')[1];
      hashes.push(hash);
      const rel = `${AUDIO_REL}/${voice}/${hash}.mp3`;
      jobs.push({ key, voice, text, rel, file: path.join(ROOT, rel) });
    }
    hashes.sort();
  }
  return { texts, byVoice, jobs };
}

function writeManifest(byVoice, texts) {
  const lines = [
    '// Tệp sinh tự động bởi tools/gen-edge-clips.mjs — đừng sửa tay.',
    `// ${texts.length} câu nội dung có sẵn × ${Object.keys(byVoice).length} giọng Edge TTS; mã = shortHash(câu đã chuẩn hoá).`,
    '// Khoá cache trong app: azure:<giọng>|<mã> — clip nằm ở audio/edge/<giọng>/<mã>.mp3.',
    'export const EDGE_CLIPS = {',
  ];
  for (const [voice, hashes] of Object.entries(byVoice)) {
    lines.push(`  '${voice}': [`);
    for (let i = 0; i < hashes.length; i += 10) {
      lines.push(`    ${hashes.slice(i, i + 10).map((h) => `'${h}'`).join(', ')},`);
    }
    lines.push('  ],');
  }
  lines.push('};', '');
  fs.writeFileSync(MANIFEST, lines.join('\n'));
}

function pickPython() {
  const candidates = [process.env.EDGE_PYTHON, '/tmp/edgevenv/bin/python', 'python3'].filter(Boolean);
  for (const py of candidates) {
    const r = spawnSync(py, ['-c', 'import edge_tts'], { stdio: 'ignore' });
    if (r.status === 0) return py;
  }
  return null;
}

const force = process.argv.includes('--force');
const { texts, byVoice, jobs } = buildJobs();
writeManifest(byVoice, texts);
console.log(`Manifest: ${texts.length} câu × ${Object.keys(byVoice).length} giọng = ${jobs.length} clip.`);

const py = pickPython();
if (!py) {
  console.error('Không tìm thấy Python có gói edge-tts. Cài bằng: python3 -m pip install edge-tts (hoặc đặt EDGE_PYTHON).');
  process.exit(1);
}

const jobsPath = path.join(os.tmpdir(), 'mam-edge-jobs.json');
fs.writeFileSync(jobsPath, JSON.stringify(jobs));
const args = [path.join(ROOT, 'tools', 'edge_gen.py'), jobsPath];
if (force) args.push('--force');
const r = spawnSync(py, args, { stdio: 'inherit' });

let files = 0;
let bytes = 0;
const missing = [];
for (const job of jobs) {
  try {
    const st = fs.statSync(job.file);
    if (st.size >= 500) {
      files++;
      bytes += st.size;
    } else missing.push(job.rel);
  } catch {
    missing.push(job.rel);
  }
}
console.log(`Đã có ${files}/${jobs.length} clip (${(bytes / 1048576).toFixed(2)} MB).${missing.length ? ` Thiếu ${missing.length}: ${missing.slice(0, 3).join(', ')}…` : ''}`);
process.exit(r.status === 0 && !missing.length ? 0 : 1);
