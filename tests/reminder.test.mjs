import test from 'node:test';
import assert from 'node:assert/strict';

import {
  REMINDER_DEFAULT_TIME,
  REMINDER_FILE,
  APP_URL,
  normalizeReminderTime,
  icsEscape,
  foldIcsLine,
  nextDailyDate,
  nextWeekdayDate,
  buildReminderIcs,
} from '../js/reminder.js';

const enc = new TextEncoder();

test('normalizeReminderTime keeps valid HH:MM and falls back safely', () => {
  assert.equal(REMINDER_DEFAULT_TIME, '20:00');
  assert.equal(REMINDER_FILE, 'mam-nhac-hoc.ics');
  assert.equal(normalizeReminderTime('20:00'), '20:00');
  assert.equal(normalizeReminderTime('7:05'), '07:05');
  assert.equal(normalizeReminderTime('7:05:00'), '07:05');
  assert.equal(normalizeReminderTime(' 06:30 '), '06:30');
  assert.equal(normalizeReminderTime('25:00'), '20:00');
  assert.equal(normalizeReminderTime('12:60'), '20:00');
  assert.equal(normalizeReminderTime('abc'), '20:00');
  assert.equal(normalizeReminderTime(''), '20:00');
  assert.equal(normalizeReminderTime(null), '20:00');
});

test('icsEscape escapes commas, semicolons, backslashes and newlines', () => {
  assert.equal(icsEscape('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  assert.equal(icsEscape('xin chào'), 'xin chào');
});

test('foldIcsLine respects the 75-octet limit with Vietnamese text and unfolds cleanly', () => {
  const line = `DESCRIPTION:${'Tiếng Anh tự mọc mỗi ngày, nghe truyện ngắn rồi nhặt cụm từ. '.repeat(4)}`;
  const folded = foldIcsLine(line);
  const lines = folded.split('\r\n');
  assert.ok(lines.length > 1);
  for (const l of lines) {
    assert.ok(enc.encode(l).length <= 75, `line too long: ${enc.encode(l).length}`);
  }
  assert.equal(folded.replace(/\r\n /g, ''), line);
  assert.ok(lines.slice(1).every((l) => l.startsWith(' ')));
});

test('nextDailyDate picks today before the reminder time and tomorrow after it', () => {
  const before = new Date(2026, 11, 29, 19, 0);
  const after = new Date(2026, 11, 29, 21, 0);
  assert.equal(nextDailyDate(before, '20:00'), '2026-12-29');
  assert.equal(nextDailyDate(after, '20:00'), '2026-12-30');
  assert.equal(nextDailyDate(new Date(2026, 11, 29, 20, 0), '20:00'), '2026-12-30');
  assert.equal(nextDailyDate(after, '7:30'), '2026-12-30');
});

test('nextWeekdayDate lands on the next Sunday, including today before the time', () => {
  const tue = new Date(2026, 11, 29, 9, 0);
  assert.equal(nextWeekdayDate(tue, 0, '20:00'), '2027-01-03');
  assert.equal(nextWeekdayDate(new Date(2027, 0, 3, 19, 0), 0, '20:00'), '2027-01-03');
  assert.equal(nextWeekdayDate(new Date(2027, 0, 3, 21, 0), 0, '20:00'), '2027-01-10');
});

test('buildReminderIcs produces a valid calendar with daily and weekly events', () => {
  const now = new Date(2026, 11, 29, 19, 0, 0);
  const ics = buildReminderIcs({ time: '20:00', now });
  assert.ok(ics.endsWith('\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'only CRLF line endings');
  assert.ok(!/\r(?!\n)/.test(ics), 'no bare CR');
  for (const l of ics.split('\r\n').filter(Boolean)) {
    assert.ok(enc.encode(l).length <= 75, `line too long: ${l}`);
  }
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 2);
  assert.equal((ics.match(/END:VCALENDAR/g) || []).length, 1);
  assert.match(ics, /DTSTAMP:\d{8}T\d{6}Z/);
  assert.match(ics, /UID:mam-daily@mam-english/);
  assert.match(ics, /UID:mam-weekly@mam-english/);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /DTSTART:20261229T200000\r\nDURATION:PT10M\r\nRRULE:FREQ=DAILY/);
  assert.match(unfolded, /DTSTART:20270103T200000\r\nDURATION:PT10M\r\nRRULE:FREQ=WEEKLY;BYDAY=SU/);
  assert.equal((unfolded.match(/TRIGGER:PT0M/g) || []).length, 2);
  assert.ok(unfolded.includes('SUMMARY:Học tiếng Anh cùng Mầm'));
  assert.ok(unfolded.includes('SUMMARY:Tổng kết tuần Mầm'));
  assert.ok(unfolded.includes(`URL:${APP_URL}`));
});

test('buildReminderIcs uses the chosen time for both events and keeps stable UIDs', () => {
  const a = buildReminderIcs({ time: '6:45', now: new Date(2026, 11, 29, 5, 0, 0) });
  assert.match(a.replace(/\r\n /g, ''), /DTSTART:20261229T064500\r\n/);
  assert.match(a.replace(/\r\n /g, ''), /DTSTART:20270103T064500\r\n/);
  const b = buildReminderIcs({ time: '21:30', now: new Date(2026, 11, 29, 22, 0, 0) });
  const ub = b.replace(/\r\n /g, '');
  assert.match(ub, /UID:mam-daily@mam-english/);
  assert.match(ub, /UID:mam-weekly@mam-english/);
  assert.match(ub, /DTSTART:20261230T213000\r\n/);
  assert.match(ub, /DTSTART:20270103T213000\r\n/);
});
