// Gom toàn bộ câu chữ có sẵn trong app (truyện, câu truyện, cụm từ, đoạn giao tiếp, câu nghe thử)
// để sinh clip giọng Edge TTS đóng gói sẵn.
import { STORIES } from '../js/content.js';
import { TALKS } from '../js/talks.data.js';
import { splitParagraphs, splitSentences } from '../js/text.js';
import { AZURE_TEST_TEXT, VOICE_TEST_TEXT } from '../js/azure.js';

export function edgeCorpusTexts() {
  const out = [];
  const seen = new Set();
  const push = (raw) => {
    const t = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!t) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(t);
  };
  for (const st of STORIES) {
    push(st.body);
    for (const para of splitParagraphs(st.body)) for (const s of splitSentences(para)) push(s);
    for (const c of st.chunks || []) push(c.en);
  }
  for (const talk of TALKS) for (const l of talk.lines || []) push(l.en);
  push(AZURE_TEST_TEXT);
  push(VOICE_TEST_TEXT);
  return out;
}
