#!/usr/bin/env node
// Motion Replicator: film.json -> video, reference video -> shot list. No npm dependencies.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RATE, effectsTrack, findBeats } from './sound.mjs';

const RECIPES = join(dirname(fileURLToPath(import.meta.url)), '..', 'recipes');
const SIZES = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] };
const MAX_REF = 120, MAC = process.platform === 'darwin';
class Fail extends Error {}
const fail = m => { throw new Fail(m); };
const url = p => pathToFileURL(p).href;

// ---------- processes ----------
function run(bin, args, { input, onData } = {}) {
  return new Promise((ok, no) => {
    const p = spawn(bin, args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    const out = []; let err = '';
    p.stdout.on('data', d => onData ? onData(d) : out.push(d));
    p.stderr.on('data', d => { err = (err + d).slice(-60000); });
    p.on('error', e => no(new Fail(e.code === 'ENOENT' ? `${bin} is not installed or not on PATH` : e.message)));
    p.on('close', c => c ? no(new Fail(`${bin} failed: ${err.trim().split('\n').slice(-3).join(' | ')}`)) : ok({ out: Buffer.concat(out), err }));
    if (input) { p.stdin.on('error', () => {}); input(p.stdin); }
  });
}
// Only local files: a crafted "video" must not make FFmpeg open network addresses.
const LOCAL = ['-protocol_whitelist', 'file,pipe'];
async function info(file) {
  const { out } = await run('ffprobe', ['-v', 'error', ...LOCAL, '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=width,height,avg_frame_rate,nb_read_packets:format=duration', '-of', 'json', file]);
  const j = JSON.parse(out), s = j.streams?.[0] ?? fail(`no video stream in ${basename(file)}`), [a, b] = s.avg_frame_rate.split('/').map(Number);
  return { w: s.width, h: s.height, fps: b ? a / b : 0, frames: +s.nb_read_packets, sec: +j.format.duration };
}

// ---------- film.json ----------
const STYLE = { type: ['rise', 'slam', 'rows'], chart: ['bars', 'line', 'count'], list: ['check', 'number'] };
const SCENE = {
  type: { need: ['text'], may: ['style', 'in'] },
  screen: { need: ['image'], may: ['text', 'focus', 'zoom', 'click', 'note', 'in'] },
  logo: { need: [], may: ['text', 'image', 'name', 'in'] },
  chart: { need: ['data'], may: ['text', 'style', 'in'] },
  list: { need: ['items'], may: ['text', 'style', 'in'] },
  html: { need: ['file'], may: ['text', 'image', 'data'] },
};
// SRT text -> [start, end, text]; formatting tags are dropped
function srt(text) {
  const cues = [];
  for (const m of text.replace(/\r/g, '').matchAll(/(\d+):(\d\d):(\d\d)[,.](\d{3})\s*-->\s*(\d+):(\d\d):(\d\d)[,.](\d{3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|\n*$(?![\s\S]))/g)) {
    const [h, i, s, ms, H, I, S, MS] = m.slice(1, 9).map(Number), a = h * 3600 + i * 60 + s + ms / 1000, b = H * 3600 + I * 60 + S + MS / 1000, t = m[9].replace(/<[^>]*>|\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
    if (b <= a) fail(`cue at ${a} s ends before it starts`);
    if (t) cues.push([a, b, t]);
  }
  if (!cues.length) fail('no cues found, use the SRT format');
  cues.sort((a, b) => a[0] - b[0]).forEach((c, i) => { if (cues[i + 1] && c[1] > cues[i + 1][0]) c[1] = cues[i + 1][0]; });
  return cues;
}
function load(path) {
  const file = resolve(path ?? 'film.json');
  if (!existsSync(file)) fail(`not found: ${file}`);
  let film; try { film = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { fail(`${basename(file)} is not valid JSON: ${e.message}`); }
  const root = realpathSync(dirname(file)), bad = [];
  const asset = (p, where) => {
    if (typeof p !== 'string' || !p) return bad.push(`${where}: must be a file path`);
    const full = resolve(root, p);
    if (!existsSync(full)) return bad.push(`${where}: file not found: ${p}`);
    const rel = relative(root, realpathSync(full));
    if (rel.startsWith('..') || isAbsolute(rel)) return bad.push(`${where}: must be inside the film's folder: ${p}`);
    return full;
  };
  const only = (o, keys, where) => Object.keys(o).filter(k => !keys.includes(k)).forEach(k => bad.push(`${where}: unknown field "${k}" (allowed: ${keys.join(', ')})`));
  const num = (v, a, b, where) => (typeof v === 'number' && v >= a && v <= b) || bad.push(`${where}: must be a number from ${a} to ${b}`);
  only(film, ['size', 'fps', 'brand', 'music', 'effects', 'captions', 'scenes'], 'film');
  film.size ??= '16:9'; film.fps ??= 30;
  if (!SIZES[film.size]) bad.push(`size: use ${Object.keys(SIZES).join(', ')}`);
  if (!Number.isInteger(film.fps)) bad.push('fps: must be a whole number'); else num(film.fps, 12, 60, 'fps');
  const b = film.brand ?? {}; only(b, ['name', 'color', 'font'], 'brand');
  if (typeof b.name !== 'string' || !b.name.trim()) bad.push('brand.name: required');
  if (!/^#[0-9a-f]{6}$/i.test(b.color ?? '')) bad.push('brand.color: use #rrggbb');
  if (b.font) b.font = asset(b.font, 'brand.font');
  if (film.effects != null && typeof film.effects !== 'boolean') bad.push('effects: true or false');
  if (film.music != null) {
    const m = film.music = typeof film.music === 'object' ? film.music : { file: film.music };
    only(m, ['file', 'from', 'volume', 'beat'], 'music'); m.file = asset(m.file, 'music.file');
    num(m.from ??= 0, 0, 3600, 'music.from'); num(m.volume ??= .8, 0, 1, 'music.volume'); if (typeof (m.beat ??= true) !== 'boolean') bad.push('music.beat: true or false');
  }
  if (film.captions != null) {
    const c = film.captions = typeof film.captions === 'object' ? film.captions : { file: film.captions };
    only(c, ['file', 'style'], 'captions'); c.file = asset(c.file, 'captions.file'); if (!['plain', 'words'].includes(c.style ??= 'plain')) bad.push('captions.style: plain or words');
    if (c.file) try { c.cues = srt(readFileSync(c.file, 'utf8')); } catch (e) { bad.push(`captions: ${e.message}`); }
  }
  if (!Array.isArray(film.scenes) || !film.scenes.length) bad.push('scenes: need at least one');
  else film.scenes.forEach((s, i) => {
    const at = `scene ${i + 1}`, spec = SCENE[s?.use];
    if (!spec) return bad.push(`${at}: use must be one of ${Object.keys(SCENE).join(', ')}`);
    only(s, ['use', 'sec', 'look', 'enter', ...spec.need, ...spec.may], at);
    num(s.sec, .3, 30, `${at} sec`);
    spec.need.forEach(k => s[k] == null || s[k] === '' ? bad.push(`${at}: ${s.use} needs "${k}"`) : 0);
    for (const k of ['text', 'note']) if (s[k] != null && typeof s[k] !== 'string') bad.push(`${at} ${k}: must be text`);
    if (s.look != null && !/^(brand|ink|paper|#[0-9a-f]{6})$/i.test(s.look)) bad.push(`${at} look: brand, ink, paper or #rrggbb`);
    if (s.enter != null && !['cut', 'wipe'].includes(s.enter)) bad.push(`${at} enter: cut or wipe`);
    if (s.style != null && STYLE[s.use] && !STYLE[s.use].includes(s.style)) bad.push(`${at} style: ${STYLE[s.use].join(', ')}`);
    if (s.use === 'chart' && s.data != null) {
      const [a, b] = s.style === 'count' ? [1, 4] : [2, 8];
      if (!Array.isArray(s.data) || s.data.length < a || s.data.length > b) bad.push(`${at} data: ${a} to ${b} pairs like ["Mon", 12]`);
      else s.data.forEach(d => {
        if (!Array.isArray(d) || d.length !== 2 || typeof d[0] !== 'string' || !['string', 'number'].includes(typeof d[1]) || !/^\D*\d[\d,]*(\.\d+)?\D*$/.test(String(d[1]).replace(/[০-৯]/g, 0))) bad.push(`${at} data: each is ["label", value], and a value holds one number, like 12 or "$1,280"`);
        else if (s.style !== 'count' && /[-−]\D*\d/.test(d[1])) bad.push(`${at} data: ${s.style ?? 'bars'} cannot show negative values`);
      });
    }
    if (s.use === 'list' && s.items != null && !(Array.isArray(s.items) && s.items.length > 1 && s.items.length < 7 && s.items.every(x => typeof x === 'string' && x.trim()))) bad.push(`${at} items: 2 to 6 texts`);
    if (s.in != null) num(s.in, .05, 5, `${at} in`);
    if (s.zoom != null) num(s.zoom, 1, 4, `${at} zoom`);
    if (s.focus != null && !(Array.isArray(s.focus) && s.focus.length === 2 && s.focus.every(v => v >= 0 && v <= 1))) bad.push(`${at} focus: [x, y] from 0 to 1`);
    for (const k of ['image', 'file']) if (s[k]) s[k] = asset(s[k], `${at} ${k}`);
  });
  if (bad.length) fail([...new Set(bad)].slice(0, 12).join('\n'));
  const work = join(root, '.motion'); remember(file, work);
  return { film, file, root, work };
}

// ---------- undo: every film that passed the checks above, newest last ----------
const past = (file, work) => join(work, `history-${basename(file)}`);
function history(file, work) { try { const h = JSON.parse(readFileSync(past(file, work), 'utf8')); if (Array.isArray(h.list) && h.list[h.at] != null) return h; } catch {} return { at: -1, list: [] }; }
const keep = (file, work, h) => { mkdirSync(work, { recursive: true }); writeFileSync(past(file, work), JSON.stringify(h)); };
function remember(file, work) {
  const now = readFileSync(file, 'utf8'), h = history(file, work); if (h.list[h.at] === now) return h;
  h.list = [...h.list.slice(0, h.at + 1), now].slice(-50); h.at = h.list.length - 1; keep(file, work, h); return h;
}
function step(path, by) {
  const file = resolve(path ?? 'film.json'); if (!existsSync(file)) fail(`not found: ${file}`);
  const work = join(realpathSync(dirname(file)), '.motion'), now = readFileSync(file, 'utf8'), h = remember(file, work), next = h.list[h.at + by];
  if (next == null) fail(by < 0 ? 'nothing to undo' : 'nothing to redo');
  h.at += by; keep(file, work, h); writeFileSync(file, next);
  const scenes = t => { try { return JSON.parse(t).scenes ?? []; } catch { return []; } }, a = scenes(now), b = scenes(next), diff = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) diff.push(i + 1);
  console.log(`${by < 0 ? 'undone' : 'redone'}: version ${h.at + 1} of ${h.list.length}, ${diff.length ? `changed scene ${diff.join(', ')}` : 'scenes unchanged'}`);
}

const fonts = Object.fromEntries(['bengali', 'latin'].map(k => [k, 'data:font/woff2;base64,' + readFileSync(join(RECIPES, `font-${k}.woff2`)).toString('base64')]));
// Music is measured once, then every cut moves to the nearest beat. The film's total length stays.
async function onBeat(job) {
  const { film, work } = job, m = film.music; if (!m) return job;
  const { out } = await run('ffprobe', ['-v', 'error', ...LOCAL, '-select_streams', 'a:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', m.file]), j = JSON.parse(out);
  if (!j.streams?.length) fail(`music: no sound in ${basename(m.file)}`);
  const total = film.scenes.reduce((a, s) => a + s.sec, 0); m.sec = +j.format.duration;
  if (!(m.from < m.sec - .5)) fail(`music.from: the file is only ${m.sec.toFixed(1)} s long`);
  job.note = m.sec - m.from < total - .05 ? '\nmusic is shorter than the film, so it repeats' : '';
  if (!m.beat) return job;
  const st = statSync(m.file), id = [m.file, st.size, st.mtimeMs, m.from, Math.ceil(total)].join('|'), memo = join(work, 'beats.json'); let b;
  try { b = JSON.parse(readFileSync(memo, 'utf8')); } catch {}
  if (b?.id !== id) {
    const pcm = (await run('ffmpeg', ['-v', 'error', ...LOCAL, '-ss', m.from, '-t', Math.ceil(total) + 8, '-i', m.file, '-map', '0:a:0', '-ac', '1', '-ar', RATE, '-f', 'f32le', '-'])).out;
    b = { id, ...findBeats(new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~3)))) }; writeFileSync(memo, JSON.stringify(b));
  }
  if (!b.beats) { job.note += '\nno clear beat in the music, cuts left as written'; return job; }
  const loop = m.sec - m.from, beats = []; for (let o = 0; o < total; o += loop) beats.push(...b.beats.filter(x => x < loop).map(x => x + o));
  const step = 60 / b.bpm, cuts = [0]; let t = 0;
  film.scenes.slice(0, -1).forEach(s => { t += s.sec; const ok = beats.filter(x => x - cuts.at(-1) >= .3 && x < total - .3), near = ok.reduce((a, x) => Math.abs(x - t) < Math.abs(a - t) ? x : a, Infinity); cuts.push(Math.abs(near - t) <= step * .75 ? near : Math.max(t, cuts.at(-1) + .3)); });
  cuts.push(total);
  if (cuts.some((c, i) => i && c - cuts[i - 1] < .29)) { job.note += '\nscenes are too short to follow the beat, cuts left as written'; return job; }
  film.scenes.forEach((s, i) => { s.sec = cuts[i + 1] - cuts[i]; s.beat = beats.some(x => Math.abs(x - cuts[i]) < .03) ? step : undefined; });
  job.note += `\nmusic: ${b.bpm} bpm, cuts moved to the beat at ${cuts.slice(1, -1).map(c => c.toFixed(2)).join(', ') || 'none'} s`;
  return job;
}

const base = readFileSync(join(RECIPES, 'base.js'), 'utf8');
// What each scene page receives. Frame numbers come from the running total, so rounding never drifts.
function plan({ film }) {
  const { fps, scenes, brand } = film; let t = 0;
  const wipe = i => i > 0 && i < scenes.length && (scenes[i].enter ?? 'wipe') === 'wipe'
    ? [scenes[i - 1], scenes[i]].some(s => s.look === 'brand' || s.use === 'logo') ? '#0f0d0d' : brand.color : null;
  return scenes.map((s, i) => {
    const from = Math.round(t * fps); t += s.sec; const frames = Math.round(t * fps) - from, start = from / fps, end = start + frames / fps;
    const page = s.use === 'html' ? s.file : join(RECIPES, `${s.use}.html`), files = [s.image, brand.font].filter(Boolean);
    const data = { brand: { ...brand, ...(brand.font && { font: url(brand.font) }) }, scene: { ...s, beat: undefined, ...(s.image && { image: url(s.image) }), file: undefined }, sec: frames / fps, wipeIn: wipe(i), wipeOut: wipe(i + 1), beat: s.beat,
      captions: film.captions?.cues.filter(c => c[0] < end && c[1] > start).map(([a, b, x]) => [a - start, b - start, x]), captionStyle: film.captions?.style };
    // A custom page may use any neighbouring file, so its whole folder counts towards the cache key
    if (s.use === 'html') for (const f of readdirSync(dirname(page), { withFileTypes: true })) if (f.isFile()) files.push(join(dirname(page), f.name));
    const key = createHash('sha256').update(JSON.stringify([data, frames, fps, film.size, base]) + readFileSync(page, 'utf8'));
    for (const f of files) { const st = statSync(f); key.update(f + st.size + st.mtimeMs); }
    return { i, page, start, frames, data, key: key.digest('hex').slice(0, 20) };
  });
}

// ---------- Chrome over its debugging socket ----------
function chromePath() {
  const e = process.env, list = [e.MR_CHROME,
    ...[e.PROGRAMFILES, e['PROGRAMFILES(X86)'], e.LOCALAPPDATA].filter(Boolean).flatMap(d => [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')]),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return list.find(p => p && existsSync(p)) ?? fail('Chrome or Edge not found. Install one, or set MR_CHROME to its path.');
}
async function browser() {
  const dir = mkdtempSync(join(tmpdir(), 'mr-'));
  const p = spawn(chromePath(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb', '--disable-extensions',
    // Same pixels on every run: software raster, and never a partly reused tile
    '--disable-gpu-rasterization', '--disable-partial-raster',
    ...(MAC ? ['--disable-gpu'] : []),
    '--host-resolver-rules=MAP * ~NOTFOUND', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const kill = () => p.kill(); process.on('exit', kill);
  const ws = new WebSocket(await new Promise((ok, no) => {
    let b = ''; const t = setTimeout(() => no(new Fail('Chrome did not start within 30 s')), 30000);
    p.on('error', e => no(new Fail(e.message))); p.on('exit', c => no(new Fail(`Chrome closed at start (code ${c})`)));
    p.stderr.on('data', d => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) { clearTimeout(t); ok(m[0]); } });
  }));
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Fail('could not connect to Chrome')); });
  let id = 0; const wait = new Map(), on = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const [ok, no] = wait.get(d.id); wait.delete(d.id); d.error ? no(new Fail(`Chrome: ${d.error.message}`)) : ok(d.result); } else on.get(d.sessionId)?.(d); };
  ws.onclose = () => wait.forEach(([, no]) => no(new Fail('Chrome closed unexpectedly')));
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const t = setTimeout(() => no(new Fail('Chrome stopped answering. Run the same command again: finished scenes are kept.')), 45000), end = g => v => { clearTimeout(t); g(v); };
    wait.set(++id, [end(ok), end(no)]); ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return {
    async close() {
      const gone = new Promise(r => p.once('exit', r)); send('Browser.close').catch(() => {}); await Promise.race([gone, new Promise(r => setTimeout(r, 4000))]); kill(); process.off('exit', kill);
      try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
    },
    // Opens one scene, ready to seek.
    async scene(sc, [w, h], scale) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), q = (m, a) => send(m, a, sessionId), errors = [];
      let loaded; const load = new Promise(r => { loaded = r; });
      on.set(sessionId, d => { if (d.method === 'Page.loadEventFired') loaded(); if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] ?? 'script error'); });
      const js = async expression => { const r = await q('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) fail(`scene ${sc.i + 1}: ${r.exceptionDetails.exception?.description?.split('\n')[0] ?? 'script error'}`); return r.result.value; };
      await q('Page.enable'); await q('Runtime.enable');
      // Only one tab is in front; in the others img.decode() never answers unless each believes it is
      await q('Emulation.setFocusEmulationEnabled', { enabled: true });
      await q('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false });
      await q('Page.addScriptToEvaluateOnNewDocument', { source: `window.film=${JSON.stringify({ ...sc.data, fonts })};\n${base}` });
      await q('Page.navigate', { url: url(sc.page) });
      await Promise.race([load, new Promise((_, no) => setTimeout(() => no(new Fail(`scene ${sc.i + 1}: page did not load in 20 s`)), 20000).unref())]);
      const bad = await js('mr.ready()'); let shot;
      const take = async () => Buffer.from((await q('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true, captureBeyondViewport: false })).data, 'base64');
      return {
        bad: [...bad, ...errors], js,
        async at(t) {
          if (!await js(`mr.seek(${t})`) && shot) return shot;
          shot = await take();
          // On a busy Mac, Chrome sometimes returns a frame with pieces in the wrong place: keep it only when a second picture is the same
          for (let i = 0, last; MAC && i < 6 && !(last?.equals(shot)); i++) { last = shot; shot = await take(); }
          return shot;
        },
        close: () => { on.delete(sessionId); return send('Target.closeTarget', { targetId }); },
      };
    },
  };
}
const pool = async (list, n, f) => { const q = [...list]; await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await f(q.shift()); })); };

