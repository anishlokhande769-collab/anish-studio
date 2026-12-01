(function (global) {
  'use strict';

  /**
   * 5 studio reverb models tuned for Bansuri, acoustic instruments, and vocals.
   * Each model shapes early reflections, modal density, frequency-dependent decay,
   * and stereo decorrelation.
   */
  const REVERB_MODELS = {
    'bamboo-chamber': {
      id: 'bamboo-chamber',
      name: 'Bansuri Bamboo Chamber',
      shortName: 'Bamboo Room',
      rt60: 1.35,
      preBuildMs: 6,
      earlyDensity: 18,
      earlyLevel: 0.48,
      lowWarmth: 1.18,
      highDampFreq: 6800,
      diffusion: 0.82,
      springResonance: 0,
      description: 'Intimate wooden chamber with warm midrange bloom for bansuri & acoustic takes'
    },
    'vocal-plate': {
      id: 'vocal-plate',
      name: 'Vocal Booth Plate',
      shortName: 'Vocal Plate',
      rt60: 1.85,
      preBuildMs: 1,
      earlyDensity: 28,
      earlyLevel: 0.25,
      lowWarmth: 0.85,
      highDampFreq: 10500,
      diffusion: 0.96,
      springResonance: 0,
      description: 'Classic EMT-inspired dense metallic plate with silky vocal air'
    },
    'concert-hall': {
      id: 'concert-hall',
      name: 'Concert Hall',
      shortName: 'Concert Hall',
      rt60: 2.85,
      preBuildMs: 18,
      earlyDensity: 22,
      earlyLevel: 0.55,
      lowWarmth: 1.25,
      highDampFreq: 5400,
      diffusion: 0.88,
      springResonance: 0,
      description: 'Wide symphonic hall with lateral early reflections and lush tail'
    },
    'cathedral-stone': {
      id: 'cathedral-stone',
      name: 'Cathedral Stone',
      shortName: 'Cathedral',
      rt60: 4.40,
      preBuildMs: 32,
      earlyDensity: 26,
      earlyLevel: 0.42,
      lowWarmth: 1.30,
      highDampFreq: 4200,
      diffusion: 0.93,
      springResonance: 0,
      description: 'Grand stone sanctuary with slow bloom and ethereal long decay'
    },
    'vintage-spring': {
      id: 'vintage-spring',
      name: 'Vintage Spring Tank',
      shortName: 'Spring Tank',
      rt60: 1.60,
      preBuildMs: 2,
      earlyDensity: 14,
      earlyLevel: 0.60,
      lowWarmth: 0.78,
      highDampFreq: 4800,
      diffusion: 0.62,
      springResonance: 0.38,
      description: 'Retro analog spring dispersion chirp with characterful metallic shimmer'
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

  function gaussianPair(rng) {
    let u = 0;
    let v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    return [
      mag * Math.cos(2.0 * Math.PI * v),
      mag * Math.sin(2.0 * Math.PI * v)
    ];
  }

  /**
   * Generate raw stereo impulse response Float32Array channels.
   * Works both in browser (to fill AudioBuffer) and in Node tests.
   */
  function generateIRChannels(sampleRate, modelId, options) {
    const model = REVERB_MODELS[modelId] || REVERB_MODELS['bamboo-chamber'];
    const opts = options || {};
    const decayScale = Math.max(0.35, Math.min(2.0, opts.decayScale ?? 1.0));
    const stereoWidth = Math.max(0.0, Math.min(1.0, opts.stereoWidth ?? 0.85));
    const userDampHz = Math.max(1200, Math.min(18000, opts.dampingHz ?? model.highDampFreq));

    const rt60 = model.rt60 * decayScale;
    const durationSec = Math.min(7.5, Math.max(0.45, rt60 * 1.15));
    const length = Math.max(1024, Math.floor(sampleRate * durationSec));

    const left = new Float32Array(length);
    const right = new Float32Array(length);

    const rngL = mulberry32(0x9E3779B9 ^ length);
    const rngR = mulberry32(0x85EBCA6B ^ length);

    // Exponential decay constant so signal drops by 60 dB at rt60
    const decayRate = Math.log(1000) / rt60;
    const preBuildSamples = Math.floor((model.preBuildMs / 1000) * sampleRate);

    // 1. Early reflections (distinct stereo geometric taps)
    const earlyEndSec = Math.min(0.11, rt60 * 0.14);
    for (let i = 0; i < model.earlyDensity; i++) {
      const frac = (i + 0.5) / model.earlyDensity;
      const tSec = 0.004 + Math.pow(frac, 1.35) * earlyEndSec;
      const jitterL = (rngL() - 0.5) * 0.004;
      const jitterR = (rngR() - 0.5) * 0.004;
      const idxL = Math.min(length - 1, Math.max(1, Math.floor((tSec + jitterL) * sampleRate)));
      const idxR = Math.min(length - 1, Math.max(1, Math.floor((tSec + jitterR) * sampleRate)));

      const tapAmp = model.earlyLevel * Math.exp(-decayRate * tSec * 0.7) * (0.65 + 0.35 * (1 - frac));
      const pan = (i % 2 === 0 ? 1 : -1) * (0.25 + 0.55 * rngL()) * stereoWidth;
      const signL = rngL() > 0.5 ? 1 : -1;
      const signR = rngR() > 0.5 ? 1 : -1;

      left[idxL] += signL * tapAmp * (1 - pan * 0.35);
      right[idxR] += signR * tapAmp * (1 + pan * 0.35);
    }

    // 2. Diffuse late tail with progressive low-pass damping & optional spring dispersion
    const cutoffNorm = Math.exp(-2 * Math.PI * Math.min(userDampHz, model.highDampFreq) / sampleRate);
    const lowAlpha = Math.exp(-2 * Math.PI * 260 / sampleRate);

    let lpL = 0;
    let lpR = 0;
    let lowL = 0;
    let lowR = 0;

    // Progressive HF absorption coefficient as time advances
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-decayRate * t);

      // Smooth onset ramp so reverb blooms naturally instead of clicking at sample 0
      let onset = 1.0;
      if (preBuildSamples > 0 && i < preBuildSamples) {
        onset = Math.sin((i / preBuildSamples) * Math.PI * 0.5);
        onset *= onset;
      }

      const [nL] = gaussianPair(rngL);
      const [nR] = gaussianPair(rngR);

      // Progressive time-varying damping (air absorption deepens tail warmth over time)
      const timeDamp = Math.min(0.94, cutoffNorm + (1 - cutoffNorm) * Math.min(0.75, t / (rt60 * 1.4)));
      lpL = lpL * timeDamp + nL * (1 - timeDamp);
      lpR = lpR * timeDamp + nR * (1 - timeDamp);

      // Warmth shelf (accentuate/tame low body per model)
      lowL = lowL * lowAlpha + lpL * (1 - lowAlpha);
      lowR = lowR * lowAlpha + lpR * (1 - lowAlpha);
      let sL = lpL + (model.lowWarmth - 1.0) * lowL;
      let sR = lpR + (model.lowWarmth - 1.0) * lowR;

      // Optional vintage spring chirp modulation in early-mid tail
      if (model.springResonance > 0 && t < 0.45) {
        const chirp = Math.sin(2 * Math.PI * (140 + t * 520) * t) * Math.exp(-t * 8.5);
        sL += chirp * model.springResonance * 0.65;
        sR -= chirp * model.springResonance * 0.55;
      }

      const tailScale = 0.24 * model.diffusion * env * onset;
      left[i] += sL * tailScale;
      right[i] += sR * tailScale;
    }

    // 3. Mid/Side stereo width adjustment
    for (let i = 0; i < length; i++) {
      const mid = 0.5 * (left[i] + right[i]);
      const side = 0.5 * (left[i] - right[i]) * stereoWidth;
      left[i] = mid + side;
      right[i] = mid - side;
    }

    // 4. Short tail fade-out (last 30ms) & RMS energy normalization for consistent loudness
    const tailFade = Math.min(length, Math.floor(0.03 * sampleRate));
    for (let k = 0; k < tailFade; k++) {
      const g = Math.cos((k / tailFade) * Math.PI * 0.5);
      const idx = length - tailFade + k;
      left[idx] *= g;
      right[idx] *= g;
    }

    let sumSq = 0;
    for (let i = 0; i < length; i++) {
      sumSq += left[i] * left[i] + right[i] * right[i];
    }
    const rms = Math.sqrt(sumSq / (length * 2)) || 1e-6;
    const targetRms = 0.045;
    const normGain = Math.min(4.0, targetRms / rms);

    let peak = 0;
    for (let i = 0; i < length; i++) {
      left[i] *= normGain;
      right[i] *= normGain;
      const aL = Math.abs(left[i]);
      const aR = Math.abs(right[i]);
      if (aL > peak) peak = aL;
      if (aR > peak) peak = aR;
    }

    if (peak > 0.95) {
      const clampScale = 0.95 / peak;
      for (let i = 0; i < length; i++) {
        left[i] *= clampScale;
        right[i] *= clampScale;
      }
    }

    return { left, right, length, sampleRate, rt60, model };
  }

  /**
   * Create a Web Audio AudioBuffer containing the synthesized stereo Impulse Response.
   */
  function createImpulseResponse(audioCtx, modelId, options) {
    const sampleRate = audioCtx.sampleRate || 48000;
    const ir = generateIRChannels(sampleRate, modelId, options);
    const buffer = audioCtx.createBuffer(2, ir.length, sampleRate);
    buffer.copyToChannel(ir.left, 0);
    buffer.copyToChannel(ir.right, 1);
    return buffer;
  }

  /**
   * Extract compact normalized envelope peaks for rendering the Reverb Rack IR graph.
   */
  function getEnvelopePreview(buffer, numPoints) {
    const count = Math.max(16, numPoints || 96);
    const left = buffer.getChannelData(0);
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
    const step = Math.max(1, Math.floor(left.length / count));
    const peaks = new Float32Array(count);
    let maxPeak = 1e-6;

    for (let i = 0; i < count; i++) {
      const start = i * step;
      const end = Math.min(left.length, start + step);
      let p = 0;
      for (let j = start; j < end; j++) {
        const v = Math.max(Math.abs(left[j]), Math.abs(right[j]));
        if (v > p) p = v;
      }
      peaks[i] = p;
      if (p > maxPeak) maxPeak = p;
    }

    for (let i = 0; i < count; i++) {
      peaks[i] /= maxPeak;
    }
    return peaks;
  }

  const api = {
    REVERB_MODELS,
    generateIRChannels,
    createImpulseResponse,
    getEnvelopePreview
  };

  global.StudioReverbIR = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
