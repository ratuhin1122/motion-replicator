---
name: make
description: Make a motion graphics video (launch, promo, kinetic type, product demo, logo reveal, Reels) as an MP4, from a request or a reference video.
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/mr.mjs" *)
---

You write one small `film.json`; the tool animates and renders it. `MR` below means `node "${CLAUDE_PLUGIN_ROOT}/scripts/mr.mjs"`.
A reference video to follow: read `${CLAUDE_PLUGIN_ROOT}/skills/reverse/SKILL.md` instead.

## Steps
1. Look for the brand's name, colour, logo and screenshots in the folder. Ask only for what blocks you. Never invent numbers, quotes, logos or product screens.
2. Write `film.json`. Assets must be inside its folder.
3. `MR sheet film.json`, then Read the picture it names, once. Fix what it lists or what looks wrong.
4. Show the scene list in one short line each and ask for a go-ahead, unless the user wants no questions. Then `MR render film.json` (about 5 s per second of video; run it in the background if over 60 s of work). `--draft` is a fast half-size version. `-o out/name.webm` or `.gif` (silent) gives other formats.
5. Give the path and length it printed. If it printed ERROR, there is no video: fix and rerun.

**Edits:** change only the scenes concerned in `film.json`, look with `MR sheet film.json --only 2`, then render: the other scenes come from cache. "Undo": `MR undo film.json` (or `redo`), then render. It restores film.json only, not your html pages or images.
If a command is missing or fails to start, run `MR doctor` and tell the user what to install.

## film.json
```json
{ "size": "16:9", "fps": 30,
  "brand": { "name": "Nova", "color": "#ff4a1c", "font": "assets/x.woff2" },
  "scenes": [
    { "use": "type", "sec": 2.4, "look": "ink", "text": "Your week, *finished* by Friday" },
    { "use": "screen", "sec": 4.4, "image": "assets/app.png", "text": "One click", "focus": [0.92, 0.05], "note": "Ready in seconds" },
    { "use": "logo", "sec": 2.6, "text": "nova.app" } ] }
```
size: 16:9, 9:16, 1:1. font: optional. Optional sound and captions, next to `scenes`:
- `"music": "assets/song.mp3"` or `{ "file", "from": 12, "volume": 0.8, "beat": true }`. Cuts move to the nearest beat by themselves; `beat` false keeps your timing. Use only a file the user gave; never download music.
- `"effects": true` adds whooshes, hits and clicks that fit the scenes. Use it unless the user wants silence.
- `"captions": "subs.srt"` or `{ "file", "style": "words" }`, which highlights word by word. Write the SRT yourself if asked, at most 2 short lines each, in film time.

Every scene: `sec`; `look` = background: ink, paper, brand or #rrggbb; `enter`: wipe (default) or cut; `in`: seconds the entrance takes.
- **type**: `text`, *stars* highlight. `style`: rise (default), slam (one beat at a time, `"Plan | Track | Ship"`, 0.4 to 0.8 s per beat), rows (text over moving rows, 1 to 3 words).
- **screen**: `image` a real screenshot. `focus` [x, y] from 0 to 1 is where the camera zooms and the cursor clicks; `zoom` 1.8; `click` false hides the cursor; `note` appears after the zoom.
- **logo**: `image` optional, else the brand name; `text` is the call to action.
- **chart**: `data` [["Mon", 12], ["Fri", "$1,280"]], one number per value. `style`: bars (default), line, count (1 to 4 big numbers counting up). *Stars* on a label pick the highlighted bar. `text` optional.
- **list**: `items`, 2 to 6 short texts shown one by one; `text` title; `style`: check (default) or number.
- **html**: `file`, your own page. Read `${CLAUDE_PLUGIN_ROOT}/recipes/custom.md` first.

## Taste
Hook in the first 2 s, one idea per scene, 3 to 6 words on screen. 12 to 20 s in total. Change `look` between neighbours, do not repeat a `style` back to back, use slam once. Prefer real screens to more text, and charts only for numbers the user gave or a screenshot shows.
In a film of 10 s or more, make one scene your own `html`, under 50 lines: the subject's main idea acted out in moving shapes, not more text. Skip it if the user wants speed or ready-made scenes only, or a reference sets the shots. Write on-screen text in the user's language.
