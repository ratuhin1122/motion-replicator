# Your own scene page

Any HTML page inside the film's folder. The tool pauses every CSS animation and `element.animate()` animation and sets its time per frame, so:

- Motion must be CSS animations (with `both` as fill mode) or `mr.anim(...)`. No CSS transitions, timers, `requestAnimationFrame`, `Date` or unseeded random.
- No network. Reference local files with relative paths.
- Size in vw, vh and vmin, so every format works. Keep text inside the frame; add `data-bleed` to text that leaves it on purpose.
- Captions, when the film has them, take `var(--safe)` at the bottom (0 otherwise): keep text above it.
- `mr.sfx('pop', seconds)` adds a sound: whoosh, hit, pop, click or ding.
- Colours are ready as `var(--bg) --fg --hl --on-hl --brand --on-brand --ink --paper`. The font is set.

```html
<!doctype html><meta charset="utf-8">
<style>#a{position:absolute;inset:0;display:grid;place-items:center;font-size:20vmin}</style>
<p id="a"></p>
<script>
mr.scene((s, sec) => {                       // s = this scene from film.json, s.data = anything you put there
  const a = document.getElementById('a');
  mr.rise(a, s.text, .1, .7);                // masked words; also mr.fit(el, maxVmin), mr.count(el, '$1,280', start, seconds)
  mr.anim(a, [{ transform: 'none' }, { transform: 'scale(1.05)' }], 0, sec, 'linear'); // el, frames, start, seconds, ease: out, inout, back
  mr.onSeek(t => { /* set anything from t, in seconds, and return a value that changes with it */ return 0; });
});
</script>
```