// ---------- commands ----------
const late = ({ film }) => { const end = film.scenes.reduce((a, s) => a + s.sec, 0), n = film.captions?.cues.filter(c => c[1] > end + .1).length; return n ? `\n${n} captions run past the end of the film (${end.toFixed(1)} s)` : ''; };
async function inspect(chrome, job, scenes, size) {
  const issues = [];
  await pool(scenes, 2, async sc => {
    const p = await chrome.scene(sc, size, .25);
    p.bad.forEach(b => issues.push([sc.i, b]));
    for (const k of [.45, .47, .78, .8]) (await p.js(`mr.seek(${sc.data.sec * k}), mr.issues()`)).forEach(b => issues.push([sc.i, b]));
    await p.close();
  });
  return [...new Set(issues.sort((a, b) => a[0] - b[0]).map(([i, m]) => `scene ${i + 1}: ${m}`))];
}
const tile = (frames, out, cols, width) => run('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', '-', '-vf', `scale=${width}:-2,pad=iw+8:ih+8:4:4:gray,tile=${cols}x${Math.ceil(frames.length / cols)}:color=gray`, '-frames:v', '1', '-q:v', '4', out], { input: s => { frames.forEach(f => s.write(f)); s.end(); } });

const cmd = {
  async doctor() {
    const rows = []; let ok = true;
    const t = async (n, f) => { try { rows.push(`ok   ${n}: ${await f()}`); } catch (e) { ok = false; rows.push(`MISS ${n}: ${e.message}`); } };
    await t('Node', () => +process.versions.node.split('.')[0] >= 22 ? process.versions.node : fail(`${process.versions.node}, need 22 or newer`));
    await t('Browser', chromePath);
    for (const b of ['ffmpeg', 'ffprobe']) await t(b, async () => (await run(b, ['-version'])).out.toString().split(' ')[2]);
    console.log(rows.join('\n')); if (!ok) process.exitCode = 1;
  },

  async check(path) {
    const job = await onBeat(load(path)), scenes = plan(job), chrome = await browser();
    try {
      const bad = await inspect(chrome, job, scenes, SIZES[job.film.size]);
      if (bad.length) fail(bad.slice(0, 12).join('\n'));
      console.log(`ok: ${scenes.length} scenes, ${(scenes.reduce((a, s) => a + s.frames, 0) / job.film.fps).toFixed(1)} s, ${job.film.size}${job.note ?? ''}${late(job)}`);
    } finally { await chrome.close(); }
  },

  undo: path => step(path, -1),
  redo: path => step(path, 1),

  async sheet(path, o) {
    const job = await onBeat(load(path)), all = plan(job), only = o.only?.split(',').map(Number), scenes = only ? all.filter(s => only.includes(s.i + 1)) : all;
    if (only && (!scenes.length || scenes.length !== new Set(only).size)) fail(`--only: use scene numbers from 1 to ${all.length}, like 2 or 2,3`);
    const at = only ? [.1, .3, .55, .85] : [.3, .75], size = SIZES[job.film.size], shots = [], chrome = await browser();
    try {
      const bad = await inspect(chrome, job, scenes, size);
      await pool(scenes, 2, async sc => { const p = await chrome.scene(sc, size, .25); const f = shots[scenes.indexOf(sc)] = []; for (const k of at) f.push(await p.at(sc.data.sec * k)); await p.close(); });
      mkdirSync(job.work, { recursive: true }); const out = join(job.work, 'sheet.jpg'), wide = size[0] > size[1];
      await tile(shots.flat(), out, wide ? 4 : 8, wide ? 320 : 180);
      console.log(`sheet: ${out}\norder: left to right, ${at.length} frames per scene (${at.map(k => Math.round(k * 100) + '%').join(', ')})${job.note ?? ''}${late(job)}${bad.length ? `\nFIX before render:\n${bad.slice(0, 10).join('\n')}` : ''}`);
      if (bad.length) process.exitCode = 1;
    } finally { await chrome.close(); }
  },

  async render(path, o) {
    const t0 = performance.now(), job = await onBeat(load(path)), { film, work, root } = job, scenes = plan(job), size = SIZES[film.size], scale = o.draft ? .5 : 1;
    const out = resolve(o.o ?? join(root, 'out', `${basename(job.file, '.json')}${o.draft ? '-draft' : ''}.mp4`)), kind = extname(out).toLowerCase();
    if (!['.mp4', '.webm', '.gif'].includes(kind)) fail('output must end in .mp4, .webm or .gif'); mkdirSync(dirname(out), { recursive: true });
    const cache = join(work, 'cache'); mkdirSync(cache, { recursive: true });
    const seg = sc => join(cache, `${sc.key}-${o.draft ? 'd' : 'f'}.mp4`);
    const sfx = sc => join(cache, `${sc.key}.json`), todo = scenes.filter((s, i) => scenes.findIndex(x => x.key === s.key) === i).filter(s => o.fresh || !existsSync(seg(s)) || !existsSync(sfx(s))).sort((a, b) => b.frames - a.frames);
    if (todo.length) {
      const chrome = await browser();
      try {
        const bad = await inspect(chrome, job, todo, size); if (bad.length) fail(`not rendered:\n${bad.slice(0, 12).join('\n')}`);
        await pool(todo, Math.max(1, Math.min(3, cpus().length >> 1)), async sc => {
          const p = await chrome.scene(sc, size, scale), part = seg(sc).replace(/\.mp4$/, `.${process.pid}.part.mp4`); let err;
          try {
            await run('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', film.fps, '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', o.draft ? 'ultrafast' : 'veryfast', '-crf', o.draft ? '24' : '17', '-threads', '2',
              '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-video_track_timescale', '90000', part], {
              input: async s => { try { for (let f = 0; f < sc.frames; f++) if (!s.write(await p.at(f / film.fps))) await new Promise(r => { const go = () => { s.off('drain', go); s.off('close', go); r(); }; s.on('drain', go); s.on('close', go); }); } catch (e) { err = e; } s.end(); },
            }).catch(e => { throw err ?? e; });
            if (err) throw err;
            writeFileSync(sfx(sc), JSON.stringify(await p.js('mr.sounds')));
            renameSync(part, seg(sc));
          } finally { rmSync(part, { force: true }); await p.close().catch(() => {}); }
        });
      } finally { await chrome.close(); }
    }
    const now = new Date(); scenes.forEach(s => utimesSync(seg(s), now, now));
    const want = scenes.reduce((a, s) => a + s.frames, 0), sec = want / film.fps, list = join(cache, `list-${process.pid}.txt`), wav = join(cache, `fx-${process.pid}.wav`);
    writeFileSync(list, scenes.map(s => `file '${basename(seg(s))}'`).join('\n'));
    // Sound: the music at one loudness, the effects on top, never clipping
    const events = film.effects ? scenes.flatMap(s => JSON.parse(readFileSync(sfx(s), 'utf8')).map(([n, t]) => [n, s.start + t])).filter(e => e[1] < sec) : [], m = film.music, sound = kind !== '.gif' && !!(m || events.length);
    const ins = [], mix = []; let k = 1;
    if (sound && m) { ins.push(...LOCAL, '-i', m.file); mix.push(`[${k++}:a:0]atrim=start=${m.from},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo${m.sec - m.from < sec ? `,aloop=loop=-1:size=${Math.floor((m.sec - m.from) * 48000)}` : ''},atrim=end=${sec},loudnorm=I=-16:TP=-1.5,aresample=48000,volume=${m.volume},afade=t=out:st=${Math.max(0, sec - 1.2)}:d=1.2[a${k}]`); }
    if (sound && events.length) { writeFileSync(wav, effectsTrack(events, sec)); ins.push('-i', wav); mix.push(`[${k++}:a]aformat=channel_layouts=stereo,volume=0.8[a${k}]`); }
    if (sound) mix.push(`${mix.map((_, i) => `[a${i + 2}]`).join('')}amix=inputs=${mix.length}:normalize=0,alimiter=limit=0.9:level=false,apad,atrim=end=${sec}[a]`);
    const video = {
      '.mp4': ['-c:v', 'copy', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k'],
      '.webm': ['-c:v', 'libvpx-vp9', '-crf', o.draft ? '40' : '31', '-b:v', '0', '-row-mt', '1', '-cpu-used', o.draft ? '8' : '4', '-deadline', 'good', '-c:a', 'libopus', '-b:a', '128k'],
      '.gif': ['-vf', `fps=15,scale=${size[0] >= size[1] ? '640:-2' : '-2:640'}:flags=lanczos,split[x][y];[x]palettegen=max_colors=128[p];[y][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`],
    }[kind];
    try { await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...ins, ...(sound ? ['-filter_complex', mix.join(';'), '-map', '0:v', '-map', '[a]'] : ['-an']), ...video, out]); } finally { rmSync(list, { force: true }); rmSync(wav, { force: true }); }
    // Keep the cache small: newest 60 scenes
    const names = readdirSync(cache), old = names.filter(f => f.endsWith('.mp4')).sort((a, b) => statSync(join(cache, b)).mtimeMs - statSync(join(cache, a)).mtimeMs), live = new Set(old.splice(0, 60).map(f => f.slice(0, 20)));
    [...old, ...names.filter(f => f.endsWith('.json') && !live.has(f.slice(0, 20)))].forEach(f => rmSync(join(cache, f), { force: true }));
    // Trust the finished file, not the exit codes
    const got = await info(out), bad = [], mb = statSync(out).size / 1e6;
    if (kind === '.gif' ? Math.abs(got.sec - sec) > .15 : got.frames !== want) bad.push(kind === '.gif' ? `${got.sec} s, expected ${sec} s` : `frames ${got.frames}, expected ${want}`);
    if (kind !== '.gif' && (got.w !== size[0] * scale || got.h !== size[1] * scale)) bad.push(`size ${got.w}x${got.h}`);
    const { err } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', out, '-vf', 'scale=480:-2,blackdetect=d=0.3:pix_th=0.02,freezedetect=n=0.0003:d=2', ...(sound ? ['-af', 'volumedetect'] : []), '-f', 'null', '-']);
    const warn = [...err.matchAll(/black_start:([\d.]+)/g)].map(m => `black from ${m[1]} s`).concat([...err.matchAll(/freeze_start: ([\d.]+)/g)].map(m => `no motion from ${m[1]} s`));
    if (sound) { const peak = err.match(/max_volume: (-?[\d.]+)/); if (!peak) bad.push('no sound in it'); else if (+peak[1] < -45) warn.push('almost silent'); }
    if (kind === '.gif' && mb > 10) warn.push('GIF over 10 MB, many sites refuse that: use MP4 or WebM');
    if (bad.length) fail(`file is wrong: ${bad.join('; ')}`);
    console.log(`video: ${out}\n${got.w}x${got.h}, ${got.frames} frames, ${sec.toFixed(2)} s, ${mb.toFixed(1)} MB, ${sound ? `sound: ${[m && 'music', events.length && `${events.length} effects`].filter(Boolean).join(' + ')}` : 'silent'}\nrendered ${todo.length} of ${scenes.length} scenes in ${((performance.now() - t0) / 1000).toFixed(0)} s${job.note ?? ''}${late(job)}${warn.length ? `\nlook at: ${warn.slice(0, 5).join('; ')}` : ''}`);
  },

  async probe(path) {
    const { ref, out } = await probe(path ?? fail('which video?'), resolve('.motion'));
    console.log(`${ref.w}x${ref.h}, ${ref.fps} fps, ${ref.sec} s, ${ref.shots.length} shots${ref.trimmed ? ` (first ${MAX_REF} s only)` : ''}\nn:sec/settle/motion/colour`);
    const rows = ref.shots.map((s, i) => `${i + 1}:${s.sec}/${s.settle}/${s.motion}/${s.color}`), per = Math.max(2, Math.ceil(rows.length / 9));
    for (let i = 0; i < rows.length; i += per) console.log(rows.slice(i, i + per).join('  '));
    console.log(`sheet: ${out}\norder: left to right, 1 frame per shot`);
  },

  async diff(a, b) {
    if (!a || !b) fail('usage: diff <reference> <video>');
    const work = resolve('.motion'), A = await probe(a, work, 'ref'), B = await probe(b, work, 'mine');
    const cuts = r => r.ref.shots.slice(1).map(s => s.at), mine = cuts(B), tol = 2 / Math.min(A.ref.fps, B.ref.fps) + .001;
    const miss = cuts(A).filter(t => { const i = mine.findIndex(x => Math.abs(x - t) <= tol); if (i >= 0) mine.splice(i, 1); return i < 0; });
    const total = A.ref.shots.length - 1;
    console.log(`cuts matched: ${total - miss.length} of ${total} (within 2 frames)\nlength: ${A.ref.sec} s reference, ${B.ref.sec} s yours${miss.length ? `\nmissing at: ${miss.slice(0, 12).join(', ')} s` : ''}${mine.length ? `\nextra at: ${mine.slice(0, 12).join(', ')} s` : ''}\nsheets: ${A.out} | ${B.out}`);
  },
};

