// Castaway Isle — tiny WebAudio sound effects, no audio files.
// Every sound is synthesised from oscillators and filtered noise at play time,
// so the game ships zero audio assets and works fully offline.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let crackleTimer = null;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur);
  }

  function noise(dur, vol, filterFreq) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start();
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    chop() {
      noise(0.09, 0.25, 900);
      tone(140, 0.08, 'triangle', 0.18, 70);
    },
    pickup() {
      tone(660, 0.09, 'sine', 0.2, 990);
    },
    eat() {
      tone(300, 0.07, 'square', 0.1, 180);
      setTimeout(() => tone(420, 0.07, 'square', 0.1, 240), 90);
    },
    build() {
      tone(220, 0.1, 'triangle', 0.2, 330);
      setTimeout(() => tone(330, 0.12, 'triangle', 0.2, 440), 110);
    },
    hurt() {
      tone(220, 0.18, 'sawtooth', 0.2, 90);
    },
    wolfDie() {
      tone(300, 0.25, 'sawtooth', 0.16, 60);
    },
    howl() {
      tone(520, 0.7, 'sine', 0.1, 780);
      setTimeout(() => tone(780, 0.5, 'sine', 0.07, 620), 250);
    },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.2), i * 140));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.18), i * 170));
    },
    // Quiet fire crackle while a campfire is on screen; call every frame, it
    // throttles itself. Pass false to stop it.
    crackle(on) {
      if (!on || muted) return;
      if (crackleTimer !== null) return;
      crackleTimer = setTimeout(() => {
        crackleTimer = null;
        noise(0.05, 0.05, 1400);
      }, 350 + Math.random() * 500);
    },
  };
}
