import test from 'node:test';
import assert from 'node:assert/strict';

import {
  INTERVALS,
  defaultState,
  addDays,
  daysBetween,
  dateLabelVi,
  exportBackup,
  importBackup,
  computeStreaks,
  markDayDone,
  addMinutes,
  computeStats,
  computeWeekSummary,
  startOfWeek,
  findPhrase,
  addPhrase,
  removePhrase,
  duePhrases,
  reviewPhrase,
  revisitGapDays,
  buildRevisitItems,
  addLine,
  removeLine,
  recordStorySeen,
  pickOfflineStory,
  pushChat,
  chatHistoryForAI,
  markTalkDone,
  talkDoneCount,
  archiveStory,
  findArchivedStory,
  removeArchivedStory,
} from '../js/store.js';
import { STORIES, TOPICS } from '../js/content.js';
import { TALKS } from '../js/talks.data.js';

test('date helpers', () => {
  assert.equal(addDays('2026-12-29', 1), '2026-12-30');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(daysBetween('2026-12-29', '2027-01-02'), 4);
  assert.equal(daysBetween('2027-01-02', '2026-12-29'), -4);
  assert.match(dateLabelVi('2026-12-29'), /^.+?, 29\/12$/);
  assert.match(dateLabelVi('2026-12-29'), /^(Thứ Hai|Thứ Ba|Thứ Tư|Thứ Năm|Thứ Sáu|Thứ Bảy|Chủ nhật), 29\/12$/);
});

test('defaultState has the expected shape', () => {
  const st = defaultState();
  assert.equal(st.profile.onboarded, false);
  assert.equal(st.profile.level, 2);
  assert.ok(Array.isArray(st.profile.topics) && st.profile.topics.length > 0);
  assert.equal(st.settings.aiKey, '');
  assert.equal(st.settings.ttsVoice, 'Kore');
  assert.equal(st.settings.reminderTime, '20:00');
  assert.deepEqual(st.progress.doneDates, []);
  assert.deepEqual(st.progress.talkDone, {});
  assert.deepEqual(st.phrases, []);
  assert.equal(st.session, null);
});

test('markTalkDone records first completion and refreshes the date on repeats', () => {
  const st = defaultState();
  const id = TALKS[0].id;
  assert.equal(talkDoneCount(st), 0);
  assert.equal(markTalkDone(st, id, '2026-12-29'), true);
  assert.equal(st.progress.talkDone[id], '2026-12-29');
  assert.equal(talkDoneCount(st), 1);
  assert.equal(markTalkDone(st, id, '2026-12-30'), false);
  assert.equal(st.progress.talkDone[id], '2026-12-30');
  assert.equal(talkDoneCount(st), 1);
  assert.equal(markTalkDone(st, '   '), false);
  assert.equal(markTalkDone(st, 'khong-ton-tai', '2026-12-30'), true);
  assert.equal(talkDoneCount(st), 1, 'unknown ids are not counted');
});

test('talkDone survives backup round-trip and malformed values are normalised', () => {
  const st = defaultState();
  markTalkDone(st, TALKS[1].id, '2026-12-29');
  const back = importBackup(exportBackup(st));
  assert.equal(back.progress.talkDone[TALKS[1].id], '2026-12-29');
  assert.equal(talkDoneCount(back), 1);
  const broken = importBackup(JSON.stringify({ profile: {}, phrases: [], progress: { talkDone: ['x'] } }));
  assert.deepEqual(broken.progress.talkDone, {});
  const noProgress = importBackup(JSON.stringify({ profile: {}, phrases: [], progress: {} }));
  assert.deepEqual(noProgress.progress.talkDone, {});
});

test('computeStreaks handles today, yesterday and gaps', () => {
  assert.deepEqual(computeStreaks(['2026-12-27', '2026-12-28', '2026-12-29'], '2026-12-29'), { current: 3, best: 3 });
  assert.deepEqual(computeStreaks(['2026-12-27', '2026-12-28'], '2026-12-29'), { current: 2, best: 2 });
  assert.deepEqual(computeStreaks(['2026-12-25', '2026-12-26', '2026-12-28'], '2026-12-29'), { current: 1, best: 2 });
  assert.deepEqual(computeStreaks([], '2026-12-29'), { current: 0, best: 0 });
  assert.deepEqual(computeStreaks(['2026-12-20'], '2026-12-29'), { current: 0, best: 1 });
});

