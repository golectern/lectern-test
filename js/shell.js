/* Lectern: the menu on the quiz page (the same one as in the rest of the app). */
(function () {   // runs at once, so js/glass.js can add Timer and Light mode below it
  'use strict';
  var I = {
    home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>', att: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M8.500 13.500l2.500 2.500 4.500-5"/>',
    pick: '<circle cx="12" cy="8" r="4"/><path d="M5 20c.6-4 3.400-6 7-6s6.400 2 7 6M19 3v4M17 5h4"/>', groups: '<circle cx="8" cy="8" r="3"/><circle cx="16.500" cy="8" r="3"/><path d="M2.500 19c.4-3.400 2.500-5 5.500-5s5 1.600 5.500 5M16 14c3 0 5 1.600 5.500 5"/>',
    points: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z"/>', live: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    work: '<path d="M4 6h16v11H9l-5 4zM8 10h8M8 13h5"/>',
    acts: '<path d="M9 17h6M10 20h4M8.500 14a6 6 0 1 1 7 0c-.500.500-.500 1-.500 3H9c0-2 0-2.500-.500-3z"/>', exams: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13l2 2 4-4"/>', list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  };
  var go = function (k, t, h) { return '<a class="nav' + (k === ({ activities: 'acts', work: 'work' }[window.LecternPage] || 'exams') ? ' on" aria-current="page' : '') + '" href="' + h + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + I[k] + '</svg>' + t + '</a>'; };
  document.getElementById('rail').innerHTML = '<div class="logo"><img src="icons/lectern-l.svg" alt="">Lectern</div>' + go('home', 'Home', 'index.html') + go('live', 'Slides and live', 'live/index.html') + go('acts', 'Activities', 'activities.html') + go('exams', 'Quizzes and exams', 'exams.html') + go('work', 'Work and messages', 'class.html') + '<hr><p class="rail-h">In class</p>' +
    go('att', 'Attendance', 'index.html#att') + go('pick', 'Random picker', 'index.html#pick') + go('groups', 'Groups', 'index.html#groups') + go('points', 'Participation', 'index.html#points') + '<hr><p class="rail-h">Set up</p>' + go('list', 'Class list', 'index.html#list') + go('set', 'Settings', 'index.html#set');
  var r = document.getElementById('rail'), s = document.getElementById('shade'), t = function (on) { r.classList.toggle('open', on); s.classList.toggle('open', on); };
  var rb = document.getElementById('railBtn'); if (rb) rb.onclick = function () { t(true); r.tabIndex = -1; r.focus(); };
  s.onclick = function () { t(false); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') t(false); });
})();
