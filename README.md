# Motion Replicator

A small Claude Code plugin that makes motion graphics videos on your own computer. Describe a video, or hand it a reference and get its rhythm with your brand. Free, no account, no telemetry, no npm packages.

![The same request made with Motion Replicator, left, and HyperFrames, right](media/compare.webp)

*Same request, one run each: Motion Replicator on the left, HyperFrames on the right. [Details and limits](#compared-with-hyperframes).*

## Needs
Node 22 or newer, Chrome or Edge, and FFmpeg on your PATH. You also need your own Claude Code access. Made and used on Windows 11. The automatic tests also pass on macOS (Apple silicon), Ubuntu and Windows Server with Google Chrome; nobody has used it by hand on a Mac or Linux yet, and Chromium from the Snap store has not been tried. On a Mac every frame is checked with a second picture, so rendering takes about twice as long there.

## Install

```
claude plugin marketplace add ratuhin1122/motion-replicator
claude plugin install motion@motion-replicator
```

## Use
- *"Make a 15 second launch video for Nova. Use app.png, orange, end with 'Start today'."*
- `/motion:reverse reference.mp4 same rhythm, for Nova`
- *"Make the first scene faster."* Only the changed scenes render again.
- *"Put song.mp3 under it, cut on the beat, and add captions."*
- *"Also give me a GIF."*
- *"Undo that."* Goes back up to 50 versions of the film, and forward again.

Results land in `out/`. Working files are in `.motion/`, which you can delete at any time.

## What it can do now
| | |
|---|---|
| Scenes | Kinetic type (rise, slam, rows), screenshot zoom with cursor, charts (bars, line, big numbers counting up), feature lists, logo ending, your own HTML page |
| Formats | 16:9, 9:16, 1:1, as MP4, WebM or GIF (GIF is 640 px, 15 fps, silent) |
| Sound | Your own music file, with cuts moved to its beat; whooshes, hits, pops and clicks computed on your computer |
| Captions | From an SRT file, plain or highlighted word by word (word times are estimated from length) |
| Reference | Cuts, shot lengths, when motion settles, main colours; first 120 s |
| Checks | Text that does not fit or leaves the frame, missing files, script errors, frame count, size, long black or still stretches, captions over text, missing sound |

Not yet: voice-over, writing captions from speech, 3D. No music is included: use a file you have the right to use. Beat finding is tested on made-up drum tracks; music without a steady beat may be cut off the beat, and `"beat": false` turns it off. Undo covers the film's text, timing and scenes, not your images or custom pages, and its history lives in `.motion/`. The bundled font covers Bangla and basic Latin; for other scripts set `brand.font`.
Reference analysis can miss dissolves and cuts between two dark shots, and the result is a close version, never a frame-for-frame copy. Use references you have the right to use.

Custom HTML scenes run their own scripts in a headless browser with network lookups turned off. Only render pages you trust.

## Why it stays light
Claude writes one small file, `film.json`, that says what each scene shows and for how long. The animation is already in the plugin, and a script on your computer turns it into video, so Claude does not write animation code for the ready-made scenes. In films of 10 seconds or more it also writes one short custom scene, so that videos do not all look alike; ask for "ready-made scenes only" to skip it and save tokens.

- Under 80 tokens in Claude's context while you are not using it (estimated)
- Under 1,200 tokens of instructions when a skill loads (estimated)
- Under 1 MB in total, including the preview above
- No npm packages, MCP server, hooks or background process

## Compared with HyperFrames

[HyperFrames](https://github.com/heygen-com/hyperframes) (Apache 2.0) is the larger, more complete tool. We gave both the same request once, in Claude Code: a silent 12 second 1920x1080 launch video for a sample to-do app, made from one screenshot.

| 30 December 2026, one run each | Motion Replicator 0.1.0 | HyperFrames 0.10.82 | Claude, no plugin |
|---|---|---|---|
| Request to finished MP4 | 2 min 2 s | 7 min 35 s | 3 min 17 s |
| Claude usage, at API prices | $0.36 | $1.70 | $0.71 |
| Tokens Claude wrote | 3,990 | 24,505 | 15,829 |

The Motion Replicator run is version 0.1.0, before charts, lists and the custom scene. Later versions have not been measured and use more tokens when they write a custom scene.

**Read this as one example, not a benchmark.** One request, one run each, on one laptop (Core i5-8350U, 8 GB RAM) with Claude Opus 5.6. HyperFrames' time includes the one-time download of its own browser. Results change from run to run.

The preview at the top shows both videos, scaled down to 480 pixels wide and 12 frames a second. The request was:

> Make a 12 second 1920x1080 launch video for Tiko, a to-do app. Brand colour #0f9d6b, use my screenshot app.png, end with 'tiko.app'.

It also asked for no sound, no questions and a local 30 fps MP4.

| In the videos | Motion Replicator | HyperFrames |
|---|---|---|
| Opening | "Your to-dos, *finally done*", words rise with highlight blocks | "What's left today?", words fade in on brand colour |
| The app | Zooms into the screenshot; a cursor clicks "Add task" | Bars grow, "Done" counts up to 128, close-ups of three figures |
| Before the ending | "Add it, Do it, Done", one beat each | Pulls back to the full app |
| Ending | Tiko logo with tiko.app below it | Tiko name turns into tiko.app |
| Weaker point | The zoomed screenshot stays almost still for about 2 seconds | Took longer and used more tokens |

HyperFrames did more with the app itself. Motion Replicator got to a clean, on-brand video sooner and with fewer tokens.

**What the numbers leave out:** we did not score quality. Motion Replicator fills in ready-made scenes, which is why it is quick, and its videos look more alike. In this run the other two built scenes around the app itself, such as close-ups of its figures counting up.

**Choose HyperFrames** for voice, 3D, a larger choice of scenes, a visual editor or cloud rendering. **Choose this** for a short type, screenshot, chart and logo video made quickly on your own computer, or to borrow the rhythm of a reference without an account; HyperFrames lists its own reverse feature as part of its paid Pro plan.

HyperFrames is a project of HeyGen. This plugin is not connected with or endorsed by either, and contains none of its code.

## Licence

MIT. The bundled font, Anek Bangla, is under the SIL Open Font License (`recipes/font-OFL.txt`).
