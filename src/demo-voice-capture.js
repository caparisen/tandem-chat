import { clamp, recordedWaveform } from './components/voice-utils.js';

const SAMPLE_RATE = 8000;
const MIN_DURATION = 0.6;
const LEVEL_INTERVAL_MS = 80;

function writeAscii(view, offset, value) {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}

function silentWavBlob(duration) {
  const samples = Math.max(1, Math.ceil(duration * SAMPLE_RATE));
  const dataSize = samples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * UI-first capture adapter used by the demo.
 *
 * It never asks for microphone permission and never raises a device error:
 * elapsed time and a speech-like envelope drive the UI, while snapshots and
 * final notes are silent WAV blobs of the matching duration. Swap this factory
 * for a real microphone adapter implementing the same methods when audio
 * capture is required.
 *
 * Contract: start(), pause(), resume(), snapshot(), finish(), cancel(),
 * getElapsed(), getLevels(). snapshot() leaves the capture resumable; finish()
 * returns the final URL and releases the capture.
 */
export function createDemoVoiceCapture({ onLevel } = {}) {
  let status = 'idle';
  let accumulated = 0;
  let startedAt = 0;
  let ticker = 0;
  let levels = [];
  let previousLevel = 0.42;
  let randomState = (Date.now() % 233280) + 17;

  const random = () => {
    randomState = (randomState * 9301 + 49297) % 233280;
    return randomState / 233280;
  };

  const getElapsed = () => {
    if (status === 'recording') {
      return accumulated + Math.max(0, (performance.now() - startedAt) / 1000);
    }
    return accumulated;
  };

  const emitLevel = () => {
    const elapsed = getElapsed();
    const randomTarget = 0.25 + random() * 0.75;
    const syllables = 0.72 + 0.28 * Math.sin(elapsed * 9.4 + 1.3);
    const target = clamp(randomTarget * syllables, 0.14, 1);
    previousLevel = clamp(previousLevel * 0.36 + target * 0.64, 0.16, 1);
    levels.push(previousLevel);
    onLevel?.(levels.slice());
  };

  const runTicker = () => {
    window.clearInterval(ticker);
    startedAt = performance.now();
    status = 'recording';
    emitLevel();
    ticker = window.setInterval(emitLevel, LEVEL_INTERVAL_MS);
  };

  const pause = () => {
    if (status !== 'recording') return accumulated;
    accumulated += Math.max(0, (performance.now() - startedAt) / 1000);
    window.clearInterval(ticker);
    ticker = 0;
    status = 'paused';
    return accumulated;
  };

  const makeResult = (final) => {
    const duration = Math.max(MIN_DURATION, accumulated);
    const blob = silentWavBlob(duration);
    if (final) {
      status = 'finished';
      window.clearInterval(ticker);
      ticker = 0;
    }
    return {
      url: URL.createObjectURL(blob),
      blob,
      duration,
      waveform: recordedWaveform(levels, 32),
      mimeType: blob.type,
    };
  };

  return {
    async start() {
      if (status !== 'idle') return;
      levels = [];
      accumulated = 0;
      previousLevel = 0.42;
      runTicker();
    },
    async pause() {
      return pause();
    },
    async resume() {
      if (status !== 'paused') return;
      runTicker();
    },
    async snapshot() {
      pause();
      if (status === 'idle' || status === 'cancelled' || status === 'finished') return null;
      return makeResult(false);
    },
    async finish() {
      pause();
      if (status === 'idle' || status === 'cancelled' || status === 'finished') return null;
      return makeResult(true);
    },
    async cancel() {
      window.clearInterval(ticker);
      ticker = 0;
      levels = [];
      accumulated = 0;
      status = 'cancelled';
    },
    getElapsed,
    getLevels: () => levels.slice(),
  };
}
