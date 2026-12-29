import test from 'node:test';
import assert from 'node:assert/strict';

import {
  esc,
  wordsOf,
  countWords,
  splitParagraphs,
  sentenceAt,
  splitSentences,
  findSentence,
  containsPhrase,
  planTokens,
  pickBestLine,
  shuffle,
  makeRevisitItem,
  wordOverlap,
  shortHash,
} from '../js/text.js';

test('esc escapes HTML special chars', () => {
  assert.equal(esc('<b>"Tom" & \'Jerry\'</b>'), '&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;');
  assert.equal(esc(null), '');
});

test('splitParagraphs splits on newlines and trims', () => {
  assert.deepEqual(splitParagraphs('  One.  \n\n Two.\nThree. '), ['One.', 'Two.', 'Three.']);
  assert.deepEqual(splitParagraphs(''), []);
});

test('sentenceAt handles abbreviations and quotes', () => {
  const para = 'Mr. Smith met Dr. Lee at 5 p.m. They talked. It was late.';
  const idxTalk = para.indexOf('talked');
  assert.equal(sentenceAt(para, idxTalk), 'Mr. Smith met Dr. Lee at 5 p.m. They talked.');
  const idxIt = para.indexOf('It');
  assert.equal(sentenceAt(para, idxIt), 'It was late.');
});

test('splitSentences round-trips all text', () => {
  const para = 'First sentence. Second one! Third? "Fourth."';
  assert.deepEqual(splitSentences(para), ['First sentence.', 'Second one!', 'Third?', '"Fourth."']);
});

test('sentenceAt does not leave closing quotes from the previous sentence', () => {
  const para = 'He said, “Maybe today.” But the clouds just passed by. She left.';
  assert.equal(sentenceAt(para, para.indexOf('passed')), 'But the clouds just passed by.');
});

test('findSentence finds the sentence containing a phrase (case/space-insensitive)', () => {
  const body = 'The rain was heavy. She  packed her bags and left. Nobody stopped her.';
  assert.equal(findSentence(body, 'packed her bags'), 'She  packed her bags and left.');
  assert.equal(findSentence(body, 'nobody stopped'), 'Nobody stopped her.');
  assert.equal(findSentence(body, 'Not there'), '');
});

test('containsPhrase respects word boundaries', () => {
  assert.equal(containsPhrase('He took a shortcut home.', 'shortcut'), true);
  assert.equal(containsPhrase('He took a shortcut home.', 'cut'), false);
  assert.equal(containsPhrase('She said “no way” softly.', 'no way'), true);
});

test('planTokens preserves every character of the paragraph', () => {
  const para = 'Mai opened the old bag and found a tiny note inside. She smiled at it.';
  const chunks = [{ en: 'old bag' }, { en: 'tiny note' }, { en: 'at it' }];
  const tokens = planTokens(para, chunks);
  assert.equal(tokens.map((t) => t.v).join(''), para);
  const chunkTokens = tokens.filter((t) => t.t === 'chunk');
  assert.equal(chunkTokens.length, 3);
  assert.equal(chunkTokens[0].v, 'old bag');
  assert.equal(chunkTokens[0].c, 0);
  assert.equal(chunkTokens[2].v, 'at it');
  // word tokens carry char offset inside the original paragraph
  for (const tk of tokens.filter((t) => t.t === 'word')) {
    assert.equal(para.slice(tk.i, tk.i + tk.v.length), tk.v);
  }
});

test('planTokens ignores chunks not present and overlapping chunks', () => {
  const para = 'One two three four.';
  const tokens = planTokens(para, [{ en: 'missing words' }, { en: 'two three' }, { en: 'three four' }]);
  assert.equal(tokens.map((t) => t.v).join(''), para);
  const cs = tokens.filter((t) => t.t === 'chunk');
  assert.equal(cs.length, 1);
  assert.equal(cs[0].v, 'two three');
});