// ---------- reference analysis ----------
async function probe(path, work, name = 'ref') {
  const file = resolve(path); if (!existsSync(file)) fail(`not found: ${file}`);
  const v = await info(file), fps = v.fps > 0 && v.fps <= 61 ? Math.round(v.fps * 1000) / 1000 : 30, W = 64, H = 36, N = W * H * 3;
  // Every frame, shrunk to 64x36, compared with the one before it
  const diff = [], small = []; let rest = Buffer.alloc(0), prev = null;
  await run('ffmpeg', ['-v', 'error', ...LOCAL, '-t', MAX_REF, '-i', file, '-map', '0:v:0', '-vf', `fps=${fps},scale=${W}:${H}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], {
    onData(d) {
      rest = Buffer.concat([rest, d]); let o = 0;
      for (; rest.length - o >= N; o += N) { const f = Buffer.from(rest.subarray(o, o + N)); let s = 0; if (prev) for (let i = 0; i < N; i++) s += Math.abs(f[i] - prev[i]); diff.push(s / N); small.push(f); prev = f; }
      rest = rest.subarray(o);
    },
  });
  if (!small.length) fail('no frames could be read');
  // A cut is a one-frame spike: far above the frames around it, and at least twice both
  // direct neighbours, which a fast zoom or slide never is
  const cuts = [0];
  for (let i = 1; i < diff.length; i++) {
    const near = diff.slice(Math.max(1, i - 6), i + 7), mean = near.length > 1 ? (near.reduce((a, b) => a + b, 0) - diff[i]) / (near.length - 1) : 0;
    if (diff[i] > 9 && diff[i] > 2.6 * mean && diff[i] > 2 * Math.max(diff[i - 1], diff[i + 1] ?? 0) && i - cuts.at(-1) >= 3) cuts.push(i);
  }
  const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
  const shots = cuts.map((c, k) => {
    const end = cuts[k + 1] ?? diff.length, d = diff.slice(c + 1, end), peak = Math.max(0, ...d), avg = d.reduce((a, b) => a + b, 0) / (d.length || 1);
    let q = d.length; while (q && d[q - 1] < Math.max(.4, peak * .15)) q--;
    // Most common coarse colour in the settled part of the shot, averaged back to a real one
    const f = small[Math.min(end - 1, c + Math.floor((end - c) * .7))], bins = new Map();
    for (let i = 0; i < N; i += 3) { const key = f[i] >> 5 << 6 | f[i + 1] >> 5 << 3 | f[i + 2] >> 5, b = bins.get(key) ?? [0, 0, 0, 0]; b[0]++; for (let j = 0; j < 3; j++) b[j + 1] += f[i + j]; bins.set(key, b); }
    const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0], color = '#' + top.slice(1).map(x => Math.round(x / top[0]).toString(16).padStart(2, '0')).join('');
    return { at: r3(c / fps), sec: r3((end - c) / fps), settle: r2(q / fps), motion: avg < .25 ? 'still' : q < d.length * .6 ? 'snap' : avg > 4 ? 'busy' : 'steady', color };
  });
  const ref = { fps, w: v.w, h: v.h, sec: r2(diff.length / fps), trimmed: v.sec > MAX_REF + 1, shots };
  mkdirSync(work, { recursive: true }); writeFileSync(join(work, `${name}.json`), JSON.stringify(ref));
  const show = shots.length > 30 ? shots.filter((_, i) => i % Math.ceil(shots.length / 30) === 0) : shots, out = join(work, `${name}-sheet.jpg`), pics = [];
  await pool(show.map((s, i) => [s, i]), 3, async ([s, i]) => { pics[i] = (await run('ffmpeg', ['-v', 'error', ...LOCAL, '-ss', r3(s.at + s.sec * .7), '-i', file, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=320:-2', '-c:v', 'mjpeg', '-q:v', '4', '-f', 'image2pipe', '-'])).out; });
  await tile(pics.filter(p => p?.length), out, Math.min(6, show.length), v.w > v.h ? 240 : 160);
  return { ref, out };
}

const HELP = `mr doctor                       is this computer ready
mr check  [film.json]           find problems without rendering
mr sheet  [film.json] [--only 2,3]   picture of every scene, or of some
mr undo   [film.json]           back to the version before; mr redo goes forward
mr render [film.json] [--draft] [--fresh] [-o out.mp4|.webm|.gif]
mr probe  <video>               shots, timing, colours of a reference
mr diff   <reference> <video>   compare the cuts`;
const [name, ...rest] = process.argv.slice(2), args = [], opt = {};
for (let i = 0; i < rest.length; i++) if (rest[i] === '-o' || rest[i] === '--only') opt[rest[i].replace(/^-+/, '')] = rest[++i] ?? ''; else if (['--draft', '--fresh'].includes(rest[i])) opt[rest[i].slice(2)] = true; else args.push(rest[i]);
if (!Object.hasOwn(cmd, name ?? '')) { console.log(HELP); process.exitCode = name ? 1 : 0; } else {
  try { await (name === 'diff' ? cmd.diff(...args) : cmd[name](args[0], opt)); } catch (e) { console.error(e instanceof Fail ? `ERROR ${e.message}` : e); process.exitCode = 1; }
}