test('markDayDone is idempotent, sorted and capped', () => {
  const st = defaultState();
  assert.equal(markDayDone(st, '2026-12-29'), true);
  assert.equal(markDayDone(st, '2026-12-29'), false);
  markDayDone(st, '2026-12-27');
  assert.deepEqual(st.progress.doneDates, ['2026-12-27', '2026-12-29']);
  for (let i = 0; i < 500; i++) markDayDone(st, addDays('2020-01-01', i));
  assert.equal(st.progress.doneDates.length, 400);
  assert.equal(st.progress.doneDates[399], '2026-12-29');
});

test('addMinutes accumulates minutes and sessions', () => {
  const st = defaultState();
  assert.equal(addMinutes(st, 4.6), 5);
  addMinutes(st, 3);
  assert.equal(st.progress.totalMinutes, 8);
  assert.equal(st.progress.sessions, 2);
});

test('computeStats summarises progress', () => {
  const st = defaultState();
  markDayDone(st, '2026-12-29');
  addMinutes(st, 6);
  addPhrase(st, { en: 'a tiny note', vi: 'một mẩu giấy nhỏ', note: '', hint: '' }, '2026-12-28');
  const s = computeStats(st, '2026-12-29');
  assert.equal(s.streak, 1);
  assert.equal(s.days, 1);
  assert.equal(s.minutes, 6);
  assert.equal(s.phraseCount, 1);
  assert.equal(s.dueCount, 1);
  assert.equal(s.doneToday, true);
});

test('startOfWeek returns the Monday of the week', () => {
  assert.equal(startOfWeek('2026-12-28'), '2026-12-28');
  assert.equal(startOfWeek('2026-12-29'), '2026-12-28');
  assert.equal(startOfWeek('2027-01-03'), '2026-12-28');
  assert.equal(startOfWeek('2027-01-01'), '2026-12-28');
  assert.equal(startOfWeek('2026-12-27'), '2026-12-21');
});

