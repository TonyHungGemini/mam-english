const ICONS = {
  sprout:
    '<path d="M12 21v-8"/><path d="M12 13C12 8.6 8.6 6 4.5 6c0 4.1 2.7 7 7.5 7z"/><path d="M12 11c0-3.5 2.9-5.6 7-5.6 0 3.4-2.6 5.7-7 5.6z"/>',
  home: '<path d="M3 11.2 12 3.8l9 7.4"/><path d="M5.6 9.8V20h12.8V9.8"/><path d="M10 20v-5.2h4V20"/>',
  chat: '<path d="M21 11.6a8.2 8.2 0 0 1-8.2 8.2H4.2l2.1-3.2A8.2 8.2 0 1 1 21 11.6z"/><path d="M8.6 11.6h.01M12.4 11.6h.01M16.2 11.6h.01"/>',
  talk: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M17 7.5a4.5 4.5 0 0 1 0 6"/><path d="M19.8 5a8 8 0 0 1 0 11"/>',
  play: '<path d="M7 5.2v13.6l11-6.8z"/>',
  book: '<path d="M5 4.5h10.5A3.5 3.5 0 0 1 19 8v12.5H8.5A3.5 3.5 0 0 1 5 17V4.5z"/><path d="M5 17a3.5 3.5 0 0 1 3.5-3.5H19"/><path d="M9 8.2h6"/>',
  garden: '<path d="M5 19.5c0-8.2 5-13.4 14.5-14.5-1 9.4-6.1 14.4-14.5 14.5z"/><path d="M5 19.5c2.2-4.8 5.2-7.9 9.3-9.8"/>',
  gear:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  volume:
    '<path d="M11 5 6 9H2.5v6H6l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.6 5.6a9 9 0 0 1 0 12.8"/>',
  mic: '<path d="M12 2.5a3 3 0 0 0-3 3v6.5a3 3 0 0 0 6 0V5.5a3 3 0 0 0-3-3z"/><path d="M19 11.5v.5a7 7 0 0 1-14 0v-.5"/><path d="M12 19v2.5"/>',
  eye: '<path d="M2 12s3.8-7.5 10-7.5S22 12 22 12s-3.8 7.5-10 7.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:
    '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.7 10.7 0 0 1 12 4.5c6.2 0 10 7.5 10 7.5a17.6 17.6 0 0 1-3 4.1M6.5 6.7A17 17 0 0 0 2 12s3.8 7.5 10 7.5c1.9 0 3.6-.5 5.1-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevronLeft: '<path d="M15 18l-6-6 6-6"/>',
  chevronRight: '<path d="M9 18l6-6-6-6"/>',
  sparkle: '<path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7z"/><path d="M19 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash:
    '<path d="M3.5 6h17"/><path d="M8.5 6V4h7v2"/><path d="M18.8 6l-.9 14h-11.8L5.2 6"/><path d="M10 10.8v5.6M14 10.8v5.6"/>',
  headphones:
    '<path d="M4 14.5V12a8 8 0 0 1 16 0v2.5"/><rect x="2.5" y="13.5" width="5" height="7.5" rx="2"/><rect x="16.5" y="13.5" width="5" height="7.5" rx="2"/>',
  send: '<path d="M21.5 2.5 11 13"/><path d="M21.5 2.5 15 21.5l-4-8.5-8.5-4z"/>',
  refresh: '<path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 3.5V9H15"/>',
  download:
    '<path d="M20.5 15v4a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-4"/><path d="M7 10.5l5 5 5-5"/><path d="M12 15.5V2.5"/>',
  upload:
    '<path d="M20.5 15v4a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-4"/><path d="M7 7.5l5-5 5 5"/><path d="M12 2.5v13"/>',
  story: '<path d="M2.5 4.5h6a4 4 0 0 1 3.5 2.2 4 4 0 0 1 3.5-2.2h6v14.5h-6a4 4 0 0 0-3.5 2.3 4 4 0 0 0-3.5-2.3h-6z"/><path d="M12 6.7v14.6"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.2"/><path d="m10.5 12.5 9.7-9.7"/><path d="m16.2 6.8 3 3"/><path d="m19.2 3.8 2 2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 1.9"/>',
  flame:
    '<path d="M12 21.5c-3.9 0-6.8-2.7-6.8-6.4 0-2.6 1.4-4.6 3.1-6 .3 1.5 1 2.3 1.9 2.8-.2-3.2 1.2-6.2 4.6-8.4.2 2.7 1.4 4.3 2.8 6.1 1 1.3 1.2 2.9 1.2 4.6 0 4.2-2.9 7.3-6.8 7.3z"/>',
  dots: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  calendar:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 9.8h17"/>',
};

export function icon(name, size = 20, stroke = 1.8) {
  const body = ICONS[name] || '';
  return `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
