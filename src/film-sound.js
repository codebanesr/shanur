// Sound for the film: one piece of music, /audio/score.mp3, and nothing else.
// It is fetched on page load and decoded on the first click, because browsers only let
// audio start from a real gesture.

export function createSound() {
  const raw = fetch('/audio/score.mp3')
    .then((r) => (r.ok && (r.headers.get('content-type') || '').startsWith('audio') ? r.arrayBuffer() : null))
    .catch(() => null);

  let ctx = null, master, ready = null, score = null, src = null, muted = false;

  function unlock() {
    if (ready) return ready;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    ready = raw.then(async (ab) => { try { if (ab) score = await ctx.decodeAudioData(ab.slice(0)); } catch { /* silent film */ } });
    return ready;
  }
  function stop() {
    try { src?.stop(); } catch { /* not started */ }
    src = null;
  }
  function startAt(t) {
    stop();
    if (!score || t >= score.duration) return;
    src = ctx.createBufferSource();
    src.buffer = score;
    src.connect(master);
    src.start(0, t);
  }

  return {
    get hasScore() { return !!score; },
    // the audio clock: the film follows it, so picture and sound cannot drift apart
    now() { return ctx ? ctx.currentTime : performance.now() / 1000; },
    async play(t) {
      await unlock();
      if (ctx.state === 'suspended') await ctx.resume();
      startAt(t);
    },
    pause() { ctx?.suspend(); },
    seek(t) { if (ctx) startAt(t); },
    stop() { if (ctx) stop(); },
    setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.08); },
    get muted() { return muted; },
  };
}
