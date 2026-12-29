export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const WORD_RE = /[A-Za-z][A-Za-z'\u2019-]*/g;

export function wordsOf(s) {
  return String(s ?? '').toLowerCase().match(WORD_RE) || [];
}

export function countWords(s) {
  return wordsOf(s).length;
}

export function splitParagraphs(body) {
  return String(body ?? '')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

const ABBREV = new Set(['mr', 'mrs', 'ms', 'dr', 'st', 'vs', 'etc', 'e.g', 'i.e', 'a.m', 'p.m']);

function isSentenceEnd(para, i) {
  const ch = para[i];
  if (ch !== '.' && ch !== '!' && ch !== '?') return false;
  const next = para[i + 1];
  if (next && !/[\s"'\u201d\u2019)]/.test(next)) return false;
  if (ch === '.') {
    const before = para.slice(0, i).match(/([A-Za-z.]+)$/);
    if (before && ABBREV.has(before[1].toLowerCase())) return false;
  }
  return true;
}

export function sentenceAt(para, idx) {
  let start = 0;
  for (let i = Math.min(idx, para.length - 1); i >= 0; i--) {
    if (isSentenceEnd(para, i)) {
      start = i + 1;
      break;
    }
  }
  let end = para.length;
  for (let i = Math.max(idx, 0); i < para.length; i++) {
    if (isSentenceEnd(para, i)) {
      end = i + 1;
      break;
    }
  }
  while (start < end && /["'\u201d\u2019)]/.test(para[start])) start++;
  while (end < para.length && /["'\u201d\u2019)]/.test(para[end])) end++;
  return para.slice(start, end).trim();
}

export function splitSentences(para) {
  const out = [];
  let start = 0;
  for (let i = 0; i < para.length; i++) {
    if (isSentenceEnd(para, i)) {
      let end = i + 1;
      while (end < para.length && /["'\u201d\u2019)]/.test(para[end])) end++;
      const s = para.slice(start, end).trim();
      if (s) out.push(s);
      start = end;
      i = end - 1;
    }
  }
  const rest = para.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

export function findSentence(body, phrase) {
  const needle = String(phrase ?? '').trim();
  if (!needle) return '';
  const re = new RegExp(escapeRegExp(needle).replace(/\s+/g, '\\s+'), 'i');
  for (const para of splitParagraphs(body)) {
    const m = re.exec(para);
    if (m) return sentenceAt(para, m.index);
  }
  return '';
}

export function containsPhrase(text, phrase) {
  const needle = String(phrase ?? '').trim();
  if (!needle) return false;
  const re = new RegExp('(?<![A-Za-z])' + escapeRegExp(needle).replace(/\s+/g, '\\s+') + '(?![A-Za-z])', 'i');
  return re.test(String(text ?? ''));
}

/**
 * Chia một đoạn thành các token giữ nguyên toàn bộ ký tự gốc:
 *  - chunk: cụm từ được đánh dấu (tappable)
 *  - word: từng từ (tappable khi có AI)
 *  - txt: khoảng trắng, dấu câu...
 */
export function planTokens(para, chunks = []) {
  const text = String(para ?? '');
  const words = [];
  WORD_RE.lastIndex = 0;
  let m;
  while ((m = WORD_RE.exec(text))) {
    words.push({ start: m.index, end: m.index + m[0].length, w: m[0] });
  }

  const spans = [];
  (chunks || []).forEach((c, ci) => {
    const en = String(c?.en ?? '').trim();
    if (!en) return;
    const re = new RegExp('(?<![A-Za-z])' + escapeRegExp(en).replace(/\s+/g, '\\s+') + '(?![A-Za-z])', 'i');
    const mm = re.exec(text);
    if (!mm) return;
    const s = mm.index;
    const e = mm.index + mm[0].length;
    if (spans.some((sp) => s < sp.end && e > sp.start)) return;
    spans.push({ start: s, end: e, ci });
  });
  spans.sort((a, b) => a.start - b.start);

  const tokens = [];
  let i = 0;
  let si = 0;
  let wi = 0;
  while (i < text.length) {
    const sp = spans[si];
    if (sp && i === sp.start) {
      tokens.push({ t: 'chunk', v: text.slice(sp.start, sp.end), c: sp.ci, i: sp.start });
      i = sp.end;
      si++;
      continue;
    }
    while (wi < words.length && words[wi].start < i) wi++;
    const w = words[wi];
    const nextSpecial = Math.min(sp ? sp.start : Infinity, w ? w.start : Infinity);
    if (w && w.start === i) {
      tokens.push({ t: 'word', v: w.w, w: w.w.toLowerCase(), i: w.start });
      i = w.end;
      wi++;
      continue;
    }
    const end = nextSpecial === Infinity ? text.length : nextSpecial;
    tokens.push({ t: 'txt', v: text.slice(i, end) });
    i = end;
  }
  return tokens;
}

export function pickBestLine(story) {
  const chunks = story?.chunks || [];
  if (chunks[0]?.en) {
    const hit = findSentence(story.body, chunks[0].en);
    if (hit) return hit;
  }
  const sentences = splitParagraphs(story?.body || '').flatMap(splitSentences);
  let best = '';
  let bestN = 0;
  for (const s of sentences) {
    const n = countWords(s);
    if (n >= 5 && n > bestN) {
      best = s;
      bestN = n;
    }
  }
  return best || sentences[0] || '';
}

export function shuffle(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Tạo một câu "tái ngộ" cho cụm từ đã gặp: ưu tiên điền khuyết vào câu gốc,
 * nếu không được thì hỏi nghĩa, cuối cùng là tự kiểm tra (reveal).
 */
export function makeRevisitItem(phrase, allPhrases = [], rand = Math.random) {
  const en = String(phrase.en || '').trim();
  const vi = String(phrase.vi || '').trim();
  const hint = String(phrase.hint || '').trim();
  const blank = '_____';

  const sameOrSimilar = (p) =>
    p.id !== phrase.id &&
    p.en &&
    p.en.trim().toLowerCase() !== en.toLowerCase();

  if (hint) {
    const re = new RegExp(escapeRegExp(en).replace(/\s+/g, '\\s+'), 'i');
    const m = re.exec(hint);
    if (m) {
      const stem = hint.slice(0, m.index) + blank + hint.slice(m.index + m[0].length);
      const others = allPhrases.filter((p) => sameOrSimilar(p) && !containsPhrase(hint, p.en));
      if (others.length) {
        const pick = others[Math.floor(rand() * others.length)];
        const options = shuffle([en, pick.en.trim()], rand);
        return {
          phraseId: phrase.id,
          type: 'cloze',
          stem,
          options,
          answer: options.indexOf(en),
          en,
          vi,
        };
      }
      return { phraseId: phrase.id, type: 'reveal', stem, options: [], answer: -1, en, vi };
    }
  }

  const others = allPhrases.filter((p) => p.id !== phrase.id && p.vi && p.vi.trim() !== vi);
  if (others.length) {
    const pick = others[Math.floor(rand() * others.length)];
    const options = shuffle([vi, pick.vi.trim()], rand);
    return {
      phraseId: phrase.id,
      type: 'meaning',
      stem: en,
      options,
      answer: options.indexOf(vi),
      en,
      vi,
    };
  }
  return { phraseId: phrase.id, type: 'reveal', stem: en, options: [], answer: -1, en, vi };
}

/** Tỉ lệ các từ trong câu mẫu được nói lại đúng (0..1), không kể thứ tự. */
export function wordOverlap(said, target) {
  const a = wordsOf(target);
  const b = wordsOf(said);
  if (!a.length) return 0;
  const pool = new Map();
  for (const w of b) pool.set(w, (pool.get(w) || 0) + 1);
  let hit = 0;
  for (const w of a) {
    const n = pool.get(w) || 0;
    if (n > 0) {
      hit++;
      pool.set(w, n - 1);
    }
  }
  return hit / a.length;
}

export function shortHash(s) {
  let h = 5381;
  const str = String(s ?? '');
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
