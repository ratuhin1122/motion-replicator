# Motion Replicator

A small Claude Code plugin that makes motion graphics videos on your own computer. Describe a video, or hand it a reference and get its rhythm with your brand. Free, no account, no telemetry, no npm packages.

## Needs
Node 22 or newer, Chrome or Edge, and FFmpeg on your PATH. You also need your own Claude Code access. Tested on Windows 11 so far; macOS and Linux should work but have not been tried.

## Install

```
claude plugin marketplace add ratuhin1122/motion-replicator
claude plugin install motion@motion-replicator
```

## Use
- *"Make a 15 second launch video for Nova. Use app.png, orange, end with 'Start today'."*
- `/motion:reverse reference.mp4 same rhythm, for Nova`
- *"Make the first scene faster."* Only the changed scenes render again.

Results land in `out/`. Working files are in `.motion/`, which you can delete at any time.

## What it can do now
| | |
|---|---|
| Scenes | Kinetic type (rise, slam, rows), screenshot zoom with cursor, logo ending, your own HTML page |
| Formats | 16:9, 9:16, 1:1, as MP4 |
| Reference | Cuts, shot lengths, when motion settles, main colours; first 120 s |
| Checks | Text that does not fit or leaves the frame, missing files, script errors, frame count, size, long black or still stretches |

Not yet: sound, captions, charts, GIF and WebM, undo, 3D. The bundled font covers Bangla and basic Latin; for other scripts set `brand.font`.
Reference analysis can miss dissolves and cuts between two dark shots, and the result is a close version, never a frame-for-frame copy. Use references you have the right to use.

Custom HTML scenes run their own scripts in a headless browser with network lookups turned off. Only render pages you trust.

## Compared with HyperFrames

[HyperFrames](https://github.com/heygen-com/hyperframes) (Apache 2.0) is the larger, more complete tool. We gave both the same request once, in Claude Code: a silent 12 second 1920x1080 launch video for a sample to-do app, made from one screenshot.

| 30 December 2026, one run each | Motion Replicator 0.1.0 | HyperFrames 0.10.82 | Claude, no plugin |
|---|---|---|---|
| Request to finished MP4 | 2 min 2 s | 7 min 35 s | 3 min 17 s |
| Claude usage, at API prices | $0.36 | $1.70 | $0.71 |
| Tokens Claude wrote | 3,990 | 24,505 | 15,829 |

**Read this as one example, not a benchmark.** One request, one run each, on one laptop (Core i5-8350U, 8 GB RAM) with Claude Opus 5.6. HyperFrames' time includes the one-time download of its own browser. Results change from run to run.

**What the numbers leave out:** we did not score quality. Motion Replicator fills in ready-made scenes, which is why it is quick, and its videos look more alike. In this run the other two built scenes around the app itself, such as close-ups of its figures counting up.

**Choose HyperFrames** for voice, captions, music, 3D, a visual editor, cloud rendering or custom scenes. **Choose this** for a short type, screenshot and logo video made quickly on your own computer, or to borrow the rhythm of a reference without an account; HyperFrames lists its own reverse feature as part of its paid Pro plan.

HyperFrames is a project of HeyGen. This plugin is not connected with or endorsed by either, and contains none of its code.

## Licence

MIT. The bundled font, Anek Bangla, is under the SIL Open Font License (`recipes/font-OFL.txt`).
