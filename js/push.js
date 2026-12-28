/* Lectern: notifications on the student's phone. */
(function () {
  'use strict';
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const able = () => !!(window.LecternApi && window.LecternApi.online && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const same = (a, b) => { const x = new Uint8Array(a || 0); return x.length === b.length && x.every((v, i) => v === b[i]); };
  const ready = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('Notifications could not be turned on. Please try again.')), 15000))]);
  async function join(call, token) {
    const reg = await ready(), key = bytes(await call('studentPushKey', token)); let sub = await reg.pushManager.getSubscription();
    if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 75000))]);
    await call('studentPushOn', token, sub.toJSON()); put('lx_push', 'on');
  }
  window.LecternPush = {
    /** 'none' this phone cannot, 'blocked' by the phone, 'on' or 'off'. */
    state: () => (!able() ? 'none' : Notification.permission === 'denied' ? 'blocked' : Notification.permission === 'granted' && get('lx_push') === 'on' ? 'on' : 'off'),
    /** Must be called directly from a tap: phones ask the question only then. */
    async on(call, token) {
      const p = await Notification.requestPermission(); if (p !== 'granted') return false;
      put('lx_push', 'wait');                                              // closed too early? Then it is finished the next time
      try { await join(call, token()); } catch (e) { throw /SESSION|SIGNED/.test(e && e.message) ? e : new Error('Notifications could not be turned on. Please try again.'); }
      return true;
    },
    async off(call, token) {
      put('lx_push', null);
      const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription(); if (!sub) return;
      await Promise.all([sub.unsubscribe(), call('studentPushOff', token, sub.endpoint).catch(() => {})]);
    },
    /** After signing in: this phone now belongs to this student. */
    async keep(call, token, sid) {
      if (this.state() !== 'on' && !(this.state() === 'off' && Notification.permission === 'granted' && get('lx_push') === 'wait')) return false;
      try {
        const reg = await ready(), sub = await reg.pushManager.getSubscription(), mark = (s) => sid + '|' + new Date().toDateString() + '|' + s.endpoint.slice(-24);
        if (sub && get('lx_push_ok') === mark(sub)) return false;               // once a day is enough
        await join(call, token); put('lx_push_ok', mark(await reg.pushManager.getSubscription())); return true;
      } catch (e) { return false; /* next time */ }
    },
    /** Signing out: the next person on this phone must not see them. The choice is remembered. */
    leave(call, token) { if (this.state() === 'on') this.off(call, token).catch(() => {}).then(() => put('lx_push', 'on')); },
  };
})();
