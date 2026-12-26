'use strict';
/* 立体音: 部品(エミュレータ)の音を受け取り、その場で前・後ろ・奥行きを付けて出す。
   耳への届き方の計算(HRTF)と響きは、ブラウザに入っている無料の Web Audio の機能だけを使う。 */
function buildSound(ctx, out, on) {
  const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const F = (type, f, q, db) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; if (db) n.gain.value = db; return n; };
  const at = (deg, dist) => {
    const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0;
    const a = deg * Math.PI / 180, x = Math.sin(a) * dist, z = -Math.cos(a) * dist;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = 0; p.positionZ.value = z; } else p.setPosition(x, 0, z);
    return p;
  };
  const chain = (...n) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; };
  const input = G(1), fade = G(1), wet = G(on ? 1 : 0), plain = G(on ? 0 : 1), mix = G(1);
  input.channelCount = 2; input.channelCountMode = 'explicit'; input.channelInterpretation = 'speakers';
  input.connect(fade);
  /* オフ: そのままの音 */
  fade.connect(plain); plain.connect(mix);
  /* オン */
  const sp = ctx.createChannelSplitter(2); fade.connect(sp);
  const body = G(1), mid = G(0.5), side = G(1), neg = G(-0.5), pos = G(0.5);
  sp.connect(mid, 0); sp.connect(mid, 1);
  sp.connect(pos, 0); sp.connect(neg, 1); pos.connect(side); neg.connect(side);
  /* 低い音は位置を付けず真ん中に残す（迫力と聞き取りやすさ） */
  chain(mid, F('lowpass', 180, 0.5), G(1.0), body);
  /* 前: 左右のスピーカーが目の前にあるように */
  for (const [ch, deg] of [[0, -42], [1, 42]]) { const h = F('highpass', 180, 0.5); sp.connect(h, ch); chain(h, G(0.62), at(deg, 1), body); }
  /* 芯: 効果音や声が埋もれないよう、元の音も少し残す */
  chain(fade, F('highpass', 180, 0.5), G(0.42), body);
  /* 後ろ: 左右の差と、少し遅らせた音を斜め後ろから */
  for (const [deg, ms, s] of [[-128, 13, 1], [128, 19, -1]]) {
    const d = ctx.createDelay(0.1); d.delayTime.value = ms / 1000;
    const r = G(1); chain(mid, G(0.40), r); chain(side, G(0.75 * s), r);
    chain(r, F('highpass', 250, 0.5), F('lowpass', 6500, 0.5), d, at(deg, 1), body);
  }
  /* 奥行き: 小さな部屋の短い響き */
  const len = Math.floor(ctx.sampleRate * 0.32), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); let y = 0; for (let i = 0; i < len; i++) { const t = i / ctx.sampleRate; y += (rnd() - y) * 0.55; b[i] = t < 0.012 ? 0 : y * Math.exp(-t * 17); } }
  const cv = ctx.createConvolver(); cv.buffer = ir;
  chain(mid, F('highpass', 320, 0.5), cv, G(0.62), body);
  /* 位置を付けると変わる音色を、元の音に近づける */
  const level = G(0.84);
  chain(body, F('peaking', 310, 1.3, -4), F('peaking', 900, 0.8, 3.2), F('peaking', 2600, 1, 0.5), F('highshelf', 7000, 0.7, 7), level, wet, mix);
  /* 急に大きくならないようにする見張り（オンでもオフでも働く） */
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.18;
  chain(mix, lim, G(0.68), out);
  const ramp = (p, v, s) => { const t = ctx.currentTime; try { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(v, t + s); } catch (e) { p.value = v; } };
  return {
    input,
    set(v) { ramp(wet.gain, v ? 1 : 0, 0.12); ramp(plain.gain, v ? 0 : 1, 0.12); },
    fadeIn(s = 0.35) { const t = ctx.currentTime; try { fade.gain.cancelScheduledValues(t); fade.gain.setValueAtTime(0.0001, t); fade.gain.linearRampToValueAtTime(1, t + s); } catch (e) { fade.gain.value = 1; } }
  };
}
