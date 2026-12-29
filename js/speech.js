export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function getEnglishVoices() {
  if (!speechSupported()) return [];
  const all = window.speechSynthesis.getVoices() || [];
  return all.filter((v) => /^en([-_]|$)/i.test(v.lang || ''));
}

export function pickVoice(preferredURI) {
  const voices = getEnglishVoices();
  if (!voices.length) return null;
  if (preferredURI) {
    const hit = voices.find((v) => v.voiceURI === preferredURI);
    if (hit) return hit;
  }
  const prefs = [
    /samantha/i,
    /google us english/i,
    /microsoft aria/i,
    /\baria\b/i,
    /\bjenny\b/i,
    /\bava\b/i,
    /allison/i,
    /\balex\b/i,
    /serena/i,
    /\bdaniel\b/i,
    /\bkaren\b/i,
  ];
  for (const re of prefs) {
    const hit = voices.find((v) => re.test(v.name));
    if (hit) return hit;
  }
  return voices.find((v) => /^en[-_]us/i.test(v.lang)) || voices[0];
}

export function stopSpeaking() {
  if (!speechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

export function speak(text, { rate = 0.95, voiceURI = '', lang = 'en-US' } = {}) {
  return new Promise((resolve) => {
    const content = String(text || '').trim();
    if (!speechSupported() || !content) {
      resolve(false);
      return;
    }
    const synth = window.speechSynthesis;
    stopSpeaking();
    setTimeout(() => {
      try {
        const u = new SpeechSynthesisUtterance(content);
        u.lang = lang;
        u.rate = Math.min(1.5, Math.max(0.5, Number(rate) || 0.95));
        const v = pickVoice(voiceURI);
        if (v) {
          u.voice = v;
          u.lang = v.lang || lang;
        }
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          resolve(ok);
        };
        u.onend = () => finish(true);
        u.onerror = () => finish(false);
        synth.speak(u);
        const estimate = (content.length * 130) / u.rate + 4000;
        setTimeout(() => finish(false), estimate);
      } catch {
        resolve(false);
      }
    }, 50);
  });
}

export function recognitionSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function recognizeOnce({ lang = 'en-US', timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    const Ctor = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
    if (!Ctor) {
      resolve({ ok: false, error: 'unsupported', transcript: '' });
      return;
    }
    let rec;
    try {
      rec = new Ctor();
    } catch {
      resolve({ ok: false, error: 'unsupported', transcript: '' });
      return;
    }
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(tm);
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
      resolve(r);
    };
    const tm = setTimeout(() => finish({ ok: false, error: 'timeout', transcript: '' }), timeoutMs);
    rec.onresult = (ev) => {
      const t = ev?.results?.[0]?.[0]?.transcript || '';
      finish({ ok: true, transcript: String(t).trim() });
    };
    rec.onerror = (ev) => finish({ ok: false, error: ev?.error || 'error', transcript: '' });
    rec.onend = () => finish({ ok: false, error: 'nospeech', transcript: '' });
    try {
      rec.start();
    } catch {
      finish({ ok: false, error: 'start', transcript: '' });
    }
  });
}

export function recognizeErrorMessage(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Micro chưa được cấp quyền. Bật quyền micro cho trang này nhé.';
    case 'no-speech':
    case 'nospeech':
      return 'Chưa nghe thấy giọng — thử nói to hơn chút nhé.';
    case 'timeout':
      return 'Hết thời gian nghe — thử lại nhé.';
    case 'unsupported':
      return 'Trình duyệt này chưa hỗ trợ nghe giọng nói.';
    case 'network':
      return 'Nhận diện giọng nói cần mạng — thử lại khi có mạng nhé.';
    default:
      return 'Chưa nghe được. Thử lại nhé.';
  }
}
