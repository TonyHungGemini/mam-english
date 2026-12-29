import test from 'node:test';
import assert from 'node:assert/strict';

import { LEVELS, TOPICS, TIPS, SCENES, STORIES, topicLabel, levelInfo } from '../js/content.js';
import { containsPhrase, countWords } from '../js/text.js';

test('content metadata is complete', () => {
  assert.deepEqual(LEVELS.map((l) => l.id), [1, 2, 3, 4]);
  for (const l of LEVELS) {
    assert.ok(l.label && l.tag && l.desc);
  }
  assert.equal(TOPICS.length, 6);
  for (const t of TOPICS) assert.ok(t.id && t.label && t.hint);
  assert.equal(new Set(TOPICS.map((t) => t.id)).size, 6);
  assert.ok(TIPS.length >= 8);
  for (const tip of TIPS) assert.ok(tip.trim().length > 10);
  assert.equal(SCENES.length, 4);
  for (const s of SCENES) assert.ok(s.id && s.label && s.hint && s.prompt);
  assert.equal(topicLabel('farm'), 'Vườn & thiên nhiên');
  assert.equal(topicLabel('nope'), 'nope');
  assert.equal(levelInfo(3).tag, 'B1');
  assert.equal(levelInfo(99).id, 2);
});

test('there are 16 offline stories, 4 per level, with unique ids and titles', () => {
  assert.equal(STORIES.length, 16);
  for (const lvl of [1, 2, 3, 4]) {
    assert.equal(STORIES.filter((s) => s.level === lvl).length, 4, `level ${lvl}`);
  }
  assert.equal(new Set(STORIES.map((s) => s.id)).size, 16);
  assert.equal(new Set(STORIES.map((s) => s.title)).size, 16);
  assert.equal(new Set(STORIES.map((s) => s.titleVi)).size, 16);
});

test('every story is structurally valid', () => {
  const topicIds = TOPICS.map((t) => t.id);
  for (const s of STORIES) {
    assert.equal(s.source, 'offline', s.id);
    assert.ok(topicIds.includes(s.topic), `${s.id} topic ${s.topic}`);
    assert.ok(s.title && s.titleVi, s.id);
    assert.ok(s.body.split(/\n+/).filter(Boolean).length >= 1, s.id);
    assert.ok(countWords(s.body) >= 35, `${s.id} too short: ${countWords(s.body)}`);
    assert.equal(s.wordCount, countWords(s.body), s.id);
    assert.ok(s.titleVi !== s.title, s.id);
  }
});

test('every story has 3 verbatim chunks with Vietnamese meaning, note and hint', () => {
  for (const s of STORIES) {
    assert.equal(s.chunks.length, 3, s.id);
    const seen = new Set();
    for (const c of s.chunks) {
      assert.ok(c.en && c.vi && c.note, `${s.id} chunk fields`);
      assert.ok(c.en.trim().split(/\s+/).length >= 2, `${s.id} chunk too short: ${c.en}`);
      assert.ok(containsPhrase(s.body, c.en), `${s.id} chunk not verbatim: ${c.en}`);
      assert.ok(c.hint && containsPhrase(c.hint, c.en), `${s.id} hint missing chunk: ${c.en}`);
      assert.ok(c.vi !== c.en, `${s.id} vi equals en`);
      const key = c.en.toLowerCase();
      assert.ok(!seen.has(key), `${s.id} duplicate chunk ${c.en}`);
      seen.add(key);
    }
  }
});

test('every story has 2 well-formed comprehension questions', () => {
  for (const s of STORIES) {
    assert.equal(s.questions.length, 2, s.id);
    for (const q of s.questions) {
      assert.ok(q.q && q.why, s.id);
      assert.equal(q.options.length, 3, `${s.id}: ${q.q}`);
      assert.equal(new Set(q.options).size, 3, `${s.id} duplicate options`);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 2, `${s.id} answer`);
    }
  }
});

test('story bodies are reasonable length for their level', () => {
  const bounds = { 1: [35, 80], 2: [50, 110], 3: [65, 140], 4: [80, 170] };
  for (const s of STORIES) {
    const [lo, hi] = bounds[s.level];
    assert.ok(s.wordCount >= lo && s.wordCount <= hi, `${s.id}: ${s.wordCount} words`);
  }
});
