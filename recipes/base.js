// Injected into every scene page before it loads. A scene is any HTML page whose motion is
// CSS or element.animate() animations; the renderer pauses them and sets their time per frame.
(() => {
  const F = window.film, B = F.brand;
  const ease = { out: 'cubic-bezier(.16,1,.3,1)', inout: 'cubic-bezier(.76,0,.24,1)', back: 'cubic-bezier(.34,1.56,.64,1)' };
  const lum = h => { const n = parseInt(h.slice(1), 16); return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114; };
  const INK = '#0f0d0d', PAPER = '#faf7f4', on = c => lum(c) > 125 ? INK : '#ffffff';
  const look = F.scene.look || 'paper';
  const bg = { brand: B.color, ink: INK, paper: PAPER }[look] || look;
  const hl = look === 'brand' ? on(B.color) : B.color;
  // Share of the height that captions need at the bottom; recipes keep their text above it
  const safe = !F.captions?.length ? 0 : innerHeight > innerWidth ? .24 : .17, sounds = [];
  const vars = { safe: safe * 100 + 'vh', brand: B.color, 'on-brand': on(B.color), ink: INK, paper: PAPER, bg, fg: on(bg), hl, 'on-hl': on(hl) };
  const css = `:root{${Object.entries(vars).map(([k, v]) => `--${k}:${v}`).join(';')}}
@font-face{font-family:MR;font-weight:400 800;src:url(${F.fonts.bengali});unicode-range:U+0951-0952,U+0964-0965,U+0980-09FE,U+200C-200D,U+20B9,U+25CC}
@font-face{font-family:MR;font-weight:400 800;src:url(${F.fonts.latin})}
${B.font ? `@font-face{font-family:Brand;src:url("${B.font}")}` : ''}
*{box-sizing:border-box;margin:0;animation-play-state:paused!important}
html,body{width:100vw;height:100vh;overflow:hidden}
body{background:var(--bg);color:var(--fg);font:800 5vmin/1.1 ${B.font ? 'Brand,' : ''}MR,sans-serif}
.w{display:inline-block;overflow:hidden;padding:.16em .06em;margin:-.16em -.06em;vertical-align:top}.w>span{display:inline-block;position:relative}
.em>span{color:var(--on-hl);padding:0 .14em}.em i{position:absolute;inset:.02em 0;background:var(--hl);z-index:-1;border-radius:.08em;transform-origin:left}
.mr-cap{position:fixed;left:50%;bottom:${innerHeight > innerWidth ? 13 : 5}vh;translate:-50%;z-index:100;width:max-content;max-width:86vw;padding:.3em .7em .34em;border-radius:.5em;background:#0f0d0de6;color:#fff;font-size:${innerHeight > innerWidth ? 5.4 : 4.6}vmin;font-weight:700;line-height:1.3;text-align:center;visibility:hidden}.mr-cap span{padding:0 .14em;border-radius:.2em}
.mr-wipe{position:fixed;inset:-1px;z-index:99}`;
  const addCss = () => { const s = document.createElement('style'); s.textContent = css; document.documentElement.append(s); };
  if (document.documentElement) addCss();
  else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); addCss(); } }).observe(document, { childList: true });

  const rects = new WeakMap(); let list = [], hooks = [], own = [], build = null, last = '';
  const mr = window.mr = {
    ease, on, vars, safe, sounds,
    // A sound at t seconds, heard when the film has "effects": whoosh, hit, pop, click, ding
    sfx: (name, t) => { if (!['whoosh', 'hit', 'pop', 'click', 'ding'].includes(name)) throw Error(`no sound called ${name}`); sounds.push([name, t]); },
    scene: f => { build = f; },
    onSeek: f => hooks.push(f),
    anim: (el, frames, at, dur, e = 'out') => el.animate(frames, { delay: at * 1000, duration: Math.max(1, dur * 1000), fill: 'both', easing: ease[e] || e }),
    // "Ship it *now*": words wrapped in * are highlighted. Returns the moving inner spans.
    words(el, text) {
      el.textContent = '';
      const out = []; let em = false;
      for (const part of String(text).split('*')) {
        for (const w of part.split(/\s+/).filter(Boolean)) {
          const o = document.createElement('span'), s = document.createElement('span');
          o.className = em ? 'w em' : 'w'; s.textContent = w;
          if (em) s.append(document.createElement('i'));
          o.append(s); if (out.length) el.append(' '); el.append(o); out.push(s);
        }
        em = !em;
      }
      return out;
    },
    rise(el, text, at, dur, gap = .07) {
      mr.words(el, text).forEach((s, i) => {
        mr.anim(s, [{ transform: 'translateY(125%) rotate(6deg)' }, { transform: 'none' }], at + i * gap, dur);
        const b = s.querySelector('i'); if (b) mr.anim(b, [{ transform: 'scaleX(0)' }, { transform: 'none' }], at + i * gap + dur * .35, dur * .7);
      });
    },
    // Largest size (in vmin) at which the element's text fits its own box, or a height of h px.
    fit(el, max, min = 4.5, h = el.clientHeight) {
      const r = document.createRange(), c = getComputedStyle(el), masked = el.querySelector('.w') ? .34 : 0; r.selectNodeContents(el);
      const px = parseFloat(c.paddingLeft) * 2, py = h === el.clientHeight ? parseFloat(c.paddingTop) * 2 : 0;
      const over = () => { const b = r.getBoundingClientRect(), pad = parseFloat(el.style.fontSize) * Math.min(innerWidth, innerHeight) / 100 * masked; return b.height - pad > h - py || b.width - pad > el.clientWidth - px; };
      let s = max; el.style.fontSize = s + 'vmin';
      while (over() && s > min) { s = Math.max(min, s * .95); el.style.fontSize = s + 'vmin'; }
      if (over()) el.dataset.over = 1;
    },
    // One size for several one-line elements: the largest at which each fits its own width.
    fitAll(els, max, min = 3) {
      const over = () => els.filter(e => e.scrollWidth > e.clientWidth + 1), set = v => els.forEach(e => { e.style.fontSize = v + 'vmin'; });
      let s = max; set(s); while (over().length && s > min) set(s = Math.max(min, s * .95));
      over().forEach(e => { e.dataset.over = 1; });
    },
    bn: s => s.replace(/\d/g, d => String.fromCharCode(0x9e6 + +d)),
    smooth: p => { p = Math.max(0, Math.min(1, p)); return p * p * (3 - 2 * p); },
    // "$1,280" or "৯৬%": the number, and a formatter that keeps its symbols, commas, decimals and digits
    num(v) {
      const raw = String(v), bangla = /[০-৯]/.test(raw), [, pre, d, post] = raw.replace(/[০-৯]/g, c => c.charCodeAt(0) - 0x9e6).match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(\D*)$/), n = +d.replace(/,/g, ''), digits = d.split('.')[1]?.length ?? 0;
      const o = { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: d.includes(',') }, lang = /^\d{1,2}(,\d\d)+,\d{3}/.test(d) ? 'en-IN' : 'en-US';
      return { n, format: x => { const s = pre + x.toLocaleString(lang, o) + post; return bangla ? mr.bn(s) : s; } };
    },
    // Counts up to v and ends on exactly the text that was given.
    count(el, v, at, dur) {
      const f = mr.num(v); hooks.push(t => { const p = Math.max(0, Math.min(1, (t - at) / dur)); return el.textContent = p === 1 ? v : f.format(f.n * (1 - (1 - p) ** 4)); });
    },
    async ready() {
      const bad = [];
      const txt = JSON.stringify([F.scene, F.captions]) + B.name;
      await Promise.all(['400', '600', '800'].map(w => document.fonts.load(`${w} 40px MR`, txt + 'aক')));
      if (B.font) await document.fonts.load('40px Brand', txt).then(r => r.length || bad.push('brand font did not load'), () => bad.push('brand font did not load'));
      const imgs = () => Promise.all([...document.images].filter(i => i.getAttribute('src')).map(i => i.decode().catch(() => bad.push('image did not load: ' + (i.getAttribute('src') || '').split('/').pop()))));
      await imgs();
      if (build) await build(F.scene, F.sec);
      await imgs();
      for (const [c, k] of [[F.wipeIn, 0], [F.wipeOut, 1]]) if (c) {
        const d = document.createElement('div'); d.className = 'mr-wipe'; d.style.background = c; document.body.append(d);
        const t = Math.min(.36, F.sec * .2); if (k) mr.sfx('whoosh', F.sec - t);
        // Edges sit on whole pixels, also at half size: a blended edge differs slightly from run to run
        d.style[k ? 'top' : 'bottom'] = 'auto';
        mr.onSeek(t0 => {
          const p = Math.max(0, Math.min(1, k ? (t0 - F.sec + t) / t : t0 / (t * 1.3))), h = Math.round(innerHeight / 2 * (k ? p ** 4 : (1 - p) ** 5)) * 2;
          d.style.height = h + (h && 1) + 'px'; return h;
        });
      }
      const caps = (F.captions ?? []).map(([a, b, text]) => {
        const e = document.createElement('div'); e.className = 'mr-cap';
        const ws = text.split(' ').map((w, i) => { const s = document.createElement('span'); s.textContent = w; if (i) e.append(' '); e.append(s); return s; }), size = text.length + ws.length; let n = 0;
        document.body.append(e); if (e.offsetHeight > parseFloat(getComputedStyle(e).fontSize) * 3.4) e.dataset.over = 1;
        // "words": the word being said, estimated from its length because SRT only times whole lines
        return { a, b, e, ws: ws.map((s, i) => [s, a + (b - a) * n / size, a + (b - a) * (n += ws[i].textContent.length + 1) / size]) };
      });
      if (caps.length) mr.onSeek(t => caps.map(c => {
        const on = t >= c.a - 1e-6 && t < c.b - 1e-6; c.e.style.visibility = on ? 'visible' : 'hidden';
        if (!on || F.captionStyle !== 'words') return on;
        return c.ws.map(([s, a, b]) => { const now = t >= a - 1e-6 && t < b - 1e-6; s.style.background = now ? B.color : ''; s.style.color = now ? vars['on-brand'] : ''; return +now; }).join('');
      }).join());
      list = document.getAnimations(); list.forEach(a => a.pause());
      const kebab = k => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
      for (const a of list) if (!a.effect.pseudoElement) for (const f of a.effect.getKeyframes()) for (const k of Object.keys(f)) if (!['offset', 'computedOffset', 'easing', 'composite'].includes(k)) {
        const el = a.effect.target, p = kebab(k); if (!own.some(o => o[0] === el && o[1] === p)) own.push([el, p, el.style.getPropertyValue(p)]);
      }
      return bad;
    },
    // Returns false when nothing changed since the last call, so the frame can be reused.
    seek(t) {
      // Write each animated value as a plain style, then drop the animation. A running animation gets its
      // own layer, which Chrome redraws on its own schedule, so two renders would differ by a few pixels.
      for (const [el, p, v] of own) v ? el.style.setProperty(p, v) : el.style.removeProperty(p);
      list.forEach(a => { a.currentTime = t * 1000; });
      const sig = list.map(a => a.effect.getComputedTiming().progress).join(), flat = list.filter(a => !a.effect.pseudoElement);
      flat.forEach(a => a.commitStyles()); flat.forEach(a => a.cancel());
      const state = sig + hooks.map(h => h(t)).join();
      const same = state === last; last = state; return !same;
    },
    issues() {
      const out = [], W = innerWidth, H = innerHeight, cut = s => s.trim().slice(0, 28), cap = [...document.querySelectorAll('.mr-cap')].find(e => e.style.visibility === 'visible')?.getBoundingClientRect();
      for (const e of document.querySelectorAll('body *')) {
        if (e.dataset.over) out.push(`text too long: "${cut(e.textContent)}"`);
        if (e.closest('[data-bleed]') || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
        let o = 1; for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); o *= c.visibility === 'hidden' || c.display === 'none' ? 0 : +c.opacity; }
        const r = e.getBoundingClientRect();
        // Only text at rest and partly outside counts: fully outside means it is waiting to enter
        const was = rects.get(e); rects.set(e, r);
        const rest = was && Math.abs(was.left - r.left) + Math.abs(was.top - r.top) < 6, seen = r.right > 0 && r.bottom > 0 && r.left < W && r.top < H;
        if (o > .1 && rest && seen && (r.left < -2 || r.top < -2 || r.right > W + 2 || r.bottom > H + 2)) out.push(`text off frame: "${cut(e.textContent)}"`);
        if (cap && o > .1 && rest && !e.closest('.mr-cap') && r.right > cap.left && r.left < cap.right && r.bottom > cap.top + 2 && r.top < cap.bottom) out.push(`caption covers "${cut(e.textContent)}"`);
      }
      return out;
    },
  };
})();