test('computeWeekSummary counts this week up to today', () => {
  const st = defaultState();
  st.progress.doneDates = ['2026-12-27', '2026-12-29', '2026-12-31'];
  addPhrase(st, { en: 'new this week', vi: 'mới' }, '2026-12-29');
  const old = addPhrase(st, { en: 'from last week', vi: 'cũ' }, '2026-12-20').phrase;
  reviewPhrase(st, old.id, true, '2026-12-30');
  markTalkDone(st, TALKS[0].id, '2026-12-29');
  markTalkDone(st, TALKS[1].id, '2026-12-20');
  markTalkDone(st, TALKS[2].id, '2026-12-31');
  archiveStory(st, STORIES[0], '2026-12-30', 5);
  archiveStory(st, STORIES[1], '2026-12-20', 5);

  const ws = computeWeekSummary(st, '2026-12-31');
  assert.equal(ws.start, '2026-12-28');
  assert.equal(ws.end, '2027-01-03');
  assert.equal(ws.days.length, 7);
  assert.deepEqual(ws.days.map((d) => d.label), ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']);
  assert.equal(ws.days[1].date, '2026-12-29');
  assert.equal(ws.days[1].done, true);
  assert.equal(ws.days[3].today, true);
  assert.equal(ws.days[4].future, true);
  assert.equal(ws.daysDone, 2, 'only 29 and 31 are inside this week up to today');
  assert.equal(ws.daysElapsed, 4);
  assert.equal(ws.newPhrases, 1);
  assert.equal(ws.reviewed, 1);
  assert.equal(ws.talks, 2);
  assert.equal(ws.stories, 1);
  assert.equal(ws.streak, 1);

  const empty = computeWeekSummary(defaultState(), '2026-12-31');
  assert.equal(empty.daysDone, 0);
  assert.equal(empty.daysElapsed, 4);
  assert.equal(empty.newPhrases, 0);
  assert.equal(empty.talks, 0);
  assert.equal(empty.stories, 0);
  assert.equal(empty.streak, 0);

  // Sunday closes the week: all 7 days elapsed
  const sunday = computeWeekSummary(st, '2027-01-03');
  assert.equal(sunday.daysElapsed, 7);
  assert.equal(sunday.daysDone, 2);
});

test('addPhrase dedupes case-insensitively and schedules for tomorrow', () => {
  const st = defaultState();
  const a = addPhrase(st, { en: 'packed her bags', vi: 'soạn hành lý', note: 'nói cho gọn', hint: 'She packed her bags.' }, '2026-12-29');
  assert.equal(a.isNew, true);
  assert.equal(a.phrase.due, '2026-12-30');
  assert.equal(a.phrase.met, 0);
  assert.equal(a.phrase.intervalIdx, 0);
  assert.equal(a.phrase.source, 'story');
  assert.ok(a.phrase.id);
  const b = addPhrase(st, { en: 'Packed Her Bags', vi: 'khác', note: '', hint: '' }, '2026-12-29');
  assert.equal(b.isNew, false);
  assert.equal(b.phrase.id, a.phrase.id);
  assert.equal(b.phrase.vi, 'soạn hành lý');
  assert.equal(st.phrases.length, 1);
  const bad = addPhrase(st, { en: '', vi: 'x' });
  assert.deepEqual(bad, { phrase: null, isNew: false });
  assert.equal(findPhrase(st, 'packed her bags').id, a.phrase.id);
  assert.equal(findPhrase(st, 'nope'), null);
});

test('newest phrases come first and can be removed', () => {
  const st = defaultState();
  addPhrase(st, { en: 'first one', vi: 'một' }, '2026-12-29');
  const second = addPhrase(st, { en: 'second one', vi: 'hai' }, '2026-12-29');
  assert.equal(st.phrases[0].en, 'second one');
  removePhrase(st, second.phrase.id);
  assert.equal(st.phrases.length, 1);
  assert.equal(st.phrases[0].en, 'first one');
});

test('duePhrases returns phrases due today or earlier, oldest first', () => {
  const st = defaultState();
  addPhrase(st, { en: 'due today', vi: 'a' }, '2026-12-28');
  addPhrase(st, { en: 'due earlier', vi: 'b' }, '2026-12-26');
  addPhrase(st, { en: 'due later', vi: 'c' }, '2026-12-29');
  const due = duePhrases(st, '2026-12-29');
  assert.deepEqual(due.map((p) => p.en), ['due earlier', 'due today']);
});

test('reviewPhrase grows the interval when remembered and resets when not', () => {
  const st = defaultState();
  const { phrase } = addPhrase(st, { en: 'give it a go', vi: 'thử xem sao' }, '2026-12-29');
  const r1 = reviewPhrase(st, phrase.id, true, '2026-12-30');
  assert.equal(r1.intervalIdx, 1);
  assert.equal(r1.due, addDays('2026-12-30', INTERVALS[1]));
  assert.equal(r1.met, 1);
  assert.equal(revisitGapDays(r1), INTERVALS[1]);
  let p = r1;
  for (let i = 0; i < 10; i++) p = reviewPhrase(st, phrase.id, true, '2027-01-01');
  assert.equal(p.intervalIdx, INTERVALS.length - 1);
  assert.equal(p.due, addDays('2027-01-01', INTERVALS[INTERVALS.length - 1]));
  assert.equal(p.met, 11);
  const forgot = reviewPhrase(st, phrase.id, false, '2027-02-01');
  assert.equal(forgot.intervalIdx, 0);
  assert.equal(forgot.due, '2027-02-02');
  assert.equal(forgot.met, 12);
  assert.equal(reviewPhrase(st, 'missing', true), null);
});

test('buildRevisitItems builds one item per due phrase', () => {
  const st = defaultState();
  addPhrase(st, { en: 'packed her bags', vi: 'soạn hành lý', hint: 'She packed her bags quickly.' }, '2026-12-20');
  addPhrase(st, { en: 'gave up', vi: 'bỏ cuộc', hint: 'He gave up.' }, '2026-12-20');
  const items = buildRevisitItems(st, '2026-12-29', 3, () => 0.1);
  assert.equal(items.length, 2);
  for (const it of items) {
    assert.ok(['cloze', 'meaning', 'reveal'].includes(it.type));
    assert.ok(it.phraseId);
  }
});

test('addLine dedupes and removes', () => {
  const st = defaultState();
  const a = addLine(st, '  She packed her bags. ', 'Late Rain', '2026-12-29');
  assert.equal(a.isNew, true);
  assert.equal(a.line.en, 'She packed her bags.');
  assert.equal(a.line.storyTitle, 'Late Rain');
  const b = addLine(st, 'she packed her bags.', '', '2026-12-29');
  assert.equal(b.isNew, false);
  assert.equal(st.lines.length, 1);
  assert.deepEqual(addLine(st, '   '), { line: null, isNew: false });
  removeLine(st, a.line.id);
  assert.equal(st.lines.length, 0);
});

test('recordStorySeen tracks counts and AI titles', () => {
  const st = defaultState();
  const offline = STORIES[0];
  recordStorySeen(st, offline, '2026-12-29');
  recordStorySeen(st, offline, '2026-12-30');
  assert.deepEqual(st.seen[offline.id], { last: '2026-12-30', count: 2 });
  assert.equal(st.recentTitles.length, 0);
  const aiStory = { id: 'ai_1', source: 'ai', title: 'The Lost Key' };
  recordStorySeen(st, aiStory, '2026-12-29');
  recordStorySeen(st, aiStory, '2026-12-29');
  assert.deepEqual(st.recentTitles, ['The Lost Key']);
});

test('pickOfflineStory respects level and topics then avoids repeats', () => {
  const st = defaultState();
  st.profile.topics = TOPICS.map((t) => t.id);
  st.profile.level = 2;
  const seenToday = new Set();
  for (let i = 0; i < 4; i++) {
    const s = pickOfflineStory(st, '2026-12-29');
    assert.equal(s.level, 2);
    assert.ok(!seenToday.has(s.id), 'story repeated within the same day while fresh ones remain');
    seenToday.add(s.id);
    recordStorySeen(st, s, '2026-12-29');
  }
  assert.equal(seenToday.size, 4);
  const again = pickOfflineStory(st, '2026-12-29');
  assert.equal(again.level, 2);

  // different day: the story seen longest ago wins
  recordStorySeen(st, { id: 'a2-late-rain', source: 'offline', title: 'x' }, '2026-12-20');
  const nextDay = pickOfflineStory(st, '2026-12-30');
  assert.equal(nextDay.id, 'a2-late-rain');

  // narrow topic still falls back to the same level
  const st2 = defaultState();
  st2.profile.level = 4;
  st2.profile.topics = ['travel'];
  const s4 = pickOfflineStory(st2, '2026-12-29');
  assert.equal(s4.level, 4);
  assert.ok(STORIES.some((s) => s.id === s4.id));
});

test('backup export/import round-trips and validates', () => {
  const st = defaultState();
  st.profile.onboarded = true;
  st.profile.name = 'Tony';
  addPhrase(st, { en: 'no way', vi: 'không đời nào' }, '2026-12-29');
  st.settings.aiKey = 'AIzaSecretKey';
  st.settings.azureKey = 'azure-secret-key';
  st.settings.azureRegion = 'eastus';
  const text = exportBackup(st);
  assert.ok(!text.includes('AIzaSecretKey'), 'backup must not contain the AI key');
  assert.ok(!text.includes('azure-secret-key'), 'backup must not contain the Azure key');
  const back = importBackup(text);
  assert.equal(back.settings.aiKey, '');
  assert.equal(back.settings.azureKey, '');
  assert.equal(back.settings.azureRegion, 'eastus');
  assert.equal(back.profile.name, 'Tony');
  assert.equal(back.phrases.length, 1);
  assert.equal(back.phrases[0].en, 'no way');
  assert.throws(() => importBackup('not json'), /không đọc được/);
  assert.throws(() => importBackup('{"hello":1}'), /không phải bản sao lưu/);
  assert.throws(() => importBackup('{"profile":{},"phrases":"x"}'), /không phải bản sao lưu/);
});

test('pushChat caps history and chatHistoryForAI filters notes', () => {
  const st = defaultState();
  for (let i = 0; i < 100; i++) pushChat(st, { role: 'user', text: 'msg ' + i });
  assert.equal(st.chats.length, 80);
  assert.equal(st.chats[0].text, 'msg 20');

  const chats = [
    { role: 'user', text: 'Hello' },
    { role: 'ai', text: 'Hi there!' },
    { role: 'note', kind: 'nokey', text: 'note' },
    { role: 'note', kind: 'error', retry: true, text: 'err' },
    { role: 'user', text: '   ' },
    { role: 'ai', text: 'Still here?' },
  ];
  assert.deepEqual(chatHistoryForAI(chats, 12), [
    { role: 'user', text: 'Hello' },
    { role: 'model', text: 'Hi there!' },
    { role: 'model', text: 'Still here?' },
  ]);
  assert.deepEqual(chatHistoryForAI(chats, 2), [
    { role: 'model', text: 'Hi there!' },
    { role: 'model', text: 'Still here?' },
  ]);
});

test('archiveStory keeps full stories newest first and counts re-reads', () => {
  const st = defaultState();
  assert.deepEqual(st.stories, []);
  const s1 = STORIES[0];
  const e1 = archiveStory(st, s1, '2026-12-28', 5);
  assert.equal(st.stories.length, 1);
  assert.equal(e1.id, s1.id);
  assert.equal(e1.times, 1);
  assert.equal(e1.readAt, '2026-12-28');
  assert.equal(e1.story.title, s1.title);
  assert.equal(e1.story.body, s1.body);
  assert.equal(e1.story.chunks.length, s1.chunks.length);
  assert.deepEqual(e1.story.questions, s1.questions);

  const ai = {
    id: 'ai_demo',
    source: 'ai',
    level: 2,
    topic: 'daily',
    title: 'A Quiet Morning',
    titleVi: 'Buổi sáng yên ả',
    body: 'One morning I woke up early and made tea for everyone at home.',
    chunks: [{ en: 'woke up early', vi: 'dậy sớm', note: '', hint: 'I woke up early...' }],
    questions: [{ q: 'What did I make?', options: ['Tea', 'Coffee'], answer: 0, why: 'made tea' }],
  };
  archiveStory(st, ai, '2026-12-29', 4);
  assert.equal(st.stories.length, 2);
  assert.equal(st.stories[0].id, 'ai_demo');
  assert.equal(st.stories[0].story.source, 'ai');

  const again = archiveStory(st, s1, '2026-12-29', 3);
  assert.equal(st.stories.length, 2);
  assert.equal(st.stories[0].id, s1.id);
  assert.equal(again.times, 2);
  assert.equal(again.readAt, '2026-12-28');
  assert.equal(again.lastReadAt, '2026-12-29');
  assert.equal(again.minutes, 5);

  assert.equal(archiveStory(st, { id: 'bad', title: '', body: '' }), null);
  assert.equal(st.stories.length, 2);
});

test('archived stories are found, removed, capped and survive backup', () => {
  const st = defaultState();
  for (let i = 0; i < 70; i++) {
    archiveStory(st, { id: `s${i}`, title: `Story ${i}`, body: `Body ${i}`, chunks: [], questions: [] }, '2026-12-29', 1);
  }
  assert.equal(st.stories.length, 60);
  assert.equal(st.stories[0].id, 's69');
  assert.equal(findArchivedStory(st, 's10').story.title, 'Story 10');
  assert.equal(findArchivedStory(st, 'nope'), null);

  const back = JSON.parse(exportBackup(st));
  assert.equal(back.stories.length, 60);
  back.stories.push({ id: 'junk' });
  const imported = importBackup(JSON.stringify(back));
  assert.equal(imported.stories.length, 60);
  assert.equal(imported.stories[0].story.title, 'Story 69');

  assert.equal(removeArchivedStory(st, 's69'), true);
  assert.equal(removeArchivedStory(st, 's69'), false);
  assert.equal(st.stories.length, 59);
});
