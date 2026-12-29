import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TALKS,
  TALK_TOPICS,
  TALK_COUNT,
  getTalk,
  talkTopicLabel,
} from '../js/talks.data.js';

test('talks catalogue has 12 talks across 10 common topics', () => {
  assert.equal(TALK_COUNT, 12);
  assert.equal(TALKS.length, 12);
  assert.equal(TALK_TOPICS.length, 10);
  const used = new Set(TALKS.map((t) => t.topic));
  for (const topic of TALK_TOPICS) {
    assert.ok(topic.id && topic.label, 'topic needs id and label');
    assert.ok(used.has(topic.id), `topic ${topic.id} has at least one talk`);
  }
  for (const t of TALKS) {
    assert.ok(TALK_TOPICS.some((x) => x.id === t.topic), `talk ${t.id} uses a known topic`);
  }
});

test('talk ids and titles are unique', () => {
  assert.equal(new Set(TALKS.map((t) => t.id)).size, TALKS.length);
  assert.equal(new Set(TALKS.map((t) => t.title)).size, TALKS.length);
  for (const t of TALKS) {
    assert.match(t.id, /^[a-z0-9-]+$/);
  }
});

test('every talk has a cast, Vietnamese intro and complete bilingual lines', () => {
  const seenLines = new Map();
  for (const t of TALKS) {
    assert.ok([1, 2, 3].includes(t.level), `${t.id} level`);
    assert.ok(t.titleVi && t.intro, `${t.id} needs Vietnamese framing`);
    assert.ok(Array.isArray(t.cast) && t.cast.length >= 2, `${t.id} needs at least two speakers`);
    assert.equal(t.cast[0], 'Mình', `${t.id} starts with Mình so the learner knows their part`);
    assert.ok(t.lines.length >= 10 && t.lines.length <= 16, `${t.id} has a comfortable number of lines`);
    for (const l of t.lines) {
      assert.ok(t.cast[l.who], `${t.id}: who index ${l.who} resolves to a cast member`);
      assert.ok(typeof l.en === 'string' && l.en.trim().length > 0, `${t.id}: empty English line`);
      assert.ok(typeof l.vi === 'string' && l.vi.trim().length > 0, `${t.id}: empty Vietnamese line`);
      assert.ok(/[.!?]$/.test(l.en.trim()), `${t.id}: line should end like a sentence: ${l.en}`);
      const key = l.en.trim().toLowerCase();
      assert.ok(!seenLines.has(key), `duplicate line "${l.en}" in ${t.id} and ${seenLines.get(key)}`);
      seenLines.set(key, t.id);
    }
    const words = t.lines.reduce((n, l) => n + l.en.trim().split(/\s+/).length, 0);
    assert.ok(words <= 140, `${t.id} stays light for one sitting (${words} words)`);
  }
});

test('both speakers talk and most lines belong to the learner or partner', () => {
  for (const t of TALKS) {
    const who = new Set(t.lines.map((l) => l.who));
    assert.ok(who.has(0), `${t.id}: learner should have lines to shadow`);
    assert.ok(who.size >= 2, `${t.id}: dialogue needs a partner`);
  }
});

test('lookups handle known and unknown ids', () => {
  assert.equal(getTalk(TALKS[0].id), TALKS[0]);
  assert.equal(getTalk('khong-co'), null);
  assert.equal(getTalk(''), null);
  assert.equal(talkTopicLabel('food'), 'Gọi món & đồ ăn');
  assert.equal(talkTopicLabel('zzz'), 'zzz');
});
