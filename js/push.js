/* Lectern: notifications on the student's phone, and on the teacher's own devices. */
(function () {
  'use strict';
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const able = () => !!(window.LecternApi && window.LecternApi.online && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const same = (a, b) => { const x = new Uint8Array(a || 0); return x.length === b.length && x.every((v, i) => v === b[i]); };
  const ready = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('Notifications could not be turned on. Please try again.')), 15000))]);
  async function join(call, token, ask) {
    const reg = await ready(), key = bytes(await (ask ? ask() : call('studentPushKey', token))); let sub = await reg.pushManager.getSubscription();
    if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 75000))]);
    return sub;
  }
  const news = async (call, token) => { await call('studentPushOn', token, (await join(call, token)).toJSON()); put('lx_push', 'on'); };
  const mineSub = async () => { const reg = await navigator.serviceWorker.getRegistration(); return reg && reg.pushManager.getSubscription(); };
  const words = () => { try { return JSON.parse(get('lx_wr')); } catch (e) { return null; } };
  // ---------- the teacher: a notification when a student writes. ask = LecternSync.ask, which signs in when needed ----------
  const tell = async (ask) => { const sub = await join(null, null, () => ask('teacherPushKey')); await ask('teacherPushOn', sub.toJSON()); put('lx_tpush', 'on'); return sub; };
  window.LecternTeacherPush = {
    state: () => (!able() ? 'none' : Notification.permission === 'denied' ? 'blocked' : Notification.permission === 'granted' && get('lx_tpush') === 'on' ? 'on' : 'off'),
    /** Must be called directly from a tap. Returns false if the browser said no. */
    async on(ask) {
      if ((await Notification.requestPermission()) !== 'granted') return false;
      try { await tell(ask); } catch (e) { throw /SESSION|sign in|online script/i.test(e && e.message) ? e : new Error('Notifications could not be turned on. Please try again.'); } return true;
    },
    async off(ask) { put('lx_tpush', null); const sub = await mineSub(); if (!sub) return; await Promise.all([get('lx_push') || words() ? null : sub.unsubscribe(), ask('teacherPushOff', sub.endpoint)]); },
    /** Once a day, and when the browser has a new address: the list online stays right. */
    async keep(ask) {
      if (this.state() !== 'on') return;
      try { const sub = await mineSub(), mark = (s) => new Date().toDateString() + '|' + s.endpoint.slice(-24); if (sub && get('lx_tpush_ok') === mark(sub)) return; put('lx_tpush_ok', mark(await tell(ask))); } catch (e) { /* next time */ }
    },
  };
  window.LecternPush = {
    /** 'none' this phone cannot, 'blocked' by the phone, 'on' or 'off'. */
    state: () => (!able() ? 'none' : Notification.permission === 'denied' ? 'blocked' : Notification.permission === 'granted' && get('lx_push') === 'on' ? 'on' : 'off'),
    /** Must be called directly from a tap: phones ask the question only then. */
    async on(call, token) {
      const p = await Notification.requestPermission(); if (p !== 'granted') return false;
      put('lx_push', 'wait');                                              // closed too early? Then it is finished the next time
      try { await news(call, token()); } catch (e) { throw /SESSION|SIGNED/.test(e && e.message) ? e : new Error('Notifications could not be turned on. Please try again.'); }
      return true;
    },
    async off(call, token) {
      put('lx_push', null);
      const sub = await mineSub(); if (!sub) return;
      await Promise.all([words() || get('lx_tpush') ? null : sub.unsubscribe(), call('studentPushOff', token, sub.endpoint).catch(() => {})]);
    },
    /** After signing in: this phone now belongs to this student. */
    async keep(call, token, sid) {
      this.keepWords(call, token, sid);
      if (this.state() !== 'on' && !(this.state() === 'off' && Notification.permission === 'granted' && get('lx_push') === 'wait')) return false;
      try {
        const reg = await ready(), sub = await reg.pushManager.getSubscription(), mark = (s) => sid + '|' + new Date().toDateString() + '|' + s.endpoint.slice(-24);
        if (sub && get('lx_push_ok') === mark(sub)) return false;               // once a day is enough
        await news(call, token); put('lx_push_ok', mark(await reg.pushManager.getSubscription())); return true;
      } catch (e) { return false; /* next time */ }
    },
    /** Signing out: the next person on this phone must not see them. The choice is remembered. */
    async leave(call, token) {
      if (!able()) return; const on = this.state() === 'on', w = words(); if (!on && !w) return;
      try { const sub = await mineSub(); if (!sub) return; await Promise.all([sub.unsubscribe(), on && call('studentPushOff', token, sub.endpoint).catch(() => {}), w && call('studentWordPlan', token, { off: sub.endpoint }).catch(() => {})]); } catch (e) { /* the phone removes it itself */ }
    },

    // Reminders for Daily words: a choice of its own. { day, remind } are hours, -1 is off.
    words: (sid) => { const w = words(); return able() && Notification.permission === 'granted' && w && w.sid === sid ? w : { day: -1, remind: -1 }; },
    can: () => (!able() ? 'none' : Notification.permission === 'denied' ? 'blocked' : 'yes'),
    /** Must be called directly from a tap. Returns false if the phone said no. */
    async setWords(call, token, sid, w) {
      const tk = token();
      if (w.day < 0 && w.remind < 0) { put('lx_wr', null); const sub = await mineSub(); if (sub) await Promise.all([this.state() === 'on' || get('lx_tpush') ? null : sub.unsubscribe(), call('studentWordPlan', tk, { off: sub.endpoint })]); return true; }
      if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return false;
      try { const sub = await join(call, tk); await call('studentWordPlan', tk, { day: w.day, remind: w.remind, tz: -new Date().getTimezoneOffset(), sub: sub.toJSON() }); }
      catch (e) { throw /SESSION|SIGNED|Unknown/.test(e && e.message) ? e : new Error('Notifications could not be turned on. Please try again.'); }
      put('lx_wr', JSON.stringify({ sid, day: w.day, remind: w.remind })); return true;
    },
    async keepWords(call, token, sid) {
      const w = this.words(sid); if (w.day < 0 && w.remind < 0) return;
      try { const old = await mineSub(), mark = (s) => [sid, new Date().toDateString(), new Date().getTimezoneOffset(), s.endpoint.slice(-24)].join('|'); if (old && get('lx_wr_ok') === mark(old)) return; const sub = await join(call, token); await call('studentWordPlan', token, { day: w.day, remind: w.remind, tz: -new Date().getTimezoneOffset(), sub: sub.toJSON() }); put('lx_wr_ok', mark(sub)); } catch (e) { /* next time */ }
    },
  };
})();
