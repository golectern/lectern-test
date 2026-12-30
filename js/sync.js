/* Lectern: keeps one class list. Changes made under Class list and under Quizzes both reach the other side. */
(function () {
  'use strict';
  const KEY = 'lectern-class-v1', api = window.LecternApi;
  const read = () => { try { const r = localStorage.getItem(KEY); return r ? window.Logic.checkData(JSON.parse(r)) : window.sampleData(); } catch (e) { return null; } };
  let busy = null;
  async function now(token) {
    if (busy) return busy;
    busy = (async () => {
      const D = read(); if (!D) return;
      const T = await api.call('teacherClassList', token);
      if (D.demo && api.online) return;                        // invented students never go to the real list
      const m = window.Logic.mergeClass(D, T);
      if (m.push.courses.length || m.push.upsert.length || m.push.remove.length) await api.call('teacherSyncClass', token, m.push);
      localStorage.setItem(KEY, JSON.stringify(m.data));
    })();
    try { await busy; } finally { busy = null; }
  }
  let asking = null;
  function password() {
    return asking = asking || new Promise((ok, no) => {
      const d = document.createElement('dialog'); d.className = 'signin';
      d.innerHTML = '<form><h2>Teacher sign-in</h2><p class="muted">Your students\u2019 messages, assignments and check-in are kept online.</p><input type="text" name="username" autocomplete="username" value="Lectern teacher" hidden><label class="f">Password<input type="password" autocomplete="current-password" required></label>' + window.LecternStay.box() + '<p class="err" role="alert"></p><div class="row between"><button type="button" class="btn">Cancel</button><button class="btn pri">Sign in</button></div></form>';
      document.body.append(d); d.showModal();
      const f = d.querySelector('form'), i = d.querySelector('[type=password]'), end = (fn, v) => { asking = null; d.close(); d.remove(); fn(v); };
      d.querySelector('[type=button]').onclick = () => end(no, new Error('Sign in to use this.')); d.oncancel = (e) => { e.preventDefault(); end(no, new Error('Sign in to use this.')); };
      f.onsubmit = async (e) => {
        e.preventDefault(); e.stopPropagation(); const b = f.querySelector('.pri'); b.disabled = true;
        let dev = localStorage.getItem('lx_dev'); if (!dev) { dev = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('lx_dev', dev); }
        try { const r = await api.call('teacherLogin', i.value, dev); sessionStorage.setItem('lx_tt', r.token); window.LecternStay.after(r.token, d.querySelector('[data-stay]').checked); end(ok, r.token); } catch (x) { f.querySelector('.err').textContent = x.message; i.value = ''; i.focus(); b.disabled = false; }
      };
    });
  }
  window.LecternSync = {
    now,
    after(fn) { if (/^teacher(SaveStudent|RemoveStudent|ImportStudents|SaveCourse)$/.test(fn)) now(sessionStorage.getItem('lx_tt')).catch(() => {}); },
    /** Signs in when needed. Online it asks for your password once in each browser tab. */
    async token(again) {
      if (again) sessionStorage.removeItem('lx_tt');
      if (!api.online) return this.signIn();
      const t = sessionStorage.getItem('lx_tt'); if (t) return t;
      if (window.LecternStay.on()) { try { return await window.LecternStay.resume(); } catch (e) { if (!/SESSION_EXPIRED/.test(e.message)) throw e; } }
      return password();
    },
    /** Calls a teacher function, and signs in again if the session has ended. */
    async ask(fn, ...args) {
      try { return await api.call(fn, await this.token(), ...args); } catch (e) { if (!/SESSION_EXPIRED/.test(e.message)) throw e; return api.call(fn, await this.token(true), ...args); }
    },
    /** On this computer there is no password: the browser itself is the lock. */
    async signIn() {
      if (api.online) return sessionStorage.getItem('lx_tt');
      const D = read(); window.LecternEngine.start(!!(D && D.demo));
      const r = await api.call('teacherLogin', window.LecternEngine.password(), 'this-computer');
      sessionStorage.setItem('lx_tt', r.token);
      return r.token;
    },
  };
})();
