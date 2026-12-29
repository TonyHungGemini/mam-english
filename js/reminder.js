import { addDays, todayStr } from './store.js';

export const REMINDER_DEFAULT_TIME = '20:00';
export const REMINDER_FILE = 'mam-nhac-hoc.ics';
export const APP_URL = 'https://tonyhunggemini.github.io/mam-english/';

/** Chuẩn hoá giờ nhắc về dạng HH:MM (24h), sai thì về mặc định 20:00. */
export function normalizeReminderTime(value) {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(value || '').trim());
  if (!m) return REMINDER_DEFAULT_TIME;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return REMINDER_DEFAULT_TIME;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function icsEscape(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Gấp dòng theo RFC 5545: tối đa 75 octet mỗi dòng, dòng nối bắt đầu bằng dấu cách. */
export function foldIcsLine(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of String(line)) {
    const b = enc.encode(ch).length;
    if (bytes + b > 74) {
      out.push(cur);
      cur = ' ';
      bytes = 1;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
}

function hhmm(d) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function icsLocal(dateStr, time) {
  return `${dateStr.replace(/-/g, '')}T${time.replace(':', '')}00`;
}

function icsStampUtc(now) {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/** Ngày của lần nhắc kế tiếp cho sự kiện hằng ngày (hôm nay nếu chưa tới giờ, ngược lại mai). */
export function nextDailyDate(now, time) {
  const t = normalizeReminderTime(time);
  const today = todayStr(now);
  return t > hhmm(now) ? today : addDays(today, 1);
}

/** Ngày của lần nhắc kế tiếp cho một thứ trong tuần (0 = Chủ nhật). */
export function nextWeekdayDate(now, weekday, time) {
  const t = normalizeReminderTime(time);
  const today = todayStr(now);
  const todayDow = new Date(`${today}T00:00:00`).getDay();
  let diff = (weekday - todayDow + 7) % 7;
  if (diff === 0 && !(t > hhmm(now))) diff = 7;
  return addDays(today, diff);
}

/**
 * Tạo tệp lịch .ics gồm: nhắc học mỗi ngày vào `time` và nhắc tổng kết tuần vào Chủ nhật.
 * Giờ để dạng "floating" (không Z) để điện thoại tự hiểu theo múi giờ máy.
 */
export function buildReminderIcs({ time = REMINDER_DEFAULT_TIME, now = new Date() } = {}) {
  const t = normalizeReminderTime(time);
  const stamp = icsStampUtc(now);
  const dailyStart = nextDailyDate(now, t);
  const weeklyStart = nextWeekdayDate(now, 0, t);
  const dailySummary = 'Học tiếng Anh cùng Mầm';
  const dailyDesc = `5 phút thôi: nghe một truyện ngắn, nhặt vài cụm từ rồi nhại theo. Mở Mầm: ${APP_URL}`;
  const weeklySummary = 'Tổng kết tuần Mầm';
  const weeklyDesc = `Nhìn lại tuần này: bao nhiêu ngày đã học, cụm từ mới, truyện đã đọc. Mở Mầm → Vườn → Tổng kết tuần. ${APP_URL}`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mam//Mam English//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Mầm — nhắc học',
    'BEGIN:VEVENT',
    'UID:mam-daily@mam-english',
    `DTSTAMP:${stamp}`,
    `DTSTART:${icsLocal(dailyStart, t)}`,
    'DURATION:PT10M',
    'RRULE:FREQ=DAILY',
    `SUMMARY:${icsEscape(dailySummary)}`,
    `DESCRIPTION:${icsEscape(dailyDesc)}`,
    `URL:${APP_URL}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT0M',
    `DESCRIPTION:${icsEscape(dailySummary)}`,
    'END:VALARM',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:mam-weekly@mam-english',
    `DTSTAMP:${stamp}`,
    `DTSTART:${icsLocal(weeklyStart, t)}`,
    'DURATION:PT10M',
    'RRULE:FREQ=WEEKLY;BYDAY=SU',
    `SUMMARY:${icsEscape(weeklySummary)}`,
    `DESCRIPTION:${icsEscape(weeklyDesc)}`,
    `URL:${APP_URL}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT0M',
    `DESCRIPTION:${icsEscape(weeklySummary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
