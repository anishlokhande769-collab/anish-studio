(function (global) {
  'use strict';

  function writeAscii(view, offset, str) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  /**
   * Measure peak amplitude across all channels in an AudioBuffer or channel array.
   */
  function measurePeak(channels) {
    let peak = 0;
    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];
      for (let i = 0; i < ch.length; i++) {
        const a = Math.abs(ch[i]);
        if (a > peak) peak = a;
      }
    }
    return peak;
  }

  /**
   * Encode an AudioBuffer (or { sampleRate, channels: Float32Array[] }) into
   * a lossless uncompressed RIFF/WAVE ArrayBuffer (16-bit or 24-bit PCM).
   */
  function encodeWav(audioData, options) {
    const opts = options || {};
    const bitDepth = opts.bitDepth === 24 ? 24 : 16;
    const normalize = Boolean(opts.normalize);
    const targetPeak = opts.targetPeak ?? 0.944; // -0.5 dBFS ceiling when normalizing

    let sampleRate;
    let channels;
    let numSamples;

    if (typeof audioData.getChannelData === 'function') {
      sampleRate = audioData.sampleRate;
      const nCh = audioData.numberOfChannels;
      channels = [];
      for (let c = 0; c < nCh; c++) {
        channels.push(audioData.getChannelData(c));
      }
      numSamples = audioData.length;
    } else {
      sampleRate = audioData.sampleRate || 48000;
      channels = audioData.channels;
      numSamples = channels[0].length;
    }

    const numChannels = channels.length;
    const bytesPerSample = bitDepth / 8;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = numSamples * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    // RIFF header
    writeAscii(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeAscii(view, 8, 'WAVE');

    // fmt chunk (PCM = 1)
    writeAscii(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitDepth, true);

    // data chunk
    writeAscii(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    const rawPeak = measurePeak(channels);
    let gain = 1.0;
    if (normalize && rawPeak > 1e-6) {
      gain = targetPeak / rawPeak;
    } else if (rawPeak > 1.0) {
      // Soft safety scaling only if user didn't normalize and render exceeded 0 dBFS
      gain = 0.99 / rawPeak;
    }

    let offset = 44;
    if (bitDepth === 16) {
      for (let i = 0; i < numSamples; i++) {
        for (let c = 0; c < numChannels; c++) {
          // TPDF dither for transparent 16-bit quantization
          const dither = (Math.random() - Math.random()) / 32768.0;
          let s = channels[c][i] * gain + dither;
          if (s > 1.0) s = 1.0;
          else if (s < -1.0) s = -1.0;
          const intVal = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
          const clamped = intVal < -32768 ? -32768 : (intVal > 32767 ? 32767 : intVal);
          view.setInt16(offset, clamped, true);
          offset += 2;
        }
      }
    } else {
      for (let i = 0; i < numSamples; i++) {
        for (let c = 0; c < numChannels; c++) {
          let s = channels[c][i] * gain;
          if (s > 1.0) s = 1.0;
          else if (s < -1.0) s = -1.0;
          const intVal = s < 0 ? Math.round(s * 8388608) : Math.round(s * 8388607);
          const clamped = intVal < -8388608 ? -8388608 : (intVal > 8388607 ? 8388607 : intVal);
          const u = clamped < 0 ? clamped + 0x1000000 : clamped;
          bytes[offset] = u & 0xff;
          bytes[offset + 1] = (u >> 8) & 0xff;
          bytes[offset + 2] = (u >> 16) & 0xff;
          offset += 3;
        }
      }
    }

    const finalPeak = Math.min(1.0, rawPeak * gain);
    const peakDb = finalPeak > 1e-7 ? 20 * Math.log10(finalPeak) : -Infinity;

    return {
      arrayBuffer: buffer,
      blob: typeof Blob !== 'undefined' ? new Blob([buffer], { type: 'audio/wav' }) : null,
      byteLength: buffer.byteLength,
      sampleRate,
      numChannels,
      numSamples,
      bitDepth,
      peakDb
    };
  }

  /**
   * Apply equal-power or linear fade-in / fade-out GainNode automation cleanly.
   */
  function scheduleFades(gainParam, startTime, durationSec, fadeInSec, fadeOutSec, curveType) {
    let fi = Math.max(0, fadeInSec || 0);
    let fo = Math.max(0, fadeOutSec || 0);
    const total = fi + fo;
    if (total > durationSec && total > 0) {
      const ratio = (durationSec * 0.998) / total;
      fi *= ratio;
      fo *= ratio;
    }

    gainParam.setValueAtTime(1.0, startTime);

    const steps = 64;
    if (fi > 0.001) {
      const curve = new Float32Array(steps);
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        curve[i] = curveType === 'linear' ? t : Math.sin(t * Math.PI * 0.5);
      }
      gainParam.setValueAtTime(0.0, startTime);
      gainParam.setValueCurveAtTime(curve, startTime, fi);
    }

    if (fo > 0.001) {
      const fadeOutStart = Math.max(startTime + fi + 0.0005, startTime + durationSec - fo);
      const actualFo = Math.max(0.001, startTime + durationSec - fadeOutStart);
      const curve = new Float32Array(steps);
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        curve[i] = curveType === 'linear' ? (1 - t) : Math.cos(t * Math.PI * 0.5);
      }
      gainParam.setValueCurveAtTime(curve, fadeOutStart, actualFo);
    }
  }

  /**
   * Render the edited clip (and optional backing track) through the full DSP chain
   * via OfflineAudioContext at 48 kHz stereo and encode as 16-bit or 24-bit WAV.
   */
  async function renderAndExportWav(params) {
    const {
      takeBuffer,
      backingBuffer,
      includeTake = true,
      includeBacking,
      takeGain = 1.0,
      takePan = 0.0,
      vocalSyncOffsetMs = 0,
      backingGain,
      backingPan = 0.0,
      backingLatencyMs,
      applyDsp,
      dspState,
      reverbOptions,
      fadeInSec,
      fadeOutSec,
      fadeCurve,
      bitDepth,
      normalize,
      buildDspChain,
      includeAccompaniment = false,
      accompanimentDurationSec = 0,
      renderAccompaniment
    } = params;

    const renderTake = Boolean(includeTake && takeBuffer);
    const renderBacking = Boolean(includeBacking && backingBuffer);
    const renderAccomp = Boolean(includeAccompaniment && typeof renderAccompaniment === 'function');

    if (!renderTake && !renderBacking && !renderAccomp) {
      throw new Error('No audio available to export.');
    }

    const sampleRate = (takeBuffer && takeBuffer.sampleRate) || (backingBuffer && backingBuffer.sampleRate) || 48000;
    const syncSec = (vocalSyncOffsetMs || 0) / 1000;
    // If vocalSyncOffsetMs < 0, shift backing start forward by |syncSec| (or trim vocal start)
    // so both tracks stay sample-accurately aligned without negative start times.
    const takeStartSec = syncSec > 0 ? syncSec : 0;
    const takeOffsetSec = syncSec < 0 ? Math.min(takeBuffer ? takeBuffer.duration : 0, Math.abs(syncSec)) : 0;
    const backingStartOffsetSec = Math.max(0, (backingLatencyMs || 0) / 1000);

    const takeEndSec = renderTake ? Math.max(0, takeStartSec + (takeBuffer.duration - takeOffsetSec)) : 0;
    const backingDur = renderBacking ? Math.max(0, backingBuffer.duration - backingStartOffsetSec) : 0;

    // Add reverb/delay tail headroom if DSP is active on Track 2
    const reverbTailSec = (renderTake && applyDsp && dspState && !dspState.reverb.bypass)
      ? Math.min(4.5, (dspState.reverb.decayScale || 1.0) * 1.8)
      : 0.1;
    const delayTailSec = (renderTake && applyDsp && dspState && !dspState.delay.bypass)
      ? Math.min(2.0, ((dspState.delay.timeMs || 300) / 1000) * 3)
      : 0;
    const tailSec = (renderTake && applyDsp) ? Math.max(0.15, reverbTailSec, delayTailSec) : 0.05;

    const contentDur = Math.max(takeEndSec, backingDur, renderAccomp ? accompanimentDurationSec : 0);
    const totalLength = Math.max(1, Math.ceil((contentDur + tailSec) * sampleRate));

    const OfflineCtx = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (!OfflineCtx) {
      throw new Error('OfflineAudioContext is not supported in this browser.');
    }

    const offlineCtx = new OfflineCtx(2, totalLength, sampleRate);

    // Track 2 (Vocals / Bansuri): optional DSP chain -> Track 2 Pan -> Track 2 Gain -> destination
    if (renderTake) {
      const t2Gain = offlineCtx.createGain();
      t2Gain.gain.value = takeGain ?? 1.0;
      const t2Pan = typeof offlineCtx.createStereoPanner === 'function' ? offlineCtx.createStereoPanner() : null;
      if (t2Pan) {
        t2Pan.pan.value = Math.max(-1, Math.min(1, takePan || 0));
        t2Pan.connect(t2Gain);
      }
      t2Gain.connect(offlineCtx.destination);
      const t2Bus = t2Pan || t2Gain;

      let destinationNode = t2Bus;
      if (applyDsp && typeof buildDspChain === 'function') {
        const irBuffer = global.StudioReverbIR
          ? global.StudioReverbIR.createImpulseResponse(offlineCtx, dspState.reverb.model, reverbOptions)
          : null;
        const chain = buildDspChain(offlineCtx, dspState, irBuffer, { offline: true });
        chain.output.connect(t2Bus);
        destinationNode = chain.input;
      }

      const src = offlineCtx.createBufferSource();
      src.buffer = takeBuffer;
      const fadeGain = offlineCtx.createGain();
      scheduleFades(fadeGain.gain, takeStartSec - takeOffsetSec, takeBuffer.duration, fadeInSec, fadeOutSec, fadeCurve);
      src.connect(fadeGain);
      fadeGain.connect(destinationNode);
      src.start(takeStartSec, takeOffsetSec);
    }

    // Track 1 (Karaoke / Backing): untouched by Track 2 DSP -> Track 1 Pan -> Track 1 Gain -> destination
    if (renderBacking) {
      const bSrc = offlineCtx.createBufferSource();
      bSrc.buffer = backingBuffer;
      const bGain = offlineCtx.createGain();
      bGain.gain.value = backingGain ?? 0.75;
      const bPan = typeof offlineCtx.createStereoPanner === 'function' ? offlineCtx.createStereoPanner() : null;
      if (bPan) {
        bPan.pan.value = Math.max(-1, Math.min(1, backingPan || 0));
        bSrc.connect(bPan);
        bPan.connect(bGain);
      } else {
        bSrc.connect(bGain);
      }
      bGain.connect(offlineCtx.destination);
      bSrc.start(0, backingStartOffsetSec);
    }

    // Track 3 (Tanpura) & Track 4 (Tabla) accompaniment
    if (renderAccomp && contentDur > 0) {
      renderAccompaniment(offlineCtx, contentDur);
    }

    const rendered = await offlineCtx.startRendering();
    return encodeWav(rendered, { bitDepth, normalize });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  const api = {
    encodeWav,
    scheduleFades,
    renderAndExportWav,
    triggerDownload
  };

  global.StudioWavExporter = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
