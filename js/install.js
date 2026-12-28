/* Lectern: the "Add to Home Screen" card. It disappears once the app has been added. */
(function () {
  'use strict';
  const KEY = 'lectern-installed';
  const get = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const mark = (v) => { try { if (v) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } };
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  const inApp = () => ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia('(display-mode: ' + m + ')').matches && !document.fullscreenElement) || navigator.standalone === true;
  let ask = null; const boxes = [];

  function html() {
    if (inApp()) { mark(true); return ''; }                       // opened from the home screen
    if (ask) return '<div><b>Add Lectern to your home screen</b><p>Open it like any other app. There is nothing to download from a store.</p></div><button type="button" data-install="go">Add to Home Screen</button>';
    if (get() || !location.protocol.startsWith('http')) return '';
    if (ios) {
      if (!/Safari\//.test(ua) || /FBAN|FBAV|Instagram|Telegram/.test(ua)) return '<div><b>Add Lectern to your home screen</b><p>First open this page in <b>Safari</b>, then follow the steps shown there.</p></div>';
      return '<div><b>Add Lectern to your home screen</b><p>Press <b>Share</b> <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4M6 12v7h12v-7"/></svg>, then <b>Add to Home Screen</b>, then <b>Add</b>.</p></div><button type="button" data-install="done">I have added it</button>';
    }
    if (android && /Firefox|SamsungBrowser/.test(ua)) return '<div><b>Add Lectern to your home screen</b><p>Open the browser menu and choose <b>Add to Home screen</b>.</p></div><button type="button" data-install="done">I have added it</button>';
    return '';                                                    // Chrome tells us itself when it can be added, and stays silent once it has been
  }
  const draw = () => boxes.forEach((b) => { const h = html(); b.innerHTML = h; b.className = 'install'; b.hidden = !h; });

  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; mark(false); draw(); });
  addEventListener('appinstalled', () => { ask = null; mark(true); draw(); });
  addEventListener('storage', (e) => { if (e.key === KEY) draw(); });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-install]'); if (!b) return;
    if (b.dataset.install === 'done') { mark(true); draw(); return; }
    const p = ask; if (!p) return;
    p.prompt(); const r = await p.userChoice; ask = null;
    if (r && r.outcome === 'accepted') mark(true);
    draw();
  });
  const css = document.createElement('style');
  css.textContent = '.install{display:flex;gap:12px 18px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:#E4F0EC;border:1px solid #B9D8CE;border-radius:14px;padding:14px 16px;margin:0 0 14px;color:#182026}.install[hidden]{display:none}.install p{margin:3px 0 0;font-size:.92rem}.install>div{flex:1 1 220px}.install svg{width:20px;height:20px;vertical-align:-4px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.install button{border:0;border-radius:10px;background:#0F5C4D;color:#fff;font:600 1rem inherit;font-family:inherit;padding:10px 18px;min-height:44px;cursor:pointer}';
  document.head.append(css);
  window.LecternInstall = { mount(el) { for (let i = boxes.length; i--;) if (!boxes[i].isConnected) boxes.splice(i, 1); if (el && !boxes.includes(el)) boxes.push(el); draw(); }, inApp };
})();