test('planTokens handles empty paragraph and empty chunks', () => {
  assert.deepEqual(planTokens('', []), []);
  const t = planTokens('Hello.', []);
  assert.equal(t.map((x) => x.v).join(''), 'Hello.');
});

test('pickBestLine prefers the sentence holding the first chunk', () => {
  const story = {
    body: 'Short. The first long sentence goes here and it is nice. Another sentence with the key phrase inside.',
    chunks: [{ en: 'key phrase' }],
  };
  assert.equal(pickBestLine(story), 'Another sentence with the key phrase inside.');
});

test('pickBestLine falls back to longest sentence of 5+ words', () => {
  const story = { body: 'Hi there. This is a much longer sentence with many words in it.', chunks: [] };
  assert.equal(pickBestLine(story), 'This is a much longer sentence with many words in it.');
});

test('shuffle returns a permutation without mutating input', () => {
  const arr = [1, 2, 3, 4, 5];
  const out = shuffle(arr, () => 0.42);
  assert.deepEqual(arr, [1, 2, 3, 4, 5]);
  assert.deepEqual([...out].sort(), [...arr].sort());
});

test('makeRevisitItem builds a cloze from the hint when another phrase exists', () => {
  const p = { id: 'p1', en: 'packed her bags', vi: 'soạn hành lý', hint: 'She packed her bags and left the village.' };
  const q = { id: 'p2', en: 'gave up', vi: 'bỏ cuộc', hint: 'He gave up early.' };
  const item = makeRevisitItem(p, [p, q], () => 0.1);
  assert.equal(item.type, 'cloze');
  assert.ok(item.stem.includes('_____'));
  assert.ok(!item.stem.toLowerCase().includes('packed her bags'));
  assert.equal(item.options.length, 2);
  assert.equal(item.options[item.answer], 'packed her bags');
  assert.ok(item.options.includes('gave up'));
});

test('makeRevisitItem falls back to reveal when hint has the phrase but no other phrase', () => {
  const p = { id: 'p1', en: 'packed her bags', vi: 'soạn hành lý', hint: 'She packed her bags and left.' };
  const item = makeRevisitItem(p, [p]);
  assert.equal(item.type, 'reveal');
  assert.equal(item.answer, -1);
  assert.ok(item.stem.includes('_____'));
});

test('makeRevisitItem builds a meaning question without hint', () => {
  const p = { id: 'p1', en: 'give it a go', vi: 'thử xem sao', hint: '' };
  const q = { id: 'p2', en: 'no way', vi: 'không đời nào', hint: '' };
  const item = makeRevisitItem(p, [p, q], () => 0);
  assert.equal(item.type, 'meaning');
  assert.equal(item.options[item.answer], 'thử xem sao');
  assert.equal(item.options.length, 2);
});

test('makeRevisitItem reveal fallback with no other phrases', () => {
  const p = { id: 'p1', en: 'give it a go', vi: 'thử xem sao', hint: '' };
  const item = makeRevisitItem(p, [p]);
  assert.deepEqual({ type: item.type, stem: item.stem, answer: item.answer }, { type: 'reveal', stem: 'give it a go', answer: -1 });
});

test('wordOverlap counts matching words irrespective of order', () => {
  assert.equal(wordOverlap('left she quickly', 'She quickly left the tiny house.'), 3 / 6);
  assert.equal(wordOverlap('', 'anything here'), 0);
  assert.equal(wordOverlap('the the the', 'the cat'), 0.5);
  assert.equal(wordOverlap('A b c', 'a B c'), 1);
});

test('shortHash is deterministic and non-empty', () => {
  assert.equal(shortHash('mam'), shortHash('mam'));
  assert.notEqual(shortHash('mam'), shortHash('mamm'));
  assert.ok(shortHash('').length > 0);
});

test('wordsOf and countWords handle contractions and numbers', () => {
  assert.equal(countWords("Don't stop — it's 2026!"), 3);
  assert.deepEqual(wordsOf('Hello world'), ['hello', 'world']);
});
