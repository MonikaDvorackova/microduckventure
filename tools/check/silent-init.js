// Silent test pages: loaded into every page before the game runs (see silent.mjs). Every Web Audio graph reaches the
// speakers through a gain of 0 and every <audio>/<video> is muted, so a test run makes no sound even when the
// machine's output is on (headless WebKit plays sound on macOS). Check: window.__silent === true; a live AudioContext
// carries ctx.__silentSink, a gain of 0. OfflineAudioContext renders (sound made into a buffer) are left untouched.
(() => {
  const AN = window.AudioNode, AD = window.AudioDestinationNode;
  if (AN && AD && !AN.prototype.__silent) {
    const connect = AN.prototype.connect, sinks = new WeakMap();
    AN.prototype.connect = function (dest, ...rest) {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (dest instanceof AD && !(OAC && dest.context instanceof OAC)) {
        let z = sinks.get(dest.context);
        if (!z) { z = dest.context.createGain(); z.gain.value = 0; connect.call(z, dest); sinks.set(dest.context, z); try { Object.defineProperty(dest.context, '__silentSink', { value: z }); } catch (e) {} }
        connect.call(this, z, ...rest);
        return dest;
      }
      return connect.call(this, dest, ...rest);
    };
    AN.prototype.__silent = true;
  }
  if (window.HTMLMediaElement) {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { this.muted = true; this.volume = 0; return play.apply(this, a); };
    document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('audio,video').forEach((m) => { m.muted = true; }));
  }
  window.__silent = true;
})();
