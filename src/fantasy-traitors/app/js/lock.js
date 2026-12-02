// Password lock for the published site. The data files ship encrypted (data/**.json.enc, AES-256-GCM, one
// PBKDF2-SHA256 key for all of them, see publish.py). This runs before the page's modules: it swaps every
// fetch of data/*.json for its .enc twin and decrypts it, waiting on the password screen the first time.
// Locally (plain data/*.json present, no data/key.json) it does nothing, so development is unchanged.
(() => {
  const STORE = 'ft-pw', realFetch = window.fetch.bind(window), dec = new TextDecoder();
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  let keyP = null;
  async function meta() { const r = await realFetch('data/key.json', { cache: 'no-store' }); return r.ok ? r.json() : null; }
  async function derive(pw, m) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(m.salt), iterations: m.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  }
  async function check(key, m) { await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(m.check.iv) }, key, b64(m.check.ct)); return key; }
  function ask(m) {
    return new Promise(resolve => {
      const show = () => {
        const wrap = document.createElement('div');
        wrap.className = 'ft-lock';
        wrap.innerHTML = '<form><h1>The Traitors Fantasy League</h1><span class="ft-lock-clue" role="img" aria-label="Password hint">😓</span><input type="password" placeholder="Password" autocomplete="current-password" aria-label="Password"><button type="submit">Enter</button><p class="ft-lock-err" hidden>Wrong password</p></form>';
        document.body.prepend(wrap);
        const f = wrap.querySelector('form'), inp = wrap.querySelector('input'), err = wrap.querySelector('.ft-lock-err');
        inp.focus();
        f.addEventListener('submit', async e => {
          e.preventDefault();
          try { const k = await check(await derive(inp.value, m), m); try { localStorage.setItem(STORE, inp.value); } catch {} wrap.remove(); resolve(k); }
          catch { err.hidden = false; inp.select(); }
        });
      };
      if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
    });
  }
  function key() {
    return keyP ??= (async () => {
      const m = await meta(); if (!m) return null;
      let saved = null; try { saved = localStorage.getItem(STORE); } catch {}
      if (saved) { try { return await check(await derive(saved, m), m); } catch {} }
      return ask(m);
    })();
  }
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (!/(^|\/)data\/.+\.json(\?|$)/.test(url) || /data\/key\.json/.test(url)) return realFetch(input, init);
    const k = await key(); if (!k) return realFetch(input, init);
    const r = await realFetch(url.replace(/\.json(\?|$)/, '.json.enc$1'), init); if (!r.ok) return r;
    const box = await r.json();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(box.iv) }, k, b64(box.ct));
    return new Response(dec.decode(plain), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
})();
