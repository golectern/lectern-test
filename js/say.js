/* Lectern: the voice for words. Words of the bank have a recorded natural voice (audio/w, made with Kokoro, a free Apache 2.0 voice);
   any other word is read by the best English voice of the phone or computer. */
window.LecternSay = (function () {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), num = (t, i) => +i || (window.LecternBank ? window.LecternBank.find(t) : 0), file = (n) => 'audio/w/' + n + '.mp3';
  let a = null, run = 0;
  const good = (v) => (/^en[-_]GB/i.test(v.lang) ? 4 : 0) + (/natural|neural|online|premium|enhanced|siri/i.test(v.name) ? 8 : 0) + (/google/i.test(v.name) ? 3 : 0) - (/eloquence|compact|espeak/i.test(v.name) ? 5 : 0);
  function read(t, end, rate) {
    try { const u = new SpeechSynthesisUtterance(t), v = speechSynthesis.getVoices().filter((x) => /^en/i.test(x.lang)).sort((x, y) => good(y) - good(x))[0]; u.lang = 'en-GB'; if (v) { u.voice = v; u.lang = v.lang; } u.rate = 0.9 * (rate || 1); u.onend = u.onerror = end; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { end(); /* no voice here */ }
  }
  function say(t, i, b, rate) {
    const n = num(t, i), me = ++run; let done = false; document.querySelectorAll('.say.on').forEach((x) => x.classList.remove('on')); if (b) b.classList.add('on');
    const end = () => { if (b) b.classList.remove('on'); }, other = () => { if (done || me !== run) return; done = true; read(t, end, rate); };
    try { speechSynthesis.cancel(); } catch (e) { /* no voice here */ } if (a) a.pause(); if (!n) return other();
    a = a || new Audio(); a.onended = end; a.onerror = other; a.src = file(n); a.defaultPlaybackRate = a.playbackRate = rate || 1; const p = a.play(); if (p) p.catch((e) => { if (e.name !== 'AbortError') other(); });
  }
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-say]'); if (b) { e.preventDefault(); say(b.dataset.say, b.dataset.n, b); } });
  return {
    say,
    btn: (t, i, name) => '<button type="button" class="say" data-say="' + esc(t) + '" data-n="' + (i || 0) + '" title="Listen" aria-label="' + (name || 'Listen: ' + esc(t)) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path class="w1" d="M15.500 9a4.200 4.200 0 0 1 0 6"/><path class="w2" d="M18 6.500a7.800 7.800 0 0 1 0 11"/></svg></button>',
    /** Fetched before it is needed, so it plays at once and also without internet. */
    ready: (l) => l.forEach((i) => { if (window.isSecureContext && navigator.serviceWorker && navigator.serviceWorker.controller) fetch(file(i)).catch(() => {}); }),
  };
})();
