// 소리: 전부 코드로 합성
// - 빗질: 사각사각 (엉킨 털은 바스락 걸리는 소리, 정리된 털은 부드러운 스윽)
// - 털 뽑힘 · 털 뭉치 떼기 · 뒷다리 쿵쿵 · 꼬리 스윽 · 강아지 숨소리 · 방 안 시계
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class AudioEngine {
  constructor() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    const len = ctx.sampleRate * 3;
    const noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = noise;
    // 갈색 잡음 (방 공기, 숨소리)
    const brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.brown = brown;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.15;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 1; this.master.connect(comp);
    this.fx = ctx.createGain(); this.fx.gain.value = 1; this.fx.connect(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = 0.16; this.amb.connect(this.master);

    // 빗질: 두 갈래 연속 잡음 (부드러운 스윽 + 거친 사각)
    this.swish = this.loop(this.noise, 'bandpass', 1800, 0.9, this.fx);
    this.scratch = this.loop(this.noise, 'bandpass', 5200, 1.6, this.fx);
    this.crackleBudget = 0;
    // 숨소리
    this.breath = this.loop(this.brown, 'lowpass', 520, 0.7, this.fx);
    // 방: 낮은 공기 소리
    const room = this.loop(this.brown, 'lowpass', 260, 0.5, this.amb); room.gain.gain.value = 0.9;
    this.tick = 0;
  }

  resume() { return this.ctx.resume(); }

  loop(buf, type, freq, q, dest) {
    const { ctx } = this;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    src.loopStart = Math.random(); src.playbackRate.value = rand(0.95, 1.05);
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(dest); src.start(0, Math.random() * 2);
    return { src, filter: f, gain: g };
  }

  burst({ dur = 0.06, freq = 3000, q = 1, type = 'bandpass', gain = 0.3, attack = 0.002, dest = this.fx, rate = 1, delay = 0 }) {
    const { ctx } = this;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 2.5); src.stop(t + dur + 0.05);
  }

  tone({ freq = 80, dur = 0.18, gain = 0.4, type = 'sine', slide = 0.6, delay = 0 }) {
    const { ctx } = this;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.fx); o.start(t); o.stop(t + dur + 0.05);
  }

  // 매 프레임: 빗 속도(m/s) · 엉킴(0..1) · 털에 닿았는지
  brush(speed, tangle, contact, dt) {
    const t = this.ctx.currentTime;
    const s = contact ? clamp(speed / 0.5, 0, 1) : 0;
    this.swish.gain.gain.setTargetAtTime(s * (0.22 + (1 - tangle) * 0.25), t, 0.03);
    this.swish.filter.frequency.setTargetAtTime(1300 + s * 1500 + (1 - tangle) * 400, t, 0.05);
    this.scratch.gain.gain.setTargetAtTime(s * tangle * 0.22, t, 0.03);
    // 엉킨 털에 핀이 걸리는 바스락 소리
    if (contact && s > 0.05) {
      this.crackleBudget += dt * s * (6 + tangle * 40);
      while (this.crackleBudget > 1) {
        this.crackleBudget -= 1;
        this.burst({ dur: rand(0.012, 0.035), freq: rand(3500, 8000), q: rand(1.5, 4), gain: rand(0.05, 0.14) * (0.4 + tangle), delay: rand(0, 0.03) });
      }
    }
  }

  pluck(n) { // 털이 뽑혀 빗에 엉김
    for (let i = 0; i < Math.min(3, n); i++) this.burst({ dur: rand(0.04, 0.08), freq: rand(1800, 3200), q: 0.8, gain: rand(0.05, 0.1), delay: i * 0.02 });
  }

  breathe(v, near) { // v: 숨 위상 (-1..1), 내쉴 때 소리
    const out = Math.max(0, -v);
    this.breath.gain.gain.setTargetAtTime(out * 0.08 * near, this.ctx.currentTime, 0.12);
  }

  sigh() { // 기분 좋은 한숨: 길게 내쉬는 숨 + 콧소리
    this.burst({ dur: 1.4, freq: 700, q: 0.6, type: 'lowpass', gain: 0.22, attack: 0.25 });
    this.burst({ dur: 0.9, freq: 2400, q: 2, gain: 0.03, attack: 0.2, delay: 0.1 });
  }

  thump(power = 1) { // 뒷다리가 담요를 쿵
    this.tone({ freq: rand(65, 85), dur: 0.16, gain: 0.35 * power, slide: 0.55 });
    this.burst({ dur: 0.08, freq: 500, q: 0.7, type: 'lowpass', gain: 0.18 * power });
  }

  tailSwish(power = 1) { // 꼬리가 담요를 스윽
    this.burst({ dur: 0.18, freq: rand(900, 1400), q: 0.7, gain: 0.07 * power, attack: 0.05 });
  }

  puff() { // 털 뭉치 떼기
    this.burst({ dur: 0.25, freq: 900, q: 0.5, type: 'lowpass', gain: 0.35, attack: 0.01 });
    this.burst({ dur: 0.12, freq: 2600, q: 1.2, gain: 0.12, delay: 0.03 });
  }

  plop() { // 털 더미에 쌓임
    this.burst({ dur: 0.2, freq: 600, q: 0.6, type: 'lowpass', gain: 0.25, attack: 0.02 });
  }

  chime() { // 다 빗었을 때
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone({ freq: f, dur: 1.4, gain: 0.08, slide: 1, type: 'sine', delay: i * 0.12 }));
  }

  update(dt) { // 방 안 시계 똑딱
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick += 1;
      this.burst({ dur: 0.02, freq: 4200, q: 6, gain: 0.025, dest: this.amb });
    }
  }
}
