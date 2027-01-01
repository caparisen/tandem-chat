/* Shared, dependency-free helpers for the voice components. */

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function fallbackWaveform(count = 32, seed = 7) {
  let value = (Number(seed) || 7) * 9301 + 49297;
  return Array.from({ length: count }, () => {
    value = (value * 9301 + 49297) % 233280;
    return 0.3 + (value / 233280) * 0.58;
  });
}

export function resampleWaveform(values, count = 32) {
  const source = Array.isArray(values) ? values : [];
  const output = [];
  for (let index = 0; index < count; index += 1) {
    if (!source.length) {
      output.push(0);
      continue;
    }
    const start = Math.floor((index / count) * source.length);
    const end = Math.max(start + 1, Math.floor(((index + 1) / count) * source.length));
    let maximum = 0;
    for (let sample = start; sample < Math.min(end, source.length); sample += 1) {
      maximum = Math.max(maximum, Number(source[sample]) || 0);
    }
    output.push(maximum);
  }
  return output;
}

/**
 * Turn arbitrary amplitude data into the fixed-height bar set used by the
 * player. The fallback waveform keeps a message usable even when a stored
 * waveform is missing.
 */
export function normalizeWaveform(values, count = 32, { min = 0.12 } = {}) {
  const source = Array.isArray(values) && values.length ? values : fallbackWaveform(count);
  const samples = source.length === count ? source : resampleWaveform(source, count);
  return samples.map((value) => clamp(Number(value) || min, min, 1));
}

export function recordedWaveform(levels, count = 32) {
  if (!Array.isArray(levels) || !levels.length) return fallbackWaveform(count, 11);
  const samples = resampleWaveform(levels, count);
  const peak = Math.max(...samples, 0.0001);
  return samples.map((value) => clamp(Math.pow(value / peak, 0.65), 0.12, 1));
}

export function liveWaveform(levels, count = 48) {
  const recent = (Array.isArray(levels) ? levels : [])
    .slice(-count)
    .map((value) => clamp(Number(value) || 0, 0, 1));
  const samples = Array.from({ length: count - recent.length }, () => 0).concat(recent);
  const peak = Math.max(...recent, 0.0001);
  return samples.map((value) => (value <= 0 ? 0.12 : clamp(Math.pow(value / peak, 0.62), 0.12, 1)));
}

export function formatVoiceClock(totalSeconds, padded = false) {
  const total = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const minutes = Math.floor(total / 60);
  return `${padded ? String(minutes).padStart(2, '0') : minutes}:${String(total % 60).padStart(2, '0')}`;
}

export function formatVoiceElapsed(seconds = 0, { padded = false } = {}) {
  return formatVoiceClock(Math.max(0, Number(seconds) || 0), padded);
}

export function formatVoiceDuration(seconds = 0, { padded = true } = {}) {
  const value = Number(seconds) || 0;
  if (value <= 0) return padded ? '00:00' : '0:00';
  return formatVoiceClock(Math.max(1, Math.round(value)), padded);
}
