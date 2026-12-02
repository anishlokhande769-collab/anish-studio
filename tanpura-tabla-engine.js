(function (global) {
  'use strict';

  const NOTES_12 = [
    { name: 'A',  file: 'a-tanpura-thick.mp3',  semitone: 0 },
    { name: 'A#', file: 'bb-tanpura-thick.mp3', semitone: 1 },
    { name: 'B',  file: 'b-tanpura-thick.mp3',  semitone: 2 },
    { name: 'C',  file: 'c-tanpura-thick.mp3',  semitone: 3 },
    { name: 'C#', file: 'db-tanpura-thick.mp3', semitone: 4 },
    { name: 'D',  file: 'd-tanpura-thick.mp3',  semitone: 5 },
    { name: 'D#', file: 'eb-tanpura-thick.mp3', semitone: 6 },
    { name: 'E',  file: 'e-tanpura-thick.mp3',  semitone: 7 },
    { name: 'F',  file: 'f-tanpura-thick.mp3',  semitone: 8 },
    { name: 'F#', file: 'gb-tanpura-thick.mp3', semitone: 9 },
    { name: 'G',  file: 'g-tanpura-thick.mp3',  semitone: 10 },
    { name: 'G#', file: 'ab-tanpura-thick.mp3', semitone: 11 }
  ];

  const TABLA_STROKES = ['dha', 'dhin', 'na', 'tin', 'ta', 'ge', 'ke', 'kat', 'ti', 'ra'];

  const BAYAN_STROKES = new Set(['ge', 'ke', 'kat']);
  const DAYAN_STROKES = new Set(['na', 'tin', 'ta', 'ti', 'ra']);
  const BAYAN_MEEND_STROKES = new Set(['dha', 'dhin', 'ge']);
  const OPEN_DAYAN_STROKES = new Set(['na', 'tin', 'dhin']);
  const CHOKE_STROKES = new Set(['kat', 'ti', 'ta', 'ke']);
  const SWUNG_TAALS = new Set(['keherwa', 'dadra', 'bhajani', 'deepchandi', 'addha']);

  /**
   * 25 Classical, Semi-Classical & Rare Taals with vibhag markers ('X', '2', '3', '4', '5', '0')
   * and authentic theka bol patterns (string or subdivision array per matra).
   */
  const TAALS = {
    // --- Well-Known Classical & Semi-Classical ---
    'teentaal': {
      id: 'teentaal', name: 'Teentaal (16 · 4+4+4+4)', category: 'classical', matras: 16,
      markers: { 0: 'X', 4: '2', 8: '0', 12: '3' },
      bols: ['dha','dhin','dhin','dha', 'dha','dhin','dhin','dha', 'dha','tin','tin','ta', 'ta','dhin','dhin','dha']
    },
    'keherwa': {
      id: 'keherwa', name: 'Keherwa (8 · 4+4)', category: 'classical', matras: 8,
      markers: { 0: 'X', 4: '0' },
      bols: ['dha','ge','na','ti', 'na','ke','dhin','na']
    },
    'dadra': {
      id: 'dadra', name: 'Dadra (6 · 3+3)', category: 'classical', matras: 6,
      markers: { 0: 'X', 3: '0' },
      bols: ['dha','dhin','na', 'dha','tin','na']
    },
    'rupak': {
      id: 'rupak', name: 'Rupak (7 · 3+2+2 · Starts Khali)', category: 'classical', matras: 7,
      markers: { 0: '0', 3: '2', 5: '3' },
      bols: ['tin','tin','na', 'dhin','na', 'dhin','na']
    },
    'jhaptaal': {
      id: 'jhaptaal', name: 'Jhaptaal (10 · 2+3+2+3)', category: 'classical', matras: 10,
      markers: { 0: 'X', 2: '2', 5: '0', 7: '3' },
      bols: ['dhin','na', 'dhin','dhin','na', 'tin','na', 'dhin','dhin','na']
    },
    'ektaal': {
      id: 'ektaal', name: 'Ektaal (12 · 2+2+2+2+2+2)', category: 'classical', matras: 12,
      markers: { 0: 'X', 2: '0', 4: '2', 6: '0', 8: '3', 10: '4' },
      bols: ['dhin','dhin', ['dha','ge'],['ti','ra','ki','ta'], 'tin','na', 'kat','ta', ['dha','ge'],['ti','ra','ki','ta'], 'dhin','na']
    },
    'bhajani': {
      id: 'bhajani', name: 'Bhajani (8 · 4+4 · Devotional/Ghazal)', category: 'classical', matras: 8,
      markers: { 0: 'X', 4: '0' },
      bols: ['dhin',['na','dhin'], 'dhin','na', 'tin',['na','tin'], 'tin','na']
    },
    'deepchandi': {
      id: 'deepchandi', name: 'Deepchandi (14 · 3+4+3+4 · Thumri)', category: 'classical', matras: 14,
      markers: { 0: 'X', 3: '2', 7: '0', 10: '3' },
      bols: ['dha','dhin','na', 'dha','dha','dhin','na', 'ta','tin','na', 'dha','dha','dhin','na']
    },

    // --- Underrated, Semi-Classical & Rare Classical Taals ---
    'addha': {
      id: 'addha', name: 'Addha Teentaal / Sitarkhani (16 · 4+4+4+4)', category: 'rare', matras: 16,
      markers: { 0: 'X', 4: '2', 8: '0', 12: '3' },
      bols: ['dha','dhin',['na','dha'],'dha', 'dha','dhin',['na','dha'],'dha', 'dha','tin',['na','ta'],'ta', 'ta','dhin',['na','dha'],'dha']
    },
    'tilwada': {
      id: 'tilwada', name: 'Tilwada (16 · 4+4+4+4 · Vilambit Khayal)', category: 'rare', matras: 16,
      markers: { 0: 'X', 4: '2', 8: '0', 12: '3' },
      bols: ['dha',['ti','ra','ki','ta'],'dhin','dhin', 'dha','dha','tin','tin', 'ta',['ti','ra','ki','ta'],'dhin','dhin', 'dha','dha','dhin','dhin']
    },
    'jhumra': {
      id: 'jhumra', name: 'Jhumra (14 · 3+4+3+4 · Majestic Khayal)', category: 'rare', matras: 14,
      markers: { 0: 'X', 3: '2', 7: '0', 10: '3' },
      bols: ['dhin',['dha','ti'],'ra', 'dhin','dhin',['dha','ge'],['ti','ra','ki','ta'], 'tin',['ta','ti'],'ra', 'dhin','dhin',['dha','ge'],['ti','ra','ki','ta']]
    },
    'dhamar': {
      id: 'dhamar', name: 'Dhamar (14 · 5+2+3+4 · Dhrupad/Hori)', category: 'rare', matras: 14,
      markers: { 0: 'X', 5: '2', 7: '0', 10: '3' },
      bols: ['kat','dhi','ta','dhi','ta', 'dha','ge', 'ge','ti','ta', 'ti','ta','ta','ge']
    },
    'chautaal': {
      id: 'chautaal', name: 'Chautaal (12 · 2+2+2+2+2+2 · Dhrupad)', category: 'rare', matras: 12,
      markers: { 0: 'X', 2: '0', 4: '2', 6: '0', 8: '3', 10: '4' },
      bols: ['dha','dha', 'dhin','ta', 'kat','dha', 'dhin','ta', ['ti','ta'],'kat', 'ge','na']
    },
    'ada-chautaal': {
      id: 'ada-chautaal', name: 'Ada Chautaal (14 · 2+4+4+4)', category: 'rare', matras: 14,
      markers: { 0: 'X', 2: '2', 6: '0', 10: '3' },
      bols: ['dhin',['ti','ra','ki','ta'], 'dhi','na','ti','na', 'kat','ta','ti','na', 'dhi','na','dhi','na']
    },
    'sultaal': {
      id: 'sultaal', name: 'Sultaal (10 · 2+2+2+2+2)', category: 'rare', matras: 10,
      markers: { 0: 'X', 2: '0', 4: '2', 6: '3', 8: '0' },
      bols: ['dha','dha', 'dhin','ta', 'kat','ta', ['ti','ra','ki','ta'],'kat', 'ge','na']
    },
    'tevra': {
      id: 'tevra', name: 'Tevra (7 · 3+2+2 · Dhrupad/Bansuri)', category: 'rare', matras: 7,
      markers: { 0: 'X', 3: '2', 5: '3' },
      bols: ['dha','dhin','ta', 'ti','ta', 'kat','ge']
    },
    'pashto': {
      id: 'pashto', name: 'Pashto (7 · 3+2+2 · Ghazal/Folk)', category: 'rare', matras: 7,
      markers: { 0: 'X', 3: '2', 5: '0' },
      bols: ['tin',['na','ge'],'na', 'dhin','na', 'dhin','na']
    },
    'muglai': {
      id: 'muglai', name: 'Muglai (7 · 3+2+2 · Ghazal)', category: 'rare', matras: 7,
      markers: { 0: 'X', 3: '2', 5: '0' },
      bols: ['dha','tin','na', 'ti','ra', 'dhin','na']
    },
    'matta': {
      id: 'matta', name: 'Matta Taal (9 · 2+2+2+3 · Rare 9-Matra)', category: 'rare', matras: 9,
      markers: { 0: 'X', 2: '2', 4: '0', 6: '3' },
      bols: ['dha','ge', 'ti','ta', 'kat','ta', 'dhin','na','ge']
    },
    'rudra': {
      id: 'rudra', name: 'Rudra Taal (11 · 2+2+2+2+3 · Rare 11-Matra)', category: 'rare', matras: 11,
      markers: { 0: 'X', 2: '2', 4: '0', 6: '3', 8: '4' },
      bols: ['dha','ta', 'dhin','na', 'kat','ta', 'dhin','na', 'ti','ra','dha']
    },
    'ashtamangal': {
      id: 'ashtamangal', name: 'Ashtamangal (11 · 2+2+2+2+3 · Rare 11-Matra)', category: 'rare', matras: 11,
      markers: { 0: 'X', 2: '2', 4: '3', 6: '0', 8: '4' },
      bols: ['dha','dhin', 'dha','na', 'dhin','na', 'tin','ta', 'dhin','dhin','na']
    },
    'pancham-sawari': {
      id: 'pancham-sawari', name: 'Pancham Sawari (15 · 3+4+4+4 · Rare 15-Matra)', category: 'rare', matras: 15,
      markers: { 0: 'X', 3: '2', 7: '0', 11: '3' },
      bols: ['dhin','na','dhin', 'dhin','na','tin','na', 'kat','ta','ti','na', ['ti','ra','ki','ta'],'dhin','na','dhin']
    },
    'gajjhampa': {
      id: 'gajjhampa', name: 'Gajjhampa (15 · 4+4+4+3 · Rare 15-Matra)', category: 'rare', matras: 15,
      markers: { 0: 'X', 4: '2', 8: '0', 12: '3' },
      bols: ['dha','dhin','na','kat', 'dha','dhin','na','kat', 'tin','na','ta','kat', 'dhin','na','dha']
    },
    'shikhar': {
      id: 'shikhar', name: 'Shikhar Taal (17 · 6+6+2+3 · Rare 17-Matra)', category: 'rare', matras: 17,
      markers: { 0: 'X', 6: '2', 12: '0', 14: '3' },
      bols: ['dha','ti','ra','dhin','na','dhin', 'dha','ti','ra','dhin','na','dhin', 'tin','ta', 'dhin','na','dha']
    },
    'lakshmi': {
      id: 'lakshmi', name: 'Lakshmi Taal (18 · 4+4+4+4+2 · Rare 18-Matra)', category: 'rare', matras: 18,
      markers: { 0: 'X', 4: '2', 8: '0', 12: '3', 16: '4' },
      bols: ['dha','dhin','na','dhin', 'dha','dhin','na','dhin', 'tin','ta','na','tin', 'dha','dhin','na','dhin', 'kat','dha']
    }
  };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, mn, mx) {
    return Math.max(mn, Math.min(mx, v));
  }

  function getTuningRatio(tuningHz) {
    return tuningHz === 432 ? (432 / 440) : 1.0;
  }

  function getDayanRate(noteName, tuningHz) {
    const idx = NOTES_12.findIndex((n) => n.name === noteName);
    const semitone = idx >= 0 ? NOTES_12[idx].semitone : 3;
    let diff = semitone - 3;
    if (diff > 6) diff -= 12;
    if (diff < -5) diff += 12;
    return Math.pow(2, diff / 12) * getTuningRatio(tuningHz);
  }

  function getStrokeRate(stroke, noteName, tuningHz) {
    const tRatio = getTuningRatio(tuningHz);
    if (BAYAN_STROKES.has(stroke)) {
      return tRatio;
    }
    if (DAYAN_STROKES.has(stroke)) {
      return getDayanRate(noteName, tuningHz);
    }
    const dRate = getDayanRate(noteName, tuningHz);
    return (tRatio + dRate) * 0.5;
  }

  function getStrokePan(stroke) {
    if (BAYAN_STROKES.has(stroke)) return -0.22;
    if (DAYAN_STROKES.has(stroke)) return 0.22;
    return 0.04;
  }

  /**
   * Short 180 ms stereo early-reflection room impulse response for the Tabla Acoustic Bus.
   */
  function createTablaRoomIR(ctx) {
    const sr = ctx.sampleRate || 48000;
    const len = Math.max(512, Math.floor(0.18 * sr));
    const buf = ctx.createBuffer(2, len, sr);
    const l = buf.getChannelData(0);
    const r = buf.getChannelData(1);
    const rng = mulberry32(0x7A8B1A01);
    let lpL = 0;
    let lpR = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 22);
      const nL = rng() * 2 - 1;
      const nR = rng() * 2 - 1;
      lpL = lpL * 0.65 + nL * 0.35;
      lpR = lpR * 0.65 + nR * 0.35;
      l[i] = lpL * env * 0.35;
      r[i] = lpR * env * 0.35;
    }
    return buf;
  }

  /**
   * Shared Tabla Acoustic Bus: wooden-shell body warmth (+2 dB @ 200 Hz) + short room ambience.
   */
  function buildTablaAcousticBus(ctx, destNode) {
    const input = ctx.createGain();
    const bodyEq = ctx.createBiquadFilter();
    bodyEq.type = 'peaking';
    bodyEq.frequency.setValueAtTime(200, ctx.currentTime || 0);
    bodyEq.Q.setValueAtTime(1.1, ctx.currentTime || 0);
    bodyEq.gain.setValueAtTime(2.0, ctx.currentTime || 0);

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.86, ctx.currentTime || 0);

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.24, ctx.currentTime || 0);

    const convolver = ctx.createConvolver();
    convolver.normalize = true;
    convolver.buffer = createTablaRoomIR(ctx);

    input.connect(bodyEq);
    bodyEq.connect(dryGain);
    dryGain.connect(destNode);

    bodyEq.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(destNode);

    return { input, bodyEq, dryGain, wetGain, convolver };
  }

  /**
   * Circular membrane physical-model synthesizer fallback (1 : 1.59 : 2.14 : 2.30 : 2.65 syahi overtones)
   * used automatically if any Tabla WAV file fails to load.
   */
  function synthesizeTablaStroke(ctx, destNode, time, stroke, velocity, noteName, tuningHz, isAccent) {
    const vel = clamp(velocity || 0.85, 0.05, 1.3);
    const idx = NOTES_12.findIndex((n) => n.name === noteName);
    const semitone = idx >= 0 ? NOTES_12[idx].semitone : 3;
    const saHz = 220 * Math.pow(2, semitone / 12) * getTuningRatio(tuningHz);

    const isBayan = stroke === 'ge' || stroke === 'dha' || stroke === 'dhin';
    const isDayan = stroke === 'na' || stroke === 'tin' || stroke === 'ta' || stroke === 'dha' || stroke === 'dhin';
    const isMuted = stroke === 'ke' || stroke === 'kat' || stroke === 'ti' || stroke === 'ra';

    if (isBayan) {
      const bOsc = ctx.createOscillator();
      const bGain = ctx.createGain();
      bOsc.type = 'sine';
      const startF = (isAccent ? 152 : 140) * getTuningRatio(tuningHz);
      const midF = (isAccent ? 76 : 68) * getTuningRatio(tuningHz);
      bOsc.frequency.setValueAtTime(startF, time);
      bOsc.frequency.exponentialRampToValueAtTime(64 * getTuningRatio(tuningHz), time + 0.09);
      bOsc.frequency.exponentialRampToValueAtTime(midF * 1.07, time + 0.22);
      bGain.gain.setValueAtTime(0.0001, time);
      bGain.gain.linearRampToValueAtTime(0.55 * vel, time + 0.006);
      bGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.34);
      bOsc.connect(bGain);
      bGain.connect(destNode);
      bOsc.start(time);
      bOsc.stop(time + 0.36);
    }

    if (isDayan) {
      const ratios = [1.0, 1.59, 2.14, 2.30, 2.65];
      const amps = stroke === 'tin' || stroke === 'dhin' ? [0.42, 0.25, 0.15, 0.10, 0.06] : [0.35, 0.30, 0.22, 0.15, 0.10];
      const decay = stroke === 'tin' || stroke === 'dhin' ? 0.36 : 0.22;
      ratios.forEach((r, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(saHz * r, time);
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(amps[i] * vel, time + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, time + decay / (1 + i * 0.35));
        osc.connect(g);
        g.connect(destNode);
        osc.start(time);
        osc.stop(time + decay + 0.03);
      });
    }

    if (isMuted) {
      const dur = 0.055;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.012));
      }
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(stroke === 'ke' || stroke === 'kat' ? 900 : 2400, time);
      bp.Q.setValueAtTime(1.8, time);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.42 * vel, time);
      nSrc.connect(bp);
      bp.connect(nGain);
      nGain.connect(destNode);
      nSrc.start(time);
    }
  }

  /**
   * Fast WSOLA (Waveform Similarity Overlap-Add) pitch-preserving time-stretcher.
   * Changes tempo by tempoRatio (targetBpm / nativeBpm) while preserving exact drum pitch.
   */
  function timeStretchAudioBufferWSOLA(ctx, srcBuffer, tempoRatio) {
    if (!srcBuffer || Math.abs(tempoRatio - 1.0) < 0.004) return srcBuffer;
    const sr = srcBuffer.sampleRate || 48000;
    const nCh = srcBuffer.numberOfChannels;
    const inLen = srcBuffer.length;
    const outLen = Math.max(1024, Math.round(inLen / tempoRatio));

    const winSize = Math.max(256, Math.floor(0.032 * sr) & ~1); // ~32ms even Hann window
    const hopOut = winSize >> 1;
    const searchRadius = Math.floor(0.008 * sr); // ±8ms similarity search

    const hann = new Float32Array(winSize);
    for (let i = 0; i < winSize; i++) {
      hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / winSize));
    }

    const inCh = [];
    const outCh = [];
    for (let c = 0; c < nCh; c++) {
      inCh.push(srcBuffer.getChannelData(c));
      outCh.push(new Float32Array(outLen));
    }

    const monoIn = new Float32Array(inLen);
    const monoOut = new Float32Array(outLen);
    if (nCh === 1) {
      monoIn.set(inCh[0]);
    } else {
      for (let i = 0; i < inLen; i++) {
        monoIn[i] = 0.5 * (inCh[0][i] + inCh[1][i]);
      }
    }

    for (let outPos = 0; outPos < outLen; outPos += hopOut) {
      const inNominal = Math.round(outPos * tempoRatio) % inLen;
      let bestDelta = 0;

      if (outPos > 0) {
        let bestCorr = -Infinity;
        // Coarse search step=4 for speed, then refine
        for (let d = -searchRadius; d <= searchRadius; d += 4) {
          let corr = 0;
          let norm = 1e-9;
          for (let j = 0; j < hopOut; j += 2) {
            const oIdx = (outPos + j) % outLen;
            const iIdx = ((inNominal + d + j) % inLen + inLen) % inLen;
            const a = monoOut[oIdx];
            const b = monoIn[iIdx];
            corr += a * b;
            norm += b * b;
          }
          const score = corr / Math.sqrt(norm);
          if (score > bestCorr) {
            bestCorr = score;
            bestDelta = d;
          }
        }
      }

      const inStart = inNominal + bestDelta;
      for (let i = 0; i < winSize; i++) {
        const oIdx = (outPos + i) % outLen;
        const iIdx = ((inStart + i) % inLen + inLen) % inLen;
        const w = hann[i];
        monoOut[oIdx] += monoIn[iIdx] * w;
        for (let c = 0; c < nCh; c++) {
          outCh[c][oIdx] += inCh[c][iIdx] * w;
        }
      }
    }

    const outBuf = ctx.createBuffer(nCh, outLen, sr);
    for (let c = 0; c < nCh; c++) {
      // Soft safety clamp
      const ch = outCh[c];
      for (let i = 0; i < outLen; i++) {
        if (ch[i] > 0.99) ch[i] = 0.99;
        else if (ch[i] < -0.99) ch[i] = -0.99;
      }
      outBuf.copyToChannel(ch, c);
    }
    return outBuf;
  }

  /**
   * Schedule one expressive Tabla stroke (used identically by live playback & OfflineAudioContext export).
   */
  function playExpressiveStroke(ctx, busInput, time, stroke, velocity, opts) {
    const {
      noteName,
      tuningHz,
      isAccent,
      isDrut,
      buffers,
      openDayanVoices,
      rng
    } = opts;

    const r = rng || Math.random;
    const baseRate = getStrokeRate(stroke, noteName, tuningHz);
    const centDetune = (r() * 2 - 1) * 4.0; // ±4 cents anti-machine-gun micro-detune
    const detuneRate = baseRate * Math.pow(2, centDetune / 1200);
    const velJitter = 0.94 + r() * 0.12;
    const finalVel = clamp(velocity * velJitter, 0.05, 1.25);

    // Choke group: closed/damped strokes smoothly damp ringing open Dayan tails over ~25 ms
    if (CHOKE_STROKES.has(stroke) && openDayanVoices) {
      const chokeMs = isDrut ? 0.016 : 0.025;
      for (let i = openDayanVoices.length - 1; i >= 0; i--) {
        const v = openDayanVoices[i];
        if (v.endTime > time && v.startTime <= time) {
          try {
            v.gainNode.gain.cancelScheduledValues(time);
            v.gainNode.gain.setValueAtTime(Math.max(0.0001, v.lastGain), time);
            v.gainNode.gain.linearRampToValueAtTime(0.0001, time + chokeMs);
          } catch (_) {}
          openDayanVoices.splice(i, 1);
        } else if (v.endTime <= time) {
          openDayanVoices.splice(i, 1);
        }
      }
    }

    // Velocity-linked brightness LPF (~2.8-4 kHz soft ghost -> ~6-9 kHz hard kinar ring)
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    const lpfFreq = clamp(2800 + ((finalVel - 0.45) / 0.65) * 6200, 2600, 9500);
    lpf.frequency.setValueAtTime(lpfFreq, time);
    lpf.Q.setValueAtTime(0.7, time);

    let outNode = busInput;
    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(getStrokePan(stroke), time);
      pan.connect(busInput);
      outNode = pan;
    }
    lpf.connect(outNode);

    const g = ctx.createGain();
    g.gain.setValueAtTime(finalVel, time);
    // Tempo-adaptive Drut articulation (>155 BPM): tighten open-stroke release for crisp fast playing
    if (isDrut && !CHOKE_STROKES.has(stroke)) {
      g.gain.setValueAtTime(finalVel, time + 0.11);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);
    }
    g.connect(lpf);

    const buf = buffers && buffers.get(stroke);
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(detuneRate, time);

      // Bayan wrist-pressure meend (+4% to +9% upward glide over 90-160 ms, tighter in Drut)
      if (BAYAN_MEEND_STROKES.has(stroke)) {
        const meendBoost = isAccent ? (1.065 + r() * 0.025) : (1.04 + r() * 0.025);
        const glideDur = isDrut ? (0.065 + r() * 0.035) : (0.09 + r() * 0.07);
        src.playbackRate.linearRampToValueAtTime(detuneRate * meendBoost, time + glideDur);
      }

      src.connect(g);
      src.start(time);

      if (OPEN_DAYAN_STROKES.has(stroke) && openDayanVoices) {
        openDayanVoices.push({
          gainNode: g,
          startTime: time,
          endTime: time + Math.min(isDrut ? 0.25 : 0.6, buf.duration || 0.4),
          lastGain: finalVel
        });
      }
    } else {
      synthesizeTablaStroke(ctx, g, time, stroke, finalVel, noteName, tuningHz, isAccent);
      if (OPEN_DAYAN_STROKES.has(stroke) && openDayanVoices) {
        openDayanVoices.push({
          gainNode: g,
          startTime: time,
          endTime: time + (isDrut ? 0.22 : 0.4),
          lastGain: finalVel
        });
      }
    }
  }

  /**
   * Compute Taal-specific chal (groove/swing), micro-timing, and optional grace pickup for a matra.
   */
  function getMatraFeel(taal, matra, beatSec, rng, bpm) {
    const marker = taal.markers[matra] || '';
    const isSam = marker === 'X';
    const isTali = Boolean(marker && marker !== '0' && marker !== 'X');
    const isKhali = marker === '0';
    const isDrut = (bpm || 120) > 155;

    let swingOffsetSec = 0;
    if (SWUNG_TAALS.has(taal.id) && (matra % 2 === 1)) {
      swingOffsetSec = Math.min(isDrut ? 0.006 : 0.016, beatSec * (isDrut ? 0.015 : 0.028));
    }

    // Drut (>155 BPM): tighten micro-timing jitter to ±1.5 ms; slower laya: ±1 ms Sam / ±7.5 ms inner
    const jitterSpan = isDrut ? 0.003 : (isSam ? 0.002 : 0.015);
    const microTimingSec = (rng() - 0.5) * jitterSpan;

    const baseVel = isSam ? 1.06 : (isKhali ? 0.82 : (isTali ? 0.94 : 0.86));
    return {
      marker,
      isSam,
      isDrut,
      isAccent: isSam || isTali,
      offsetSec: swingOffsetSec + microTimingSec,
      baseVel
    };
  }

  class TanpuraTablaEngine {
    constructor(options) {
      const opts = options || {};
      this.onMatraTick = opts.onMatraTick || null;
      this.tanpuraBuffers = new Map();
      this.tablaBuffers = new Map();
      this.tablaLoopManifest = null;
      this.tablaLoopBuffers = new Map();
      this.stretchedLoopCache = new Map();
      this._tanpuraLoads = new Map();
      this._tablaLoadPromise = null;
      this._tablaLoopLoads = new Map();

      this.tanpuraGainNode = null;
      this.tanpuraSource = null;
      this.tablaGainNode = null;
      this.tablaBus = null;
      this.tablaLoopSource = null;
      this.recordDestNode = null;
      this.openDayanVoices = [];
      this._liveRng = mulberry32(0x41B1A001);

      this.tanpuraActive = false;
      this.tablaActive = false;
      this.tablaTimerId = null;
      this.tablaUiTimers = new Set();
      this.tablaNextTime = 0;
      this.tablaMatraIdx = 0;

      this.state = {
        scaleNote: 'C',
        tuningHz: 440,
        tanpuraEnabled: false,
        tanpuraGain: 0.45,
        tanpuraMuted: false,
        tanpuraSolo: false,
        tablaEnabled: false,
        tablaTaalId: 'teentaal',
        tablaBpm: 120,
        tablaFillMode: 'subtle', // 'subtle' | 'live' | 'steady'
        tablaGain: 0.50,
        tablaMuted: false,
        tablaSolo: false
      };
    }

    async loadTanpuraSample(ctx, noteName) {
      const entry = NOTES_12.find((n) => n.name === noteName) || NOTES_12[3];
      if (this.tanpuraBuffers.has(entry.name)) {
        return this.tanpuraBuffers.get(entry.name);
      }
      if (this._tanpuraLoads.has(entry.name)) {
        return this._tanpuraLoads.get(entry.name);
      }
      const p = fetch(`samples/tanpura/${entry.file}`)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.arrayBuffer();
        })
        .then((ab) => ctx.decodeAudioData(ab))
        .then((buf) => {
          this.tanpuraBuffers.set(entry.name, buf);
          return buf;
        })
        .catch(() => null)
        .finally(() => this._tanpuraLoads.delete(entry.name));
      this._tanpuraLoads.set(entry.name, p);
      return p;
    }

    async loadTablaSamples(ctx) {
      if (this.tablaBuffers.size === TABLA_STROKES.length) return;
      if (this._tablaLoadPromise) return this._tablaLoadPromise;
      this._tablaLoadPromise = Promise.all(
        TABLA_STROKES.map((s) =>
          fetch(`samples/tabla/${s}.wav`)
            .then((r) => {
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              return r.arrayBuffer();
            })
            .then((ab) => ctx.decodeAudioData(ab))
            .then((buf) => this.tablaBuffers.set(s, buf))
            .catch(() => null)
        )
      ).finally(() => {
        this._tablaLoadPromise = null;
      });
      return this._tablaLoadPromise;
    }

    async loadTablaLoopManifest() {
      if (this.tablaLoopManifest) return this.tablaLoopManifest;
      try {
        const r = await fetch('samples/tabla-loops/manifest.json');
        if (!r.ok) return null;
        this.tablaLoopManifest = await r.json();
        return this.tablaLoopManifest;
      } catch (_) {
        return null;
      }
    }

    async loadTablaLoop(ctx, taalId) {
      if (this.tablaLoopBuffers.has(taalId)) return this.tablaLoopBuffers.get(taalId);
      if (this._tablaLoopLoads.has(taalId)) return this._tablaLoopLoads.get(taalId);

      const manifest = await this.loadTablaLoopManifest();
      const meta = manifest && manifest[taalId];
      if (!meta || !meta.file) return null;

      const p = fetch(`samples/tabla-loops/${meta.file}`)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.arrayBuffer();
        })
        .then((ab) => ctx.decodeAudioData(ab))
        .then((buf) => {
          this.tablaLoopBuffers.set(taalId, buf);
          return buf;
        })
        .catch(() => null)
        .finally(() => this._tablaLoopLoads.delete(taalId));
      this._tablaLoopLoads.set(taalId, p);
      return p;
    }

    /**
     * Pitch-only playbackRate (strictly reserved for 440/432 Hz concert tuning + minor ±2 semitone tonic alignment).
     * NEVER used for BPM speed changes.
     */
    getLoopPitchRate(taalId) {
      const meta = this.tablaLoopManifest && this.tablaLoopManifest[taalId];
      const nativeSa = (meta && meta.nativeSa) || 'C';
      const idxSel = NOTES_12.findIndex((n) => n.name === this.state.scaleNote);
      const idxNat = NOTES_12.findIndex((n) => n.name === nativeSa);
      let semiDiff = (idxSel >= 0 && idxNat >= 0) ? (NOTES_12[idxSel].semitone - NOTES_12[idxNat].semitone) : 0;
      if (semiDiff > 6) semiDiff -= 12;
      if (semiDiff < -5) semiDiff += 12;
      const minorShift = clamp(semiDiff, -2, 2);
      return Math.pow(2, minorShift / 12) * getTuningRatio(this.state.tuningHz);
    }

    getStretchedTablaLoop(ctx, taalId, targetBpm) {
      const rawBuf = this.tablaLoopBuffers.get(taalId);
      if (!rawBuf) return null;
      const meta = this.tablaLoopManifest && this.tablaLoopManifest[taalId];
      const nativeBpm = (meta && meta.nativeBpm) || 120;
      const bpm = clamp(targetBpm || nativeBpm, 30, 300);
      const tempoRatio = bpm / nativeBpm;
      if (Math.abs(tempoRatio - 1.0) < 0.004) return rawBuf;

      const key = `${taalId}:${bpm}:${rawBuf.sampleRate}`;
      if (this.stretchedLoopCache.has(key)) {
        return this.stretchedLoopCache.get(key);
      }
      const stretched = timeStretchAudioBufferWSOLA(ctx, rawBuf, tempoRatio);
      if (this.stretchedLoopCache.size > 12) {
        const firstKey = this.stretchedLoopCache.keys().next().value;
        this.stretchedLoopCache.delete(firstKey);
      }
      this.stretchedLoopCache.set(key, stretched);
      return stretched;
    }

    getEffectiveGains(anyOtherSolo) {
      const anySolo = anyOtherSolo || this.state.tanpuraSolo || this.state.tablaSolo;
      const t3On = !this.state.tanpuraMuted && (!anySolo || this.state.tanpuraSolo);
      const t4On = !this.state.tablaMuted && (!anySolo || this.state.tablaSolo);
      return {
        t3: t3On ? this.state.tanpuraGain : 0,
        t4: t4On ? this.state.tablaGain : 0
      };
    }

    syncGains(ctx, anyOtherSolo) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const g = this.getEffectiveGains(anyOtherSolo);
      if (this.tanpuraGainNode) {
        this.tanpuraGainNode.gain.setTargetAtTime(g.t3, now, 0.02);
      }
      if (this.tablaGainNode) {
        this.tablaGainNode.gain.setTargetAtTime(g.t4, now, 0.02);
      }
      if (this.tanpuraSource) {
        this.tanpuraSource.playbackRate.setTargetAtTime(getTuningRatio(this.state.tuningHz), now, 0.02);
      }
      if (this.tablaLoopSource) {
        this.tablaLoopSource.playbackRate.setTargetAtTime(this.getLoopPitchRate(this.state.tablaTaalId), now, 0.03);
      }
    }

    setRecordDestination(destNode) {
      if (this.recordDestNode && this.recordDestNode !== destNode) {
        try { this.tanpuraGainNode?.disconnect(this.recordDestNode); } catch (_) {}
        try { this.tablaGainNode?.disconnect(this.recordDestNode); } catch (_) {}
      }
      this.recordDestNode = destNode || null;
      if (this.recordDestNode) {
        try { this.tanpuraGainNode?.connect(this.recordDestNode); } catch (_) {}
        try { this.tablaGainNode?.connect(this.recordDestNode); } catch (_) {}
      }
    }

    buildAccompDeHarshBus(ctx, destNode) {
      const now = ctx.currentTime || 0;
      const input = ctx.createGain();
      const warmth = ctx.createBiquadFilter();
      warmth.type = 'peaking';
      warmth.frequency.setValueAtTime(210, now);
      warmth.gain.setValueAtTime(2.5, now);
      warmth.Q.setValueAtTime(1.0, now);

      const deHarsh = ctx.createBiquadFilter();
      deHarsh.type = 'highshelf';
      deHarsh.frequency.setValueAtTime(3400, now);
      deHarsh.gain.setValueAtTime(-5.5, now);

      const smoothLpf = ctx.createBiquadFilter();
      smoothLpf.type = 'lowpass';
      smoothLpf.frequency.setValueAtTime(7500, now);
      smoothLpf.Q.setValueAtTime(0.7, now);

      input.connect(warmth);
      warmth.connect(deHarsh);
      deHarsh.connect(smoothLpf);
      smoothLpf.connect(destNode || ctx.destination);
      return input;
    }

    async startTanpura(ctx, anyOtherSolo, destNode) {
      this.stopTanpura();
      const buf = await this.loadTanpuraSample(ctx, this.state.scaleNote);
      if (!buf || !this.state.tanpuraEnabled) return false;

      this.tanpuraGainNode = ctx.createGain();
      const g = this.getEffectiveGains(anyOtherSolo);
      this.tanpuraGainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
      this.tanpuraGainNode.gain.linearRampToValueAtTime(g.t3, ctx.currentTime + 0.12);
      const busIn = this.buildAccompDeHarshBus(ctx, destNode || ctx.destination);
      this.tanpuraGainNode.connect(busIn);
      if (this.recordDestNode) {
        try { this.tanpuraGainNode.connect(this.recordDestNode); } catch (_) {}
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.setValueAtTime(getTuningRatio(this.state.tuningHz), ctx.currentTime);
      src.connect(this.tanpuraGainNode);
      src.start(ctx.currentTime);
      this.tanpuraSource = src;
      this.tanpuraActive = true;
      return true;
    }

    stopTanpura() {
      if (this.tanpuraSource) {
        try { this.tanpuraSource.stop(); this.tanpuraSource.disconnect(); } catch (_) {}
        this.tanpuraSource = null;
      }
      if (this.tanpuraGainNode) {
        try { this.tanpuraGainNode.disconnect(); } catch (_) {}
        this.tanpuraGainNode = null;
      }
      this.tanpuraActive = false;
    }

    scheduleVariationFill(ctx, busInput, matraTime, beatSec, strokeOpts, mode, cycleNum, matra, totalMatras) {
      if (mode === 'steady') return;
      const cycleInterval = mode === 'live' ? 4 : 8;
      const isPreSam = matra === totalMatras - 1;
      const onFillCycle = (cycleNum + 1) % cycleInterval === 0;
      if (isPreSam && onFillCycle) {
        const fillPattern = ['ti', 'ra', 'ke', 'ta'];
        const subDur = beatSec / fillPattern.length;
        fillPattern.forEach((s, i) => {
          const t = Math.max((ctx.currentTime || 0) + 0.002, matraTime + i * subDur);
          playExpressiveStroke(ctx, busInput, t, s, 0.44 + i * 0.05, { ...strokeOpts, isAccent: i === 3 });
        });
      } else if (mode === 'live' && matra === Math.floor(totalMatras / 2) - 1 && (cycleNum % 2 === 1)) {
        // Subtle mid-cycle mukhra accent in Live mode
        const fill = ['ge', 'na'];
        const subDur = beatSec / 2;
        fill.forEach((s, i) => {
          const t = Math.max((ctx.currentTime || 0) + 0.002, matraTime + i * subDur);
          playExpressiveStroke(ctx, busInput, t, s, 0.48, { ...strokeOpts, isAccent: false });
        });
      }
    }

    async startTabla(ctx, startTime, anyOtherSolo, destNode) {
      this.stopTabla();
      await Promise.all([
        this.loadTablaSamples(ctx),
        this.loadTablaLoop(ctx, this.state.tablaTaalId)
      ]);
      if (!this.state.tablaEnabled) return false;

      this.tablaGainNode = ctx.createGain();
      const g = this.getEffectiveGains(anyOtherSolo);
      this.tablaGainNode.gain.setValueAtTime(g.t4, ctx.currentTime);
      const busIn = this.buildAccompDeHarshBus(ctx, destNode || ctx.destination);
      this.tablaGainNode.connect(busIn);
      if (this.recordDestNode) {
        try { this.tablaGainNode.connect(this.recordDestNode); } catch (_) {}
      }
      this.tablaBus = buildTablaAcousticBus(ctx, this.tablaGainNode);
      this.openDayanVoices = [];

      const tStart = Math.max(ctx.currentTime + 0.025, startTime ?? (ctx.currentTime + 0.025));
      this.tablaNextTime = tStart;
      this.tablaMatraIdx = 0;
      this.tablaActive = true;

      const loopBuf = this.getStretchedTablaLoop(ctx, this.state.tablaTaalId, this.state.tablaBpm);
      if (loopBuf) {
        const lSrc = ctx.createBufferSource();
        lSrc.buffer = loopBuf;
        lSrc.loop = true;
        lSrc.playbackRate.setValueAtTime(this.getLoopPitchRate(this.state.tablaTaalId), tStart);
        lSrc.connect(this.tablaBus.input);
        lSrc.start(tStart);
        this.tablaLoopSource = lSrc;
      }

      const lookaheadSec = 0.11;
      const tick = () => {
        if (!this.tablaActive || !this.state.tablaEnabled || !this.tablaBus) return;
        const taal = TAALS[this.state.tablaTaalId] || TAALS.teentaal;
        const usingLoop = Boolean(this.tablaLoopSource);
        if (usingLoop) {
          this.tablaLoopSource.playbackRate.setTargetAtTime(this.getLoopPitchRate(this.state.tablaTaalId), ctx.currentTime, 0.03);
        }

        while (this.tablaNextTime < ctx.currentTime + lookaheadSec) {
          const cycleNum = Math.floor(this.tablaMatraIdx / taal.matras);
          const matra = this.tablaMatraIdx % taal.matras;
          const bol = taal.bols[matra];
          const bpmNow = clamp(this.state.tablaBpm || 120, 30, 300);
          const beatSec = 60 / bpmNow;
          const feel = getMatraFeel(taal, matra, beatSec, this._liveRng, bpmNow);

          const strokeOpts = {
            noteName: this.state.scaleNote,
            tuningHz: this.state.tuningHz,
            isAccent: feel.isAccent,
            isDrut: feel.isDrut,
            buffers: this.tablaBuffers,
            openDayanVoices: this.openDayanVoices,
            rng: this._liveRng
          };

          if (usingLoop) {
            // Overlay organic 4/8-cycle tihai & mukhra variation fills on top of the real loop
            this.scheduleVariationFill(ctx, this.tablaBus.input, this.tablaNextTime, beatSec, strokeOpts, this.state.tablaFillMode, cycleNum, matra, taal.matras);
          } else {
            // Seamless fallback to expressive multi-sampled bol engine
            if (Array.isArray(bol)) {
              const subDur = beatSec / bol.length;
              bol.forEach((subStroke, si) => {
                const subVel = si === 0 ? feel.baseVel * 0.72 : feel.baseVel * (0.45 + 0.18 * (si % 2));
                const t = Math.max(ctx.currentTime + 0.002, this.tablaNextTime + feel.offsetSec + si * subDur);
                playExpressiveStroke(ctx, this.tablaBus.input, t, subStroke, subVel, strokeOpts);
              });
            } else {
              const t = Math.max(ctx.currentTime + 0.002, this.tablaNextTime + feel.offsetSec);
              playExpressiveStroke(ctx, this.tablaBus.input, t, bol, feel.baseVel, strokeOpts);

              const nextMatra = (matra + 1) % taal.matras;
              const nextMarker = taal.markers[nextMatra] || '';
              if ((nextMarker === 'X' || nextMarker === '2' || nextMarker === '3') && this._liveRng() < 0.45 && beatSec > 0.25) {
                const pickupStroke = this._liveRng() < 0.5 ? 'ke' : 'ra';
                const pickupT = Math.max(ctx.currentTime + 0.004, this.tablaNextTime + beatSec - Math.min(0.095, beatSec * 0.16));
                playExpressiveStroke(ctx, this.tablaBus.input, pickupT, pickupStroke, 0.36, {
                  ...strokeOpts,
                  isAccent: false
                });
              }
            }
          }

          if (typeof this.onMatraTick === 'function') {
            const delayMs = Math.max(0, (this.tablaNextTime - ctx.currentTime) * 1000);
            const mNum = matra + 1;
            const bStr = Array.isArray(bol) ? bol.join('-') : bol;
            const tid = setTimeout(() => {
              this.tablaUiTimers?.delete(tid);
              if (this.tablaActive) this.onMatraTick(mNum, taal.matras, feel.marker, bStr);
            }, delayMs);
            this.tablaUiTimers?.add(tid);
          }

          this.tablaNextTime += beatSec;
          this.tablaMatraIdx++;
        }
      };

      tick();
      this.tablaTimerId = setInterval(tick, 25);
      return true;
    }

    stopTabla() {
      if (this.tablaTimerId !== null) {
        clearInterval(this.tablaTimerId);
        this.tablaTimerId = null;
      }
      if (this.tablaUiTimers) {
        this.tablaUiTimers.forEach((id) => clearTimeout(id));
        this.tablaUiTimers.clear();
      }
      if (this.tablaLoopSource) {
        try { this.tablaLoopSource.stop(); this.tablaLoopSource.disconnect(); } catch (_) {}
        this.tablaLoopSource = null;
      }
      if (this.tablaGainNode) {
        try { this.tablaGainNode.disconnect(); } catch (_) {}
        this.tablaGainNode = null;
      }
      this.tablaBus = null;
      this.openDayanVoices = [];
      this.tablaActive = false;
    }

    stopAll() {
      this.stopTanpura();
      this.stopTabla();
    }

    /**
     * Render Track 3 (Tanpura) & Track 4 (Tabla) identically into OfflineAudioContext for Master Mix WAV export.
     */
    renderOffline(offlineCtx, durationSec, gains) {
      if (!offlineCtx || durationSec <= 0) return;

      const offlineDeHarshBus = this.buildAccompDeHarshBus(offlineCtx, offlineCtx.destination);

      // Track 3: Tanpura
      if (this.state.tanpuraEnabled && gains.t3 > 0.001) {
        const buf = this.tanpuraBuffers.get(this.state.scaleNote);
        if (buf) {
          const t3Gain = offlineCtx.createGain();
          t3Gain.gain.setValueAtTime(gains.t3, 0);
          t3Gain.connect(offlineDeHarshBus);
          const src = offlineCtx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.playbackRate.setValueAtTime(getTuningRatio(this.state.tuningHz), 0);
          src.connect(t3Gain);
          src.start(0);
          src.stop(durationSec);
        }
      }

      // Track 4: Real-loop Tabla (when loaded) + variation fills, or expressive bol fallback
      if (this.state.tablaEnabled && gains.t4 > 0.001) {
        const t4Gain = offlineCtx.createGain();
        t4Gain.gain.setValueAtTime(gains.t4, 0);
        t4Gain.connect(offlineDeHarshBus);
        const bus = buildTablaAcousticBus(offlineCtx, t4Gain);
        const openVoices = [];
        const rng = mulberry32(0x7AB1A999);

        const loopBuf = this.getStretchedTablaLoop(offlineCtx, this.state.tablaTaalId, this.state.tablaBpm);
        if (loopBuf) {
          const lSrc = offlineCtx.createBufferSource();
          lSrc.buffer = loopBuf;
          lSrc.loop = true;
          lSrc.playbackRate.setValueAtTime(this.getLoopPitchRate(this.state.tablaTaalId), 0);
          lSrc.connect(bus.input);
          lSrc.start(0);
          lSrc.stop(durationSec);
        }

        const taal = TAALS[this.state.tablaTaalId] || TAALS.teentaal;
        const bpmNow = clamp(this.state.tablaBpm || 120, 30, 300);
        const beatSec = 60 / bpmNow;
        let t = 0;
        let idx = 0;
        while (t < durationSec - 0.01) {
          const cycleNum = Math.floor(idx / taal.matras);
          const matra = idx % taal.matras;
          const bol = taal.bols[matra];
          const feel = getMatraFeel(taal, matra, beatSec, rng, bpmNow);

          const strokeOpts = {
            noteName: this.state.scaleNote,
            tuningHz: this.state.tuningHz,
            isAccent: feel.isAccent,
            isDrut: feel.isDrut,
            buffers: this.tablaBuffers,
            openDayanVoices: openVoices,
            rng
          };

          if (loopBuf) {
            if (t < durationSec - 0.05) {
              this.scheduleVariationFill(offlineCtx, bus.input, t, beatSec, strokeOpts, this.state.tablaFillMode, cycleNum, matra, taal.matras);
            }
          } else {
            if (Array.isArray(bol)) {
              const subDur = beatSec / bol.length;
              bol.forEach((subStroke, si) => {
                const st = Math.max(0, t + feel.offsetSec + si * subDur);
                if (st < durationSec) {
                  const subVel = si === 0 ? feel.baseVel * 0.72 : feel.baseVel * (0.45 + 0.18 * (si % 2));
                  playExpressiveStroke(offlineCtx, bus.input, st, subStroke, subVel, strokeOpts);
                }
              });
            } else {
              const st = Math.max(0, t + feel.offsetSec);
              if (st < durationSec) {
                playExpressiveStroke(offlineCtx, bus.input, st, bol, feel.baseVel, strokeOpts);
              }

              const nextMatra = (matra + 1) % taal.matras;
              const nextMarker = taal.markers[nextMatra] || '';
              if ((nextMarker === 'X' || nextMarker === '2' || nextMarker === '3') && rng() < 0.45 && beatSec > 0.25) {
                const pickupStroke = rng() < 0.5 ? 'ke' : 'ra';
                const pickupT = Math.max(0, t + beatSec - Math.min(0.095, beatSec * 0.16));
                if (pickupT < durationSec) {
                  playExpressiveStroke(offlineCtx, bus.input, pickupT, pickupStroke, 0.36, {
                    ...strokeOpts,
                    isAccent: false
                  });
                }
              }
            }
          }
          t += beatSec;
          idx++;
        }
      }
    }
  }

  const api = {
    NOTES_12,
    TABLA_STROKES,
    TAALS,
    getTuningRatio,
    getDayanRate,
    getStrokeRate,
    buildTablaAcousticBus,
    timeStretchAudioBufferWSOLA,
    synthesizeTablaStroke,
    playExpressiveStroke,
    TanpuraTablaEngine
  };

  global.StudioTanpuraTabla = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
