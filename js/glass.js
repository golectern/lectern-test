/* Lectern — shared Purple & Blue glass shell helper:
   - Theme switcher (Dark default / Light for bright rooms)
   - Ambient radial glow layer (hidden automatically during exams & presenting)
   - Optional sound switch (OFF by default)
   - Shared left rail injected on live/index.html teacher screens
   - Ctrl+K / Cmd+K quick jump palette (Linear/Raycast style) */
(function () {
  'use strict';
  const THEME_KEY = 'lectern-theme';
  const SOUND_KEY = 'lectern-sound';
  const base = window.LecternBase || '';

  const getTheme = () => { try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; } };
  const setTheme = (m) => {
    const val = m === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = val;
    try { localStorage.setItem(THEME_KEY, val); } catch (e) {}
    document.querySelectorAll('[data-theme-label]').forEach((el) => {
      el.textContent = val === 'light' ? 'Dark mode' : 'Light mode';
    });
  };
  const getSound = () => { try { return localStorage.getItem(SOUND_KEY) === '1'; } catch (e) { return false; } };
  const setSound = (on) => {
    try { localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch (e) {}
    document.querySelectorAll('[data-sound-label]').forEach((el) => {
      el.textContent = on ? 'Sound: On' : 'Sound: Off';
    });
  };

  function chime(freq = 660, ms = 120) {
    if (!getSound()) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      const ctx = chime._ctx || (chime._ctx = new C());
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = freq; o.type = 'sine';
      g.gain.setValueAtTime(0.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + ms / 1000);
    } catch (e) {}
  }

  // Apply theme immediately to avoid flash
  setTheme(getTheme());

  // The left menu on a computer: open (icons and words) or closed (icons only). Remembered on every page.
  const RAIL_KEY = 'lectern-rail';
  const railClosed = () => document.documentElement.dataset.rail === 'closed';
  const railWord = () => (railClosed() ? 'Open the menu' : 'Close the menu');
  const setRail = (closed) => {
    document.documentElement.dataset.rail = closed ? 'closed' : 'open';
    document.querySelectorAll('[data-rail-fold]').forEach((b) => { b.title = railWord(); b.setAttribute('aria-label', railWord()); b.setAttribute('aria-expanded', String(!closed)); });
  };
  try { setRail(localStorage.getItem(RAIL_KEY) === 'closed'); } catch (e) { setRail(false); }
  const foldBtn = () => `<button type="button" class="rail-fold" data-rail-fold title="${railWord()}" aria-label="${railWord()}" aria-expanded="${!railClosed()}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg></button><button type="button" class="rail-x" data-rail-close aria-label="Close menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;

  const ICONS = {
    home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    att: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M8.5 13.5l2.5 2.5 4.5-5"/>',
    pick: '<circle cx="12" cy="8" r="4"/><path d="M5 20c.6-4 3.4-6 7-6s6.4 2 7 6M19 3v4M17 5h4"/>',
    groups: '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="8" r="3"/><path d="M2.5 19c.4-3.4 2.5-5 5.5-5s5 1.6 5.5 5M16 14c3 0 5 1.6 5.5 5"/>',
    points: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
    live: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    work: '<path d="M4 6h16v11H9l-5 4zM8 10h8M8 13h5"/>',
    acts: '<path d="M9 17h6M10 20h4M8.500 14a6 6 0 1 1 7 0c-.500.500-.500 1-.500 3H9c0-2 0-2.500-.500-3z"/>',
    exams: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13l2 2 4-4"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    theme: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
    timer: '<circle cx="12" cy="13" r="7"/><path d="M12 13V9M10 3h4"/>',
    sound: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  };
  const svg = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[k] + '</svg>';

  window.LecternTheme = { get: getTheme, set: setTheme, toggle: () => setTheme(getTheme() === 'light' ? 'dark' : 'light'), getSound, setSound, chime, svg, foldBtn, tabs };

  /** The bar at the bottom of a phone: the same five places on every teacher page. on = where we are, act = inside the Home page. */
  function tabs(on, act, up) {
    return [['home', 'Home', 'index.html'], ['att', 'Attendance', 'index.html#att'], ['live', 'Slides', 'live/index.html'], ['exams', 'Quizzes', 'exams.html'], ['work', 'Work', 'class.html']].map(([k, t, u]) => {
      const c = k === on ? ' class="on" aria-current="page"' : '';
      return act && (k === 'home' || k === 'att') ? '<button type="button" data-act="go" data-v="' + k + '"' + c + '>' + svg(k) + t + '</button>' : '<a href="' + (up || '') + u + '"' + c + '>' + svg(k) + t + '</a>';
    }).join('');
  }

  // Inject ambient glow layer + optional live/ rail + Ctrl+K palette
  document.addEventListener('DOMContentLoaded', () => {
    if (!document.querySelector('.lectern-ambient')) {
      const amb = document.createElement('div');
      amb.className = 'lectern-ambient';
      amb.setAttribute('aria-hidden', 'true');
      document.body.prepend(amb);
    }

    // Add shared left rail on live/ teacher screens (never on phone join/remote routes)
    const isLive = /\/live\//.test(location.pathname.replace(/\\/g, '/'));
    if (isLive && !window.LecternPhone && !document.querySelector('.live-rail')) {
      document.body.classList.add('has-live-rail');
      const rail = document.createElement('aside');
      rail.className = 'live-rail';
      rail.setAttribute('aria-label', 'Main menu');
      const go = (k, label, href, on) => `<a class="nav${on ? ' on' : ''}" href="${href}"${on ? ' aria-current="page"' : ''}>${svg(k)}${label}</a>`;
      rail.innerHTML =
        `<div class="logo"><img src="${base}icons/lectern-l.svg" alt="">Lectern${foldBtn()}</div>` +
        go('home', 'Home', base + 'index.html', false) +
        go('live', 'Slides and live', 'index.html', true) +
        go('acts', 'Activities', base + 'activities.html', false) +
        go('exams', 'Quizzes and exams', base + 'exams.html', false) +
        go('work', 'Work and messages', base + 'class.html', false) +
        '<hr><p class="rail-h">In class</p>' +
        go('att', 'Attendance', base + 'index.html#att', false) +
        go('pick', 'Random picker', base + 'index.html#pick', false) +
        go('groups', 'Groups', base + 'index.html#groups', false) +
        go('points', 'Participation', base + 'index.html#points', false) +
        '<hr><p class="rail-h">Set up</p>' +
        go('list', 'Class list', base + 'index.html#list', false) +
        go('set', 'Settings', base + 'index.html#set', false) +
        `<div class="foot">
          <button type="button" class="rail-util-btn" data-timer-open>${svg('timer')}<span>Timer</span></button>
          <button type="button" class="rail-util-btn" data-theme-toggle>${svg('theme')}<span data-theme-label>${getTheme() === 'light' ? 'Dark mode' : 'Light mode'}</span></button>
          <button type="button" class="rail-util-btn" data-cmd-open>${svg('search')}<span>Quick jump (Ctrl+K)</span></button>
        </div>`;
      const shade = document.createElement('div');
      shade.className = 'live-rail-shade';
      shade.onclick = () => { rail.classList.remove('open'); shade.classList.remove('open'); };
      document.body.prepend(shade);
      document.body.prepend(rail);
    }

    // Add utility footer controls to existing rail on exams.html
    const examsRail = document.getElementById('rail'), logo = examsRail && examsRail.querySelector('.logo');
    if (logo && !logo.querySelector('[data-rail-fold]')) logo.insertAdjacentHTML('beforeend', foldBtn());
    if (examsRail && !isLive && /(exams|activities|class)\.html/i.test(location.pathname)) {
      if (!examsRail.querySelector('.foot')) {
        const foot = document.createElement('div');
        foot.className = 'foot';
        foot.innerHTML =
          `<button type="button" class="rail-util-btn" data-timer-open>${svg('timer')}<span>Timer</span></button>` +
          `<button type="button" class="rail-util-btn" data-theme-toggle>${svg('theme')}<span data-theme-label>${getTheme() === 'light' ? 'Dark mode' : 'Light mode'}</span></button>` +
          `<button type="button" class="rail-util-btn" data-cmd-open>${svg('search')}<span>Quick jump (Ctrl+K)</span></button>`;
        examsRail.appendChild(foot);
      }
    }

    // Phones: the bottom bar on the pages that do not draw it themselves (not inside a lesson, not on student screens)
    const here = isLive ? 'live' : /exams\.html/i.test(location.pathname) ? 'exams' : /class\.html/i.test(location.pathname) ? 'work' : /activities\.html/i.test(location.pathname) ? 'acts' : '';
    if (here && !window.LecternPhone && !document.getElementById('tabs') && !/[?&]embed/.test(location.search) && window.parent === window) {
      const bar = document.createElement('nav'); bar.id = 'tabs'; bar.className = 'tabs'; bar.setAttribute('aria-label', 'Main places');
      bar.innerHTML = tabs(here, false, isLive ? '../' : ''); document.body.append(bar);
      const show = () => { bar.hidden = isLive && !/^#?\/?(home)?$/.test(location.hash); }; show(); addEventListener('hashchange', show);
    }

    // While the phone's keyboard is open, the bar would sit on top of it and hide the text
    const vv = window.visualViewport;
    if (vv && !window.LecternPhone) {
      let w = innerWidth, full = vv.height * vv.scale;
      const kb = () => {
        const h = vv.height * vv.scale, a = document.activeElement; if (innerWidth !== w) { w = innerWidth; full = h; } full = Math.max(full, h);
        document.body.classList.toggle('kb-open', h < full * 0.78 && !!a && a.matches('input, textarea, [contenteditable]'));
      };
      vv.addEventListener('resize', kb); document.addEventListener('focusin', kb);
    }

    // With only icons showing, the name appears when the mouse is on the icon
    document.addEventListener('mouseover', (e) => {
      const n = e.target.closest && e.target.closest('.rail .nav, .live-rail .nav, .rail-util-btn');
      if (n) n.title = parseFloat(getComputedStyle(n.querySelector('span') || n).fontSize) ? '' : n.textContent.trim();
    });
    document.addEventListener('keydown', (e) => {   // the phone-size menu on Slides and live
      if (e.key === 'Escape') document.querySelectorAll('.live-rail.open, .live-rail-shade.open').forEach((x) => x.classList.remove('open'));
    });
    // Esc must not throw away a text that was just written: the first press asks, the second one closes
    document.addEventListener('cancel', (e) => {
      const d = e.target; if (!d.matches || !d.matches('dialog') || d.dataset.sure) return;
      if (![...d.querySelectorAll('input[type=text], input[type=number], input[type^=date], textarea')].some((x) => x.value !== x.defaultValue) && ![...d.querySelectorAll('form select')].some((x) => x.selectedIndex !== Math.max(0, [...x.options].findIndex((o) => o.defaultSelected))) && ![...d.querySelectorAll('form input[type=checkbox]')].some((x) => x.checked !== x.defaultChecked)) return;
      e.preventDefault(); d.dataset.sure = '1'; setTimeout(() => { delete d.dataset.sure; }, 4000);
      let p = d.querySelector('.esc-note'); if (!p) { p = document.createElement('p'); p.className = 'esc-note'; p.setAttribute('role', 'alert'); d.append(p); }
      p.textContent = 'Not saved yet. Press Esc again to close without saving.'; p.scrollIntoView({ block: 'nearest' }); setTimeout(() => p.remove(), 4000);
    }, true);

    // Event delegation for theme/sound/cmd toggles
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-theme-toggle]')) { window.LecternTheme.toggle(); return; }
      if (e.target.closest('[data-sound-toggle]')) {
        const next = !getSound();
        setSound(next);
        if (next) chime(620, 110);
        return;
      }
      if (e.target.closest('[data-rail-close]')) { document.querySelectorAll('.rail, .live-rail, .shade, .live-rail-shade').forEach((x) => x.classList.remove('open')); return; }
      if (e.target.closest('[data-cmd-open]')) { openCmd(); return; }
      if (e.target.closest('[data-rail-fold]')) { setRail(!railClosed()); try { localStorage.setItem(RAIL_KEY, railClosed() ? 'closed' : 'open'); } catch (x) {} return; }
      if (e.target.closest('.live-menu-btn')) {
        const r = document.querySelector('.live-rail'), s = document.querySelector('.live-rail-shade');
        if (r && s) { r.classList.add('open'); s.classList.add('open'); }
      }
    });

    // Ctrl+K / Cmd+K Quick Jump Command Palette (teacher screens only)
    const CMD_ITEMS = [
      { label: 'Home', run: () => { location.href = base + 'index.html'; } },
      { label: 'Attendance', run: () => { location.href = base + 'index.html#att'; } },
      { label: 'Random picker', run: () => { location.href = base + 'index.html#pick'; } },
      { label: 'Groups', run: () => { location.href = base + 'index.html#groups'; } },
      { label: 'Participation', run: () => { location.href = base + 'index.html#points'; } },
      { label: 'Slides and live', run: () => { location.href = isLive ? 'index.html' : base + 'live/index.html'; } },
      { label: 'Activities: riddles, rebus, games', run: () => { location.href = base + 'activities.html'; } },
      { label: 'Quizzes and exams', run: () => { location.href = base + 'exams.html'; } },
      { label: 'Assignments', run: () => { location.href = base + 'class.html#tasks'; } },
      { label: 'Announcements', run: () => { location.href = base + 'class.html#news'; } },
      { label: 'Private messages', run: () => { location.href = base + 'class.html#private'; } },
      { label: 'Daily words: word bank and word lists', run: () => { location.href = base + 'words.html'; } },
      { label: 'Students who need help', run: () => { location.href = base + 'class.html#care'; } },
      { label: 'Exit ticket', run: () => { location.href = base + 'class.html#exit'; } },
      { label: 'Class list', run: () => { location.href = base + 'index.html#list'; } },
      { label: 'Settings', run: () => { location.href = base + 'index.html#set'; } },
      { label: 'Timer', run: () => { if (window.LecternTimer) window.LecternTimer.get() ? window.LecternTimer.big() : window.LecternTimer.open(); } },
      { label: 'Toggle Light / Dark mode', run: () => { window.LecternTheme.toggle(); } },
      { label: 'Toggle Sound On / Off', run: () => { const n = !getSound(); setSound(n); if (n) chime(620, 100); } },
    ];

    function openCmd() {
      // never while presenting: a wrong key must not leave the lesson
      if (window.LecternPhone || /student\.html/i.test(location.pathname) || document.body.classList.contains('presenting') || document.querySelector('.project, .playing, .embed')) return;
      if (document.querySelector('.cmd-back')) return;
      const back = document.createElement('div');
      back.className = 'cmd-back';
      back.innerHTML = '<div class="cmd-box" role="dialog" aria-label="Quick jump"><input type="text" placeholder="Jump to a screen or action…" aria-label="Jump command"><div class="cmd-list"></div></div>';
      document.body.appendChild(back);
      const inp = back.querySelector('input'), listEl = back.querySelector('.cmd-list');
      let shown = CMD_ITEMS.slice(), idx = 0;
      const close = () => back.remove();
      const drawList = () => {
        listEl.innerHTML = shown.map((it, i) => `<button type="button" class="cmd-item${i === idx ? ' on' : ''}" data-i="${i}"><span>${it.label}</span></button>`).join('');
        listEl.querySelectorAll('.cmd-item').forEach((b) => { b.onclick = () => { close(); shown[+b.dataset.i].run(); }; });
      };
      inp.oninput = () => {
        const q = inp.value.trim().toLowerCase();
        shown = CMD_ITEMS.filter((it) => !q || it.label.toLowerCase().includes(q));
        idx = 0; drawList();
      };
      inp.onkeydown = (e) => {
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(shown.length - 1, idx + 1); drawList(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); drawList(); }
        else if (e.key === 'Enter' && shown[idx]) { e.preventDefault(); close(); shown[idx].run(); }
      };
      back.onclick = (e) => { if (e.target === back) close(); };
      drawList();
      inp.focus();
    }

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (window.LecternPhone || /student\.html/i.test(location.pathname)) return;
        e.preventDefault();
        openCmd();
      }
    });
  });
})();
