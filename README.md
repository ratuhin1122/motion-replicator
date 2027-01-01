# Motion Replicator

**Motion graphics videos from Claude Code, made on your own computer.**
Describe a video, or give it a reference and get the same rhythm with your brand. Free and open source, with no extra account, API key or npm packages.

![Licence: MIT](https://img.shields.io/badge/licence-MIT-green) ![Plugin size: under 1 MB](https://img.shields.io/badge/size-under_1_MB-blue) ![Status: early](https://img.shields.io/badge/status-early-orange)

![The same request made with Motion Replicator, left, and HyperFrames, right](media/compare.webp)

*Same request, one run each: Motion Replicator on the left, HyperFrames on the right. [Numbers and limits of this comparison](#compared-with-hyperframes).*

[Quick start](#quick-start) · [What it can do](#what-it-can-do) · [Limitations](#limitations) · [How it works](#how-it-works) · [Comparison](#compared-with-hyperframes) · [Privacy](#privacy-and-safety) · [Problems](#if-something-goes-wrong) · [Contributing](#contributing)

> **Early version.** It works, but few people have used it yet. Please read the [limitations](#limitations) before you rely on it.

## Quick start

**1. Check that you have these**

- [Claude Code](https://claude.com/claude-code), with your own access. Making a video uses your normal Claude usage.
- [Node.js](https://nodejs.org) 22 or newer
- Google Chrome or Microsoft Edge
- [FFmpeg](https://ffmpeg.org/download.html), with `ffmpeg` and `ffprobe` on your PATH

**2. Install the plugin**

```
claude plugin marketplace add ratuhin1122/motion-replicator
claude plugin install motion@motion-replicator
```

**3. Ask for a video**

Open Claude Code in the folder that holds your logo and screenshots, and write:

> Make a 15 second launch video for Nova. Use app.png, orange, end with "Start today".

Claude shows you the scene list first. The finished video lands in `out/`.

## More things to ask

| You want | Write |
|---|---|
| The rhythm of another video | `/motion:reverse reference.mp4 same rhythm, for Nova` |
| A change | "Make the first scene faster." Unchanged scenes are not rendered again. |
| Music and captions | "Put song.mp3 under it, cut on the beat, and add captions." |
| Another format | "Also give me a GIF." or "Make it vertical for Reels." |
| To go back | "Undo that." Up to 50 versions of the film are kept. |
| Fewer tokens | "Use ready-made scenes only." |

## What it can do

| | |
|---|---|
| **Scenes** | Moving type (three styles), screenshot zoom with a cursor, charts (bars, line, numbers counting up), feature lists, logo ending, or your own HTML page |
| **Formats** | 16:9, 9:16 and 1:1, as MP4, WebM or GIF |
| **Sound** | Your own music file, with cuts moved to its beat. Whooshes, hits, pops and clicks are made on your computer. |
| **Captions** | From an SRT file, plain or highlighted word by word |
| **Reference videos** | Reads the cuts, shot lengths, pace and main colours |
| **Checks** | Stops on text that does not fit, missing files and script errors. Warns about long black or still parts. |

## Limitations

**Not possible yet**

- Voice-over, 3D, or captions written from speech.
- A visual editor. You make changes by asking Claude.
- Music is not included. Use a file you have the right to use.

**Quality**

- The ready-made scenes are a small set, so videos can look alike. In films of 10 seconds or more, Claude also writes one custom scene to reduce this, which uses more tokens.
- It is made for short films, about 12 to 20 seconds. One scene can be 30 seconds at most.
- Bar and line charts take 2 to 8 values and no negative numbers.
- GIFs are 640 pixels, 15 frames a second and silent.

**Following a reference**

- You get a close, editable version, never a frame-for-frame copy.
- Only the first 120 seconds are read. Dissolves and cuts between two dark shots can be missed.
- It has been tested on test clips with known cuts, not yet on a wide range of real videos.

**Sound and captions**

- Beat finding is tested on made-up drum tracks, not yet on real songs. Music without a steady beat may be cut off the beat; ask Claude to turn beat matching off.
- In word-by-word captions, the time of each word is estimated from its length.

**Languages**

- The bundled font covers Bangla and basic Latin. For other scripts, give Claude a font file to use.

**Computers**

| System | State |
|---|---|
| Windows 11 | Made and used here |
| macOS (Apple silicon), Ubuntu, Windows Server | The automatic tests passed on version 0.3.1 with Google Chrome. Not yet used by hand on a Mac or Linux. |
| Chromium from the Snap store | Not tried |

On a Mac every frame is checked with a second picture, so rendering takes about twice as long.

**Undo** covers the film's text, timing and scenes, not your images or custom pages. Its history is in `.motion/`, so deleting that folder deletes the history.

## How it works

1. Claude writes one small file, `film.json`, that says what each scene shows and for how long.
2. A script on your computer draws every frame in Chrome, using animation that is already in the plugin.
3. FFmpeg turns the frames into a video. Each scene is kept, so an edit renders only what changed.

A small `film.json`:

```json
{
  "size": "16:9",
  "brand": { "name": "Nova", "color": "#ff4a1c" },
  "scenes": [
    { "use": "type", "sec": 2.4, "look": "ink", "text": "Your week, *finished* by Friday" },
    { "use": "screen", "sec": 4.4, "image": "app.png", "text": "One click", "focus": [0.92, 0.05] },
    { "use": "logo", "sec": 2.6, "text": "nova.app" }
  ]
}
```

All fields are described in [skills/make/SKILL.md](skills/make/SKILL.md), and custom scenes in [recipes/custom.md](recipes/custom.md).

**Why it does not slow Claude Code down**

- Under 80 tokens in Claude's context while you are not using it (estimated).
- Under 1,200 tokens of instructions for each skill that loads (estimated).
- No MCP server, hooks or background process.

## Compared with HyperFrames

[HyperFrames](https://github.com/heygen-com/hyperframes) (Apache 2.0) is the larger, more complete tool. We gave both the same request once in Claude Code: a silent 12 second 1920x1080 launch video for a sample to-do app, made from one screenshot.

| 30 December 2026, one run each | Motion Replicator 0.1.0 | HyperFrames 0.10.82 | Claude, no plugin |
|---|---|---|---|
| Request to finished MP4 | 2 min 2 s | 7 min 35 s | 3 min 17 s |
| Claude usage, at API prices | $0.36 | $1.70 | $0.71 |
| Tokens Claude wrote | 3,990 | 24,505 | 15,829 |

**Read this as one example, not a benchmark.**

- One request and one run each, on one laptop (Core i5-8350U, 8 GB RAM) with Claude Opus 5.6. Results change from run to run.
- It measured version 0.1.0. Later versions have not been measured, and use more tokens when they write a custom scene.
- HyperFrames' time includes the one-time download of its own browser.
- Quality was not scored. HyperFrames did more with the app itself, such as close-ups of its figures counting up. In our video, the zoomed screenshot stays almost still for about 2 seconds.

| Choose Motion Replicator for | Choose HyperFrames for |
|---|---|
| A short type, screenshot, chart and logo video, made quickly | Voice, 3D and a larger choice of scenes |
| Low token use | A visual editor or cloud rendering |
| The rhythm of a reference, free (HyperFrames listed its reverse feature under its paid Pro plan when we checked in December 2026) | Longer or more varied films |

<details>
<summary>The exact request, and what each video shows</summary>

> Make a 12 second 1920x1080 launch video for Tiko, a to-do app. Brand colour #0f9d6b, use my screenshot app.png, end with 'tiko.app'.

It also asked for no sound, no questions and a local 30 fps MP4. The preview at the top is scaled down to 480 pixels wide and 12 frames a second.

| | Motion Replicator | HyperFrames |
|---|---|---|
| Opening | "Your to-dos, *finally done*", words rise with highlight blocks | "What's left today?", words fade in on brand colour |
| The app | Zooms into the screenshot; a cursor clicks "Add task" | Bars grow, "Done" counts up to 128, close-ups of three figures |
| Before the ending | "Add it, Do it, Done", one beat each | Pulls back to the full app |
| Ending | Tiko logo with tiko.app below it | Tiko name turns into tiko.app |

</details>

HyperFrames is a project of HeyGen. This plugin is not connected with or endorsed by either, and contains none of its code.

## Privacy and safety

- The plugin has no telemetry and uploads nothing. Rendering happens on your computer.
- Claude Code itself works as usual: your request, and the pictures Claude looks at (your screenshots, previews of the scenes, stills from a reference), go to Claude.
- Files used in a film must be inside that film's folder.
- Custom HTML scenes run their own scripts in a headless browser, with network name lookups turned off. That is not a full sandbox, so only render pages you trust.
- Use references, music, logos and screenshots you have the right to use.

## If something goes wrong

Ask Claude to **"run the Motion Replicator doctor"**. It checks Node, the browser and FFmpeg and says what is missing.

| Problem | Try |
|---|---|
| Chrome or Edge not found | Set `MR_CHROME` to the full path of the browser |
| `ffmpeg is not installed or not on PATH` | Install FFmpeg, then open a new terminal |
| Text does not fit | Ask Claude for shorter text or a longer scene |
| Cuts feel off the music | Ask Claude to turn beat matching off |
| Rendering is slow | Ask for a draft first: half size and faster |

Working files are in `.motion/`. You can delete that folder, but you lose the undo history and the next render starts from zero.

To update or remove the plugin:

```
claude plugin marketplace update motion-replicator
claude plugin update motion@motion-replicator
```

```
claude plugin uninstall motion@motion-replicator
```

## Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/ratuhin1122/motion-replicator/issues). For a bug, please add your system, the message you saw and the `film.json`, without anything private. Reports from Mac and Linux, and from real songs and reference videos, help most.

To try a change on your own copy:

```
git clone https://github.com/ratuhin1122/motion-replicator
claude --plugin-dir ./motion-replicator
```

| Folder | Holds |
|---|---|
| `skills/` | The instructions Claude reads |
| `recipes/` | The ready-made scenes, one HTML file each |
| `scripts/` | The renderer, checks, reference reader and sound |

Please keep it small: no npm packages, under 1 MB in total, and under 1,200 tokens for each skill. The automatic tests are not in this repository yet, so say in your pull request what you tried and on which system.

## Licence

[MIT](LICENSE). The bundled font, Anek Bangla, is under the [SIL Open Font License](recipes/font-OFL.txt).
