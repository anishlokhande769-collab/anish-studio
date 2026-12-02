(function (global) {
  'use strict';

  const TARGET_SAMPLE_RATE = 48000;
  const MAX_UNDO_STEPS = 12;

  function dbToGain(db) {
    return Math.pow(10, db / 20);
  }

  function gainToDb(gain) {
    return gain > 1e-7 ? 20 * Math.log10(gain) : -120;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const mins = Math.floor(sec / 60);
    const rem = sec - mins * 60;
    const whole = Math.floor(rem);
    const ms = Math.floor((rem - whole) * 1000);
    return (
      String(mins).padStart(2, '0') + ':' +
      String(whole).padStart(2, '0') + '.' +
      String(ms).padStart(3, '0')
    );
  }

  /**
   * Presets for Bansuri, Vocal, and clean neutral starting points.
   */
  const STRIP_PRESETS = {
    'init': {
      name: 'Flat / Init',
      eq: {
        bypass: false,
        bands: [
          { type: 'lowshelf', freq: 90, gain: 0, q: 0.7 },
          { type: 'peaking', freq: 380, gain: 0, q: 1.2 },
          { type: 'peaking', freq: 2800, gain: 0, q: 1.0 },
          { type: 'highshelf', freq: 9500, gain: 0, q: 0.7 }
        ]
      },
      comp: { bypass: false, threshold: -18, ratio: 3.0, attackMs: 12, releaseMs: 160, knee: 10, makeupDb: 2 },
      delay: { bypass: true, timeMs: 320, feedback: 0.28, toneHz: 3400, spread: 0.55, mix: 0.22, pingPong: true },
      reverb: { bypass: false, model: 'bamboo-chamber', preDelayMs: 14, decayScale: 1.0, dampingHz: 6800, width: 0.85, mix: 0.24 }
    },
    'bansuri-warm': {
      name: 'Bansuri Warm Air',
      eq: {
        bypass: false,
        bands: [
          { type: 'lowshelf', freq: 110, gain: -4.5, q: 0.7 },
          { type: 'peaking', freq: 420, gain: -1.8, q: 1.4 },
          { type: 'peaking', freq: 2600, gain: 3.2, q: 1.1 },
          { type: 'highshelf', freq: 8800, gain: 2.8, q: 0.7 }
        ]
      },
      comp: { bypass: false, threshold: -22, ratio: 2.6, attackMs: 18, releaseMs: 220, knee: 14, makeupDb: 3.0 },
      delay: { bypass: false, timeMs: 360, feedback: 0.26, toneHz: 2600, spread: 0.72, mix: 0.16, pingPong: true },
      reverb: { bypass: false, model: 'bamboo-chamber', preDelayMs: 18, decayScale: 1.15, dampingHz: 6200, width: 0.9, mix: 0.30 }
    },
    'vocal-presence': {
      name: 'Lead Vocal Presence',
      eq: {
        bypass: false,
        bands: [
          { type: 'lowshelf', freq: 100, gain: -6.0, q: 0.8 },
          { type: 'peaking', freq: 320, gain: -2.5, q: 1.5 },
          { type: 'peaking', freq: 3400, gain: 4.0, q: 1.2 },
          { type: 'highshelf', freq: 11000, gain: 3.5, q: 0.7 }
        ]
      },
      comp: { bypass: false, threshold: -20, ratio: 4.0, attackMs: 8, releaseMs: 140, knee: 8, makeupDb: 4.5 },
      delay: { bypass: false, timeMs: 290, feedback: 0.22, toneHz: 3200, spread: 0.5, mix: 0.14, pingPong: true },
      reverb: { bypass: false, model: 'vocal-plate', preDelayMs: 22, decayScale: 0.95, dampingHz: 9500, width: 0.85, mix: 0.22 }
    },
    'intimate-acoustic': {
      name: 'Intimate Acoustic',
      eq: {
        bypass: false,
        bands: [
          { type: 'lowshelf', freq: 85, gain: -2.5, q: 0.7 },
          { type: 'peaking', freq: 520, gain: 1.2, q: 1.0 },
          { type: 'peaking', freq: 2400, gain: 1.8, q: 0.9 },
          { type: 'highshelf', freq: 9000, gain: 1.5, q: 0.7 }
        ]
      },
      comp: { bypass: false, threshold: -16, ratio: 2.2, attackMs: 24, releaseMs: 250, knee: 16, makeupDb: 1.5 },
      delay: { bypass: true, timeMs: 240, feedback: 0.18, toneHz: 2800, spread: 0.4, mix: 0.12, pingPong: false },
      reverb: { bypass: false, model: 'concert-hall', preDelayMs: 26, decayScale: 0.85, dampingHz: 5200, width: 0.8, mix: 0.20 }
    }
  };

  function createDefaultState() {
    const preset = JSON.parse(JSON.stringify(STRIP_PRESETS['bansuri-warm']));
    const defaultYtBackend = (typeof window !== 'undefined' && window.location && ['localhost', '127.0.0.1'].includes(window.location.hostname))
      ? window.location.origin
      : 'http://127.0.0.1:8765';
    return {
      inputGainDb: 0,
      inputMode: 'dual-mono', // 'dual-mono' | 'stereo'
      micSensitivity: 1.8,
      micSensitivityManual: false,
      noiseGateDb: -46,
      noiseGateManual: false,
      masterBoost: 1.25,
      monitor: false,
      monitorLevel: 0.75,
      countInEnabled: false,
      countInBpm: 120,
      abDry: false,
      loop: false,
      backingGain: 0.75,
      backingPan: 0,
      backingMuted: false,
      backingSolo: false,
      backingLatencyMs: 0,
      autoLatencyApplied: false,
      takeGain: 1.0,
      takePan: 0,
      takeMuted: false,
      takeSolo: false,
      vocalSyncOffsetMs: 0,
      ytBackendUrl: defaultYtBackend,
      includeBackingInExport: true,
      applyDspInExport: true,
      normalizeExport: false,
      includeAccompInRec: false,
      fadeInMs: 20,
      fadeOutMs: 40,
      fadeCurve: 'equal-power', // 'equal-power' | 'linear'
      dsp: preset
    };
  }

  /**
   * RBJ Biquad magnitude response in dB at frequency f (Hz) for live EQ graph plotting
   * without requiring a running AudioContext.
   */
  function evalBiquadDb(band, f, sampleRate) {
    const sr = sampleRate || TARGET_SAMPLE_RATE;
    const w0 = (2 * Math.PI * clamp(band.freq, 20, sr * 0.45)) / sr;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const A = Math.pow(10, band.gain / 40);
    const q = Math.max(0.1, band.q);
    const alpha = sinW0 / (2 * q);

    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

    if (band.type === 'peaking') {
      b0 = 1 + alpha * A;
      b1 = -2 * cosW0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosW0;
      a2 = 1 - alpha / A;
    } else if (band.type === 'lowshelf') {
      const shelfSlopeTerm = Math.max(0.05, (A + 1 / A) * (1 / q - 1) + 2);
      const sAlpha = 2 * Math.sqrt(A) * (sinW0 / 2) * Math.sqrt(shelfSlopeTerm);
      b0 = A * ((A + 1) - (A - 1) * cosW0 + sAlpha);
      b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
      b2 = A * ((A + 1) - (A - 1) * cosW0 - sAlpha);
      a0 = (A + 1) + (A - 1) * cosW0 + sAlpha;
      a1 = -2 * ((A - 1) + (A + 1) * cosW0);
      a2 = (A + 1) + (A - 1) * cosW0 - sAlpha;
    } else if (band.type === 'highshelf') {
      const sAlpha = 2 * Math.sqrt(A) * (sinW0 / 2) * Math.SQRT2;
      b0 = A * ((A + 1) + (A - 1) * cosW0 + sAlpha);
      b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
      b2 = A * ((A + 1) + (A - 1) * cosW0 - sAlpha);
      a0 = (A + 1) - (A - 1) * cosW0 + sAlpha;
      a1 = 2 * ((A - 1) - (A + 1) * cosW0);
      a2 = (A + 1) - (A - 1) * cosW0 - sAlpha;
    }

    const w = (2 * Math.PI * f) / sr;
    const cosW = Math.cos(w);
    const cos2W = Math.cos(2 * w);
    const sinW = Math.sin(w);
    const sin2W = Math.sin(2 * w);

    const numRe = b0 + b1 * cosW + b2 * cos2W;
    const numIm = -(b1 * sinW + b2 * sin2W);
    const denRe = a0 + a1 * cosW + a2 * cos2W;
    const denIm = -(a1 * sinW + a2 * sin2W);

    const magSq = (numRe * numRe + numIm * numIm) / Math.max(1e-18, denRe * denRe + denIm * denIm);
    return 10 * Math.log10(Math.max(1e-12, magSq));
  }

  /**
   * Builds the full Web Audio DSP chain (4-Band EQ -> Compressor -> Stereo Analog Delay -> Convolver Reverb).
   * Shared identically between live AudioContext and OfflineAudioContext export.
   */
  function buildDspChain(ctx, dsp, irBuffer, opts) {
    const isOffline = Boolean(opts && opts.offline);
    const now = ctx.currentTime || 0;

    const input = ctx.createGain();
    const output = ctx.createGain();

    // 1. 4-Band Parametric EQ with glitch-free bypass crossfade
    const eqInput = ctx.createGain();
    const eqDry = ctx.createGain();
    const eqWet = ctx.createGain();
    const eqOut = ctx.createGain();

    input.connect(eqInput);
    eqInput.connect(eqDry);
    eqDry.connect(eqOut);

    const eqFilters = dsp.eq.bands.map((b) => {
      const f = ctx.createBiquadFilter();
      f.type = b.type;
      f.frequency.setValueAtTime(b.freq, now);
      f.gain.setValueAtTime(b.gain, now);
      f.Q.setValueAtTime(b.q, now);
      return f;
    });

    eqInput.connect(eqFilters[0]);
    for (let i = 0; i < eqFilters.length - 1; i++) {
      eqFilters[i].connect(eqFilters[i + 1]);
    }
    eqFilters[eqFilters.length - 1].connect(eqWet);
    eqWet.connect(eqOut);

    eqDry.gain.setValueAtTime(dsp.eq.bypass ? 1 : 0, now);
    eqWet.gain.setValueAtTime(dsp.eq.bypass ? 0 : 1, now);

    // 2. Studio Compressor with makeup gain & bypass
    const compDry = ctx.createGain();
    const compWet = ctx.createGain();
    const compOut = ctx.createGain();
    const compressor = ctx.createDynamicsCompressor();
    const compMakeup = ctx.createGain();

    compressor.threshold.setValueAtTime(dsp.comp.threshold, now);
    compressor.ratio.setValueAtTime(dsp.comp.ratio, now);
    compressor.attack.setValueAtTime(dsp.comp.attackMs / 1000, now);
    compressor.release.setValueAtTime(dsp.comp.releaseMs / 1000, now);
    compressor.knee.setValueAtTime(dsp.comp.knee, now);
    compMakeup.gain.setValueAtTime(dbToGain(dsp.comp.makeupDb), now);

    eqOut.connect(compDry);
    compDry.connect(compOut);

    eqOut.connect(compressor);
    compressor.connect(compMakeup);
    compMakeup.connect(compWet);
    compWet.connect(compOut);

    compDry.gain.setValueAtTime(dsp.comp.bypass ? 1 : 0, now);
    compWet.gain.setValueAtTime(dsp.comp.bypass ? 0 : 1, now);

    // 3. Stereo Analog Delay (True stereo L/R delay with warm LPF/HPF feedback & ping-pong crossfeed)
    const delayDry = ctx.createGain();
    const delaySend = ctx.createGain();
    const delayOut = ctx.createGain();
    const delaySplitter = ctx.createChannelSplitter(2);
    const delayMerger = ctx.createChannelMerger(2);

    const delayL = ctx.createDelay(2.0);
    const delayR = ctx.createDelay(2.0);
    const hpfL = ctx.createBiquadFilter();
    const hpfR = ctx.createBiquadFilter();
    const lpfL = ctx.createBiquadFilter();
    const lpfR = ctx.createBiquadFilter();

    hpfL.type = 'highpass';
    hpfR.type = 'highpass';
    hpfL.frequency.setValueAtTime(120, now);
    hpfR.frequency.setValueAtTime(120, now);

    lpfL.type = 'lowpass';
    lpfR.type = 'lowpass';
    lpfL.frequency.setValueAtTime(dsp.delay.toneHz, now);
    lpfR.frequency.setValueAtTime(dsp.delay.toneHz, now);

    const fbSelfL = ctx.createGain();
    const fbSelfR = ctx.createGain();
    const fbCrossLR = ctx.createGain();
    const fbCrossRL = ctx.createGain();

    const baseTimeSec = clamp(dsp.delay.timeMs, 10, 1500) / 1000;
    const spreadRatio = 1 + clamp(dsp.delay.spread, 0, 1) * 0.35;
    delayL.delayTime.setValueAtTime(baseTimeSec, now);
    delayR.delayTime.setValueAtTime(Math.min(1.95, baseTimeSec * spreadRatio), now);

    const totalFb = clamp(dsp.delay.feedback, 0, 0.85);
    const crossAmt = dsp.delay.pingPong ? 0.72 : 0.15;
    fbSelfL.gain.setValueAtTime(totalFb * (1 - crossAmt), now);
    fbSelfR.gain.setValueAtTime(totalFb * (1 - crossAmt), now);
    fbCrossLR.gain.setValueAtTime(totalFb * crossAmt, now);
    fbCrossRL.gain.setValueAtTime(totalFb * crossAmt, now);

    compOut.connect(delayDry);
    delayDry.connect(delayOut);

    compOut.connect(delaySend);
    delaySend.connect(delaySplitter);
    delaySplitter.connect(delayL, 0);
    delaySplitter.connect(delayR, 1);

    delayL.connect(hpfL);
    hpfL.connect(lpfL);
    lpfL.connect(fbSelfL);
    fbSelfL.connect(delayL);
    lpfL.connect(fbCrossLR);
    fbCrossLR.connect(delayR);

    delayR.connect(hpfR);
    hpfR.connect(lpfR);
    lpfR.connect(fbSelfR);
    fbSelfR.connect(delayR);
    lpfR.connect(fbCrossRL);
    fbCrossRL.connect(delayL);

    lpfL.connect(delayMerger, 0, 0);
    lpfR.connect(delayMerger, 0, 1);
    delayMerger.connect(delayOut);

    const delayWetVal = dsp.delay.bypass ? 0 : clamp(dsp.delay.mix, 0, 1);
    delayDry.gain.setValueAtTime(1.0, now);
    delaySend.gain.setValueAtTime(delayWetVal, now);

    // 4. Dedicated Studio Reverb Rack (ConvolverNode)
    const revDry = ctx.createGain();
    const revWet = ctx.createGain();
    const revPreDelay = ctx.createDelay(0.25);
    const revDamp = ctx.createBiquadFilter();
    const convolver = ctx.createConvolver();
    convolver.normalize = true;
    if (irBuffer) {
      convolver.buffer = irBuffer;
    }

    revPreDelay.delayTime.setValueAtTime(clamp(dsp.reverb.preDelayMs, 0, 200) / 1000, now);
    revDamp.type = 'lowpass';
    revDamp.frequency.setValueAtTime(clamp(dsp.reverb.dampingHz, 1200, 18000), now);

    delayOut.connect(revDry);
    delayOut.connect(revPreDelay);
    revPreDelay.connect(revDamp);
    revDamp.connect(convolver);
    convolver.connect(revWet);

    const revMix = dsp.reverb.bypass ? 0 : clamp(dsp.reverb.mix, 0, 1);
    revDry.gain.setValueAtTime(1 - revMix * 0.45, now);
    revWet.gain.setValueAtTime(revMix, now);

    if (isOffline) {
      revDry.connect(output);
      revWet.connect(output);
    } else {
      // Gentle brickwall protection during live monitoring/playback
      const safetyLimiter = ctx.createDynamicsCompressor();
      safetyLimiter.threshold.setValueAtTime(-0.5, now);
      safetyLimiter.knee.setValueAtTime(0, now);
      safetyLimiter.ratio.setValueAtTime(20, now);
      safetyLimiter.attack.setValueAtTime(0.001, now);
      safetyLimiter.release.setValueAtTime(0.08, now);
      revDry.connect(safetyLimiter);
      revWet.connect(safetyLimiter);
      safetyLimiter.connect(output);
    }

    return {
      input,
      output,
      nodes: {
        eqDry, eqWet, eqFilters,
        compDry, compWet, compressor, compMakeup,
        delayDry, delaySend, delayL, delayR, lpfL, lpfR, fbSelfL, fbSelfR, fbCrossLR, fbCrossRL,
        revDry, revWet, revPreDelay, revDamp, convolver
      }
    };
  }

  /**
   * Hardware Rotary Knob controller: supports vertical drag, mouse wheel, double-click reset,
   * and keyboard arrow adjustment.
   */
  function mountRotaryKnob(el, config) {
    const {
      min, max, value, defaultValue, step, scale, format, onChange
    } = config;

    let current = clamp(value, min, max);
    const isLog = scale === 'log';

    if (!el.querySelector('svg')) {
      el.innerHTML =
        '<svg class="knob-svg" viewBox="0 0 56 56" aria-hidden="true">' +
        '<path class="knob-arc-bg" d="M 11.98 44.02 A 22.66 22.66 0 1 1 44.02 44.02" />' +
        '<path class="knob-arc-val" d="M 11.98 44.02 A 22.66 22.66 0 1 1 44.02 44.02" />' +
        '</svg>' +
        '<div class="knob-cap"><div class="knob-pointer"></div></div>';
    }

    function valToNorm(v) {
      if (isLog) {
        const lMin = Math.log(Math.max(1e-4, min));
        const lMax = Math.log(Math.max(1e-4, max));
        return (Math.log(Math.max(1e-4, v)) - lMin) / (lMax - lMin);
      }
      return (v - min) / (max - min);
    }

    function normToVal(n) {
      const cn = clamp(n, 0, 1);
      let v;
      if (isLog) {
        const lMin = Math.log(Math.max(1e-4, min));
        const lMax = Math.log(Math.max(1e-4, max));
        v = Math.exp(lMin + cn * (lMax - lMin));
      } else {
        v = min + cn * (max - min);
      }
      if (step && step > 0) {
        v = Math.round(v / step) * step;
      }
      return clamp(v, min, max);
    }

    const arcPath = el.querySelector('.knob-arc-val');
    const pointerEl = el.querySelector('.knob-pointer');
    const valEl = el.parentElement ? el.parentElement.querySelector('.knob-val') : null;

    const ARC_LENGTH = 106.8; // circumference * 270/360 for r=22.6

    function render(v) {
      current = clamp(v, min, max);
      const norm = valToNorm(current);
      const deg = -135 + norm * 270;
      if (pointerEl) {
        pointerEl.style.transform = `rotate(${deg}deg)`;
      }
      if (arcPath) {
        arcPath.style.strokeDasharray = `${ARC_LENGTH}`;
        arcPath.style.strokeDashoffset = `${ARC_LENGTH * (1 - norm)}`;
      }
      if (valEl) {
        valEl.textContent = format ? format(current) : current.toFixed(1);
      }
      el.setAttribute('aria-valuenow', current.toFixed(3));
    }

    function setValue(v, emit) {
      const next = clamp(v, min, max);
      render(next);
      if (emit && typeof onChange === 'function') {
        onChange(next);
      }
    }

    let dragging = false;
    let startY = 0;
    let startNorm = 0;

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      startY = e.clientY;
      startNorm = valToNorm(current);
      el.setPointerCapture(e.pointerId);
      el.classList.add('active');
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const sensitivity = e.shiftKey ? 360 : 140;
      const delta = (startY - e.clientY) / sensitivity;
      setValue(normToVal(startNorm + delta), true);
    });

    el.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('active');
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
    });

    el.addEventListener('dblclick', () => {
      setValue(defaultValue, true);
    });

    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 0.01 : 0.035);
      setValue(normToVal(valToNorm(current) + delta), true);
    }, { passive: false });

    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        e.preventDefault();
        setValue(normToVal(valToNorm(current) + 0.03), true);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setValue(normToVal(valToNorm(current) - 0.03), true);
      }
    });

    render(current);
    return {
      setValue: (v) => setValue(v, false),
      getValue: () => current
    };
  }

  /**
   * Main Studio DAW Controller
   */
  class StudioDAW {
    constructor() {
      this.state = createDefaultState();
      this.audioCtx = null;
      this.micStream = null;
      this.micSource = null;
      this.inputGainNode = null;
      this.meterAnalyserL = null;
      this.meterAnalyserR = null;
      this.captureNode = null;
      this.captureSink = null;
      this.workletUrl = null;

      this.isRecording = false;
      this.isCountingIn = false;
      this.countInAbort = null;
      this.metroTimerId = null;
      this.metroNextNoteTime = 0;
      this.metroBeatIdx = 0;
      this.isPlaying = false;
      this.recChunksL = [];
      this.recChunksR = [];
      this.recSampleCount = 0;
      this.recPunchInSec = 0;
      this.liveRecPeaks = [];

      this.takeBuffer = null;
      this.takePeaks = null;
      this.backingBuffer = null;
      this.backingPeaks = null;
      this.backingFileName = '';
      this.loadedYtUrl = '';
      this.ytPlayer = null;
      this.ytPlayerReady = false;
      this.ytPlayingWaiters = [];
      this._ytApiPromise = null;
      this._holdYtAtSec = null;
      this._pendingYtPlaySec = null;
      this._currentYtVid = '';
      this.useLocalVideo = false;
      this.backendReachable = null;
      this.wakeLockSentinel = null;
      this.tanpuraTabla = global.StudioTanpuraTabla
        ? new global.StudioTanpuraTabla.TanpuraTablaEngine({
            onMatraTick: (m, total, marker, bol) => this.updateTablaMatraUI(m, total, marker, bol)
          })
        : null;

      this.undoStack = [];
      this.redoStack = [];

      this.playheadSec = 0;
      this.playStartCtxTime = 0;
      this.playOffsetSec = 0;
      this.activeTakeSource = null;
      this.activeBackingSource = null;
      this.liveBackingGain = null;
      this.liveBackingPan = null;
      this.liveTakeGain = null;
      this.liveTakePan = null;
      this.monitorGainNode = null;
      this.liveChain = null;
      this.monitorChain = null;
      this.irBuffer = null;

      this.selStartSec = null;
      this.selEndSec = null;

      this.peakHoldL = -60;
      this.peakHoldR = -60;
      this.clipLatched = false;

      this.knobs = {};
      this.rafId = null;
      this._meterTmpBuf = new Float32Array(1024);

      this.cacheDom();
      this.buildKnobControls();
      this.bindEvents();
      this.updateEnvBadge();
      this.refreshMicrophones(false);
      this.applyAudioRouteDefaults();
      if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
        navigator.mediaDevices.addEventListener('devicechange', () => {
          this.refreshMicrophones(false);
          this.applyAudioRouteDefaults();
        });
      }
      this.drawEqCurve();
      this.updateReverbIR();
      this.drawWaveform();
      this.drawMeters(-60, -60, 0);
      this.bindWorkspaceTabs();
      this.initBackendModeUI();
      this.populateTablaTaalSelect();
      this.ensureYtIframeApi();
      this.startAnimationLoop();
    }

    cacheDom() {
      this.dom = {
        envBadge: document.getElementById('env-badge'),
        sampleRateBadge: document.getElementById('sr-badge'),
        timecode: document.getElementById('timecode-display'),
        durationDisplay: document.getElementById('duration-display'),
        statusMsg: document.getElementById('status-msg'),

        btnRec: document.getElementById('btn-rec'),
        btnPlay: document.getElementById('btn-play'),
        btnStop: document.getElementById('btn-stop'),
        btnLoop: document.getElementById('btn-loop'),
        btnMonitor: document.getElementById('btn-monitor'),
        btnCountIn: document.getElementById('btn-count-in'),
        countInBpm: document.getElementById('count-in-bpm'),
        btnAbFx: document.getElementById('btn-ab-fx'),
        btnUndo: document.getElementById('btn-undo'),
        btnRedo: document.getElementById('btn-redo'),
        btnClear: document.getElementById('btn-clear'),
        presetSelect: document.getElementById('strip-preset-select'),

        micSelect: document.getElementById('mic-select'),
        btnRefreshMics: document.getElementById('btn-refresh-mics'),
        inputModeSelect: document.getElementById('input-mode-select'),
        micConstraintBadges: document.getElementById('mic-constraint-badges'),
        peakMeterCanvas: document.getElementById('peak-meter-canvas'),
        peakDbReadout: document.getElementById('peak-db-readout'),
        clipIndicator: document.getElementById('clip-indicator'),
        btnDirectMonitor: document.getElementById('btn-direct-monitor'),
        monitorLevelSlider: document.getElementById('monitor-level-slider'),
        monitorLevelVal: document.getElementById('monitor-level-val'),
        chkRecAccomp: document.getElementById('chk-rec-accomp'),
        micSensitivitySlider: document.getElementById('mic-sensitivity-slider'),
        micSensitivityVal: document.getElementById('mic-sensitivity-val'),
        noiseGateSelect: document.getElementById('noise-gate-select'),
        noiseGateLed: document.getElementById('noise-gate-led'),
        masterBoostSlider: document.getElementById('master-boost-slider'),
        masterBoostVal: document.getElementById('master-boost-val'),

        backingDropzone: document.getElementById('backing-dropzone'),
        backingInput: document.getElementById('backing-file-input'),
        btnImportBacking: document.getElementById('btn-import-backing'),
        backingName: document.getElementById('backing-name'),
        btnBackingMute: document.getElementById('btn-backing-mute'),
        btnClearBacking: document.getElementById('btn-clear-backing'),
        latencyInput: document.getElementById('backing-latency-input'),
        btnAutoLatency: document.getElementById('btn-auto-latency'),

        ytUrlInput: document.getElementById('yt-url-input'),
        btnLoadYoutube: document.getElementById('btn-load-youtube'),
        ytBackendUrl: document.getElementById('yt-backend-url'),
        ytStatus: document.getElementById('yt-status'),
        btnYtEmbedToggle: document.getElementById('btn-yt-embed-toggle'),
        btnYtEmbedClose: document.getElementById('btn-yt-embed-close'),
        ytEmbedWrap: document.getElementById('yt-embed-wrap'),
        karaokeVideo: document.getElementById('karaoke-video'),
        ytEmbedPlayer: document.getElementById('yt-embed-player'),
        ytEmbedBadge: document.getElementById('yt-embed-badge'),
        btnToggleLocalBackend: document.getElementById('btn-toggle-local-backend'),
        ytBackendWrap: document.getElementById('yt-backend-wrap'),

        btnTanpuraToggle: document.getElementById('btn-tanpura-toggle'),
        tanpuraScaleSelect: document.getElementById('tanpura-scale-select'),
        btnTuning432: document.getElementById('btn-tuning-432'),
        btnTablaToggle: document.getElementById('btn-tabla-toggle'),
        tablaTaalSelect: document.getElementById('tabla-taal-select'),
        tablaFillSelect: document.getElementById('tabla-fill-select'),
        tablaBpmSlider: document.getElementById('tabla-bpm-slider'),
        tablaBpmInput: document.getElementById('tabla-bpm-input'),
        tablaMatraDisplay: document.getElementById('tabla-matra-display'),
        tablaBolDisplay: document.getElementById('tabla-bol-display'),

        btnT3Mute: document.getElementById('btn-t3-mute'),
        btnT3Solo: document.getElementById('btn-t3-solo'),
        sliderT3Vol: document.getElementById('slider-t3-vol'),
        valT3Vol: document.getElementById('val-t3-vol'),

        btnT4Mute: document.getElementById('btn-t4-mute'),
        btnT4Solo: document.getElementById('btn-t4-solo'),
        sliderT4Vol: document.getElementById('slider-t4-vol'),
        valT4Vol: document.getElementById('val-t4-vol'),

        miniT1Vol: document.getElementById('mini-t1-vol'),
        miniT1Mute: document.getElementById('mini-t1-mute'),
        miniT1Solo: document.getElementById('mini-t1-solo'),
        miniT2Vol: document.getElementById('mini-t2-vol'),
        miniT2Mute: document.getElementById('mini-t2-mute'),
        miniT2Solo: document.getElementById('mini-t2-solo'),
        miniT3Vol: document.getElementById('mini-t3-vol'),
        miniT3Mute: document.getElementById('mini-t3-mute'),
        miniT3Solo: document.getElementById('mini-t3-solo'),
        miniT4Vol: document.getElementById('mini-t4-vol'),
        miniT4Mute: document.getElementById('mini-t4-mute'),
        miniT4Solo: document.getElementById('mini-t4-solo'),
        btnMiniExport: document.getElementById('btn-mini-export'),

        btnT1Mute: document.getElementById('btn-t1-mute'),
        btnT1Solo: document.getElementById('btn-t1-solo'),
        sliderT1Vol: document.getElementById('slider-t1-vol'),
        valT1Vol: document.getElementById('val-t1-vol'),
        sliderT1Pan: document.getElementById('slider-t1-pan'),
        valT1Pan: document.getElementById('val-t1-pan'),

        btnT2Mute: document.getElementById('btn-t2-mute'),
        btnT2Solo: document.getElementById('btn-t2-solo'),
        sliderT2Vol: document.getElementById('slider-t2-vol'),
        valT2Vol: document.getElementById('val-t2-vol'),
        sliderT2Pan: document.getElementById('slider-t2-pan'),
        valT2Pan: document.getElementById('val-t2-pan'),
        sliderVocalSync: document.getElementById('slider-vocal-sync'),
        valVocalSync: document.getElementById('val-vocal-sync'),

        eqBypassBtn: document.getElementById('btn-eq-bypass'),
        eqCanvas: document.getElementById('eq-curve-canvas'),
        compBypassBtn: document.getElementById('btn-comp-bypass'),
        compGrBar: document.getElementById('comp-gr-bar'),
        compGrReadout: document.getElementById('comp-gr-readout'),
        delayBypassBtn: document.getElementById('btn-delay-bypass'),
        delayPingPongBtn: document.getElementById('btn-delay-pingpong'),

        reverbBypassBtn: document.getElementById('btn-reverb-bypass'),
        reverbModelsGrid: document.getElementById('reverb-models-grid'),
        reverbIrCanvas: document.getElementById('reverb-ir-canvas'),
        reverbRt60Readout: document.getElementById('reverb-rt60-readout'),

        waveformCanvas: document.getElementById('waveform-canvas'),
        selReadout: document.getElementById('sel-readout'),
        btnTrim: document.getElementById('btn-trim'),
        btnCut: document.getElementById('btn-cut'),
        btnClearSel: document.getElementById('btn-clear-sel'),
        btnNormalizeTake: document.getElementById('btn-normalize-take'),
        fadeInInput: document.getElementById('fade-in-input'),
        fadeOutInput: document.getElementById('fade-out-input'),
        fadeCurveBtn: document.getElementById('btn-fade-curve'),
        takeImportInput: document.getElementById('take-file-input'),
        btnImportTake: document.getElementById('btn-import-take'),

        chkExportDsp: document.getElementById('chk-export-dsp'),
        chkExportBacking: document.getElementById('chk-export-backing'),
        chkExportNorm: document.getElementById('chk-export-norm'),
        soloExportBtns: document.getElementById('solo-export-btns'),
        dualExportBtns: document.getElementById('dual-export-btns'),
        exportDepthWrap: document.getElementById('export-depth-wrap'),
        exportBitDepth: document.getElementById('export-bit-depth'),
        btnExport16: document.getElementById('btn-export-16'),
        btnExport24: document.getElementById('btn-export-24'),
        btnExportMaster: document.getElementById('btn-export-master'),
        btnExportStem: document.getElementById('btn-export-stem'),
        exportStatus: document.getElementById('export-status')
      };
    }

    async acquireWakeLock() {
      if (typeof navigator !== 'undefined' && navigator.wakeLock && navigator.wakeLock.request) {
        try {
          this.wakeLockSentinel = await navigator.wakeLock.request('screen');
        } catch (_) {}
      }
    }

    releaseWakeLock() {
      if (this.wakeLockSentinel) {
        try { this.wakeLockSentinel.release(); } catch (_) {}
        this.wakeLockSentinel = null;
      }
    }

    isLocalHost() {
      if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) {
        return false;
      }
      return ['localhost', '127.0.0.1'].includes(window.location.hostname);
    }

    bindWorkspaceTabs() {
      const tabs = document.querySelectorAll('.ws-tab');
      const mobTabs = document.querySelectorAll('.mob-tab');
      const sections = document.querySelectorAll('[data-workspace]');
      if (!sections.length) return;

      const isNativeAndroid = Boolean(
        window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()
      );
      let activeMobileTab = 'studio-song';

      const applyMobileVisibility = () => {
        const isMob = document.body.classList.contains('android-mobile');
        sections.forEach((sec) => {
          if (isMob) {
            sec.classList.toggle('mobile-hidden', sec.dataset.mobileTab !== activeMobileTab);
          } else {
            sec.classList.remove('mobile-hidden');
          }
        });
      };

      const syncMobileMode = () => {
        const isMob = isNativeAndroid || window.innerWidth <= 820;
        document.body.classList.toggle('android-mobile', isMob);
        if (this.dom.btnImportBacking) {
          this.dom.btnImportBacking.textContent = isMob ? '🎵 Select Song from Phone' : 'Load Local Audio (Song)';
        }
        applyMobileVisibility();
      };

      tabs.forEach((tab) => {
        tab.addEventListener('click', () => {
          const target = tab.dataset.tab;
          tabs.forEach((t) => t.classList.toggle('active', t === tab));
          sections.forEach((sec) => {
            const show = target === 'all' || sec.dataset.workspace === target;
            sec.classList.toggle('workspace-hidden', !show);
          });
          requestAnimationFrame(() => {
            this.drawEqCurve();
            this.drawReverbIR();
            this.drawWaveform();
          });
        });
      });

      mobTabs.forEach((tab) => {
        tab.addEventListener('click', () => {
          activeMobileTab = tab.dataset.mobileTab || 'studio-song';
          mobTabs.forEach((t) => t.classList.toggle('active', t === tab));
          applyMobileVisibility();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          requestAnimationFrame(() => {
            this.drawEqCurve();
            this.drawReverbIR();
            this.drawWaveform();
          });
        });
      });

      syncMobileMode();
      window.addEventListener('resize', syncMobileMode);
    }

    initBackendModeUI() {
      if (!this.isLocalHost()) {
        this.dom.btnToggleLocalBackend?.classList.add('hidden');
        this.dom.ytBackendWrap?.classList.add('hidden');
        if (this.dom.ytStatus) {
          this.dom.ytStatus.textContent = 'Live YouTube Karaoke Sync Active (Upload MP3/WAV for offline Master Mix WAV merge)';
        }
      }
    }

    populateTablaTaalSelect() {
      const sel = this.dom.tablaTaalSelect;
      if (!sel || !global.StudioTanpuraTabla) return;
      sel.innerHTML = '';
      const grpClassic = document.createElement('optgroup');
      grpClassic.label = 'Well-Known Classical & Semi-Classical';
      const grpRare = document.createElement('optgroup');
      grpRare.label = 'Underrated, Semi-Classical & Rare Classical Taals';

      Object.values(global.StudioTanpuraTabla.TAALS).forEach((t) => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.name;
        if (t.category === 'classical') grpClassic.appendChild(opt);
        else grpRare.appendChild(opt);
      });
      sel.appendChild(grpClassic);
      sel.appendChild(grpRare);
      sel.value = this.tanpuraTabla ? this.tanpuraTabla.state.tablaTaalId : 'teentaal';
    }

    updateTablaMatraUI(matra, total, marker, bol) {
      if (this.dom.tablaMatraDisplay) {
        const markTxt = marker === 'X' ? ' · SAM (X)' : (marker === '0' ? ' · KHALI (0)' : (marker ? ` · TALI (${marker})` : ''));
        this.dom.tablaMatraDisplay.textContent = `MATRA: ${matra}/${total}${markTxt}`;
      }
      if (this.dom.tablaBolDisplay) {
        this.dom.tablaBolDisplay.textContent = (bol || '--').toUpperCase();
      }
    }

    setStatus(text, tone) {
      if (!this.dom.statusMsg) return;
      this.dom.statusMsg.textContent = text;
      this.dom.statusMsg.dataset.tone = tone || 'info';
    }

    updateEnvBadge() {
      const proto = window.location.protocol;
      const isFile = proto === 'file:';
      if (this.dom.envBadge) {
        this.dom.envBadge.textContent = isFile ? 'OFFLINE · FILE://' : `ONLINE · ${proto.replace(':', '').toUpperCase()}`;
        this.dom.envBadge.className = 'pill ' + (isFile ? 'pill-amber' : 'pill-green');
      }
    }

    async ensureAudioContext() {
      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        try {
          this.audioCtx = new AudioCtx({
            sampleRate: TARGET_SAMPLE_RATE,
            latencyHint: 'interactive'
          });
        } catch (_) {
          // Mobile devices (e.g. 44.1 kHz hardware) fall back cleanly to native sample rate
          this.audioCtx = new AudioCtx({ latencyHint: 'interactive' });
        }
        this.audioCtx.onstatechange = () => {
          if (this.audioCtx && this.audioCtx.state !== 'running' && (this.isPlaying || this.isRecording || this.tanpuraTabla?.tanpuraActive || this.tanpuraTabla?.tablaActive)) {
            this.audioCtx.resume().catch(() => {});
          }
        };
      }
      if (!this.masterBoostNode && this.audioCtx) {
        this.masterBoostNode = this.audioCtx.createGain();
        this.masterBoostNode.gain.setValueAtTime(this.state.masterBoost || 1.25, this.audioCtx.currentTime);
        this.masterLimiterNode = this.audioCtx.createDynamicsCompressor();
        this.masterLimiterNode.threshold.setValueAtTime(-0.8, this.audioCtx.currentTime);
        this.masterLimiterNode.knee.setValueAtTime(0, this.audioCtx.currentTime);
        this.masterLimiterNode.ratio.setValueAtTime(20, this.audioCtx.currentTime);
        this.masterLimiterNode.attack.setValueAtTime(0.001, this.audioCtx.currentTime);
        this.masterLimiterNode.release.setValueAtTime(0.06, this.audioCtx.currentTime);
        this.masterBoostNode.connect(this.masterLimiterNode);
        this.masterLimiterNode.connect(this.audioCtx.destination);
      }
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      if (!this.state.autoLatencyApplied && this.audioCtx) {
        const hwMs = Math.round(((this.audioCtx.baseLatency || 0) + (this.audioCtx.outputLatency || 0)) * 1000);
        if (hwMs > 0) {
          this.state.backingLatencyMs = clamp(hwMs, -250, 250);
          if (this.dom.latencyInput) this.dom.latencyInput.value = String(this.state.backingLatencyMs);
        }
        this.state.autoLatencyApplied = true;
      }
      if (this.dom.sampleRateBadge) {
        this.dom.sampleRateBadge.textContent = `${(this.audioCtx.sampleRate / 1000).toFixed(1)} kHz`;
      }
      return this.audioCtx;
    }

    getMasterOutputNode() {
      return this.masterBoostNode || (this.audioCtx ? this.audioCtx.destination : null);
    }

    buildKnobControls() {
      const specs = [
        { id: 'knob-input-gain', min: -12, max: 24, def: 0, step: 0.5, fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`, get: () => this.state.inputGainDb, set: (v) => { this.state.inputGainDb = v; if (this.inputGainNode && this.audioCtx) this.inputGainNode.gain.setTargetAtTime(dbToGain(v), this.audioCtx.currentTime, 0.015); } },
        { id: 'knob-backing-gain', min: 0, max: 1.5, def: 0.75, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, get: () => this.state.backingGain, set: (v) => { this.state.backingGain = v; this.syncMixerUI(); this.syncMixerNodes(); } },

        // EQ Bands (4 bands * 3 params)
        ...this.state.dsp.eq.bands.flatMap((_, idx) => [
          {
            id: `knob-eq-${idx}-freq`,
            min: idx === 0 ? 30 : idx === 1 ? 150 : idx === 2 ? 800 : 3000,
            max: idx === 0 ? 400 : idx === 1 ? 2200 : idx === 2 ? 8500 : 18000,
            def: STRIP_PRESETS['bansuri-warm'].eq.bands[idx].freq,
            step: 1,
            scale: 'log',
            fmt: (v) => v >= 1000 ? `${(v / 1000).toFixed(2)}k` : `${Math.round(v)} Hz`,
            get: () => this.state.dsp.eq.bands[idx].freq,
            set: (v) => { this.state.dsp.eq.bands[idx].freq = v; this.syncLiveDsp(); this.drawEqCurve(); }
          },
          {
            id: `knob-eq-${idx}-gain`,
            min: -15, max: 15, def: 0, step: 0.2,
            fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`,
            get: () => this.state.dsp.eq.bands[idx].gain,
            set: (v) => { this.state.dsp.eq.bands[idx].gain = v; this.syncLiveDsp(); this.drawEqCurve(); }
          },
          {
            id: `knob-eq-${idx}-q`,
            min: 0.3, max: idx === 0 || idx === 3 ? 3.5 : 8.0, def: idx === 0 || idx === 3 ? 0.7 : 1.2, step: 0.05,
            fmt: (v) => `Q ${v.toFixed(2)}`,
            get: () => this.state.dsp.eq.bands[idx].q,
            set: (v) => { this.state.dsp.eq.bands[idx].q = v; this.syncLiveDsp(); this.drawEqCurve(); }
          }
        ]),

        // Compressor
        { id: 'knob-comp-thresh', min: -50, max: 0, def: -20, step: 0.5, fmt: (v) => `${v.toFixed(1)} dB`, get: () => this.state.dsp.comp.threshold, set: (v) => { this.state.dsp.comp.threshold = v; this.syncLiveDsp(); } },
        { id: 'knob-comp-ratio', min: 1, max: 20, def: 3.0, step: 0.1, fmt: (v) => `${v.toFixed(1)}:1`, get: () => this.state.dsp.comp.ratio, set: (v) => { this.state.dsp.comp.ratio = v; this.syncLiveDsp(); } },
        { id: 'knob-comp-attack', min: 0.5, max: 100, def: 12, step: 0.5, scale: 'log', fmt: (v) => `${v.toFixed(1)} ms`, get: () => this.state.dsp.comp.attackMs, set: (v) => { this.state.dsp.comp.attackMs = v; this.syncLiveDsp(); } },
        { id: 'knob-comp-release', min: 15, max: 1000, def: 180, step: 5, scale: 'log', fmt: (v) => `${Math.round(v)} ms`, get: () => this.state.dsp.comp.releaseMs, set: (v) => { this.state.dsp.comp.releaseMs = v; this.syncLiveDsp(); } },
        { id: 'knob-comp-knee', min: 0, max: 40, def: 12, step: 1, fmt: (v) => `${Math.round(v)} dB`, get: () => this.state.dsp.comp.knee, set: (v) => { this.state.dsp.comp.knee = v; this.syncLiveDsp(); } },
        { id: 'knob-comp-makeup', min: 0, max: 24, def: 2.5, step: 0.2, fmt: (v) => `+${v.toFixed(1)} dB`, get: () => this.state.dsp.comp.makeupDb, set: (v) => { this.state.dsp.comp.makeupDb = v; this.syncLiveDsp(); } },

        // Stereo Analog Delay
        { id: 'knob-delay-time', min: 20, max: 1200, def: 340, step: 2, scale: 'log', fmt: (v) => `${Math.round(v)} ms`, get: () => this.state.dsp.delay.timeMs, set: (v) => { this.state.dsp.delay.timeMs = v; this.syncLiveDsp(); } },
        { id: 'knob-delay-fb', min: 0, max: 0.85, def: 0.26, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, get: () => this.state.dsp.delay.feedback, set: (v) => { this.state.dsp.delay.feedback = v; this.syncLiveDsp(); } },
        { id: 'knob-delay-tone', min: 800, max: 12000, def: 2800, step: 20, scale: 'log', fmt: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)} Hz`, get: () => this.state.dsp.delay.toneHz, set: (v) => { this.state.dsp.delay.toneHz = v; this.syncLiveDsp(); } },
        { id: 'knob-delay-spread', min: 0, max: 1, def: 0.65, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, get: () => this.state.dsp.delay.spread, set: (v) => { this.state.dsp.delay.spread = v; this.syncLiveDsp(); } },
        { id: 'knob-delay-mix', min: 0, max: 1, def: 0.16, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, get: () => this.state.dsp.delay.mix, set: (v) => { this.state.dsp.delay.mix = v; this.syncLiveDsp(); } },

        // Studio Reverb Rack
        { id: 'knob-rev-predelay', min: 0, max: 120, def: 18, step: 1, fmt: (v) => `${Math.round(v)} ms`, get: () => this.state.dsp.reverb.preDelayMs, set: (v) => { this.state.dsp.reverb.preDelayMs = v; this.syncLiveDsp(); } },
        { id: 'knob-rev-decay', min: 0.4, max: 1.8, def: 1.0, step: 0.02, fmt: (v) => `${v.toFixed(2)}x`, get: () => this.state.dsp.reverb.decayScale, set: (v) => { this.state.dsp.reverb.decayScale = v; this.updateReverbIR(); } },
        { id: 'knob-rev-damp', min: 1500, max: 16000, def: 6200, step: 50, scale: 'log', fmt: (v) => `${(v / 1000).toFixed(1)}k`, get: () => this.state.dsp.reverb.dampingHz, set: (v) => { this.state.dsp.reverb.dampingHz = v; this.syncLiveDsp(); } },
        { id: 'knob-rev-width', min: 0, max: 1, def: 0.9, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, get: () => this.state.dsp.reverb.width, set: (v) => { this.state.dsp.reverb.width = v; this.updateReverbIR(); } },
        { id: 'knob-rev-mix', min: 0, max: 1, def: 0.28, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%`, get: () => this.state.dsp.reverb.mix, set: (v) => { this.state.dsp.reverb.mix = v; this.syncLiveDsp(); } }
      ];

      for (const s of specs) {
        const el = document.getElementById(s.id);
        if (!el) continue;
        this.knobs[s.id] = mountRotaryKnob(el, {
          min: s.min,
          max: s.max,
          value: s.get(),
          defaultValue: s.def,
          step: s.step,
          scale: s.scale,
          format: s.fmt,
          onChange: s.set
        });
      }
    }

    refreshKnobDisplays() {
      const d = this.state.dsp;
      d.eq.bands.forEach((b, idx) => {
        this.knobs[`knob-eq-${idx}-freq`]?.setValue(b.freq);
        this.knobs[`knob-eq-${idx}-gain`]?.setValue(b.gain);
        this.knobs[`knob-eq-${idx}-q`]?.setValue(b.q);
      });
      this.knobs['knob-comp-thresh']?.setValue(d.comp.threshold);
      this.knobs['knob-comp-ratio']?.setValue(d.comp.ratio);
      this.knobs['knob-comp-attack']?.setValue(d.comp.attackMs);
      this.knobs['knob-comp-release']?.setValue(d.comp.releaseMs);
      this.knobs['knob-comp-knee']?.setValue(d.comp.knee);
      this.knobs['knob-comp-makeup']?.setValue(d.comp.makeupDb);

      this.knobs['knob-delay-time']?.setValue(d.delay.timeMs);
      this.knobs['knob-delay-fb']?.setValue(d.delay.feedback);
      this.knobs['knob-delay-tone']?.setValue(d.delay.toneHz);
      this.knobs['knob-delay-spread']?.setValue(d.delay.spread);
      this.knobs['knob-delay-mix']?.setValue(d.delay.mix);

      this.knobs['knob-rev-predelay']?.setValue(d.reverb.preDelayMs);
      this.knobs['knob-rev-decay']?.setValue(d.reverb.decayScale);
      this.knobs['knob-rev-damp']?.setValue(d.reverb.dampingHz);
      this.knobs['knob-rev-width']?.setValue(d.reverb.width);
      this.knobs['knob-rev-mix']?.setValue(d.reverb.mix);

      this.syncBypassButtons();
      this.syncReverbButtons();
      this.drawEqCurve();
      this.updateReverbIR();
      this.syncLiveDsp();
    }

    bindEvents() {
      this.dom.btnRec?.addEventListener('click', () => this.toggleRecord());
      this.dom.btnPlay?.addEventListener('click', () => this.togglePlay());
      this.dom.btnStop?.addEventListener('click', () => this.stopAll());
      this.dom.btnLoop?.addEventListener('click', () => {
        this.state.loop = !this.state.loop;
        this.dom.btnLoop.classList.toggle('active', this.state.loop);
      });
      this.dom.btnMonitor?.addEventListener('click', () => this.toggleMonitor());
      this.dom.btnDirectMonitor?.addEventListener('click', () => this.toggleMonitor());
      this.dom.monitorLevelSlider?.addEventListener('input', (e) => {
        this.state.monitorLevel = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1);
        if (this.dom.monitorLevelVal) this.dom.monitorLevelVal.textContent = `${Math.round(this.state.monitorLevel * 100)}%`;
        if (this.monitorGainNode && this.audioCtx) {
          this.monitorGainNode.gain.setTargetAtTime(this.state.monitorLevel, this.audioCtx.currentTime, 0.015);
        }
      });
      if (this.dom.chkRecAccomp) {
        this.dom.chkRecAccomp.checked = Boolean(this.state.includeAccompInRec);
        this.dom.chkRecAccomp.addEventListener('change', (e) => {
          this.state.includeAccompInRec = Boolean(e.target.checked);
          this.syncRecordAccompRouting();
        });
      }
      const onMicSensitivityChange = (e) => {
        const pct = clamp(parseFloat(e.target.value) || 180, 100, 400);
        this.state.micSensitivity = pct / 100;
        this.state.micSensitivityManual = true;
        if (this.dom.micSensitivityVal) this.dom.micSensitivityVal.textContent = `${Math.round(pct)}%`;
        if (this.micSensitivityNode && this.audioCtx) {
          this.micSensitivityNode.gain.setTargetAtTime(this.state.micSensitivity, this.audioCtx.currentTime, 0.015);
        }
        this.syncOboeDspParams();
      };
      this.dom.micSensitivitySlider?.addEventListener('input', onMicSensitivityChange);
      this.dom.micSensitivitySlider?.addEventListener('change', onMicSensitivityChange);
      this.dom.noiseGateSelect?.addEventListener('change', (e) => {
        this.state.noiseGateManual = true;
        this.state.noiseGateDb = e.target.value === 'off' ? 'off' : clamp(parseFloat(e.target.value) || -46, -68, -25);
        this.syncOboeDspParams();
      });
      this.dom.masterBoostSlider?.addEventListener('input', (e) => {
        const pct = clamp(parseFloat(e.target.value) || 125, 100, 200);
        this.state.masterBoost = pct / 100;
        if (this.dom.masterBoostVal) this.dom.masterBoostVal.textContent = `${Math.round(pct)}%`;
        if (this.masterBoostNode && this.audioCtx) {
          this.masterBoostNode.gain.setTargetAtTime(this.state.masterBoost, this.audioCtx.currentTime, 0.015);
        }
      });

      this.dom.btnCountIn?.addEventListener('click', async () => {
        this.state.countInEnabled = !this.state.countInEnabled;
        this.dom.btnCountIn.classList.toggle('active', this.state.countInEnabled);
        if (this.isRecording) {
          if (this.state.countInEnabled) {
            const ctx = await this.ensureAudioContext();
            this.startMetronomeScheduler(ctx, ctx.currentTime + 0.02, 0);
            this.setStatus(`Metronome ON (${this.state.countInBpm} BPM).`, 'rec');
          } else {
            this.stopMetronomeScheduler();
            this.setStatus('Metronome OFF.', 'rec');
          }
        }
      });
      const updateBpm = (e) => {
        this.state.countInBpm = clamp(parseInt(e.target.value, 10) || 120, 40, 240);
      };
      this.dom.countInBpm?.addEventListener('input', updateBpm);
      this.dom.countInBpm?.addEventListener('change', (e) => {
        updateBpm(e);
        e.target.value = String(this.state.countInBpm);
      });
      this.dom.btnAbFx?.addEventListener('click', () => {
        this.state.abDry = !this.state.abDry;
        if (this.takeHasBakedPreset) {
          this.state.forceLiveFxOnBaked = !this.state.abDry;
        }
        this.dom.btnAbFx.classList.toggle('active', this.state.abDry);
        this.dom.btnAbFx.textContent = this.state.abDry ? 'A/B: DRY' : 'A/B: FX ON';
        this.syncLiveDsp();
        this.setStatus(this.state.abDry ? 'A/B Monitor: Dry Track 2 (FX bypassed).' : 'A/B Monitor: Studio FX Active on Track 2.', 'info');
      });

      this.dom.btnUndo?.addEventListener('click', () => this.undo());
      this.dom.btnRedo?.addEventListener('click', () => this.redo());
      this.dom.btnClear?.addEventListener('click', () => this.clearTake());

      this.dom.presetSelect?.addEventListener('change', (e) => {
        const key = e.target.value;
        if (STRIP_PRESETS[key]) {
          this.state.dsp = JSON.parse(JSON.stringify(STRIP_PRESETS[key]));
          this.refreshKnobDisplays();
          this.syncLiveDsp();
          this.updateReverbIR();
          this.setStatus(`Loaded preset: ${STRIP_PRESETS[key].name}`, 'ok');
        }
      });

      this.dom.btnRefreshMics?.addEventListener('click', () => this.refreshMicrophones(true));
      this.dom.micSelect?.addEventListener('change', () => {
        if (this.state.monitor && !this.isRecording) {
          this.openMicGraph(true);
        }
      });
      this.dom.inputModeSelect?.addEventListener('change', (e) => {
        this.state.inputMode = e.target.value;
      });
      this.dom.clipIndicator?.addEventListener('click', () => {
        this.clipLatched = false;
        this.peakHoldL = -60;
        this.peakHoldR = -60;
        this.dom.clipIndicator.classList.remove('lit');
      });

      if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', () => {
          if (this.audioCtx && this.audioCtx.state !== 'running') {
            this.audioCtx.resume().catch(() => {});
          }
          this.refreshMicrophones(false);
      this.applyAudioRouteDefaults();
      if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
        navigator.mediaDevices.addEventListener('devicechange', () => {
          this.refreshMicrophones(false);
          this.applyAudioRouteDefaults();
        });
      }
        });
      }

      // Backing track import (file picker + drag-and-drop + YouTube loader)
      this.dom.btnImportBacking?.addEventListener('click', () => this.pickAudioFile('backing'));
      this.dom.backingInput?.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) this.loadAudioFile(file, 'backing');
        e.target.value = '';
      });
      if (this.dom.backingDropzone) {
        this.dom.backingDropzone.addEventListener('dragover', (e) => {
          e.preventDefault();
          this.dom.backingDropzone.classList.add('drag-over');
        });
        this.dom.backingDropzone.addEventListener('dragleave', () => {
          this.dom.backingDropzone.classList.remove('drag-over');
        });
        this.dom.backingDropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          this.dom.backingDropzone.classList.remove('drag-over');
          const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (file) this.loadAudioFile(file, 'backing');
        });
      }
      this.dom.btnClearBacking?.addEventListener('click', () => this.clearBackingTrack());
      this.dom.btnBackingMute?.addEventListener('click', () => {
        this.state.backingMuted = !this.state.backingMuted;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.latencyInput?.addEventListener('change', (e) => {
        this.state.backingLatencyMs = clamp(parseFloat(e.target.value) || 0, -250, 250);
        e.target.value = String(this.state.backingLatencyMs);
      });
      this.dom.btnAutoLatency?.addEventListener('click', async () => {
        const ctx = await this.ensureAudioContext();
        const baseMs = (ctx.baseLatency || 0) * 1000;
        const outMs = (ctx.outputLatency || 0) * 1000;
        const measured = Math.round(baseMs + outMs);
        const est = measured > 0 ? measured : 25;
        this.state.backingLatencyMs = clamp(est, -250, 250);
        this.state.autoLatencyApplied = true;
        if (this.dom.latencyInput) this.dom.latencyInput.value = String(this.state.backingLatencyMs);
        this.setStatus(`Auto-calibrated hardware latency (outputLatency + baseLatency): ${this.state.backingLatencyMs} ms`, 'ok');
      });

      // YouTube Karaoke Link Loader
      if (this.dom.ytBackendUrl) {
        this.dom.ytBackendUrl.value = this.state.ytBackendUrl;
        this.dom.ytBackendUrl.addEventListener('change', (e) => {
          this.state.ytBackendUrl = (e.target.value || '').trim().replace(/\/+$/, '') || 'http://127.0.0.1:8765';
          e.target.value = this.state.ytBackendUrl;
        });
      }
      this.dom.btnLoadYoutube?.addEventListener('click', () => this.loadYoutubeKaraoke());
      this.dom.ytUrlInput?.addEventListener('input', () => this.onYtUrlChanged());
      this.dom.ytUrlInput?.addEventListener('change', () => this.onYtUrlChanged());
      this.dom.ytUrlInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.loadYoutubeKaraoke();
        }
      });
      this.dom.btnYtEmbedToggle?.addEventListener('click', () => this.toggleYoutubeEmbed());
      this.dom.btnYtEmbedClose?.addEventListener('click', () => {
        this.dom.ytEmbedWrap?.classList.add('hidden');
      });
      this.dom.btnToggleLocalBackend?.addEventListener('click', () => {
        this.dom.ytBackendWrap?.classList.toggle('hidden');
      });

      // Track 3 (Tanpura) & Track 4 (Tabla) Controls
      this.dom.btnTanpuraToggle?.addEventListener('click', async () => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tanpuraEnabled = !this.tanpuraTabla.state.tanpuraEnabled;
        const on = this.tanpuraTabla.state.tanpuraEnabled;
        this.dom.btnTanpuraToggle.classList.toggle('active', on);
        this.dom.btnTanpuraToggle.textContent = on ? 'TANPURA: ON' : 'TANPURA: OFF';
        if (on) {
          const ctx = await this.ensureAudioContext();
          await this.tanpuraTabla.startTanpura(ctx, this.backingSoloActive(), this.getMasterOutputNode());
          this.setStatus(`Tanpura Drone ON (${this.tanpuraTabla.state.scaleNote} · ${this.tanpuraTabla.state.tuningHz} Hz).`, 'ok');
        } else {
          this.tanpuraTabla.stopTanpura();
          this.setStatus('Tanpura Drone OFF.', 'info');
        }
        this.updateExportModeUI();
      });

      this.dom.tanpuraScaleSelect?.addEventListener('change', async (e) => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.scaleNote = e.target.value;
        if (this.tanpuraTabla.state.tanpuraEnabled && this.tanpuraTabla.tanpuraActive) {
          const ctx = await this.ensureAudioContext();
          await this.tanpuraTabla.startTanpura(ctx, this.backingSoloActive(), this.getMasterOutputNode());
        }
        this.setStatus(`Scale (Sa) set to ${e.target.value} (Tanpura + Tabla Dayan tuned).`, 'info');
      });

      this.dom.btnTuning432?.addEventListener('click', () => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tuningHz = this.tanpuraTabla.state.tuningHz === 440 ? 432 : 440;
        const is432 = this.tanpuraTabla.state.tuningHz === 432;
        this.dom.btnTuning432.classList.toggle('active', is432);
        this.dom.btnTuning432.textContent = is432 ? '432 Hz (CONCERT)' : '440 Hz (STANDARD)';
        this.syncMixerNodes();
        this.setStatus(`Concert pitch set to ${this.tanpuraTabla.state.tuningHz} Hz.`, 'info');
      });

      this.dom.btnTablaToggle?.addEventListener('click', async () => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tablaEnabled = !this.tanpuraTabla.state.tablaEnabled;
        const on = this.tanpuraTabla.state.tablaEnabled;
        this.dom.btnTablaToggle.classList.toggle('active', on);
        this.dom.btnTablaToggle.textContent = on ? 'TABLA: ON' : 'TABLA: OFF';
        if (on) {
          const ctx = await this.ensureAudioContext();
          await this.tanpuraTabla.startTabla(ctx, ctx.currentTime + 0.02, this.backingSoloActive(), this.getMasterOutputNode());
          this.setStatus(`Acoustic Tabla ON (${this.tanpuraTabla.state.tablaBpm} BPM).`, 'ok');
        } else {
          this.tanpuraTabla.stopTabla();
          this.updateTablaMatraUI('--', '--', '', '--');
          this.setStatus('Acoustic Tabla OFF.', 'info');
        }
        this.updateExportModeUI();
      });

      this.dom.tablaTaalSelect?.addEventListener('change', async (e) => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tablaTaalId = e.target.value;
        this.tanpuraTabla.tablaMatraIdx = 0;
        if (this.tanpuraTabla.tablaActive && this.audioCtx) {
          await this.tanpuraTabla.startTabla(this.audioCtx, this.audioCtx.currentTime + 0.02, this.backingSoloActive(), this.getMasterOutputNode());
        }
        this.setStatus(`Taal selected: ${e.target.options[e.target.selectedIndex]?.text || e.target.value}`, 'info');
      });

      this.dom.tablaFillSelect?.addEventListener('change', (e) => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tablaFillMode = e.target.value;
        this.setStatus(`Tabla Variation / Fill mode: ${e.target.options[e.target.selectedIndex]?.text || e.target.value}`, 'info');
      });

      let tablaBpmTimer = null;
      const setTablaBpm = (val) => {
        if (!this.tanpuraTabla) return;
        const bpm = clamp(parseInt(val, 10) || 120, 30, 300);
        this.tanpuraTabla.state.tablaBpm = bpm;
        if (this.dom.tablaBpmSlider) this.dom.tablaBpmSlider.value = String(bpm);
        if (this.dom.tablaBpmInput) this.dom.tablaBpmInput.value = String(bpm);
        if (this.tanpuraTabla.tablaActive && this.audioCtx) {
          clearTimeout(tablaBpmTimer);
          tablaBpmTimer = setTimeout(() => {
            if (this.tanpuraTabla.tablaActive && this.audioCtx) {
              this.tanpuraTabla.startTabla(this.audioCtx, this.audioCtx.currentTime + 0.02, this.backingSoloActive(), this.getMasterOutputNode());
            }
          }, 70);
        }
      };
      this.dom.tablaBpmSlider?.addEventListener('input', (e) => setTablaBpm(e.target.value));
      this.dom.tablaBpmInput?.addEventListener('input', (e) => setTablaBpm(e.target.value));
      document.querySelectorAll('.laya-preset-btn').forEach((btn) => {
        btn.addEventListener('click', () => setTablaBpm(btn.dataset.bpm));
      });

      this.dom.btnT3Mute?.addEventListener('click', () => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tanpuraMuted = !this.tanpuraTabla.state.tanpuraMuted;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.btnT3Solo?.addEventListener('click', () => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tanpuraSolo = !this.tanpuraTabla.state.tanpuraSolo;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.sliderT3Vol?.addEventListener('input', (e) => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tanpuraGain = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1.5);
        this.syncMixerUI();
        this.syncMixerNodes();
      });

      this.dom.btnT4Mute?.addEventListener('click', () => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tablaMuted = !this.tanpuraTabla.state.tablaMuted;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.btnT4Solo?.addEventListener('click', () => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tablaSolo = !this.tanpuraTabla.state.tablaSolo;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.sliderT4Vol?.addEventListener('input', (e) => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tablaGain = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1.5);
        this.syncMixerUI();
        this.syncMixerNodes();
      });

      // Sticky Bottom 4-Channel Mini-Mixer bindings
      this.dom.miniT1Vol?.addEventListener('input', (e) => {
        this.state.backingGain = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1.5);
        this.knobs['knob-backing-gain']?.setValue(this.state.backingGain);
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.miniT1Mute?.addEventListener('click', () => this.dom.btnT1Mute?.click());
      this.dom.miniT1Solo?.addEventListener('click', () => this.dom.btnT1Solo?.click());

      this.dom.miniT2Vol?.addEventListener('input', (e) => {
        this.state.takeGain = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1.5);
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.miniT2Mute?.addEventListener('click', () => this.dom.btnT2Mute?.click());
      this.dom.miniT2Solo?.addEventListener('click', () => this.dom.btnT2Solo?.click());

      this.dom.miniT3Vol?.addEventListener('input', (e) => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tanpuraGain = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1.5);
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.miniT3Mute?.addEventListener('click', () => this.dom.btnT3Mute?.click());
      this.dom.miniT3Solo?.addEventListener('click', () => this.dom.btnT3Solo?.click());

      this.dom.miniT4Vol?.addEventListener('input', (e) => {
        if (!this.tanpuraTabla) return;
        this.tanpuraTabla.state.tablaGain = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1.5);
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.miniT4Mute?.addEventListener('click', () => this.dom.btnT4Mute?.click());
      this.dom.miniT4Solo?.addEventListener('click', () => this.dom.btnT4Solo?.click());

      this.dom.btnMiniExport?.addEventListener('click', () => {
        const hasT1 = Boolean(this.backingBuffer);
        const hasAccomp = Boolean(this.tanpuraTabla && (this.tanpuraTabla.state.tanpuraEnabled || this.tanpuraTabla.state.tablaEnabled));
        const depth = this.dom.exportBitDepth ? parseInt(this.dom.exportBitDepth.value, 10) || 24 : 24;
        this.exportWav(depth, (hasT1 || hasAccomp) ? 'master' : 'solo');
      });

      // 2-Track Mixer & Sync Controls
      const formatPan = (v) => (Math.abs(v) < 0.02 ? 'C' : (v < 0 ? `L${Math.round(Math.abs(v) * 100)}` : `R${Math.round(v * 100)}`));
      this.dom.btnT1Mute?.addEventListener('click', () => {
        this.state.backingMuted = !this.state.backingMuted;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.btnT1Solo?.addEventListener('click', () => {
        this.state.backingSolo = !this.state.backingSolo;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.sliderT1Vol?.addEventListener('input', (e) => {
        this.state.backingGain = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1.5);
        this.knobs['knob-backing-gain']?.setValue(this.state.backingGain);
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.sliderT1Pan?.addEventListener('input', (e) => {
        this.state.backingPan = clamp((parseFloat(e.target.value) || 0) / 100, -1, 1);
        if (this.dom.valT1Pan) this.dom.valT1Pan.textContent = formatPan(this.state.backingPan);
        this.syncMixerNodes();
      });

      this.dom.btnT2Mute?.addEventListener('click', () => {
        this.state.takeMuted = !this.state.takeMuted;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.btnT2Solo?.addEventListener('click', () => {
        this.state.takeSolo = !this.state.takeSolo;
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.sliderT2Vol?.addEventListener('input', (e) => {
        this.state.takeGain = clamp((parseFloat(e.target.value) || 0) / 100, 0, 1.5);
        this.syncMixerUI();
        this.syncMixerNodes();
      });
      this.dom.sliderT2Pan?.addEventListener('input', (e) => {
        this.state.takePan = clamp((parseFloat(e.target.value) || 0) / 100, -1, 1);
        if (this.dom.valT2Pan) this.dom.valT2Pan.textContent = formatPan(this.state.takePan);
        this.syncMixerNodes();
      });
      this.dom.sliderVocalSync?.addEventListener('input', (e) => {
        this.state.vocalSyncOffsetMs = clamp(parseInt(e.target.value, 10) || 0, -250, 250);
        if (this.dom.valVocalSync) this.dom.valVocalSync.textContent = `${this.state.vocalSyncOffsetMs > 0 ? '+' : ''}${this.state.vocalSyncOffsetMs} ms`;
        this.drawWaveform();
      });

      // Import editable take directly
      this.dom.btnImportTake?.addEventListener('click', () => this.pickAudioFile('take'));
      this.dom.takeImportInput?.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) this.loadAudioFile(file, 'take');
        e.target.value = '';
      });

      // Bypass & mode toggles
      this.dom.eqBypassBtn?.addEventListener('click', () => {
        this.state.dsp.eq.bypass = !this.state.dsp.eq.bypass;
        this.syncBypassButtons();
        this.syncLiveDsp();
        this.drawEqCurve();
      });
      this.dom.compBypassBtn?.addEventListener('click', () => {
        this.state.dsp.comp.bypass = !this.state.dsp.comp.bypass;
        this.syncBypassButtons();
        this.syncLiveDsp();
      });
      this.dom.delayBypassBtn?.addEventListener('click', () => {
        this.state.dsp.delay.bypass = !this.state.dsp.delay.bypass;
        this.syncBypassButtons();
        this.syncLiveDsp();
      });
      this.dom.delayPingPongBtn?.addEventListener('click', () => {
        this.state.dsp.delay.pingPong = !this.state.dsp.delay.pingPong;
        this.syncBypassButtons();
        this.syncLiveDsp();
      });
      this.dom.reverbBypassBtn?.addEventListener('click', () => {
        this.state.dsp.reverb.bypass = !this.state.dsp.reverb.bypass;
        this.syncBypassButtons();
        this.syncLiveDsp();
      });

      // Reverb model pads
      if (this.dom.reverbModelsGrid && global.StudioReverbIR) {
        this.dom.reverbModelsGrid.innerHTML = '';
        Object.values(global.StudioReverbIR.REVERB_MODELS).forEach((m) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'reverb-model-pad';
          btn.dataset.model = m.id;
          btn.title = m.description;
          btn.innerHTML = `<span class="pad-title">${m.shortName}</span><span class="pad-meta">${m.rt60.toFixed(2)}s</span>`;
          btn.addEventListener('click', () => {
            this.state.dsp.reverb.model = m.id;
            this.state.dsp.reverb.dampingHz = m.highDampFreq;
            this.knobs['knob-rev-damp']?.setValue(m.highDampFreq);
            this.syncReverbButtons();
            this.updateReverbIR();
            this.setStatus(`Reverb loaded: ${m.name}`, 'info');
          });
          this.dom.reverbModelsGrid.appendChild(btn);
        });
      }
      this.syncBypassButtons();
      this.syncReverbButtons();

      // Interactive EQ Canvas dragging
      this.bindEqCanvasEvents();

      // Waveform Editor controls & canvas interactions
      this.dom.btnTrim?.addEventListener('click', () => this.trimToSelection());
      this.dom.btnCut?.addEventListener('click', () => this.cutSelection());
      this.dom.btnClearSel?.addEventListener('click', () => {
        this.selStartSec = null;
        this.selEndSec = null;
        this.updateSelectionUI();
        this.drawWaveform();
      });
      this.dom.btnNormalizeTake?.addEventListener('click', () => this.normalizeTake());

      this.dom.fadeInInput?.addEventListener('input', (e) => {
        this.state.fadeInMs = clamp(parseFloat(e.target.value) || 0, 0, 10000);
        this.drawWaveform();
      });
      this.dom.fadeOutInput?.addEventListener('input', (e) => {
        this.state.fadeOutMs = clamp(parseFloat(e.target.value) || 0, 0, 10000);
        this.drawWaveform();
      });
      this.dom.fadeCurveBtn?.addEventListener('click', () => {
        this.state.fadeCurve = this.state.fadeCurve === 'equal-power' ? 'linear' : 'equal-power';
        this.dom.fadeCurveBtn.textContent = this.state.fadeCurve === 'equal-power' ? 'CURVE: S-CURVE' : 'CURVE: LINEAR';
        this.drawWaveform();
      });

      this.bindWaveformEvents();

      // Export controls
      this.dom.chkExportDsp?.addEventListener('change', (e) => { this.state.applyDspInExport = e.target.checked; });
      this.dom.chkExportBacking?.addEventListener('change', (e) => { this.state.includeBackingInExport = e.target.checked; });
      this.dom.chkExportNorm?.addEventListener('change', (e) => { this.state.normalizeExport = e.target.checked; });
      this.dom.btnExport16?.addEventListener('click', () => this.exportWav(16, 'solo'));
      this.dom.btnExport24?.addEventListener('click', () => this.exportWav(24, 'solo'));
      this.dom.btnExportMaster?.addEventListener('click', () => {
        const depth = this.dom.exportBitDepth ? parseInt(this.dom.exportBitDepth.value, 10) || 24 : 24;
        this.exportWav(depth, 'master');
      });
      this.dom.btnExportStem?.addEventListener('click', () => {
        const depth = this.dom.exportBitDepth ? parseInt(this.dom.exportBitDepth.value, 10) || 24 : 24;
        this.exportWav(depth, 'stem');
      });

      // Keyboard shortcuts (Space play/pause, Ctrl+Z undo, Ctrl+Y redo)
      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
        if (e.code === 'Space') {
          e.preventDefault();
          if (this.isRecording) this.stopAll();
          else this.togglePlay();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) this.redo();
          else this.undo();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          this.redo();
        }
      });

      window.addEventListener('resize', () => {
        this.drawEqCurve();
        this.drawReverbIR();
        this.drawWaveform();
      });
    }

    syncBypassButtons() {
      const d = this.state.dsp;
      const setBtn = (btn, bypassed, activeText, bypassText) => {
        if (!btn) return;
        btn.classList.toggle('bypassed', bypassed);
        btn.classList.toggle('active', !bypassed);
        btn.textContent = bypassed ? (bypassText || 'BYPASSED') : (activeText || 'ACTIVE');
      };
      setBtn(this.dom.eqBypassBtn, d.eq.bypass);
      setBtn(this.dom.compBypassBtn, d.comp.bypass);
      setBtn(this.dom.delayBypassBtn, d.delay.bypass);
      setBtn(this.dom.reverbBypassBtn, d.reverb.bypass);
      if (this.dom.delayPingPongBtn) {
        this.dom.delayPingPongBtn.classList.toggle('active', d.delay.pingPong);
        this.dom.delayPingPongBtn.textContent = d.delay.pingPong ? 'PING-PONG' : 'DUAL';
      }
    }

    syncReverbButtons() {
      if (!this.dom.reverbModelsGrid) return;
      const activeId = this.state.dsp.reverb.model;
      this.dom.reverbModelsGrid.querySelectorAll('.reverb-model-pad').forEach((btn) => {
        btn.classList.toggle('selected', btn.dataset.model === activeId);
      });
    }

    async refreshMicrophones(requestPermission) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        this.setStatus('MediaDevices API unavailable in this browser context.', 'warn');
        return;
      }
      try {
        if (requestPermission) {
          const temp = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
          });
          temp.getTracks().forEach((t) => t.stop());
        }
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices.filter((d) => d.kind === 'audioinput');
        const prev = this.dom.micSelect ? this.dom.micSelect.value : '';
        if (this.dom.micSelect) {
          this.dom.micSelect.innerHTML = '';
          if (inputs.length === 0) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = 'Default Microphone (Permission Needed)';
            this.dom.micSelect.appendChild(opt);
          } else {
            inputs.forEach((dev, i) => {
              const opt = document.createElement('option');
              opt.value = dev.deviceId;
              opt.textContent = dev.label || `Audio Input ${i + 1}`;
              this.dom.micSelect.appendChild(opt);
            });
            if (prev && inputs.some((d) => d.deviceId === prev)) {
              this.dom.micSelect.value = prev;
            }
          }
        }
      } catch (err) {
        this.setStatus(`Mic enumeration note: ${err.message}`, 'warn');
      }
    }

    async detectAudioRouteMode() {
      const fallback = { isSpeakerMode: true, isWiredHeadset: false, isBluetooth: false, primaryMicId: undefined };
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return fallback;
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const btRe = /bluetooth|a2dp|sco|hands-free|hfp|ble/i;
        const wiredRe = /wired|earphone|headphone|headset|usb.*audio|3\.5mm/i;
        const badMicRe = /bluetooth|a2dp|sco|hands-free|hfp|earpiece|communication|telephony/i;
        const primaryRe = /bottom|main|back|built-in|internal|mic/i;

        const isBluetooth = devs.some((d) => (d.kind === 'audiooutput' || d.kind === 'audioinput') && btRe.test(d.label || ''));
        const isWiredHeadset = devs.some((d) => (d.kind === 'audiooutput' || d.kind === 'audioinput') && wiredRe.test(d.label || '') && !btRe.test(d.label || ''));
        const isSpeakerMode = !(isWiredHeadset || isBluetooth);

        const inputs = devs.filter((d) => d.kind === 'audioinput' && d.deviceId && !badMicRe.test(d.label || ''));
        const preferred = inputs.find((d) => d.deviceId !== 'default' && primaryRe.test(d.label || ''))
          || inputs.find((d) => d.deviceId !== 'default')
          || inputs[0];

        return {
          isSpeakerMode,
          isWiredHeadset,
          isBluetooth,
          primaryMicId: preferred ? preferred.deviceId : undefined
        };
      } catch (_) {
        return fallback;
      }
    }

    async applyAudioRouteDefaults() {
      const route = await this.detectAudioRouteMode();
      this.isSpeakerMode = route.isSpeakerMode;

      if (!this.state.noiseGateManual) {
        this.state.noiseGateDb = route.isSpeakerMode ? -68 : -46;
        if (this.dom.noiseGateSelect) {
          this.dom.noiseGateSelect.value = String(this.state.noiseGateDb);
        }
      }

      if (!this.state.micSensitivityManual) {
        this.state.micSensitivity = route.isSpeakerMode ? 2.2 : (route.isWiredHeadset ? 2.5 : 1.8);
        const pct = Math.round(this.state.micSensitivity * 100);
        if (this.dom.micSensitivitySlider) this.dom.micSensitivitySlider.value = String(pct);
        if (this.dom.micSensitivityVal) this.dom.micSensitivityVal.textContent = `${pct}%`;
        if (this.micSensitivityNode && this.audioCtx) {
          this.micSensitivityNode.gain.setTargetAtTime(this.state.micSensitivity, this.audioCtx.currentTime, 0.015);
        }
      }

      if (this._micHpfNode && this.audioCtx) {
        this._micHpfNode.frequency.setTargetAtTime(route.isSpeakerMode ? 100 : 85, this.audioCtx.currentTime, 0.015);
      }

      this.syncRecordAccompRouting();
      return route;
    }

    async openMicGraph(forMonitorOnly) {
      const ctx = await this.ensureAudioContext();
      this.closeMicGraph();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('getUserMedia is not available in this browser.');
      }

      const route = await this.applyAudioRouteDefaults();
      let deviceId = this.dom.micSelect && this.dom.micSelect.value ? this.dom.micSelect.value : undefined;
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const badMicRe = /bluetooth|a2dp|sco|hands-free|hfp|earpiece|communication|telephony/i;
        const selectedDev = devs.find((d) => d.kind === 'audioinput' && d.deviceId === deviceId);
        if (route.isSpeakerMode || route.isBluetooth || !deviceId || (selectedDev && badMicRe.test(selectedDev.label || ''))) {
          if (route.primaryMicId) {
            deviceId = route.primaryMicId;
          }
        }
      } catch (_) {}

      const constraints = {
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: route.isSpeakerMode ? 1 : (this.state.inputMode === 'stereo' ? 2 : 1) },
          sampleRate: { ideal: TARGET_SAMPLE_RATE },
          sampleSize: { ideal: 24 }
        }
      };

      this.micStream = await navigator.mediaDevices.getUserMedia(constraints);
      await this.refreshMicrophones(false);

      const track = this.micStream.getAudioTracks()[0];
      if (track && typeof track.getSettings === 'function') {
        const s = track.getSettings();
        this.updateMicConstraintBadges(s);
      }

      const trackLabel = (track && track.label) || '';
      const isWiredHeadset = /wired|earphone|headset/i.test(trackLabel) && !/bluetooth|a2dp|sco|hands-free|hfp/i.test(trackLabel);
      if (!this.state.micSensitivityManual) {
        this.state.micSensitivity = route.isSpeakerMode ? 2.2 : (isWiredHeadset ? 2.5 : 1.8);
        if (this.dom.micSensitivitySlider) this.dom.micSensitivitySlider.value = String(Math.round(this.state.micSensitivity * 100));
        if (this.dom.micSensitivityVal) this.dom.micSensitivityVal.textContent = `${Math.round(this.state.micSensitivity * 100)}%`;
      }

      this.micSource = ctx.createMediaStreamSource(this.micStream);

      // 5-Stage Studio Vocal DSP Chain: HPF(100Hz speaker / 85Hz headset) -> Noise Gate -> Preamp -> Presence EQ(3.2k) -> Leveler
      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.setValueAtTime(route.isSpeakerMode ? 100 : 85, ctx.currentTime);
      hpf.Q.setValueAtTime(0.7, ctx.currentTime);
      this._micHpfNode = hpf;

      const gateAnalyser = ctx.createAnalyser();
      gateAnalyser.fftSize = 512;
      const gateGain = ctx.createGain();
      gateGain.gain.setValueAtTime(1.0, ctx.currentTime);

      this.micSensitivityNode = ctx.createGain();
      this.micSensitivityNode.gain.setValueAtTime(this.state.micSensitivity, ctx.currentTime);

      const presenceEq = ctx.createBiquadFilter();
      presenceEq.type = 'peaking';
      presenceEq.frequency.setValueAtTime(3200, ctx.currentTime);
      presenceEq.gain.setValueAtTime(3.0, ctx.currentTime);
      presenceEq.Q.setValueAtTime(1.2, ctx.currentTime);

      const leveler = ctx.createDynamicsCompressor();
      leveler.threshold.setValueAtTime(-22, ctx.currentTime);
      leveler.knee.setValueAtTime(12, ctx.currentTime);
      leveler.ratio.setValueAtTime(4, ctx.currentTime);
      leveler.attack.setValueAtTime(0.005, ctx.currentTime);
      leveler.release.setValueAtTime(0.15, ctx.currentTime);

      this.inputGainNode = ctx.createGain();
      this.inputGainNode.gain.setValueAtTime(dbToGain(this.state.inputGainDb), ctx.currentTime);

      this.micSource.connect(hpf);
      hpf.connect(gateAnalyser);
      hpf.connect(gateGain);
      gateGain.connect(this.micSensitivityNode);
      this.micSensitivityNode.connect(presenceEq);
      presenceEq.connect(leveler);
      leveler.connect(this.inputGainNode);

      this._inputDspNodes = [hpf, gateAnalyser, gateGain, this.micSensitivityNode, presenceEq, leveler];
      const gateBuf = new Float32Array(gateAnalyser.fftSize);
      this.gateTimerId = setInterval(() => {
        if (!this.audioCtx) return;
        const now = this.audioCtx.currentTime;
        const thresh = this.state.noiseGateDb;
        if (thresh === 'off') {
          gateGain.gain.setTargetAtTime(1.0, now, 0.008);
          if (this.dom.noiseGateLed) {
            this.dom.noiseGateLed.textContent = 'GATE: OFF';
            this.dom.noiseGateLed.className = 'gate-led';
          }
          return;
        }
        gateAnalyser.getFloatTimeDomainData(gateBuf);
        let sum = 0;
        for (let i = 0; i < gateBuf.length; i++) sum += gateBuf[i] * gateBuf[i];
        const rmsDb = gainToDb(Math.sqrt(sum / gateBuf.length));
        if (rmsDb >= thresh) {
          gateGain.gain.setTargetAtTime(1.0, now, 0.003); // ~8 ms fast open attack
          if (this.dom.noiseGateLed) {
            this.dom.noiseGateLed.textContent = 'GATE: OPEN';
            this.dom.noiseGateLed.className = 'gate-led open';
          }
        } else {
          gateGain.gain.setTargetAtTime(0.01, now, 0.06); // ~180 ms smooth release
          if (this.dom.noiseGateLed) {
            this.dom.noiseGateLed.textContent = 'GATE: CUT';
            this.dom.noiseGateLed.className = 'gate-led closed';
          }
        }
      }, 10);

      // Stereo peak analysers
      const splitter = ctx.createChannelSplitter(2);
      this.meterAnalyserL = ctx.createAnalyser();
      this.meterAnalyserR = ctx.createAnalyser();
      this.meterAnalyserL.fftSize = 1024;
      this.meterAnalyserR.fftSize = 1024;
      this.inputGainNode.connect(splitter);
      splitter.connect(this.meterAnalyserL, 0);
      splitter.connect(this.meterAnalyserR, this.micSource.channelCount > 1 ? 1 : 0);

      // Live monitoring routing (only if monitor toggle is active; off by default)
      if (this.state.monitor) {
        this.updateReverbIR();
        this.monitorChain = buildDspChain(ctx, this.state.dsp, this.irBuffer, { offline: false });
        this.monitorGainNode = ctx.createGain();
        this.monitorGainNode.gain.setValueAtTime(this.state.monitorLevel, ctx.currentTime);
        this.inputGainNode.connect(this.monitorChain.input);
        this.monitorChain.output.connect(this.monitorGainNode);
        this.monitorGainNode.connect(this.getMasterOutputNode());
      }

      if (!forMonitorOnly) {
        await this.attachRawPcmCapture(ctx);
      }
    }

    updateMicConstraintBadges(settings) {
      if (!this.dom.micConstraintBadges) return;
      const ec = settings.echoCancellation === false ? 'EC: OFF' : `EC: ${settings.echoCancellation}`;
      const ns = settings.noiseSuppression === false ? 'NS: OFF' : `NS: ${settings.noiseSuppression}`;
      const agc = settings.autoGainControl === false ? 'AGC: OFF' : `AGC: ${settings.autoGainControl}`;
      const sr = settings.sampleRate ? `${(settings.sampleRate / 1000).toFixed(1)}kHz` : `${(this.audioCtx.sampleRate / 1000).toFixed(1)}kHz`;
      this.dom.micConstraintBadges.innerHTML =
        `<span class="badge">${ec}</span>` +
        `<span class="badge">${ns}</span>` +
        `<span class="badge">${agc}</span>` +
        `<span class="badge badge-accent">${sr} PCM</span>`;
    }

    syncRecordAccompRouting() {
      if (!this.tanpuraTabla) return;
      // In unplugged Speaker Mode, the mic naturally captures room Tanpura/Tabla without digital phase-doubling.
      const dest = (this.state.includeAccompInRec && this.recordMixNode && !this.isSpeakerMode) ? this.recordMixNode : null;
      this.tanpuraTabla.setRecordDestination(dest);
    }

    /**
     * Captures raw uncompressed 32-bit float PCM chunks.
     * Uses AudioWorklet via Blob URL on HTTP/HTTPS and falls back cleanly to ScriptProcessorNode on file://.
     */
    async attachRawPcmCapture(ctx) {
      this.recordMixNode = ctx.createGain();
      this.recordMixDest = typeof ctx.createMediaStreamDestination === 'function' ? ctx.createMediaStreamDestination() : null;
      if (!this.irBuffer) {
        this.updateReverbIR();
      }
      this.recordDspChain = buildDspChain(ctx, this.state.dsp, this.irBuffer, { offline: false });
      this.inputGainNode.connect(this.recordDspChain.input);
      this.recordDspChain.output.connect(this.recordMixNode);
      if (this.recordMixDest) {
        this.recordMixNode.connect(this.recordMixDest);
      }
      this.syncRecordAccompRouting();
      const handleBlock = (chL, chR) => {
        if (!this.isRecording) return;
        const copyL = new Float32Array(chL.length);
        copyL.set(chL);
        let copyR;
        if (this.state.inputMode === 'dual-mono' || !chR) {
          copyR = copyL;
        } else {
          copyR = new Float32Array(chR.length);
          copyR.set(chR);
        }
        this.recChunksL.push(copyL);
        this.recChunksR.push(copyR);
        this.recSampleCount += copyL.length;

        // Track downsampled peaks for real-time scrolling waveform display
        let maxP = 0;
        for (let i = 0; i < copyL.length; i++) {
          const a = Math.max(Math.abs(copyL[i]), Math.abs(copyR[i]));
          if (a > maxP) maxP = a;
        }
        this.liveRecPeaks.push(maxP);
      };

      // AudioWorklet works cleanly over HTTPS/localhost; ScriptProcessorNode ensures identical offline file:// behavior
      const canTryWorklet = window.location.protocol !== 'file:' && Boolean(ctx.audioWorklet && window.AudioWorkletNode);
      if (canTryWorklet) {
        try {
          const processorCode = `
            class RawPcmRecorderProcessor extends AudioWorkletProcessor {
              process(inputs) {
                const input = inputs[0];
                if (input && input.length > 0) {
                  const ch0 = new Float32Array(input[0]);
                  const ch1 = input.length > 1 ? new Float32Array(input[1]) : null;
                  this.port.postMessage({ ch0, ch1 }, ch1 ? [ch0.buffer, ch1.buffer] : [ch0.buffer]);
                }
                return true;
              }
            }
            registerProcessor('raw-pcm-recorder', RawPcmRecorderProcessor);
          `;
          const blob = new Blob([processorCode], { type: 'application/javascript' });
          this.workletUrl = URL.createObjectURL(blob);
          await ctx.audioWorklet.addModule(this.workletUrl);
          const workletNode = new AudioWorkletNode(ctx, 'raw-pcm-recorder', { numberOfInputs: 1, numberOfOutputs: 1 });
          workletNode.port.onmessage = (e) => handleBlock(e.data.ch0, e.data.ch1);
          this.captureSink = ctx.createGain();
          this.captureSink.gain.value = 0;
          this.recordMixNode.connect(workletNode);
          workletNode.connect(this.captureSink);
          this.captureSink.connect(ctx.destination);
          this.captureNode = workletNode;
          return;
        } catch (_) {
          // Fall through seamlessly to ScriptProcessorNode
        }
      }

      const sp = ctx.createScriptProcessor(2048, 2, 2);
      sp.onaudioprocess = (ev) => {
        const inBuf = ev.inputBuffer;
        const ch0 = inBuf.getChannelData(0);
        const ch1 = inBuf.numberOfChannels > 1 ? inBuf.getChannelData(1) : ch0;
        handleBlock(ch0, ch1);
      };
      this.captureSink = ctx.createGain();
      this.captureSink.gain.value = 0;
      this.recordMixNode.connect(sp);
      sp.connect(this.captureSink);
      this.captureSink.connect(ctx.destination);
      this.captureNode = sp;
    }

    closeMicGraph() {
      if (this.gateTimerId !== null && this.gateTimerId !== undefined) {
        clearInterval(this.gateTimerId);
        this.gateTimerId = null;
      }
      if (this.dom.noiseGateLed) {
        this.dom.noiseGateLed.textContent = 'GATE: IDLE';
        this.dom.noiseGateLed.className = 'gate-led';
      }
      if (this._inputDspNodes) {
        this._inputDspNodes.forEach((n) => { try { n.disconnect(); } catch (_) {} });
        this._inputDspNodes = null;
      }
      this._micHpfNode = null;
      this.micSensitivityNode = null;
      this.tanpuraTabla?.setRecordDestination(null);
      if (this.recordDspChain) {
        try { this.recordDspChain.output.disconnect(); } catch (_) {}
        this.recordDspChain = null;
      }
      if (this.recordMixNode) {
        try { this.recordMixNode.disconnect(); } catch (_) {}
        this.recordMixNode = null;
      }
      this.recordMixDest = null;
      if (this.captureNode) {
        try { this.captureNode.disconnect(); } catch (_) {}
        if ('onaudioprocess' in this.captureNode) this.captureNode.onaudioprocess = null;
        this.captureNode = null;
      }
      if (this.captureSink) {
        try { this.captureSink.disconnect(); } catch (_) {}
        this.captureSink = null;
      }
      if (this.workletUrl) {
        URL.revokeObjectURL(this.workletUrl);
        this.workletUrl = null;
      }
      if (this.monitorGainNode) {
        try { this.monitorGainNode.disconnect(); } catch (_) {}
        this.monitorGainNode = null;
      }
      if (this.monitorChain) {
        try { this.monitorChain.output.disconnect(); } catch (_) {}
        this.monitorChain = null;
      }
      if (this.inputGainNode) {
        try { this.inputGainNode.disconnect(); } catch (_) {}
        this.inputGainNode = null;
      }
      if (this.micSource) {
        try { this.micSource.disconnect(); } catch (_) {}
        this.micSource = null;
      }
      if (this.micStream) {
        this.micStream.getTracks().forEach((t) => t.stop());
        this.micStream = null;
      }
      this.meterAnalyserL = null;
      this.meterAnalyserR = null;
    }

    backingSoloActive() {
      return Boolean(this.state.backingSolo || this.state.takeSolo);
    }

    getEffectiveTrackGains() {
      const ttSolo = this.tanpuraTabla ? (this.tanpuraTabla.state.tanpuraSolo || this.tanpuraTabla.state.tablaSolo) : false;
      const anySolo = this.state.backingSolo || this.state.takeSolo || ttSolo;
      const t1On = !this.state.backingMuted && (!anySolo || this.state.backingSolo);
      const t2On = !this.state.takeMuted && (!anySolo || this.state.takeSolo);
      const ttGains = this.tanpuraTabla ? this.tanpuraTabla.getEffectiveGains(this.backingSoloActive()) : { t3: 0, t4: 0 };
      return {
        t1: t1On ? this.state.backingGain : 0,
        t2: t2On ? this.state.takeGain : 0,
        t3: ttGains.t3,
        t4: ttGains.t4
      };
    }

    syncMixerUI() {
      this.dom.btnBackingMute?.classList.toggle('active', this.state.backingMuted);
      this.dom.btnT1Mute?.classList.toggle('active', this.state.backingMuted);
      this.dom.btnT1Solo?.classList.toggle('active', this.state.backingSolo);
      this.dom.btnT2Mute?.classList.toggle('active', this.state.takeMuted);
      this.dom.btnT2Solo?.classList.toggle('active', this.state.takeSolo);
      if (this.dom.sliderT1Vol) this.dom.sliderT1Vol.value = String(Math.round(this.state.backingGain * 100));
      if (this.dom.valT1Vol) this.dom.valT1Vol.textContent = `${Math.round(this.state.backingGain * 100)}%`;
      if (this.dom.sliderT2Vol) this.dom.sliderT2Vol.value = String(Math.round(this.state.takeGain * 100));
      if (this.dom.valT2Vol) this.dom.valT2Vol.textContent = `${Math.round(this.state.takeGain * 100)}%`;
      if (this.dom.miniT1Vol) this.dom.miniT1Vol.value = String(Math.round(this.state.backingGain * 100));
      this.dom.miniT1Mute?.classList.toggle('active', this.state.backingMuted);
      this.dom.miniT1Solo?.classList.toggle('active', this.state.backingSolo);
      if (this.dom.miniT2Vol) this.dom.miniT2Vol.value = String(Math.round(this.state.takeGain * 100));
      this.dom.miniT2Mute?.classList.toggle('active', this.state.takeMuted);
      this.dom.miniT2Solo?.classList.toggle('active', this.state.takeSolo);
      if (this.tanpuraTabla) {
        const ts = this.tanpuraTabla.state;
        this.dom.btnT3Mute?.classList.toggle('active', ts.tanpuraMuted);
        this.dom.btnT3Solo?.classList.toggle('active', ts.tanpuraSolo);
        this.dom.btnT4Mute?.classList.toggle('active', ts.tablaMuted);
        this.dom.btnT4Solo?.classList.toggle('active', ts.tablaSolo);
        if (this.dom.sliderT3Vol) this.dom.sliderT3Vol.value = String(Math.round(ts.tanpuraGain * 100));
        if (this.dom.valT3Vol) this.dom.valT3Vol.textContent = `${Math.round(ts.tanpuraGain * 100)}%`;
        if (this.dom.sliderT4Vol) this.dom.sliderT4Vol.value = String(Math.round(ts.tablaGain * 100));
        if (this.dom.valT4Vol) this.dom.valT4Vol.textContent = `${Math.round(ts.tablaGain * 100)}%`;
        if (this.dom.miniT3Vol) this.dom.miniT3Vol.value = String(Math.round(ts.tanpuraGain * 100));
        this.dom.miniT3Mute?.classList.toggle('active', ts.tanpuraMuted);
        this.dom.miniT3Solo?.classList.toggle('active', ts.tanpuraSolo);
        if (this.dom.miniT4Vol) this.dom.miniT4Vol.value = String(Math.round(ts.tablaGain * 100));
        this.dom.miniT4Mute?.classList.toggle('active', ts.tablaMuted);
        this.dom.miniT4Solo?.classList.toggle('active', ts.tablaSolo);
      }
    }

    syncMixerNodes() {
      if (!this.audioCtx) return;
      const now = this.audioCtx.currentTime;
      const g = this.getEffectiveTrackGains();
      if (this.liveBackingGain) this.liveBackingGain.gain.setTargetAtTime(g.t1, now, 0.015);
      if (this.liveBackingPan) this.liveBackingPan.pan.setTargetAtTime(this.state.backingPan, now, 0.015);
      if (this.liveTakeGain) this.liveTakeGain.gain.setTargetAtTime(g.t2, now, 0.015);
      if (this.liveTakePan) this.liveTakePan.pan.setTargetAtTime(this.state.takePan, now, 0.015);
      if (this.tanpuraTabla) {
        this.tanpuraTabla.syncGains(this.audioCtx, this.backingSoloActive());
      }
    }

    updateExportModeUI() {
      const hasT1 = Boolean(this.backingBuffer);
      const hasAccomp = Boolean(this.tanpuraTabla && (this.tanpuraTabla.state.tanpuraEnabled || this.tanpuraTabla.state.tablaEnabled));
      const useDual = hasT1 || hasAccomp;
      this.dom.soloExportBtns?.classList.toggle('hidden', useDual);
      this.dom.dualExportBtns?.classList.toggle('hidden', !useDual);
      this.dom.exportDepthWrap?.classList.toggle('hidden', !useDual);
      if (this.dom.chkExportBacking) {
        this.dom.chkExportBacking.disabled = !hasT1;
      }
      this.dom.waveformCanvas?.classList.toggle('dual-lane', hasT1);
    }

    clearBackingTrack() {
      this.stopAll();
      this.backingBuffer = null;
      this.backingPeaks = null;
      this.backingFileName = '';
      this.loadedYtUrl = '';
      this.useLocalVideo = false;
      if (this.dom.karaokeVideo) {
        try {
          this.dom.karaokeVideo.pause();
          this.dom.karaokeVideo.removeAttribute('src');
          this.dom.karaokeVideo.load();
        } catch (_) {}
        this.dom.karaokeVideo.classList.add('hidden');
      }
      if (this.dom.backingName) {
        this.dom.backingName.textContent = 'No karaoke track loaded (Drop audio here)';
      }
      this.updateExportModeUI();
      this.syncYtEmbedState();
      this.drawWaveform();
      this.setStatus('Unloaded Track 1 karaoke. Solo recording mode active.', 'info');
    }

    parseYoutubeVideoId(url) {
      if (!url) return null;
      const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      return m ? m[1] : null;
    }

    ensureYtIframeApi() {
      if (typeof window === 'undefined' || window.location.protocol === 'file:') {
        return Promise.resolve(false);
      }
      if (window.YT && typeof window.YT.Player === 'function') {
        return Promise.resolve(true);
      }
      if (this._ytApiPromise) return this._ytApiPromise;

      this._ytApiPromise = new Promise((resolve) => {
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };

        const prevReady = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
          if (typeof prevReady === 'function') {
            try { prevReady(); } catch (_) {}
          }
          finish(Boolean(window.YT && typeof window.YT.Player === 'function'));
        };

        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => finish(false);
        document.head.appendChild(tag);

        setTimeout(() => finish(Boolean(window.YT && typeof window.YT.Player === 'function')), 2500);
      });
      return this._ytApiPromise;
    }

    async checkBackendHealth() {
      const backend = (this.dom.ytBackendUrl?.value || this.state.ytBackendUrl || 'http://127.0.0.1:8765').trim().replace(/\/+$/, '');
      if (!this.isLocalHost() && backend === 'http://127.0.0.1:8765') {
        this.backendReachable = false;
        return false;
      }
      try {
        const resp = await fetch(`${backend}/api/health`, { method: 'GET' });
        this.backendReachable = resp.ok;
      } catch (_) {
        this.backendReachable = false;
      }
      return this.backendReachable;
    }

    async onYtUrlChanged() {
      const url = (this.dom.ytUrlInput?.value || '').trim();
      const vid = this.parseYoutubeVideoId(url);
      if (!vid) return;

      const reachable = await this.checkBackendHealth();
      if (!reachable && this.dom.ytEmbedWrap) {
        // Public online mode without backend: pre-warm YT.Player immediately in 16:9 stage
        this.useLocalVideo = false;
        this.dom.karaokeVideo?.classList.add('hidden');
        this.dom.ytEmbedPlayer?.classList.remove('hidden');
        this.dom.ytEmbedWrap.classList.remove('hidden');
        await this.ensureYtIframeApi();
        this.createOrLoadYtPlayer(vid, this.playheadSec || 0, false);
        this.syncYtEmbedState();
      }
    }

    syncYtEmbedState() {
      const hasT1 = Boolean(this.backingBuffer);
      if (this.dom.ytEmbedBadge) {
        this.dom.ytEmbedBadge.textContent = hasT1
          ? 'LYRICS VIDEO SYNCED (VIDEO MUTED — TRACK 1 AUDIO ACTIVE)'
          : 'Live YouTube Karaoke Sync Active (Upload MP3/WAV for offline Master Mix WAV merge)';
        this.dom.ytEmbedBadge.className = 'badge ' + (hasT1 ? 'badge-accent' : 'badge-bleed');
      }
      if (this.dom.karaokeVideo && this.useLocalVideo) {
        this.dom.karaokeVideo.muted = true;
      }
      if (this.ytPlayer && this.ytPlayerReady) {
        try {
          if (hasT1) this.ytPlayer.mute();
          else this.ytPlayer.unMute();
        } catch (_) {}
      }
    }

    syncYtEmbedTransport(action, timeSec) {
      if (this.dom.ytEmbedWrap?.classList.contains('hidden')) return;
      const t = Math.max(0, timeSec || 0);

      if (this.useLocalVideo && this.dom.karaokeVideo) {
        const v = this.dom.karaokeVideo;
        v.muted = true;
        try {
          if (action === 'play') {
            v.currentTime = t;
            v.play().catch(() => {});
          } else if (action === 'pause') {
            v.pause();
          } else if (action === 'seek') {
            v.currentTime = t;
          } else if (action === 'stop') {
            v.pause();
            v.currentTime = 0;
          }
        } catch (_) {}
        return;
      }

      if (!this.ytPlayer || !this.ytPlayerReady) return;
      try {
        if (this.backingBuffer) this.ytPlayer.mute();
        if (action === 'play') {
          this.ytPlayer.seekTo(t, true);
          this.ytPlayer.playVideo();
        } else if (action === 'pause') {
          this.ytPlayer.pauseVideo();
        } else if (action === 'seek') {
          this.ytPlayer.seekTo(t, true);
        } else if (action === 'stop') {
          this.ytPlayer.pauseVideo();
          this.ytPlayer.seekTo(0, true);
        }
      } catch (_) {}
    }

    async prebufferAndPlayYt(startSec) {
      this._holdYtAtSec = null;
      if (this.dom.ytEmbedWrap?.classList.contains('hidden')) return;
      const t = Math.max(0, startSec || 0);

      if (this.useLocalVideo && this.dom.karaokeVideo && this.backingBuffer) {
        const v = this.dom.karaokeVideo;
        v.muted = true;
        try {
          v.currentTime = t;
          await v.play().catch(() => {});
        } catch (_) {}
        return;
      }

      if (this.ytPlayer && this.ytPlayerReady) {
        try {
          if (this.backingBuffer) this.ytPlayer.mute();
          else this.ytPlayer.unMute();
          const alreadyPlaying = window.YT && this.ytPlayer.getPlayerState && this.ytPlayer.getPlayerState() === window.YT.PlayerState.PLAYING;
          this.ytPlayer.seekTo(t, true);
          this.ytPlayer.playVideo();
          if (!alreadyPlaying) {
            await new Promise((resolve) => {
              let done = false;
              const finish = () => {
                if (done) return;
                done = true;
                resolve();
              };
              this.ytPlayingWaiters.push(finish);
              setTimeout(finish, 380);
            });
          }
          return;
        } catch (_) {}
      } else {
        this._pendingYtPlaySec = t;
      }
    }

    createOrLoadYtPlayer(vid, startSec, autoplayFlag) {
      if (!vid || !this.dom.ytEmbedPlayer) return;
      const t = Math.max(0, startSec || 0);

      if (this.ytPlayer && this.ytPlayerReady) {
        try {
          if (this._currentYtVid !== vid) {
            this._currentYtVid = vid;
            this.ytPlayer.loadVideoById({ videoId: vid, startSeconds: t });
          } else if (autoplayFlag) {
            this.ytPlayer.seekTo(t, true);
            this.ytPlayer.playVideo();
          }
          if (this.backingBuffer || this._holdYtAtSec !== null) {
            this.ytPlayer.mute();
          } else {
            this.ytPlayer.unMute();
          }
          if (this._holdYtAtSec !== null) {
            this.ytPlayer.pauseVideo();
          }
        } catch (_) {}
        this.syncYtEmbedState();
        return;
      }

      if (this.ytPlayer) {
        this._pendingYtPlaySec = autoplayFlag && this._holdYtAtSec === null ? t : null;
        return;
      }

      if (window.YT && typeof window.YT.Player === 'function') {
        this._currentYtVid = vid;
        const hasT1 = Boolean(this.backingBuffer);
        const shouldMute = hasT1 || autoplayFlag || this._holdYtAtSec !== null;
        this._pendingYtPlaySec = autoplayFlag && this._holdYtAtSec === null ? t : null;
        try {
          this.ytPlayer = new window.YT.Player('yt-embed-player', {
            width: '100%',
            height: '220',
            videoId: vid,
            playerVars: {
              autoplay: autoplayFlag ? 1 : 0,
              mute: shouldMute ? 1 : 0,
              controls: 1,
              rel: 0,
              playsinline: 1,
              start: Math.floor(t),
              origin: window.location.protocol !== 'file:' ? window.location.origin : undefined
            },
            events: {
              onReady: (ev) => {
                this.ytPlayerReady = true;
                try {
                  const ifr = ev && ev.target && typeof ev.target.getIframe === 'function' ? ev.target.getIframe() : null;
                  if (ifr) ifr.referrerPolicy = 'strict-origin-when-cross-origin';
                } catch (_) {}
                this.syncYtEmbedState();
                if (this._holdYtAtSec !== null) {
                  try {
                    this.ytPlayer.mute();
                    this.ytPlayer.seekTo(this._holdYtAtSec, true);
                    this.ytPlayer.pauseVideo();
                  } catch (_) {}
                } else if (this._pendingYtPlaySec !== null) {
                  const pt = this._pendingYtPlaySec;
                  this._pendingYtPlaySec = null;
                  try {
                    if (this.backingBuffer) this.ytPlayer.mute();
                    this.ytPlayer.seekTo(pt, true);
                    this.ytPlayer.playVideo();
                  } catch (_) {}
                }
              },
              onStateChange: (ev) => {
                if ((this.backingBuffer || this._holdYtAtSec !== null) && this.ytPlayer) {
                  try { this.ytPlayer.mute(); } catch (_) {}
                }
                if (window.YT && ev && ev.data === window.YT.PlayerState.PLAYING) {
                  if (this._holdYtAtSec !== null) {
                    try {
                      this.ytPlayer.seekTo(this._holdYtAtSec, true);
                      this.ytPlayer.pauseVideo();
                    } catch (_) {}
                    return;
                  }
                  const waiters = this.ytPlayingWaiters.splice(0);
                  waiters.forEach((fn) => fn());
                }
              }
            }
          });
        } catch (_) {}
      } else {
        this._pendingYtPlaySec = autoplayFlag && this._holdYtAtSec === null ? t : null;
        this.ensureYtIframeApi().then((ok) => {
          if (ok && !this.ytPlayer) {
            this.createOrLoadYtPlayer(vid, t, autoplayFlag);
          }
        });
      }
    }

    unlockYtEmbedGestureSync(startSec, holdDuringAsync) {
      const url = (this.dom.ytUrlInput?.value || '').trim();
      const vid = this.parseYoutubeVideoId(url);
      if (!vid || !this.dom.ytEmbedWrap) return false;

      const t = Math.max(0, startSec || 0);
      this._holdYtAtSec = holdDuringAsync ? t : null;
      this.dom.ytEmbedWrap.classList.remove('hidden');

      if (this.useLocalVideo && this.dom.karaokeVideo) {
        this.dom.karaokeVideo.classList.remove('hidden');
        this.dom.ytEmbedPlayer?.classList.add('hidden');
        const v = this.dom.karaokeVideo;
        v.muted = true;
        try {
          v.currentTime = t;
          if (!holdDuringAsync) {
            v.play().catch(() => {});
          } else {
            v.pause();
          }
        } catch (_) {}
        this.syncYtEmbedState();
        return true;
      }

      if (this.backendReachable === true) {
        // Backend is reachable: keep iframe hidden until /api/youtube-video loads
        this.dom.karaokeVideo?.classList.remove('hidden');
        this.dom.ytEmbedPlayer?.classList.add('hidden');
        return true;
      }

      this.dom.ytEmbedPlayer?.classList.remove('hidden');
      this.dom.karaokeVideo?.classList.add('hidden');
      this.createOrLoadYtPlayer(vid, t, true);
      this.syncYtEmbedState();
      return true;
    }

    async toggleYoutubeEmbed(forceShow) {
      if (!this.dom.ytEmbedWrap) return;
      const show = forceShow !== undefined ? forceShow : this.dom.ytEmbedWrap.classList.contains('hidden');
      if (!show) {
        this.dom.ytEmbedWrap.classList.add('hidden');
        return;
      }
      const vid = this.parseYoutubeVideoId((this.dom.ytUrlInput?.value || '').trim());
      if (!vid) {
        this.setStatus('Paste a valid YouTube URL first to open the embedded player.', 'warn');
        return;
      }

      this.dom.ytEmbedWrap.classList.remove('hidden');
      if (this.useLocalVideo && this.dom.karaokeVideo) {
        this.dom.karaokeVideo.classList.remove('hidden');
        this.dom.ytEmbedPlayer?.classList.add('hidden');
        this.syncYtEmbedState();
        return;
      }

      this.dom.karaokeVideo?.classList.add('hidden');
      this.dom.ytEmbedPlayer?.classList.remove('hidden');
      await this.ensureYtIframeApi();
      this.createOrLoadYtPlayer(vid, this.playheadSec || 0, false);
      this.syncYtEmbedState();
    }

    async prepareYtAutoLoadIfNeeded() {
      const url = (this.dom.ytUrlInput?.value || '').trim();
      const vid = this.parseYoutubeVideoId(url);
      if (!vid) return true;
      if (this.backingBuffer && this.loadedYtUrl === url) return true;

      const backend = (this.dom.ytBackendUrl?.value || this.state.ytBackendUrl || 'http://127.0.0.1:8765').trim().replace(/\/+$/, '');
      if (!this.isLocalHost() && backend === 'http://127.0.0.1:8765') {
        // Public HTTPS without custom backend: use Live YouTube Monitor Mode cleanly without failed local fetch
        await this.toggleYoutubeEmbed(true);
        return true;
      }

      this.setStatus('Loading karaoke audio & syncing lyrics video...', 'info');
      const ok = await this.loadYoutubeKaraoke();
      return ok;
    }

    async loadYoutubeKaraoke() {
      const url = (this.dom.ytUrlInput?.value || '').trim();
      const vid = this.parseYoutubeVideoId(url);
      if (!vid) {
        this.setStatus('Please paste a valid YouTube karaoke URL.', 'warn');
        return false;
      }

      if (!this.isLocalHost()) {
        // Public HTTPS mode: directly initialize visible 16:9 YT.Player with zero 127.0.0.1 fetch or error banner
        this.backendReachable = false;
        this.useLocalVideo = false;
        this.dom.karaokeVideo?.classList.add('hidden');
        this.dom.ytEmbedPlayer?.classList.remove('hidden');
        await this.toggleYoutubeEmbed(true);
        const msg = 'Live YouTube Karaoke Sync Active (Upload MP3/WAV for offline Master Mix WAV merge)';
        if (this.dom.ytStatus) this.dom.ytStatus.textContent = msg;
        this.setStatus(msg, 'ok');
        return true;
      }

      const backend = (this.dom.ytBackendUrl?.value || this.state.ytBackendUrl || 'http://127.0.0.1:8765').trim().replace(/\/+$/, '');
      this.state.ytBackendUrl = backend;
      if (this.dom.ytStatus) this.dom.ytStatus.textContent = 'Extracting stereo audio & lyrics video via yt-dlp backend...';
      this.setStatus('Loading karaoke audio & syncing lyrics video...', 'info');
      if (this.dom.btnLoadYoutube) this.dom.btnLoadYoutube.disabled = true;

      try {
        const resp = await fetch(`${backend}/api/youtube-audio?url=${encodeURIComponent(url)}`);
        if (!resp.ok) {
          let errMsg = `HTTP ${resp.status}`;
          try {
            const j = await resp.json();
            if (j && j.error) errMsg = j.error;
          } catch (_) {}
          throw new Error(errMsg);
        }
        const titleHdr = resp.headers.get('X-Track-Title');
        const arrBuf = await resp.arrayBuffer();
        const ctx = await this.ensureAudioContext();
        const decoded = await ctx.decodeAudioData(arrBuf);

        this.backendReachable = true;
        this.backingBuffer = decoded;
        this.backingPeaks = this.computeWaveformPeaks(decoded, 1200);
        this.backingFileName = titleHdr ? decodeURIComponent(titleHdr) : `YouTube (${vid})`;
        this.loadedYtUrl = url;

        // Attach same-origin/Range-streamed muted <video> for frame-accurate lyrics sync
        if (this.dom.karaokeVideo && this.dom.ytEmbedWrap) {
          this.useLocalVideo = true;
          this.dom.ytEmbedPlayer?.classList.add('hidden');
          this.dom.karaokeVideo.classList.remove('hidden');
          this.dom.ytEmbedWrap.classList.remove('hidden');
          const videoUrl = `${backend}/api/youtube-video?url=${encodeURIComponent(url)}`;
          if (this.dom.karaokeVideo.src !== videoUrl) {
            this.dom.karaokeVideo.src = videoUrl;
            this.dom.karaokeVideo.muted = true;
            this.dom.karaokeVideo.load();
          }
        }

        if (this.dom.backingName) {
          this.dom.backingName.textContent = `${this.backingFileName} (${decoded.duration.toFixed(1)}s)`;
        }
        if (this.dom.ytStatus) {
          this.dom.ytStatus.textContent = `Loaded: ${this.backingFileName}`;
        }
        this.updateExportModeUI();
        this.syncYtEmbedState();
        this.drawWaveform();
        this.setStatus(`Loaded YouTube karaoke onto Track 1: ${this.backingFileName}`, 'ok');
        return true;
      } catch (err) {
        this.backendReachable = false;
        this.useLocalVideo = false;
        const fallbackMsg = `Backend unreachable or yt-dlp missing (${err.message}). Run "python studio_server.py" locally or use EMBED player fallback.`;
        if (this.dom.ytStatus) this.dom.ytStatus.textContent = fallbackMsg;
        this.setStatus(fallbackMsg, 'warn');
        await this.toggleYoutubeEmbed(true);
        return false;
      } finally {
        if (this.dom.btnLoadYoutube) this.dom.btnLoadYoutube.disabled = false;
      }
    }

    scheduleMetronomeClick(ctx, time, accent) {
      // Strictly routed to ctx.destination (headphone monitor) — never into Track 2 capture or export
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(accent ? 1000 : 750, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(accent ? 0.28 : 0.16, time + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(time);
      osc.stop(time + 0.06);
    }

    startMetronomeScheduler(ctx, startTime, initialBeatIdx) {
      this.stopMetronomeScheduler();
      if (!ctx) return;
      this.metroNextNoteTime = Math.max(ctx.currentTime + 0.01, startTime ?? (ctx.currentTime + 0.02));
      this.metroBeatIdx = initialBeatIdx || 0;
      const lookaheadSec = 0.10;

      const scheduleTick = () => {
        if (!this.isRecording || !this.state.countInEnabled || !this.audioCtx) return;
        while (this.metroNextNoteTime < this.audioCtx.currentTime + lookaheadSec) {
          this.scheduleMetronomeClick(this.audioCtx, this.metroNextNoteTime, (this.metroBeatIdx % 4) === 0);
          const beatSec = 60 / clamp(this.state.countInBpm || 120, 40, 240);
          this.metroNextNoteTime += beatSec;
          this.metroBeatIdx++;
        }
      };

      scheduleTick();
      this.metroTimerId = setInterval(scheduleTick, 25);
    }

    stopMetronomeScheduler() {
      if (this.metroTimerId !== null) {
        clearInterval(this.metroTimerId);
        this.metroTimerId = null;
      }
    }

    async runCountIn(ctx, bpm) {
      this.isCountingIn = true;
      const beatSec = 60 / clamp(bpm || 120, 40, 240);
      const t0 = ctx.currentTime + 0.04;
      for (let b = 0; b < 4; b++) {
        this.scheduleMetronomeClick(ctx, t0 + b * beatSec, b === 0);
      }
      return new Promise((resolve) => {
        let aborted = false;
        const timers = [];
        this.countInAbort = () => {
          aborted = true;
          timers.forEach((id) => clearTimeout(id));
          this.isCountingIn = false;
          this.countInAbort = null;
          resolve({ proceeded: false, nextBeatTime: ctx.currentTime });
        };

        for (let b = 0; b < 4; b++) {
          const delayMs = Math.max(0, Math.round((t0 + b * beatSec - ctx.currentTime) * 1000));
          const tId = setTimeout(() => {
            if (aborted) return;
            this.setStatus(`Count-in: ${b + 1} / 4 (${bpm} BPM)...`, 'rec');
          }, delayMs);
          timers.push(tId);
        }

        const totalMs = Math.max(0, Math.round((t0 + 4 * beatSec - ctx.currentTime) * 1000));
        const doneId = setTimeout(() => {
          if (aborted) return;
          this.isCountingIn = false;
          this.countInAbort = null;
          resolve({ proceeded: true, nextBeatTime: t0 + 4 * beatSec });
        }, totalMs);
        timers.push(doneId);
      });
    }

    async toggleMonitor() {
      this.state.monitor = !this.state.monitor;
      this.dom.btnMonitor?.classList.toggle('active', this.state.monitor);
      this.dom.btnDirectMonitor?.classList.toggle('active', this.state.monitor);
      if (this.dom.btnDirectMonitor) {
        this.dom.btnDirectMonitor.textContent = this.state.monitor ? 'DIRECT VOCAL MONITOR: ON' : 'DIRECT VOCAL MONITOR: OFF';
      }
      if (this.isRecording) {
        // Rebuild monitor connection live
        if (this.monitorGainNode) {
          try { this.monitorGainNode.disconnect(); } catch (_) {}
          this.monitorGainNode = null;
        }
        if (this.monitorChain) {
          try { this.monitorChain.output.disconnect(); } catch (_) {}
          this.monitorChain = null;
        }
        if (this.state.monitor && this.inputGainNode && this.audioCtx) {
          this.updateReverbIR();
          this.monitorChain = buildDspChain(this.audioCtx, this.state.dsp, this.irBuffer, { offline: false });
          this.monitorGainNode = this.audioCtx.createGain();
          this.monitorGainNode.gain.setValueAtTime(this.state.monitorLevel, this.audioCtx.currentTime);
          this.inputGainNode.connect(this.monitorChain.input);
          this.monitorChain.output.connect(this.monitorGainNode);
          this.monitorGainNode.connect(this.getMasterOutputNode());
        }
        return;
      }

      if (this.state.monitor) {
        try {
          await this.openMicGraph(true);
          this.setStatus('Direct Vocal Monitor active (Vocals + Studio Reverb — use wired headphones).', 'info');
        } catch (err) {
          this.state.monitor = false;
          this.dom.btnMonitor?.classList.remove('active');
          this.dom.btnDirectMonitor?.classList.remove('active');
          if (this.dom.btnDirectMonitor) this.dom.btnDirectMonitor.textContent = 'DIRECT VOCAL MONITOR: OFF';
          this.setStatus(`Monitor failed: ${err.message}`, 'error');
        }
      } else {
        this.closeMicGraph();
        this.setStatus('Direct Vocal Monitor off.', 'info');
      }
    }

    getOboePlugin() {
      const cap = window.Capacitor;
      if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
        return cap.Plugins && cap.Plugins.OboeStudio ? cap.Plugins.OboeStudio : null;
      }
      return null;
    }

    syncOboeDspParams() {
      const oboe = this.getOboePlugin();
      if (!oboe || typeof oboe.setDspParams !== 'function') return;
      const gateThresh = this.state.noiseGateDb === 'off' ? -100 : (this.state.noiseGateDb || -46);
      oboe.setDspParams({
        gain: this.state.micSensitivity || 1.5,
        gateThreshold: gateThresh,
        rnnoiseEnabled: true
      }).catch(() => {});
    }

    async toggleRecord() {
      if (this.isCountingIn && this.countInAbort) {
        this.countInAbort();
        this.setStatus('Count-in cancelled.', 'info');
        return;
      }
      if (this.isRecording) {
        this.stopAll();
        return;
      }
      this.stopPlaybackOnly();

      // Synchronously consume user click gesture for YouTube embed before any await
      const ytUrl = (this.dom.ytUrlInput?.value || '').trim();
      const hasYtUrl = Boolean(this.parseYoutubeVideoId(ytUrl));
      const needsYtExtract = hasYtUrl && (!this.backingBuffer || this.loadedYtUrl !== ytUrl);
      const prePlayhead = this.backingBuffer
        ? clamp(this.playheadSec >= this.backingBuffer.duration - 0.05 ? 0 : this.playheadSec, 0, this.backingBuffer.duration)
        : clamp(this.playheadSec || 0, 0, 36000);
      if (hasYtUrl) {
        this.unlockYtEmbedGestureSync(prePlayhead, needsYtExtract || this.state.countInEnabled);
      }

      try {
        await this.prepareYtAutoLoadIfNeeded();
        const ctx = await this.ensureAudioContext();
        const punchInSec = this.backingBuffer
          ? clamp(this.playheadSec >= this.backingBuffer.duration - 0.05 ? 0 : this.playheadSec, 0, this.backingBuffer.duration)
          : 0;

        let metroStartTime = ctx.currentTime + 0.02;
        if (this.state.countInEnabled) {
          const countRes = await this.runCountIn(ctx, this.state.countInBpm);
          if (!countRes.proceeded) return;
          metroStartTime = countRes.nextBeatTime;
        }

        this.recChunksL = [];
        this.recChunksR = [];
        this.recSampleCount = 0;
        this.recPunchInSec = punchInSec;
        this.liveRecPeaks = [];

        await ctx.resume();
        this.usingOboeCapture = false;
        await this.openMicGraph(false);
        this.acquireWakeLock();
        if (this.backingBuffer || hasYtUrl) {
          await this.prebufferAndPlayYt(punchInSec);
        }
        this.isRecording = true;
        this.dom.btnRec?.classList.add('recording');
        if (this.dom.btnRec) this.dom.btnRec.textContent = 'REC ●';

        if (this.state.countInEnabled) {
          this.startMetronomeScheduler(ctx, metroStartTime, 0);
        }

        // Start Track 3 (Tanpura) & Track 4 (Tabla) cleanly at beat 1 (0 ms phase) with the recorder
        if (this.tanpuraTabla) {
          if (this.tanpuraTabla.state.tanpuraEnabled && !this.tanpuraTabla.tanpuraActive) {
            this.tanpuraTabla.startTanpura(ctx, this.backingSoloActive(), this.getMasterOutputNode());
          }
          if (this.tanpuraTabla.state.tablaEnabled) {
            this.tanpuraTabla.startTabla(ctx, ctx.currentTime + 0.02, this.backingSoloActive(), this.getMasterOutputNode());
          }
        }

        // Start Track 1 karaoke strictly to destination (headphones) — NEVER into mic capture
        if (this.backingBuffer) {
          const bSrc = ctx.createBufferSource();
          bSrc.buffer = this.backingBuffer;
          this.liveBackingPan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
          this.liveBackingGain = ctx.createGain();
          const gains = this.getEffectiveTrackGains();
          this.liveBackingGain.gain.setValueAtTime(gains.t1, ctx.currentTime);
          if (this.liveBackingPan) {
            this.liveBackingPan.pan.setValueAtTime(this.state.backingPan, ctx.currentTime);
            bSrc.connect(this.liveBackingPan);
            this.liveBackingPan.connect(this.liveBackingGain);
          } else {
            bSrc.connect(this.liveBackingGain);
          }
          this.liveBackingGain.connect(this.getMasterOutputNode());
          bSrc.start(ctx.currentTime, punchInSec);
          this.activeBackingSource = bSrc;
        }

        const punchMsg = punchInSec > 0.01 ? ` (punch-in @ ${punchInSec.toFixed(2)}s)` : '';
        this.setStatus(`Recording 48 kHz isolated PCM on Track 2${this.backingBuffer ? ' + Track 1 karaoke' : ''}${punchMsg}...`, 'rec');
      } catch (err) {
        this.stopMetronomeScheduler();
        this.closeMicGraph();
        this.isRecording = false;
        this.dom.btnRec?.classList.remove('recording');
        if (this.dom.btnRec) this.dom.btnRec.textContent = 'REC';
        this.setStatus(`Cannot start recording: ${err.message}`, 'error');
      }
    }

    finalizeRecording() {
      const ctx = this.audioCtx;
      const sr = ctx ? ctx.sampleRate : TARGET_SAMPLE_RATE;
      const total = this.recSampleCount;
      if (total === 0) {
        this.setStatus('Recording stopped (no audio captured).', 'warn');
        return;
      }

      // Apply hardware latency compensation when Track 1 karaoke is present
      const compSamples = this.backingBuffer
        ? Math.round((this.state.backingLatencyMs / 1000) * sr)
        : 0;

      const rawL = new Float32Array(total);
      const rawR = new Float32Array(total);
      let pos = 0;
      for (let i = 0; i < this.recChunksL.length; i++) {
        const cL = this.recChunksL[i];
        const cR = this.recChunksR[i];
        rawL.set(cL, pos);
        rawR.set(cR, pos);
        pos += cL.length;
      }
      this.recChunksL = [];
      this.recChunksR = [];

      let finalLen = total;
      let startRead = 0;
      let startWrite = 0;
      if (compSamples > 0 && compSamples < total) {
        startRead = compSamples;
        finalLen = total - compSamples;
      } else if (compSamples < 0) {
        startWrite = Math.abs(compSamples);
        finalLen = total + startWrite;
      }

      const segL = new Float32Array(Math.max(1, finalLen));
      const segR = new Float32Array(Math.max(1, finalLen));
      segL.set(rawL.subarray(startRead), startWrite);
      segR.set(rawR.subarray(startRead), startWrite);

      let buf;
      const punchSample = this.backingBuffer ? Math.max(0, Math.round(this.recPunchInSec * sr)) : 0;

      if (this.backingBuffer && punchSample > 0) {
        // Punch-in / overdub into Track 2 timeline at punchSample
        const prevLen = this.takeBuffer ? this.takeBuffer.length : 0;
        const outLen = Math.max(prevLen, punchSample + segL.length);
        buf = ctx.createBuffer(2, outLen, sr);
        const outL = buf.getChannelData(0);
        const outR = buf.getChannelData(1);

        if (this.takeBuffer) {
          const oldL = this.takeBuffer.getChannelData(0);
          const oldR = this.takeBuffer.numberOfChannels > 1 ? this.takeBuffer.getChannelData(1) : oldL;
          outL.set(oldL, 0);
          outR.set(oldR, 0);
        }

        // Smooth 5ms crossfade at punch-in boundary
        const xfade = Math.min(Math.floor(0.005 * sr), segL.length, punchSample);
        for (let k = 0; k < xfade; k++) {
          const t = k / Math.max(1, xfade);
          const idx = punchSample + k;
          outL[idx] = outL[idx] * (1 - t) + segL[k] * t;
          outR[idx] = outR[idx] * (1 - t) + segR[k] * t;
        }
        outL.set(segL.subarray(xfade), punchSample + xfade);
        outR.set(segR.subarray(xfade), punchSample + xfade);
      } else {
        buf = ctx.createBuffer(2, Math.max(1, finalLen), sr);
        buf.getChannelData(0).set(segL);
        buf.getChannelData(1).set(segR);
      }

      this.pushUndoState();
      buf.bakedPreset = Boolean(this.recordDspChain);
      this.state.forceLiveFxOnBaked = false;
      this.setTakeBuffer(buf, { bakedPreset: buf.bakedPreset });
      this.playheadSec = punchSample > 0 ? this.recPunchInSec : 0;
      this.selStartSec = null;
      this.selEndSec = null;
      this.updateSelectionUI();

      const compMsg = compSamples !== 0 ? ` · Latency aligned (${this.state.backingLatencyMs} ms)` : '';
      const punchMsg = punchSample > 0 ? ` · Punched in @ ${this.recPunchInSec.toFixed(2)}s` : '';
      this.setStatus(`Captured ${buf.duration.toFixed(2)}s @ ${(sr / 1000).toFixed(1)} kHz PCM${compMsg}${punchMsg}`, 'ok');
    }

    setTakeBuffer(buffer, opts) {
      this.takeBuffer = buffer;
      this.takeHasBakedPreset = Boolean((opts && opts.bakedPreset) || (buffer && buffer.bakedPreset));
      this.takePeaks = buffer ? this.computeWaveformPeaks(buffer, 1600) : null;
      if (this.dom.durationDisplay) {
        this.dom.durationDisplay.textContent = formatTime(buffer ? buffer.duration : 0);
      }
      this.drawWaveform();
    }

    shouldBypassLiveChain() {
      return Boolean(this.state.abDry || (this.takeHasBakedPreset && !this.state.forceLiveFxOnBaked));
    }

    computeWaveformPeaks(buffer, buckets) {
      const len = buffer.length;
      const ch0 = buffer.getChannelData(0);
      const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
      const count = Math.min(buckets, Math.max(64, len));
      const minArr = new Float32Array(count);
      const maxArr = new Float32Array(count);
      const step = len / count;

      for (let i = 0; i < count; i++) {
        const s = Math.floor(i * step);
        const e = Math.min(len, Math.max(s + 1, Math.floor((i + 1) * step)));
        let mn = 1.0;
        let mx = -1.0;
        for (let j = s; j < e; j++) {
          const v = 0.5 * (ch0[j] + ch1[j]);
          if (v < mn) mn = v;
          if (v > mx) mx = v;
        }
        minArr[i] = mn;
        maxArr[i] = mx;
      }
      return { minArr, maxArr, count };
    }

    async pickAudioFile(target) {
      const filePicker = window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()
        ? window.Capacitor.Plugins && window.Capacitor.Plugins.FilePicker
        : null;

      if (filePicker && typeof filePicker.pickFiles === 'function') {
        try {
          const result = await filePicker.pickFiles({ types: ['audio/*'], readData: true });
          const picked = result && result.files && result.files[0];
          if (!picked) return;

          let arrBuf = null;
          if (picked.blob && typeof picked.blob.arrayBuffer === 'function') {
            arrBuf = await picked.blob.arrayBuffer();
          } else if (typeof picked.data === 'string' && picked.data.length > 0) {
            const b64 = picked.data.includes(',') ? picked.data.split(',')[1] : picked.data;
            const bin = atob(b64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            arrBuf = bytes.buffer;
          } else if (picked.path) {
            const resp = await fetch(window.Capacitor.convertFileSrc ? window.Capacitor.convertFileSrc(picked.path) : picked.path);
            arrBuf = await resp.arrayBuffer();
          }

          if (!arrBuf) {
            throw new Error('Selected audio file returned empty data.');
          }
          await this.loadAudioArrayBuffer(arrBuf, picked.name || 'Android Audio', target);
          return;
        } catch (err) {
          const msg = String(err && err.message ? err.message : err).toLowerCase();
          if (msg.includes('cancel') || msg.includes('dismiss')) return;
          // Fall back to standard <input type="file"> if native picker fails unexpectedly
        }
      }

      const input = target === 'backing' ? this.dom.backingInput : this.dom.takeImportInput;
      input?.click();
    }

    async loadAudioArrayBuffer(arrBuf, fileName, target) {
      try {
        const ctx = await this.ensureAudioContext();
        const decoded = await ctx.decodeAudioData(arrBuf);
        if (target === 'backing') {
          this.backingBuffer = decoded;
          this.backingPeaks = this.computeWaveformPeaks(decoded, 1200);
          this.backingFileName = fileName;
          this.loadedYtUrl = '';
          if (this.dom.backingName) {
            this.dom.backingName.textContent = `${fileName} (${decoded.duration.toFixed(1)}s)`;
          }
          this.updateExportModeUI();
          this.syncYtEmbedState();
          this.drawWaveform();
          this.setStatus(`Loaded Track 1 karaoke: ${fileName}`, 'ok');
        } else {
          this.pushUndoState();
          this.setTakeBuffer(decoded);
          this.playheadSec = 0;
          this.selStartSec = null;
          this.selEndSec = null;
          this.updateSelectionUI();
          this.setStatus(`Loaded audio into editor: ${fileName}`, 'ok');
        }
      } catch (err) {
        this.setStatus(`Failed to decode ${fileName}: ${err.message}`, 'error');
      }
    }

    async loadAudioFile(file, target) {
      try {
        const arrBuf = await file.arrayBuffer();
        await this.loadAudioArrayBuffer(arrBuf, file.name, target);
      } catch (err) {
        this.setStatus(`Failed to decode ${file.name}: ${err.message}`, 'error');
      }
    }

    async togglePlay() {
      if (this.isRecording) return;
      if (this.isPlaying) {
        this.pausePlayback();
        return;
      }
      await this.startPlayback();
    }

    async startPlayback() {
      const ytUrl = (this.dom.ytUrlInput?.value || '').trim();
      const hasYtUrl = Boolean(this.parseYoutubeVideoId(ytUrl));
      const needsYtExtract = hasYtUrl && (!this.backingBuffer || this.loadedYtUrl !== ytUrl);
      const prePlayhead = clamp(this.playheadSec || 0, 0, 36000);
      if (hasYtUrl) {
        this.unlockYtEmbedGestureSync(prePlayhead, needsYtExtract);
      }

      await this.prepareYtAutoLoadIfNeeded();
      if (!this.takeBuffer && !this.backingBuffer) {
        if (hasYtUrl) {
          await this.prebufferAndPlayYt(prePlayhead);
          this.setStatus('Playing YouTube Karaoke Stage (Live Monitor Mode).', 'info');
          return;
        }
        this.setStatus('Record a take or import an audio file first.', 'warn');
        return;
      }
      const ctx = await this.ensureAudioContext();
      this.stopPlaybackOnly();
      this.updateReverbIR();

      const totalDur = Math.max(
        this.takeBuffer ? this.takeBuffer.duration : 0,
        this.backingBuffer ? this.backingBuffer.duration : 0
      );

      const hasSel = this.selStartSec !== null && this.selEndSec !== null && (this.selEndSec - this.selStartSec > 0.03);
      let startSec = this.playheadSec;
      if (hasSel && (startSec < this.selStartSec || startSec >= this.selEndSec - 0.01)) {
        startSec = this.selStartSec;
      } else if (startSec >= totalDur - 0.01) {
        startSec = 0;
      }

      if (this.backingBuffer && startSec < this.backingBuffer.duration) {
        await this.prebufferAndPlayYt(startSec);
      }

      this.playOffsetSec = startSec;
      this.playStartCtxTime = ctx.currentTime;
      this.isPlaying = true;
      this.acquireWakeLock();
      this.dom.btnPlay?.classList.add('active');
      if (this.dom.btnPlay) this.dom.btnPlay.textContent = 'PAUSE';

      if (this.tanpuraTabla) {
        if (this.tanpuraTabla.state.tanpuraEnabled && !this.tanpuraTabla.tanpuraActive) {
          this.tanpuraTabla.startTanpura(ctx, this.backingSoloActive(), this.getMasterOutputNode());
        }
        if (this.tanpuraTabla.state.tablaEnabled) {
          this.tanpuraTabla.startTabla(ctx, ctx.currentTime + 0.02, this.backingSoloActive(), this.getMasterOutputNode());
        }
      }

      // Build live DSP chain exclusively for Track 2 + stereo meter
      const effDsp = this.shouldBypassLiveChain()
        ? {
            eq: { ...this.state.dsp.eq, bypass: true },
            comp: { ...this.state.dsp.comp, bypass: true },
            delay: { ...this.state.dsp.delay, bypass: true },
            reverb: { ...this.state.dsp.reverb, bypass: true }
          }
        : this.state.dsp;

      this.liveChain = buildDspChain(ctx, effDsp, this.irBuffer, { offline: false });
      this.liveTakePan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      this.liveTakeGain = ctx.createGain();
      const gains = this.getEffectiveTrackGains();
      this.liveTakeGain.gain.setValueAtTime(gains.t2, ctx.currentTime);
      if (this.liveTakePan) {
        this.liveTakePan.pan.setValueAtTime(this.state.takePan, ctx.currentTime);
        this.liveChain.output.connect(this.liveTakePan);
        this.liveTakePan.connect(this.liveTakeGain);
      } else {
        this.liveChain.output.connect(this.liveTakeGain);
      }

      const splitter = ctx.createChannelSplitter(2);
      this.playAnalyserL = ctx.createAnalyser();
      this.playAnalyserR = ctx.createAnalyser();
      this.playAnalyserL.fftSize = 1024;
      this.playAnalyserR.fftSize = 1024;
      this.liveTakeGain.connect(splitter);
      splitter.connect(this.playAnalyserL, 0);
      splitter.connect(this.playAnalyserR, 1);
      this.liveTakeGain.connect(this.getMasterOutputNode());

      const syncSec = this.backingBuffer ? ((this.state.vocalSyncOffsetMs || 0) / 1000) : 0;
      const t2Pos = startSec - syncSec;

      if (this.takeBuffer && t2Pos < this.takeBuffer.duration) {
        const src = ctx.createBufferSource();
        src.buffer = this.takeBuffer;

        // Apply non-destructive fade envelope across the whole buffer timeline
        const fadeGain = ctx.createGain();
        const fiSec = this.state.fadeInMs / 1000;
        const foSec = this.state.fadeOutMs / 1000;
        if (global.StudioWavExporter) {
          global.StudioWavExporter.scheduleFades(
            fadeGain.gain,
            ctx.currentTime - t2Pos,
            this.takeBuffer.duration,
            fiSec,
            foSec,
            this.state.fadeCurve
          );
        }

        src.connect(fadeGain);
        fadeGain.connect(this.liveChain.input);

        if (this.state.loop) {
          src.loop = true;
          src.loopStart = hasSel ? this.selStartSec : 0;
          src.loopEnd = hasSel ? this.selEndSec : this.takeBuffer.duration;
          if (t2Pos >= 0) src.start(ctx.currentTime, t2Pos);
          else src.start(ctx.currentTime + Math.abs(t2Pos), 0);
        } else {
          const playDur = hasSel ? Math.max(0.01, this.selEndSec - Math.max(0, t2Pos)) : undefined;
          if (t2Pos >= 0) {
            if (playDur !== undefined) src.start(ctx.currentTime, t2Pos, playDur);
            else src.start(ctx.currentTime, t2Pos);
          } else {
            if (playDur !== undefined) src.start(ctx.currentTime + Math.abs(t2Pos), 0, playDur);
            else src.start(ctx.currentTime + Math.abs(t2Pos), 0);
          }
        }

        src.onended = () => {
          if (this.isPlaying && this.activeTakeSource === src && !this.state.loop && (!this.backingBuffer || startSec >= this.backingBuffer.duration)) {
            this.isPlaying = false;
            this.playheadSec = hasSel ? this.selStartSec : 0;
            this.dom.btnPlay?.classList.remove('active');
            if (this.dom.btnPlay) this.dom.btnPlay.textContent = 'PLAY';
            this.stopPlaybackOnly();
          }
        };
        this.activeTakeSource = src;
      }

      if (this.backingBuffer && startSec < this.backingBuffer.duration) {
        const bSrc = ctx.createBufferSource();
        bSrc.buffer = this.backingBuffer;
        this.liveBackingPan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
        this.liveBackingGain = ctx.createGain();
        this.liveBackingGain.gain.setValueAtTime(gains.t1, ctx.currentTime);
        if (this.liveBackingPan) {
          this.liveBackingPan.pan.setValueAtTime(this.state.backingPan, ctx.currentTime);
          bSrc.connect(this.liveBackingPan);
          this.liveBackingPan.connect(this.liveBackingGain);
        } else {
          bSrc.connect(this.liveBackingGain);
        }
        this.liveBackingGain.connect(ctx.destination);
        if (this.state.loop) {
          bSrc.loop = true;
          bSrc.loopStart = hasSel ? this.selStartSec : 0;
          bSrc.loopEnd = hasSel ? this.selEndSec : this.backingBuffer.duration;
          bSrc.start(ctx.currentTime, startSec);
        } else {
          bSrc.start(ctx.currentTime, startSec);
          bSrc.onended = () => {
            if (this.isPlaying && this.activeBackingSource === bSrc && !this.state.loop) {
              this.isPlaying = false;
              this.playheadSec = 0;
              this.dom.btnPlay?.classList.remove('active');
              if (this.dom.btnPlay) this.dom.btnPlay.textContent = 'PLAY';
              this.stopPlaybackOnly();
            }
          };
        }
        this.activeBackingSource = bSrc;
      }
    }

    pausePlayback() {
      if (!this.isPlaying) return;
      if (this.audioCtx) {
        this.playheadSec = this.getCurrentPlayhead();
      }
      this.stopPlaybackOnly();
      this.releaseWakeLock();
      this.isPlaying = false;
      this.dom.btnPlay?.classList.remove('active');
      if (this.dom.btnPlay) this.dom.btnPlay.textContent = 'PLAY';
      this.syncYtEmbedTransport('pause');
    }

    stopPlaybackOnly() {
      if (this.activeTakeSource) {
        try { this.activeTakeSource.onended = null; this.activeTakeSource.stop(); this.activeTakeSource.disconnect(); } catch (_) {}
        this.activeTakeSource = null;
      }
      if (this.activeBackingSource) {
        try { this.activeBackingSource.onended = null; this.activeBackingSource.stop(); this.activeBackingSource.disconnect(); } catch (_) {}
        this.activeBackingSource = null;
      }
      if (this.liveBackingPan) {
        try { this.liveBackingPan.disconnect(); } catch (_) {}
        this.liveBackingPan = null;
      }
      if (this.liveBackingGain) {
        try { this.liveBackingGain.disconnect(); } catch (_) {}
        this.liveBackingGain = null;
      }
      if (this.liveTakePan) {
        try { this.liveTakePan.disconnect(); } catch (_) {}
        this.liveTakePan = null;
      }
      if (this.liveTakeGain) {
        try { this.liveTakeGain.disconnect(); } catch (_) {}
        this.liveTakeGain = null;
      }
      if (this.liveChain) {
        try { this.liveChain.output.disconnect(); } catch (_) {}
        this.liveChain = null;
      }
      this.playAnalyserL = null;
      this.playAnalyserR = null;
    }

    stopAll() {
      this._holdYtAtSec = null;
      this._pendingYtPlaySec = null;
      this.stopMetronomeScheduler();
      this.releaseWakeLock();
      if (this.tanpuraTabla) {
        this.tanpuraTabla.stopAll();
        this.updateTablaMatraUI('--', '--', '', '--');
      }
      if (this.isCountingIn && this.countInAbort) {
        this.countInAbort();
        this.syncYtEmbedTransport('stop', 0);
        this.setStatus('Count-in cancelled.', 'info');
        return;
      }
      if (this.isRecording) {
        this.isRecording = false;
        this.dom.btnRec?.classList.remove('recording');
        if (this.dom.btnRec) this.dom.btnRec.textContent = 'REC';
        if (this.activeBackingSource) {
          try { this.activeBackingSource.stop(); this.activeBackingSource.disconnect(); } catch (_) {}
          this.activeBackingSource = null;
        }
        if (this.usingOboeCapture) {
          this.usingOboeCapture = false;
          if (this.oboeMeterTimerId) {
            clearInterval(this.oboeMeterTimerId);
            this.oboeMeterTimerId = null;
          }
          const oboe = this.getOboePlugin();
          if (oboe) {
            oboe.stopCapture().then(async (res) => {
              if (res && res.ok && res.base64) {
                const bin = atob(res.base64);
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                const ctx = await this.ensureAudioContext();
                const decoded = await ctx.decodeAudioData(bytes.buffer);
                this.pushUndoState();
                this.setTakeBuffer(decoded);
                this.playheadSec = 0;
                this.setStatus(`Captured ${decoded.duration.toFixed(2)}s @ 48.0 kHz (Oboe + RNNoise)`, 'ok');
              } else {
                this.setStatus('Oboe capture stopped (no audio captured).', 'warn');
              }
              if (this.audioCtx) this.audioCtx.resume().catch(() => {});
            }).catch((err) => {
              this.setStatus(`Oboe stop error: ${err.message}`, 'error');
            });
          }
          this.syncYtEmbedTransport('stop', 0);
          return;
        }
        this.closeMicGraph();
        if (this.audioCtx) {
          this.audioCtx.resume().catch(() => {});
        }
        this.finalizeRecording();
        this.syncYtEmbedTransport('stop', 0);
        if (this.state.monitor) {
          this.openMicGraph(true).catch(() => {});
        }
        return;
      }

      this.stopPlaybackOnly();
      this.isPlaying = false;
      this.playheadSec = (this.selStartSec !== null) ? this.selStartSec : 0;
      this.dom.btnPlay?.classList.remove('active');
      if (this.dom.btnPlay) this.dom.btnPlay.textContent = 'PLAY';
      this.syncYtEmbedTransport('stop', 0);
      this.drawWaveform();
    }

    getCurrentPlayhead() {
      if (!this.isPlaying || !this.audioCtx) return this.playheadSec;
      const elapsed = this.audioCtx.currentTime - this.playStartCtxTime;
      const hasSel = this.selStartSec !== null && this.selEndSec !== null && (this.selEndSec - this.selStartSec > 0.03);
      if (this.state.loop) {
        const loopStart = hasSel ? this.selStartSec : 0;
        const loopEnd = hasSel ? this.selEndSec : (this.takeBuffer ? this.takeBuffer.duration : (this.backingBuffer ? this.backingBuffer.duration : 1));
        const loopSpan = Math.max(0.05, loopEnd - loopStart);
        return loopStart + ((this.playOffsetSec - loopStart + elapsed) % loopSpan);
      }
      return this.playOffsetSec + elapsed;
    }

    syncLiveDsp() {
      const ctx = this.audioCtx;
      if (!ctx) return;
      const now = ctx.currentTime;
      const d = this.state.dsp;
      const chains = [this.liveChain, this.monitorChain, this.recordDspChain].filter(Boolean);

      for (const ch of chains) {
        const n = ch.nodes;
        const ab = ch === this.liveChain ? this.shouldBypassLiveChain() : this.state.abDry;
        n.eqDry.gain.setTargetAtTime((ab || d.eq.bypass) ? 1 : 0, now, 0.015);
        n.eqWet.gain.setTargetAtTime((ab || d.eq.bypass) ? 0 : 1, now, 0.015);
        d.eq.bands.forEach((b, i) => {
          n.eqFilters[i].type = b.type;
          n.eqFilters[i].frequency.setTargetAtTime(b.freq, now, 0.015);
          n.eqFilters[i].gain.setTargetAtTime(b.gain, now, 0.015);
          n.eqFilters[i].Q.setTargetAtTime(b.q, now, 0.015);
        });

        n.compDry.gain.setTargetAtTime((ab || d.comp.bypass) ? 1 : 0, now, 0.015);
        n.compWet.gain.setTargetAtTime((ab || d.comp.bypass) ? 0 : 1, now, 0.015);
        n.compressor.threshold.setTargetAtTime(d.comp.threshold, now, 0.015);
        n.compressor.ratio.setTargetAtTime(d.comp.ratio, now, 0.015);
        n.compressor.attack.setTargetAtTime(d.comp.attackMs / 1000, now, 0.015);
        n.compressor.release.setTargetAtTime(d.comp.releaseMs / 1000, now, 0.015);
        n.compressor.knee.setTargetAtTime(d.comp.knee, now, 0.015);
        n.compMakeup.gain.setTargetAtTime(dbToGain(d.comp.makeupDb), now, 0.015);

        const baseT = clamp(d.delay.timeMs, 10, 1500) / 1000;
        const spreadR = 1 + clamp(d.delay.spread, 0, 1) * 0.35;
        n.delayL.delayTime.setTargetAtTime(baseT, now, 0.02);
        n.delayR.delayTime.setTargetAtTime(Math.min(1.95, baseT * spreadR), now, 0.02);
        n.lpfL.frequency.setTargetAtTime(d.delay.toneHz, now, 0.02);
        n.lpfR.frequency.setTargetAtTime(d.delay.toneHz, now, 0.02);

        const totalFb = clamp(d.delay.feedback, 0, 0.85);
        const cross = d.delay.pingPong ? 0.72 : 0.15;
        n.fbSelfL.gain.setTargetAtTime(totalFb * (1 - cross), now, 0.015);
        n.fbSelfR.gain.setTargetAtTime(totalFb * (1 - cross), now, 0.015);
        n.fbCrossLR.gain.setTargetAtTime(totalFb * cross, now, 0.015);
        n.fbCrossRL.gain.setTargetAtTime(totalFb * cross, now, 0.015);
        n.delaySend.gain.setTargetAtTime((ab || d.delay.bypass) ? 0 : d.delay.mix, now, 0.015);

        const revMix = (ab || d.reverb.bypass) ? 0 : d.reverb.mix;
        n.revDry.gain.setTargetAtTime(1 - revMix * 0.45, now, 0.02);
        n.revWet.gain.setTargetAtTime(revMix, now, 0.02);
        n.revPreDelay.delayTime.setTargetAtTime(d.reverb.preDelayMs / 1000, now, 0.015);
        n.revDamp.frequency.setTargetAtTime(d.reverb.dampingHz, now, 0.02);
      }
    }

    updateReverbIR() {
      if (!global.StudioReverbIR) return;
      const rev = this.state.dsp.reverb;
      if (this.audioCtx) {
        this.irBuffer = global.StudioReverbIR.createImpulseResponse(this.audioCtx, rev.model, {
          decayScale: rev.decayScale,
          stereoWidth: rev.width,
          dampingHz: rev.dampingHz
        });
        [this.liveChain, this.monitorChain, this.recordDspChain].filter(Boolean).forEach((ch) => {
          ch.nodes.convolver.buffer = this.irBuffer;
        });
      }
      this.drawReverbIR();
    }

    drawReverbIR() {
      const canvas = this.dom.reverbIrCanvas;
      if (!canvas || !global.StudioReverbIR) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0) return;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);

      const w = rect.width;
      const h = rect.height;
      ctx.fillStyle = '#07090c';
      ctx.fillRect(0, 0, w, h);

      const rev = this.state.dsp.reverb;
      const ir = global.StudioReverbIR.generateIRChannels(TARGET_SAMPLE_RATE, rev.model, {
        decayScale: rev.decayScale,
        stereoWidth: rev.width,
        dampingHz: rev.dampingHz
      });

      if (this.dom.reverbRt60Readout) {
        this.dom.reverbRt60Readout.textContent = `RT60: ${ir.rt60.toFixed(2)}s`;
      }

      const bins = Math.max(48, Math.floor(w / 2));
      const step = Math.floor(ir.length / bins);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      let maxVal = 1e-6;
      const env = new Float32Array(bins);
      for (let i = 0; i < bins; i++) {
        let p = 0;
        const start = i * step;
        const end = Math.min(ir.length, start + step);
        for (let j = start; j < end; j++) {
          const v = Math.max(Math.abs(ir.left[j]), Math.abs(ir.right[j]));
          if (v > p) p = v;
        }
        env[i] = p;
        if (p > maxVal) maxVal = p;
      }

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(0.5, '#22d3ee');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0.15)');
      ctx.fillStyle = grad;

      for (let i = 0; i < bins; i++) {
        const amp = (env[i] / maxVal) * (h * 0.44);
        const x = (i / bins) * w;
        ctx.fillRect(x, h / 2 - amp, Math.max(1.5, w / bins - 0.5), amp * 2);
      }
    }

    drawEqCurve() {
      const canvas = this.dom.eqCanvas;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0) return;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);

      const w = rect.width;
      const h = rect.height;
      ctx.fillStyle = '#07090c';
      ctx.fillRect(0, 0, w, h);

      const freqToX = (f) => {
        const minL = Math.log10(20);
        const maxL = Math.log10(20000);
        return ((Math.log10(clamp(f, 20, 20000)) - minL) / (maxL - minL)) * w;
      };
      const dbToY = (db) => h / 2 - (clamp(db, -18, 18) / 18) * (h * 0.44);

      // Grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach((f) => {
        const x = freqToX(f);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      });
      [-12, -6, 0, 6, 12].forEach((db) => {
        const y = dbToY(db);
        ctx.strokeStyle = db === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.05)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      });

      const bypassed = this.state.dsp.eq.bypass;
      const bands = this.state.dsp.eq.bands;
      const sr = this.audioCtx ? this.audioCtx.sampleRate : TARGET_SAMPLE_RATE;

      // Composite frequency curve
      ctx.beginPath();
      const samples = Math.max(80, Math.floor(w / 2));
      for (let i = 0; i <= samples; i++) {
        const frac = i / samples;
        const f = Math.pow(10, Math.log10(20) + frac * (Math.log10(20000) - Math.log10(20)));
        let totalDb = 0;
        if (!bypassed) {
          for (let b = 0; b < bands.length; b++) {
            totalDb += evalBiquadDb(bands[b], f, sr);
          }
        }
        const x = frac * w;
        const y = dbToY(totalDb);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = bypassed ? '#4b5563' : '#f5a623';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Fill under curve
      ctx.lineTo(w, dbToY(0));
      ctx.lineTo(0, dbToY(0));
      ctx.closePath();
      ctx.fillStyle = bypassed ? 'rgba(75,85,99,0.08)' : 'rgba(245,166,35,0.14)';
      ctx.fill();

      // Band handle nodes
      const colors = ['#38bdf8', '#22c55e', '#f5a623', '#e879f9'];
      bands.forEach((b, i) => {
        const x = freqToX(b.freq);
        const y = dbToY(bypassed ? 0 : b.gain);
        ctx.beginPath();
        ctx.arc(x, y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = bypassed ? '#374151' : colors[i];
        ctx.fill();
        ctx.strokeStyle = '#0c0e12';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    }

    bindEqCanvasEvents() {
      const canvas = this.dom.eqCanvas;
      if (!canvas) return;
      let activeBand = -1;

      const xToFreq = (x, w) => {
        const minL = Math.log10(20);
        const maxL = Math.log10(20000);
        return Math.pow(10, minL + clamp(x / w, 0, 1) * (maxL - minL));
      };
      const yToDb = (y, h) => clamp(((h / 2 - y) / (h * 0.44)) * 18, -15, 15);
      const freqToX = (f, w) => ((Math.log10(clamp(f, 20, 20000)) - Math.log10(20)) / (Math.log10(20000) - Math.log10(20))) * w;
      const dbToY = (db, h) => h / 2 - (clamp(db, -18, 18) / 18) * (h * 0.44);

      canvas.addEventListener('pointerdown', (e) => {
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        let best = -1;
        let bestDist = 26;
        this.state.dsp.eq.bands.forEach((b, i) => {
          const bx = freqToX(b.freq, rect.width);
          const by = dbToY(b.gain, rect.height);
          const dist = Math.hypot(x - bx, y - by);
          if (dist < bestDist) {
            bestDist = dist;
            best = i;
          }
        });
        if (best >= 0) {
          activeBand = best;
          canvas.setPointerCapture(e.pointerId);
        }
      });

      canvas.addEventListener('pointermove', (e) => {
        if (activeBand < 0) return;
        const rect = canvas.getBoundingClientRect();
        const fMin = activeBand === 0 ? 30 : activeBand === 1 ? 150 : activeBand === 2 ? 800 : 3000;
        const fMax = activeBand === 0 ? 400 : activeBand === 1 ? 2200 : activeBand === 2 ? 8500 : 18000;
        const f = clamp(xToFreq(e.clientX - rect.left, rect.width), fMin, fMax);
        const g = Math.round(yToDb(e.clientY - rect.top, rect.height) * 5) / 5;
        this.state.dsp.eq.bands[activeBand].freq = f;
        this.state.dsp.eq.bands[activeBand].gain = g;
        this.knobs[`knob-eq-${activeBand}-freq`]?.setValue(f);
        this.knobs[`knob-eq-${activeBand}-gain`]?.setValue(g);
        this.syncLiveDsp();
        this.drawEqCurve();
      });

      canvas.addEventListener('pointerup', (e) => {
        if (activeBand >= 0) {
          activeBand = -1;
          try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
        }
      });
    }

    // --- Undo / Redo & Waveform Editing ---
    pushUndoState() {
      if (!this.takeBuffer) return;
      const ch = [];
      for (let c = 0; c < this.takeBuffer.numberOfChannels; c++) {
        ch.push(new Float32Array(this.takeBuffer.getChannelData(c)));
      }
      this.undoStack.push({
        sampleRate: this.takeBuffer.sampleRate,
        channels: ch,
        fadeInMs: this.state.fadeInMs,
        fadeOutMs: this.state.fadeOutMs
      });
      if (this.undoStack.length > MAX_UNDO_STEPS) {
        this.undoStack.shift();
      }
      this.redoStack = [];
    }

    restoreSnapshot(snap) {
      if (!snap || !this.audioCtx) return;
      const buf = this.audioCtx.createBuffer(snap.channels.length, snap.channels[0].length, snap.sampleRate);
      for (let c = 0; c < snap.channels.length; c++) {
        buf.copyToChannel(snap.channels[c], c);
      }
      this.state.fadeInMs = snap.fadeInMs;
      this.state.fadeOutMs = snap.fadeOutMs;
      if (this.dom.fadeInInput) this.dom.fadeInInput.value = String(snap.fadeInMs);
      if (this.dom.fadeOutInput) this.dom.fadeOutInput.value = String(snap.fadeOutMs);
      buf.bakedPreset = Boolean(this.recordDspChain);
      this.state.forceLiveFxOnBaked = false;
      this.setTakeBuffer(buf, { bakedPreset: buf.bakedPreset });
    }

    async undo() {
      if (this.undoStack.length === 0) return;
      await this.ensureAudioContext();
      if (this.takeBuffer) {
        const ch = [];
        for (let c = 0; c < this.takeBuffer.numberOfChannels; c++) {
          ch.push(new Float32Array(this.takeBuffer.getChannelData(c)));
        }
        this.redoStack.push({
          sampleRate: this.takeBuffer.sampleRate,
          channels: ch,
          fadeInMs: this.state.fadeInMs,
          fadeOutMs: this.state.fadeOutMs
        });
      }
      this.restoreSnapshot(this.undoStack.pop());
      this.setStatus('Undo applied.', 'info');
    }

    async redo() {
      if (this.redoStack.length === 0) return;
      await this.ensureAudioContext();
      if (this.takeBuffer) {
        const ch = [];
        for (let c = 0; c < this.takeBuffer.numberOfChannels; c++) {
          ch.push(new Float32Array(this.takeBuffer.getChannelData(c)));
        }
        this.undoStack.push({
          sampleRate: this.takeBuffer.sampleRate,
          channels: ch,
          fadeInMs: this.state.fadeInMs,
          fadeOutMs: this.state.fadeOutMs
        });
      }
      this.restoreSnapshot(this.redoStack.pop());
      this.setStatus('Redo applied.', 'info');
    }

    clearTake() {
      this.stopAll();
      if (this.takeBuffer) this.pushUndoState();
      this.setTakeBuffer(null);
      this.playheadSec = 0;
      this.selStartSec = null;
      this.selEndSec = null;
      this.updateSelectionUI();
      this.setStatus('Cleared editor take.', 'info');
    }

    trimToSelection() {
      if (!this.takeBuffer || this.selStartSec === null || this.selEndSec === null) {
        this.setStatus('Drag on the waveform to select a region first.', 'warn');
        return;
      }
      const sr = this.takeBuffer.sampleRate;
      const s0 = clamp(Math.floor(this.selStartSec * sr), 0, this.takeBuffer.length);
      const s1 = clamp(Math.floor(this.selEndSec * sr), 0, this.takeBuffer.length);
      if (s1 - s0 < 64) {
        this.setStatus('Selection too short to trim.', 'warn');
        return;
      }
      this.stopPlaybackOnly();
      this.isPlaying = false;
      this.pushUndoState();

      const newLen = s1 - s0;
      const newBuf = this.audioCtx.createBuffer(this.takeBuffer.numberOfChannels, newLen, sr);
      for (let c = 0; c < this.takeBuffer.numberOfChannels; c++) {
        newBuf.copyToChannel(this.takeBuffer.getChannelData(c).subarray(s0, s1), c);
      }
      this.setTakeBuffer(newBuf);
      this.playheadSec = 0;
      this.selStartSec = null;
      this.selEndSec = null;
      this.updateSelectionUI();
      this.setStatus(`Trimmed take to ${newBuf.duration.toFixed(2)}s.`, 'ok');
    }

    cutSelection() {
      if (!this.takeBuffer || this.selStartSec === null || this.selEndSec === null) {
        this.setStatus('Drag on the waveform to select a region to cut.', 'warn');
        return;
      }
      const sr = this.takeBuffer.sampleRate;
      const s0 = clamp(Math.floor(this.selStartSec * sr), 0, this.takeBuffer.length);
      const s1 = clamp(Math.floor(this.selEndSec * sr), 0, this.takeBuffer.length);
      const cutLen = s1 - s0;
      const remain = this.takeBuffer.length - cutLen;
      if (cutLen < 64 || remain < 64) {
        this.setStatus('Cannot cut entire buffer.', 'warn');
        return;
      }
      this.stopPlaybackOnly();
      this.isPlaying = false;
      this.pushUndoState();

      const newBuf = this.audioCtx.createBuffer(this.takeBuffer.numberOfChannels, remain, sr);
      const xfade = Math.min(Math.floor(0.004 * sr), s0, this.takeBuffer.length - s1);

      for (let c = 0; c < this.takeBuffer.numberOfChannels; c++) {
        const src = this.takeBuffer.getChannelData(c);
        const dst = newBuf.getChannelData(c);
        dst.set(src.subarray(0, s0), 0);
        dst.set(src.subarray(s1), s0);
        // Micro-crossfade at splice boundary to prevent audible clicks
        for (let k = 0; k < xfade; k++) {
          const t = k / Math.max(1, xfade);
          const idx = s0 - xfade + k;
          if (idx >= 0 && idx < remain) {
            dst[idx] = src[s0 - xfade + k] * (1 - t) + src[s1 + k] * t;
          }
        }
      }
      this.setTakeBuffer(newBuf);
      this.playheadSec = Math.min(this.selStartSec, newBuf.duration);
      this.selStartSec = null;
      this.selEndSec = null;
      this.updateSelectionUI();
      this.setStatus(`Cut ${(cutLen / sr).toFixed(2)}s region cleanly.`, 'ok');
    }

    async normalizeTake() {
      if (!this.takeBuffer) return;
      await this.ensureAudioContext();
      this.pushUndoState();
      let peak = 0;
      for (let c = 0; c < this.takeBuffer.numberOfChannels; c++) {
        const ch = this.takeBuffer.getChannelData(c);
        for (let i = 0; i < ch.length; i++) {
          const a = Math.abs(ch[i]);
          if (a > peak) peak = a;
        }
      }
      if (peak < 1e-6) return;
      const gain = dbToGain(-1.0) / peak;
      const newBuf = this.audioCtx.createBuffer(this.takeBuffer.numberOfChannels, this.takeBuffer.length, this.takeBuffer.sampleRate);
      for (let c = 0; c < this.takeBuffer.numberOfChannels; c++) {
        const src = this.takeBuffer.getChannelData(c);
        const dst = newBuf.getChannelData(c);
        for (let i = 0; i < src.length; i++) dst[i] = src[i] * gain;
      }
      this.setTakeBuffer(newBuf);
      this.setStatus(`Normalized take to -1.0 dBFS (${gainToDb(gain).toFixed(1)} dB gain).`, 'ok');
    }

    updateSelectionUI() {
      if (!this.dom.selReadout) return;
      if (this.selStartSec !== null && this.selEndSec !== null) {
        this.dom.selReadout.textContent = `SEL: ${formatTime(this.selStartSec)} → ${formatTime(this.selEndSec)} (${(this.selEndSec - this.selStartSec).toFixed(2)}s)`;
      } else {
        this.dom.selReadout.textContent = 'SEL: NONE';
      }
    }

    bindWaveformEvents() {
      const canvas = this.dom.waveformCanvas;
      if (!canvas) return;
      let dragMode = null; // 'scrub' | 'select' | 'sel-start' | 'sel-end' | 'fade-in' | 'fade-out'
      let anchorSec = 0;

      const getTimeFromX = (clientX) => {
        const rect = canvas.getBoundingClientRect();
        const dur = this.takeBuffer ? this.takeBuffer.duration : (this.backingBuffer ? this.backingBuffer.duration : 0);
        if (dur <= 0) return 0;
        return clamp(((clientX - rect.left) / rect.width) * dur, 0, dur);
      };

      canvas.addEventListener('pointerdown', (e) => {
        if (this.isRecording) return;
        const rect = canvas.getBoundingClientRect();
        const dur = this.takeBuffer ? this.takeBuffer.duration : (this.backingBuffer ? this.backingBuffer.duration : 0);
        if (dur <= 0) return;

        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const t = getTimeFromX(e.clientX);
        const rulerH = 22;

        // Check fade handles at top edge of waveform area
        if (this.takeBuffer && y >= rulerH && y <= rulerH + 22) {
          const fiX = clamp((this.state.fadeInMs / 1000) / dur, 0, 0.9) * rect.width;
          const foX = rect.width - clamp((this.state.fadeOutMs / 1000) / dur, 0, 0.9) * rect.width;
          if (Math.abs(x - fiX) < 14) {
            dragMode = 'fade-in';
            canvas.setPointerCapture(e.pointerId);
            return;
          }
          if (Math.abs(x - foX) < 14) {
            dragMode = 'fade-out';
            canvas.setPointerCapture(e.pointerId);
            return;
          }
        }

        // Ruler click/drag scrubs playhead
        if (y < rulerH) {
          dragMode = 'scrub';
          this.playheadSec = t;
          if (this.isPlaying) this.startPlayback();
          else this.syncYtEmbedTransport('seek', this.playheadSec);
          this.drawWaveform();
          canvas.setPointerCapture(e.pointerId);
          return;
        }

        // Selection edge handles
        if (this.selStartSec !== null && this.selEndSec !== null) {
          const sx = (this.selStartSec / dur) * rect.width;
          const ex = (this.selEndSec / dur) * rect.width;
          if (Math.abs(x - sx) < 10) {
            dragMode = 'sel-start';
            canvas.setPointerCapture(e.pointerId);
            return;
          }
          if (Math.abs(x - ex) < 10) {
            dragMode = 'sel-end';
            canvas.setPointerCapture(e.pointerId);
            return;
          }
        }

        dragMode = 'select';
        anchorSec = t;
        this.playheadSec = t;
        this.selStartSec = t;
        this.selEndSec = t;
        canvas.setPointerCapture(e.pointerId);
        this.drawWaveform();
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!dragMode) return;
        const dur = this.takeBuffer ? this.takeBuffer.duration : (this.backingBuffer ? this.backingBuffer.duration : 0);
        if (dur <= 0) return;
        const t = getTimeFromX(e.clientX);

        if (dragMode === 'scrub') {
          this.playheadSec = t;
          if (this.isPlaying) this.startPlayback();
          else this.syncYtEmbedTransport('seek', this.playheadSec);
        } else if (dragMode === 'select') {
          this.selStartSec = Math.min(anchorSec, t);
          this.selEndSec = Math.max(anchorSec, t);
          this.updateSelectionUI();
        } else if (dragMode === 'sel-start') {
          this.selStartSec = Math.min(t, this.selEndSec - 0.02);
          this.updateSelectionUI();
        } else if (dragMode === 'sel-end') {
          this.selEndSec = Math.max(t, this.selStartSec + 0.02);
          this.updateSelectionUI();
        } else if (dragMode === 'fade-in') {
          const maxMs = Math.min(10000, dur * 500);
          this.state.fadeInMs = Math.round(clamp(t * 1000, 0, maxMs));
          if (this.dom.fadeInInput) this.dom.fadeInInput.value = String(this.state.fadeInMs);
        } else if (dragMode === 'fade-out') {
          const maxMs = Math.min(10000, dur * 500);
          this.state.fadeOutMs = Math.round(clamp((dur - t) * 1000, 0, maxMs));
          if (this.dom.fadeOutInput) this.dom.fadeOutInput.value = String(this.state.fadeOutMs);
        }
        this.drawWaveform();
      });

      canvas.addEventListener('pointerup', (e) => {
        if (!dragMode) return;
        if (dragMode === 'select' && this.selEndSec - this.selStartSec < 0.02) {
          // Treat tiny drag as a playhead scrub click
          this.selStartSec = null;
          this.selEndSec = null;
          this.updateSelectionUI();
          if (this.isPlaying) this.startPlayback();
          else this.syncYtEmbedTransport('seek', this.playheadSec);
        }
        dragMode = null;
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
        this.drawWaveform();
      });

      // Drag and drop audio file directly onto waveform
      canvas.addEventListener('dragover', (e) => {
        e.preventDefault();
        canvas.classList.add('drag-over');
      });
      canvas.addEventListener('dragleave', () => canvas.classList.remove('drag-over'));
      canvas.addEventListener('drop', (e) => {
        e.preventDefault();
        canvas.classList.remove('drag-over');
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) this.loadAudioFile(file, 'take');
      });
    }

    drawWaveform() {
      const canvas = this.dom.waveformCanvas;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0) return;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);

      const w = rect.width;
      const h = rect.height;
      const rulerH = 22;
      const bodyH = h - rulerH;
      const hasT1 = Boolean(this.backingPeaks && this.backingBuffer);
      const t1Top = rulerH;
      const t1H = hasT1 ? Math.floor(bodyH * 0.44) : 0;
      const t1MidY = t1Top + t1H / 2;
      const t2Top = hasT1 ? rulerH + t1H + 4 : rulerH;
      const t2H = hasT1 ? bodyH - t1H - 4 : bodyH;
      const midY = t2Top + t2H / 2;

      ctx.fillStyle = '#07090c';
      ctx.fillRect(0, 0, w, h);

      // Ruler bar
      ctx.fillStyle = '#11151d';
      ctx.fillRect(0, 0, w, rulerH);
      ctx.strokeStyle = '#262c3a';
      ctx.beginPath();
      ctx.moveTo(0, rulerH);
      ctx.lineTo(w, rulerH);
      ctx.stroke();

      if (hasT1) {
        // Lane divider & Track 1 / Track 2 labels
        ctx.strokeStyle = '#1e2533';
        ctx.beginPath();
        ctx.moveTo(0, t2Top - 2);
        ctx.lineTo(w, t2Top - 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(245, 166, 35, 0.12)';
        ctx.beginPath();
        ctx.moveTo(0, t1MidY);
        ctx.lineTo(w, t1MidY);
        ctx.stroke();
      }

      // Zero crossing center line for Track 2
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      // Live recording mode
      if (this.isRecording) {
        if (hasT1) {
          const bp = this.backingPeaks;
          const bDur = this.backingBuffer.duration;
          ctx.fillStyle = 'rgba(245, 166, 35, 0.48)';
          for (let i = 0; i < bp.count; i++) {
            const x = (i / bp.count) * w;
            const top = t1MidY - bp.maxArr[i] * (t1H * 0.42);
            const bot = t1MidY - bp.minArr[i] * (t1H * 0.42);
            ctx.fillRect(x, top, Math.max(1, w / bp.count), Math.max(1, bot - top));
          }
          ctx.fillStyle = '#f5a623';
          ctx.font = '700 9px ui-monospace, monospace';
          ctx.fillText('T1 // KARAOKE', 8, t1Top + 12);

          // Live Track 2 recording progress overlaid at punch-in position
          const sr = this.audioCtx ? this.audioCtx.sampleRate : TARGET_SAMPLE_RATE;
          const recDur = this.recSampleCount / sr;
          const peaks = this.liveRecPeaks;
          const pxStart = (this.recPunchInSec / bDur) * w;
          const pxSpan = Math.max(2, (recDur / bDur) * w);
          ctx.fillStyle = '#ef4444';
          for (let i = 0; i < peaks.length; i++) {
            const x = pxStart + (i / Math.max(1, peaks.length)) * pxSpan;
            if (x > w) break;
            const amp = Math.max(1, peaks[i] * (t2H * 0.44));
            ctx.fillRect(x, midY - amp, 1.5, amp * 2);
          }
          const phX = clamp(((this.recPunchInSec + recDur) / bDur) * w, 0, w);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(phX, 0);
          ctx.lineTo(phX, h);
          ctx.stroke();
          ctx.fillStyle = '#fca5a5';
          ctx.font = '600 11px ui-monospace, monospace';
          ctx.fillText('● OVERDUBBING TRACK 2 (ISOLATED MIC)...', 10, 15);
          return;
        }

        const peaks = this.liveRecPeaks;
        const maxBars = Math.floor(w / 2);
        const startIdx = Math.max(0, peaks.length - maxBars);
        ctx.fillStyle = '#ef4444';
        for (let i = startIdx; i < peaks.length; i++) {
          const x = (i - startIdx) * 2;
          const amp = Math.max(1, peaks[i] * (t2H * 0.45));
          ctx.fillRect(x, midY - amp, 1.5, amp * 2);
        }
        ctx.fillStyle = '#fca5a5';
        ctx.font = '600 11px ui-monospace, monospace';
        ctx.fillText('● LIVE 48kHz PCM RECORDING...', 10, 15);
        return;
      }

      const dur = Math.max(
        this.takeBuffer ? this.takeBuffer.duration + (hasT1 ? Math.max(0, (this.state.vocalSyncOffsetMs || 0) / 1000) : 0) : 0,
        this.backingBuffer ? this.backingBuffer.duration : 0
      );
      if (dur <= 0) {
        ctx.fillStyle = '#64748b';
        ctx.font = '500 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('PRESS REC TO CAPTURE 48 kHz PCM  ·  OR DROP KARAOKE / VOCAL AUDIO HERE', w / 2, midY + 4);
        return;
      }

      // Time ruler ticks
      const tickStep = dur > 60 ? 10 : dur > 20 ? 5 : dur > 8 ? 1 : 0.5;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px ui-monospace, monospace';
      for (let t = 0; t <= dur; t += tickStep) {
        const x = (t / dur) * w;
        ctx.strokeStyle = 'rgba(148,163,184,0.28)';
        ctx.beginPath();
        ctx.moveTo(x, rulerH - 6);
        ctx.lineTo(x, rulerH);
        ctx.stroke();
        if (x < w - 35) {
          ctx.fillText(`${t.toFixed(tickStep < 1 ? 1 : 0)}s`, x + 3, 14);
        }
      }

      // Track 1: Dedicated Karaoke / Backing Stereo Lane (Top Lane)
      if (hasT1) {
        const bp = this.backingPeaks;
        const bDur = this.backingBuffer.duration;
        ctx.fillStyle = this.state.backingMuted ? 'rgba(148, 163, 184, 0.25)' : 'rgba(245, 166, 35, 0.72)';
        for (let i = 0; i < bp.count; i++) {
          const t = (i / bp.count) * bDur;
          const x = (t / dur) * w;
          if (x > w) break;
          const top = t1MidY - bp.maxArr[i] * (t1H * 0.42);
          const bot = t1MidY - bp.minArr[i] * (t1H * 0.42);
          ctx.fillRect(x, top, Math.max(1, (bDur / dur) * (w / bp.count)), Math.max(1, bot - top));
        }
        ctx.fillStyle = '#f5a623';
        ctx.font = '700 9px ui-monospace, monospace';
        ctx.fillText('T1 // KARAOKE', 8, t1Top + 12);
      }

      // Track 2: Vocals / Bansuri Lane (Bottom Lane when Track 1 loaded, Full when Solo)
      if (hasT1) {
        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 9px ui-monospace, monospace';
        ctx.fillText('T2 // VOCALS & BANSURI', 8, t2Top + 12);
      }
      if (this.takePeaks) {
        const tp = this.takePeaks;
        const tDur = this.takeBuffer.duration;
        const syncSec = hasT1 ? ((this.state.vocalSyncOffsetMs || 0) / 1000) : 0;
        const fiSec = this.state.fadeInMs / 1000;
        const foSec = this.state.fadeOutMs / 1000;

        for (let i = 0; i < tp.count; i++) {
          const t = (i / tp.count) * tDur;
          const x = ((t + syncSec) / dur) * w;
          if (x < 0 || x > w) continue;
          let env = 1.0;
          if (fiSec > 0.001 && t < fiSec) {
            const p = t / fiSec;
            env *= this.state.fadeCurve === 'linear' ? p : Math.sin(p * Math.PI * 0.5);
          }
          if (foSec > 0.001 && t > tDur - foSec) {
            const p = (tDur - t) / foSec;
            env *= this.state.fadeCurve === 'linear' ? p : Math.sin(clamp(p, 0, 1) * Math.PI * 0.5);
          }

          const top = midY - tp.maxArr[i] * env * (t2H * 0.44);
          const bot = midY - tp.minArr[i] * env * (t2H * 0.44);
          ctx.fillStyle = this.state.takeMuted ? 'rgba(56, 189, 248, 0.25)' : '#38bdf8';
          ctx.fillRect(x, top, Math.max(1.2, (tDur / dur) * (w / tp.count)), Math.max(1.5, bot - top));
        }

        // Draw fade envelopes & draggable handles
        const fiX = clamp((fiSec + syncSec) / dur, 0, 0.9) * w;
        const foStartX = ((tDur + syncSec - Math.min(tDur * 0.9, foSec)) / dur) * w;
        const endX = ((tDur + syncSec) / dur) * w;

        ctx.strokeStyle = 'rgba(245, 166, 35, 0.85)';
        ctx.lineWidth = 1.5;
        if (fiSec > 0) {
          ctx.beginPath();
          ctx.moveTo(Math.max(0, (syncSec / dur) * w), midY);
          ctx.quadraticCurveTo(fiX * 0.4, t2Top + 6, fiX, t2Top + 6);
          ctx.stroke();
        }
        if (foSec > 0) {
          ctx.beginPath();
          ctx.moveTo(foStartX, t2Top + 6);
          ctx.quadraticCurveTo(endX - (endX - foStartX) * 0.4, t2Top + 6, endX, midY);
          ctx.stroke();
        }

        // Fade handle triangles
        ctx.fillStyle = '#f5a623';
        ctx.beginPath();
        ctx.moveTo(fiX - 6, rulerH + 1);
        ctx.lineTo(fiX + 6, rulerH + 1);
        ctx.lineTo(fiX, rulerH + 11);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(foStartX - 6, rulerH + 1);
        ctx.lineTo(foStartX + 6, rulerH + 1);
        ctx.lineTo(foStartX, rulerH + 11);
        ctx.closePath();
        ctx.fill();
      }

      // Selection region overlay
      if (this.selStartSec !== null && this.selEndSec !== null && this.selEndSec > this.selStartSec) {
        const sx = (this.selStartSec / dur) * w;
        const ex = (this.selEndSec / dur) * w;
        ctx.fillStyle = 'rgba(245, 166, 35, 0.16)';
        ctx.fillRect(sx, rulerH, ex - sx, bodyH);
        ctx.strokeStyle = '#f5a623';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, rulerH);
        ctx.lineTo(sx, h);
        ctx.moveTo(ex, rulerH);
        ctx.lineTo(ex, h);
        ctx.stroke();
      }

      // Playhead line
      const ph = this.getCurrentPlayhead();
      const px = clamp((ph / dur) * w, 0, w);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(px - 5, 0);
      ctx.lineTo(px + 5, 0);
      ctx.lineTo(px, 8);
      ctx.closePath();
      ctx.fill();
    }

    drawMeters(dbL, dbR, compReductionDb) {
      const canvas = this.dom.peakMeterCanvas;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0) {
          if (canvas.width !== Math.round(rect.width * dpr)) {
            canvas.width = Math.round(rect.width * dpr);
            canvas.height = Math.round(rect.height * dpr);
          }
          const ctx = canvas.getContext('2d');
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const w = rect.width;
          const h = rect.height;
          ctx.fillStyle = '#07090c';
          ctx.fillRect(0, 0, w, h);

          const norm = (db) => clamp((db + 60) / 60, 0, 1);
          const barH = (h - 6) / 2;

          [dbL, dbR].forEach((db, idx) => {
            const y = 2 + idx * (barH + 2);
            const frac = norm(db);
            const grad = ctx.createLinearGradient(0, 0, w, 0);
            grad.addColorStop(0, '#22c55e');
            grad.addColorStop(0.75, '#f5a623');
            grad.addColorStop(0.95, '#ef4444');
            ctx.fillStyle = grad;
            ctx.fillRect(0, y, w * frac, barH);

            const hold = idx === 0 ? this.peakHoldL : this.peakHoldR;
            const hx = w * norm(hold);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(Math.max(0, hx - 1.5), y, 2, barH);
          });
        }
      }

      if (this.dom.peakDbReadout) {
        const topDb = Math.max(dbL, dbR);
        this.dom.peakDbReadout.textContent = topDb <= -59.5 ? '-∞ dBFS' : `${topDb.toFixed(1)} dBFS`;
      }

      if (this.dom.compGrBar && this.dom.compGrReadout) {
        const gr = Math.abs(Math.min(0, compReductionDb || 0));
        this.dom.compGrBar.style.width = `${clamp((gr / 24) * 100, 0, 100)}%`;
        this.dom.compGrReadout.textContent = `GR: -${gr.toFixed(1)} dB`;
      }
    }

    sampleAnalyserDb(analyser) {
      if (!analyser) return -60;
      const buf = this._meterTmpBuf;
      analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const a = Math.abs(buf[i]);
        if (a > peak) peak = a;
      }
      return clamp(gainToDb(peak), -60, 3);
    }

    startAnimationLoop() {
      const tick = () => {
        let dbL = -60;
        let dbR = -60;

        if (this.isRecording && this.usingOboeCapture) {
          dbL = typeof this.oboeCurrentDb === 'number' ? this.oboeCurrentDb : -60;
          dbR = dbL;
        } else if (this.meterAnalyserL && (this.isRecording || this.state.monitor)) {
          dbL = this.sampleAnalyserDb(this.meterAnalyserL);
          dbR = this.sampleAnalyserDb(this.meterAnalyserR);
        } else if (this.isPlaying && this.playAnalyserL) {
          dbL = this.sampleAnalyserDb(this.playAnalyserL);
          dbR = this.sampleAnalyserDb(this.playAnalyserR);
        }

        if (dbL >= -0.1 || dbR >= -0.1) {
          this.clipLatched = true;
          this.dom.clipIndicator?.classList.add('lit');
        }
        this.peakHoldL = Math.max(dbL, this.peakHoldL - 0.35);
        this.peakHoldR = Math.max(dbR, this.peakHoldR - 0.35);

        let gr = 0;
        const activeChain = this.liveChain || this.monitorChain;
        if (activeChain && !this.state.dsp.comp.bypass) {
          gr = activeChain.nodes.compressor.reduction || 0;
        }

        this.drawMeters(dbL, dbR, gr);

        if (this.isRecording) {
          const recSec = this.usingOboeCapture
            ? Math.max(0, (this.audioCtx ? this.audioCtx.currentTime : 0) - (this.oboeRecStartTime || 0))
            : (this.recPunchInSec || 0) + this.recSampleCount / (this.audioCtx ? this.audioCtx.sampleRate : TARGET_SAMPLE_RATE);
          if (this.dom.timecode) this.dom.timecode.textContent = formatTime(recSec);
          if (this.useLocalVideo && this.dom.karaokeVideo && this.backingBuffer) {
            const v = this.dom.karaokeVideo;
            if (!v.paused && Math.abs(v.currentTime - recSec) > 0.28) {
              v.currentTime = recSec;
            }
          }
          this.drawWaveform();
        } else if (this.isPlaying) {
          const ph = this.getCurrentPlayhead();
          if (this.dom.timecode) this.dom.timecode.textContent = formatTime(ph);
          if (this.useLocalVideo && this.dom.karaokeVideo && this.backingBuffer) {
            const v = this.dom.karaokeVideo;
            if (!v.paused && Math.abs(v.currentTime - ph) > 0.28) {
              v.currentTime = ph;
            }
          }
          this.drawWaveform();
        } else if (this.dom.timecode) {
          this.dom.timecode.textContent = formatTime(this.playheadSec);
        }

        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    async saveOrShareExport(blob, filename) {
      const cap = window.Capacitor;
      if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Filesystem) {
        const base64Data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const res = typeof reader.result === 'string' ? reader.result : '';
            resolve(res.includes(',') ? res.split(',')[1] : res);
          };
          reader.onerror = () => reject(new Error('Failed to encode WAV for Android storage.'));
          reader.readAsDataURL(blob);
        });
        const relPath = `Anish-Studio/${filename}`;
        const writeRes = await cap.Plugins.Filesystem.writeFile({
          path: relPath,
          data: base64Data,
          directory: 'DOCUMENTS',
          recursive: true
        });
        if (cap.Plugins.Share && typeof cap.Plugins.Share.share === 'function' && writeRes && writeRes.uri) {
          try {
            await cap.Plugins.Share.share({
              title: filename,
              text: 'Exported from Anish Studio',
              url: writeRes.uri,
              dialogTitle: 'Save or Share Audio Track'
            });
          } catch (_) {
            // User dismissed share sheet; file is already saved in Documents/Anish-Studio/
          }
        }
        return `Documents/${relPath}`;
      }
      global.StudioWavExporter.triggerDownload(blob, filename);
      return '';
    }

    async exportWav(bitDepth, mode) {
      if (!global.StudioWavExporter) return;
      const exportMode = mode || 'solo';
      const isStem = exportMode === 'stem';
      const isMaster = exportMode === 'master';

      if (isStem && !this.takeBuffer) {
        this.setStatus('No Track 2 vocals/bansuri recorded yet to export as stem.', 'warn');
        return;
      }
      if (!this.takeBuffer && !(isMaster && this.backingBuffer) && !(this.state.includeBackingInExport && this.backingBuffer)) {
        this.setStatus('Nothing to export. Record a take or import audio first.', 'warn');
        return;
      }

      try {
        const label = isMaster ? 'Master Mix' : (isStem ? 'Vocals Only Stem' : 'WAV');
        if (this.dom.exportStatus) {
          this.dom.exportStatus.textContent = `Rendering ${label} (${bitDepth}-bit / 48 kHz) via OfflineAudioContext...`;
        }
        const t0 = performance.now();
        const gains = this.getEffectiveTrackGains();
        const includeBacking = isStem ? false : (isMaster ? Boolean(this.backingBuffer) : this.state.includeBackingInExport);
        const includeTake = Boolean(this.takeBuffer);
        const hasAccomp = Boolean(!isStem && this.tanpuraTabla && (this.tanpuraTabla.state.tanpuraEnabled || this.tanpuraTabla.state.tablaEnabled));

        if (hasAccomp && this.audioCtx) {
          if (this.tanpuraTabla.state.tanpuraEnabled) {
            await this.tanpuraTabla.loadTanpuraSample(this.audioCtx, this.tanpuraTabla.state.scaleNote);
          }
          if (this.tanpuraTabla.state.tablaEnabled) {
            await Promise.all([
              this.tanpuraTabla.loadTablaSamples(this.audioCtx),
              this.tanpuraTabla.loadTablaLoop(this.audioCtx, this.tanpuraTabla.state.tablaTaalId)
            ]);
          }
        }

        const result = await global.StudioWavExporter.renderAndExportWav({
          takeBuffer: this.takeBuffer,
          backingBuffer: this.backingBuffer,
          includeTake,
          includeBacking,
          takeGain: isStem ? this.state.takeGain : gains.t2,
          takePan: this.state.takePan,
          vocalSyncOffsetMs: this.backingBuffer ? this.state.vocalSyncOffsetMs : 0,
          backingGain: gains.t1,
          backingPan: this.state.backingPan,
          backingLatencyMs: 0,
          applyDsp: this.state.applyDspInExport && !this.shouldBypassLiveChain(),
          dspState: this.state.dsp,
          reverbOptions: {
            decayScale: this.state.dsp.reverb.decayScale,
            stereoWidth: this.state.dsp.reverb.width,
            dampingHz: this.state.dsp.reverb.dampingHz
          },
          fadeInSec: this.state.fadeInMs / 1000,
          fadeOutSec: this.state.fadeOutMs / 1000,
          fadeCurve: this.state.fadeCurve,
          bitDepth,
          normalize: this.state.normalizeExport,
          buildDspChain,
          includeAccompaniment: hasAccomp,
          accompanimentDurationSec: this.takeBuffer ? this.takeBuffer.duration : 30,
          renderAccompaniment: hasAccomp ? (offlineCtx, dur) => this.tanpuraTabla.renderOffline(offlineCtx, dur, gains) : null
        });

        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const tag = isMaster ? 'MasterMix' : (isStem ? 'VocalsStem' : 'Solo');
        const filename = `Studio-${tag}-${stamp}-48kHz-${bitDepth}bit.wav`;
        const savedPath = await this.saveOrShareExport(result.blob, filename);

        const elapsedMs = Math.round(performance.now() - t0);
        const mb = (result.byteLength / (1024 * 1024)).toFixed(2);
        const peakTxt = Number.isFinite(result.peakDb) ? `${result.peakDb.toFixed(1)} dBFS` : '-∞ dBFS';
        const locTxt = savedPath ? ` · Saved to ${savedPath}` : '';
        const msg = `Exported ${filename} (${mb} MB · Peak ${peakTxt} · ${elapsedMs} ms)${locTxt}`;
        if (this.dom.exportStatus) this.dom.exportStatus.textContent = msg;
        this.setStatus(msg, 'ok');
      } catch (err) {
        if (this.dom.exportStatus) this.dom.exportStatus.textContent = `Export failed: ${err.message}`;
        this.setStatus(`Export failed: ${err.message}`, 'error');
      }
    }
  }

  global.StudioAudioEngine = {
    STRIP_PRESETS,
    evalBiquadDb,
    buildDspChain,
    StudioDAW
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.StudioAudioEngine;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
      global.studioApp = new StudioDAW();
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
