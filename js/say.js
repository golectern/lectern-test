/* Lectern: hear a word, and look it up.
   Every word opens in a real dictionary, which has the full meaning, examples and the voice of a real person. Nothing is read by a computer voice.
   Lectern can also hold its own recordings of real people for single words (audio/w, with the speakers in audio/credits.html). There are none yet, so there are no sound buttons. */
window.LecternSay = (function () {
  'use strict';
  // One sign for each word: b British, a American, o Australian, c Canadian, - no recording. First 1-400, then 1001 and on. Written by the script that prepares the recordings.
  const VOICES = [[1, ''], [1001, '']];
  const FROM = { b: ['UK', 'British'], a: ['US', 'American'], o: ['AU', 'Australian'], c: ['CA', 'Canadian'] };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), file = (n) => 'audio/w/' + n + '.mp3';
  const voice = (i) => { const v = VOICES.find(([a, s]) => i >= a && i < a + s.length); return v ? FROM[v[1][i - v[0]]] : undefined; };
  /** The number of the recording: by number, or for a word of the teacher by its spelling, if only one word is written like that. */
  function num(t, i) {
    if (+i) return voice(+i) ? +i : 0; const B = window.LecternBank, w = String(t).trim().toLowerCase(), l = B ? B.words.filter((x) => x.w.toLowerCase() === w) : [];
    return l.length === 1 && voice(l[0].i) ? l[0].i : 0;
  }
  let a = null;
  function say(t, i, b, rate) {
    const n = num(t, i); document.querySelectorAll('.say.on').forEach((x) => x.classList.remove('on')); if (a) a.pause(); if (!n) return; if (b) b.classList.add('on');
    const end = () => { if (b) b.classList.remove('on'); };
    a = a || new Audio(); a.onended = a.onerror = end; a.src = file(n); a.defaultPlaybackRate = a.playbackRate = rate || 1; const p = a.play(); if (p) p.catch((e) => { if (e.name !== 'AbortError') end(); });
  }
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-say]'); if (b) { e.preventDefault(); say(b.dataset.say, b.dataset.n, b); } });
  return {
    say, any: VOICES.some((v) => /[^-]/.test(v[1])), has: (t, i) => !!num(t, i),
    btn(t, i, name) {
      const n = num(t, i); if (!n) return ''; const v = voice(n);
      return '<button type="button" class="say" data-say="' + esc(t) + '" data-n="' + n + '" title="Listen" aria-label="' + (name || 'Listen: ' + esc(t)) + ' (' + v[1] + ')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path class="w1" d="M15.500 9a4.200 4.200 0 0 1 0 6"/><path class="w2" d="M18 6.500a7.800 7.800 0 0 1 0 11"/></svg><i class="own" dir="ltr" aria-hidden="true">' + v[0] + '</i></button>';
    },
    /** Fetched before it is needed, so it plays at once and also without internet. */
    ready: (l) => l.forEach((i) => { if (voice(i) && window.isSecureContext && navigator.serviceWorker && navigator.serviceWorker.controller) fetch(file(i)).catch(() => {}); }),
  };
})();
/** The real dictionaries. Only the word itself is sent, in the address of the page that opens. */
window.LecternDict = (function () {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const SITES = [
    ['Cambridge', (q) => 'https://dictionary.cambridge.org/search/direct/?datasetsearch=english&q=' + q],
    ['Oxford', (q) => 'https://www.oxfordlearnersdictionaries.com/search/english/?q=' + q, (w) => w.replace(/\bsomeone\b/gi, 'somebody')],      // Oxford writes “get on somebody's nerves”
    ['Merriam-Webster', (q) => 'https://www.merriam-webster.com/dictionary/' + q],
  ], KEY = 'lectern-dict';
  /** The dictionary this person uses first; the others stay one tap away. */
  const main = () => { try { const n = +localStorage.getItem(KEY); return SITES[n] ? n : 0; } catch (e) { return 0; } };
  /** Dictionaries list an idiom without its first “a”, “the” or “be”. */
  const clean = (w) => { const s = String(w).replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().slice(0, 80); return s.split(' ').length > 2 ? s.replace(/^(an?|the|be) /i, '') : s; };
  const url = (k, w) => SITES[k][1](encodeURIComponent((SITES[k][2] || String)(clean(w))));
  const link = (k, w) => '<a class="btn ghost sm" target="_blank" rel="noopener noreferrer" href="' + esc(url(k, w)) + '">' + SITES[k][0] + '</a>';
  const inside = (w) => { const m = main(); return '<span>Full meaning, examples and pronunciation</span><div class="dict-row">' + '<span class="own" dir="ltr">' + link(m, w) + '</span><button type="button" class="btn ghost sm" data-dict-more>Other dictionaries</button><span class="own" dir="ltr" hidden>' + SITES.map((s, k) => (k === m ? '' : link(k, w))).join('') + '</span></div>'; };
  const links = (w) => '<div class="dict" data-word="' + esc(w) + '">' + inside(w) + '</div>';
  /** One box: it finds words of the bank (the page does that, x.attr is its mark) and opens any other word in the dictionary. */
  const box = (x) => '<form class="lookup"><input type="search" ' + x.attr + ' value="' + esc(x.value || '') + '" class="own" dir="ltr" lang="en" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="80" aria-label="Find any English word" placeholder="' + (document.documentElement.lang === 'ckb' ? 'هەر وشەیەکی ئینگلیزی بدۆزەرەوە' : 'Find any English word') + '"><div><select class="own" dir="ltr" data-dict aria-label="My dictionary">' + SITES.map((s, k) => '<option value="' + k + '"' + (k === main() ? ' selected' : '') + '>' + s[0] + '</option>').join('') + '</select><button class="btn pri">Look up</button></div></form>';
  document.addEventListener('submit', (e) => {
    const f = e.target.closest && e.target.closest('.lookup'); if (!f) return; e.preventDefault(); const i = f.querySelector('input'); if (!i.value.trim()) { i.focus(); return; }
    window.open(url(main(), i.value), '_blank', 'noopener,noreferrer');
  });
  // Enter does not leave Lectern when the word is already on the page
  document.addEventListener('keydown', (e) => { const i = e.key === 'Enter' && e.target.matches && e.target.matches('.lookup input') && e.target; if (i && i.form.dataset.hits === '1') { e.preventDefault(); i.blur(); } });
  document.addEventListener('change', (e) => {
    if (!e.target.matches || !e.target.matches('[data-dict]')) return; try { localStorage.setItem(KEY, e.target.value); } catch (err) { /* the choice lasts until the page closes */ }
    document.querySelectorAll('.dict').forEach((d) => { d.innerHTML = inside(d.dataset.word); });
  });
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-dict-more]'); if (b) { const n = b.nextElementSibling; n.hidden = false; b.remove(); n.querySelector('a').focus({ preventScroll: true }); } });
  return { url, links, box };
})();
