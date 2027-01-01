import Framework7Class from 'framework7/shared/class.js';
import ConstructorMethods from 'framework7/shared/constructor-methods.js';
import { extend } from 'framework7/shared/utils.js';
import './voice-player.css';
import {
  clamp,
  formatVoiceDuration,
  formatVoiceElapsed,
  normalizeWaveform,
} from './voice-utils.js';

const DEFAULT_SPEEDS = [1, 1.25, 1.5, 2];
const LONG_PRESS_MS = 360;
const SWIPE_THRESHOLD = 8;

const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const icon = (name) => `<i class="icon f7-icons" aria-hidden="true">${name}</i>`;

const barMarkup = (value, { interpolated = false, hiddenAtRest = false, density = '' } = {}) =>
  `<span class="voice-player__bar${interpolated ? ' voice-player__bar--interpolated' : ''}${hiddenAtRest ? ' voice-player__bar--rest-hidden' : ''}${density ? ` voice-player__bar--rest-${density}` : ''}" style="--voice-bar-height:${Math.round(value * 100)}%"></span>`;

/* The compact preview reference shows 21 evenly distributed bars at rest.
   Apply the same thinning to every preview source waveform while keeping the
   complete sample set for scrubbing. */
function previewRestIndices(count) {
  const total = Math.max(1, count);
  const visible = Math.min(21, total);
  if (visible === total) return Array.from({ length: total }, (_, index) => index);
  const indices = [];
  for (let step = 0; step < visible; step += 1) {
    indices.push(Math.round((step * (total - 1)) / (visible - 1)));
  }
  return [...new Set(indices)];
}

// At very narrow widths the 21 rest bars no longer fit beside the controls.
// These two groups thin the resting view to 13 bars and then 5 bars without
// touching the 75-bar scrub waveform.
const REST_TIGHT_ORDERS = new Set([1, 3, 7, 9, 11, 13, 17, 19]);
const REST_TIGHTER_ORDERS = new Set([2, 4, 6, 8, 12, 14, 16, 18]);

function waveformBarsMarkup(values, { interpolate = false } = {}) {
  if (!interpolate) return values.map((value) => barMarkup(value)).join('');
  const rest = new Set(previewRestIndices(values.length));
  const restOrder = new Map([...rest].map((index, order) => [index, order]));
  return values
    .map((value, index) => {
      const order = restOrder.get(index);
      const density =
        order === undefined
          ? ''
          : REST_TIGHT_ORDERS.has(order)
            ? 'tight'
            : REST_TIGHTER_ORDERS.has(order)
              ? 'tighter'
              : '';
      const bar = barMarkup(value, { hiddenAtRest: !rest.has(index), density });
      if (index >= values.length - 1) return bar;
      return `${bar}${barMarkup((value + values[index + 1]) / 2, { interpolated: true })}`;
    })
    .join('');
}

const EVENT_NAMES = {
  play: 'Play',
  pause: 'Pause',
  timeupdate: 'TimeUpdate',
  seeking: 'Seeking',
  seeked: 'Seeked',
  scrubstart: 'ScrubStart',
  scrubend: 'ScrubEnd',
  ended: 'Ended',
  speedchange: 'SpeedChange',
  transcriptchange: 'TranscriptChange',
  transcribestart: 'TranscribeStart',
  transcriptready: 'TranscriptReady',
  continue: 'Continue',
  error: 'Error',
  beforedestroy: 'BeforeDestroy',
};

function transcriptCopy({ transcribed, transcribing, transcriptOpen }) {
  if (!transcribed) {
    if (transcribing) {
      return { label: 'Transcribing…', aria: 'Transcribing…', disabled: true, expanded: null };
    }
    return { label: 'Transcribe', aria: 'Transcribe voice message', disabled: false, expanded: null };
  }
  const label = transcriptOpen ? 'Hide text' : 'Show text';
  return {
    label,
    aria: `${label} of the voice message`,
    disabled: false,
    expanded: String(Boolean(transcriptOpen)),
  };
}

export class VoicePlayer extends Framework7Class {
  constructor(app, params = {}) {
    super(params, [app]);

    const player = this;
    player.app = app;
    player.useModulesParams({});
    player.params = extend(
      {
        el: null,
        id: '',
        audioUrl: '',
        duration: 0,
        waveform: [],
        bars: 38,
        speed: 1,
        speeds: DEFAULT_SPEEDS,
        preview: false,
        showSpeed: true,
        showContinue: false,
        showTranscript: true,
        transcript: '',
        transcribed: false,
        transcriptOpen: false,
        transcriptMode: 'toggle',
        transcribeDelay: 600,
        a11y: {},
      },
      params,
    );

    const container =
      typeof player.params.el === 'string' ? document.querySelector(player.params.el) : player.params.el;
    if (!container) return player;
    if (container.f7VoicePlayer) return container.f7VoicePlayer;

    if (player.params.preview) {
      player.params.showSpeed = false;
      player.params.showContinue = params.showContinue !== false;
      player.params.showTranscript = false;
    }
    player.params.speeds = Array.isArray(player.params.speeds) && player.params.speeds.length
      ? player.params.speeds.map(Number).filter((speed) => speed > 0)
      : DEFAULT_SPEEDS;

    player.containerEl = container;
    let root = container.classList.contains('voice-player') ? container : null;
    if (!root) {
      container.innerHTML = VoicePlayer.markup(player.params);
      root = container.querySelector('.voice-player');
    }
    if (!root) return player;

    player.el = root;
    player.audioEl = root.querySelector('.voice-player__audio');
    player.playButton = root.querySelector('[data-voice-action="play"]');
    player.scrubberEl = root.querySelector('[data-voice-scrubber]');
    player.mainEl = root.querySelector('.voice-player__main');
    player.speedButton = root.querySelector('[data-voice-action="speed"]');
    player.continueButton = root.querySelector('[data-voice-action="continue"]');
    player.transcriptButton = root.querySelector('[data-voice-action="transcript"]');
    player.transcriptEl = root.querySelector('.voice-player__transcript');
    player.transcribing = false;
    player.isPlaying = false;
    player.scrubbing = false;
    player.scrubPointerId = null;
    player.manualTime = null;
    player.pendingSeek = null;
    player.transcribeTimer = 0;
    player.activePopover = null;
    player.longPress = null;
    player.swipe = null;
    player.listeners = [];
    player.destroyed = false;
    container.f7VoicePlayer = player;
    root.f7VoicePlayer = player;

    player.bindAudio();
    player.bindControls();
    player.applyParams();
    return player;
  }

  static markup(params = {}) {
    const id = params.id || 'voice';
    const preview = Boolean(params.preview);
    const bars = Math.max(4, Number(params.bars) || 38);
    const duration = Math.max(0, Number(params.duration) || 0);
    const speed = Number(params.speed) || 1;
    const padded = !preview;
    const hasTranscript = Boolean(params.transcript) && !preview && params.showTranscript !== false;
    const inlineTranscript = hasTranscript && params.transcriptMode === 'inline';
    const showSpeed = params.showSpeed !== false && !preview;
    const showContinue = preview && params.showContinue !== false;
    const a11y = params.a11y || {};
    const control = hasTranscript
      ? transcriptCopy({
          transcribed: Boolean(params.transcribed),
          transcribing: false,
          transcriptOpen: Boolean(params.transcriptOpen),
        })
      : null;
    const transcriptId = `voice-transcript-${String(id).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    const waveform = normalizeWaveform(params.waveform, bars);
    const barsMarkup = waveformBarsMarkup(waveform, { interpolate: preview });
    const groupLabel =
      a11y.group || (preview ? 'Recording preview' : params.type === 'sent' ? 'Sent voice message' : 'Received voice message');
    const playLabel = a11y.play || (preview ? 'Play recording' : 'Play voice message');
    const scrubLabel = a11y.scrubber || 'Playback position';
    const progress = styleProgress(0);
    const totalLabel = formatVoiceDuration(duration, { padded });
    const timeMarkup = preview
      ? `${
          showContinue
            ? `<button type="button" class="button button-round button-fill voice-player__continue" data-voice-action="continue" aria-label="Continue recording, ${formatVoiceDuration(duration, { padded: false })}">${icon('plus')}<span data-voice-total>${totalLabel}</span></button>`
            : `<span class="voice-player__total" data-voice-total>${totalLabel}</span>`
        }`
      : `${showSpeed ? `<button type="button" class="button button-round button-fill voice-player__speed" data-voice-action="speed" aria-label="Playback speed ${speed}×. Open speed menu." aria-haspopup="menu" aria-expanded="false">${speed}×</button>` : ''}
        <span class="voice-player__total" data-voice-total>${totalLabel}</span>`;
    const transcriptBody = `<div class="voice-player__transcript${inlineTranscript ? ' voice-player__transcript--inline' : ''}" id="${escapeHtml(transcriptId)}"${inlineTranscript || (params.transcribed && params.transcriptOpen) ? '' : ' hidden'}>${escapeHtml(params.transcript || '').replace(/\n/g, '<br />')}</div>`;
    const transcriptMarkup = !hasTranscript
      ? ''
      : inlineTranscript
        ? transcriptBody
        : `<button type="button" class="button button-round button-small voice-player__transcript-toggle${control.disabled ? ' disabled' : ''}" data-voice-action="transcript" aria-label="${escapeHtml(control.aria)}" aria-controls="${escapeHtml(transcriptId)}"${control.expanded !== null ? ` aria-expanded="${control.expanded}"` : ''}${control.disabled ? ' disabled' : ''}>${control.label}</button>
        ${transcriptBody}`;

    return `<div class="voice-player${preview ? ' voice-player--preview' : ''}${inlineTranscript ? ' voice-player--inline' : ''}" data-voice-id="${escapeHtml(id)}" role="group" aria-label="${escapeHtml(groupLabel)}">
      <div class="voice-player__main">
        <button type="button" class="button button-round button-fill voice-button voice-player__play" data-voice-action="play" aria-label="${escapeHtml(playLabel)}" title="${escapeHtml(playLabel)}">${icon('play_fill')}</button>
        <div class="voice-player__scrubber" data-voice-scrubber role="slider" tabindex="0" aria-label="${escapeHtml(scrubLabel)}" aria-valuemin="0" aria-valuemax="${duration}" aria-valuenow="0" aria-valuetext="${formatVoiceElapsed(0, { padded })} of ${totalLabel}" style="--voice-progress:0%">
          <div class="voice-player__wave-bg" aria-hidden="true">${barsMarkup}</div>
          <div class="voice-player__wave-fg" aria-hidden="true">${barsMarkup}</div>
          <span class="voice-player__playhead" aria-hidden="true" hidden></span>
        </div>
        <div class="voice-player__time">
          ${timeMarkup}
          <span class="voice-player__elapsed" data-voice-elapsed aria-hidden="true">${formatVoiceElapsed(0, { padded })}</span>
        </div>
      </div>
      ${transcriptMarkup}
      <audio class="voice-player__audio voice-audio" preload="metadata" src="${escapeHtml(params.audioUrl || '')}" aria-hidden="true"></audio>
    </div>`;
  }

  _emit(name, ...args) {
    const suffix = EVENT_NAMES[name] || name;
    this.emit(`local::${name} voicePlayer${suffix}`, this, ...args);
    this.el?.dispatchEvent(
      new CustomEvent(`voiceplayer:${name}`, {
        bubbles: true,
        detail: { player: this, args },
      }),
    );
  }

  _on(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler, options));
  }

  bindAudio() {
    const player = this;
    const audio = player.audioEl;
    if (!audio) return;
    player._on(audio, 'play', () => {
      player.isPlaying = true;
      player.updatePlayButton(true);
      player._emit('play');
    });
    player._on(audio, 'pause', () => {
      player.isPlaying = false;
      player.updatePlayButton(false);
      player.closeSpeedPopover();
      player._emit('pause');
    });
    player._on(audio, 'timeupdate', () => {
      player.updateProgressUI();
      player._emit('timeupdate', player.getCurrentTime());
    });
    player._on(audio, 'seeking', () => {
      player.updateProgressUI();
      player._emit('seeking', player.getCurrentTime());
    });
    player._on(audio, 'seeked', () => {
      player.updateProgressUI();
      player._emit('seeked', player.getCurrentTime());
    });
    player._on(audio, 'loadedmetadata', () => {
      if (player.pendingSeek !== null) {
        const seekTo = player.pendingSeek;
        player.pendingSeek = null;
        player.seek(seekTo, { silent: true });
      }
      player.updateDurationUI();
    });
    player._on(audio, 'durationchange', () => player.updateDurationUI());
    player._on(audio, 'ended', () => {
      player.isPlaying = false;
      player.updatePlayButton(false);
      try {
        audio.currentTime = 0;
      } catch {
        // The media may not have metadata yet; the next play starts from zero.
      }
      player.manualTime = null;
      player.updateProgressUI();
      player._emit('ended');
    });
    player._on(audio, 'error', () => {
      player.isPlaying = false;
      player.updatePlayButton(false);
      player._emit('error', audio.error);
    });
  }

  bindControls() {
    const player = this;
    if (player.playButton) {
      player._on(player.playButton, 'click', (event) => {
        event.preventDefault();
        player.toggle();
      });
      if (!player.params.preview) player.bindLongPress(player.playButton);
    }
    if (player.speedButton) {
      player._on(player.speedButton, 'click', (event) => {
        event.preventDefault();
        player.openSpeedPopover();
      });
      player.bindLongPress(player.speedButton);
    }
    if (player.continueButton) {
      player._on(player.continueButton, 'click', (event) => {
        event.preventDefault();
        player._emit('continue');
      });
    }
    if (player.transcriptButton) {
      player._on(player.transcriptButton, 'click', (event) => {
        event.preventDefault();
        player.handleTranscript();
      });
    }
    player.bindScrubber();
    player.bindSwipe();
  }

  bindScrubber() {
    const player = this;
    const scrubber = player.scrubberEl;
    if (!scrubber) return;

    player._on(scrubber, 'pointerdown', (event) => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (player.scrubbing) return;
      event.preventDefault();
      event.stopPropagation();
      player.scrubbing = true;
      player.scrubPointerId = event.pointerId;
      try {
        scrubber.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is an optimization; window listeners still finish the drag.
      }
      player.el.classList.add('is-scrubbing');
      player.seek(scrubberTimeFromEvent(player, event), { silent: true, keepManual: true });
      player._emit('seeking', player.getCurrentTime());
      player._emit('scrubstart');
      if (player.audioEl?.paused) player.play();
    });
    player._on(scrubber, 'pointermove', (event) => {
      if (!player.scrubbing || event.pointerId !== player.scrubPointerId) return;
      event.preventDefault();
      player.seek(scrubberTimeFromEvent(player, event), { silent: true, keepManual: true });
      player._emit('seeking', player.getCurrentTime());
    });
    const finish = (event) => {
      if (!player.scrubbing || event.pointerId !== player.scrubPointerId) return;
      player.finishScrub();
      if (player.audioEl && player.audioEl.currentTime > 0) player._emit('seeked', player.getCurrentTime());
    };
    player._on(scrubber, 'pointerup', finish);
    player._on(scrubber, 'pointercancel', finish);
    player._on(scrubber, 'lostpointercapture', finish);

    player._on(scrubber, 'keydown', (event) => {
      const duration = player.getDuration() || 1;
      let next = null;
      if (event.key === 'ArrowLeft') next = player.getCurrentTime() - Math.min(5, Math.max(1, duration / 20));
      else if (event.key === 'ArrowRight') next = player.getCurrentTime() + Math.min(5, Math.max(1, duration / 20));
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = duration;
      else if (event.key === 'PageUp') next = player.getCurrentTime() + Math.min(15, duration / 4);
      else if (event.key === 'PageDown') next = player.getCurrentTime() - Math.min(15, duration / 4);
      else if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        player.toggle();
        return;
      }
      if (next === null) return;
      event.preventDefault();
      player.seek(next);
      player._emit('seeked', player.getCurrentTime());
    });
  }

  bindSwipe() {
    const player = this;
    const main = player.mainEl;
    if (!main) return;
    const cancelSwipe = (event) => {
      if (!player.swipe || (event && event.pointerId !== player.swipe.pointerId)) return;
      const wasActive = player.swipe.active;
      player.swipe = null;
      player.el.classList.remove('is-swiping');
      player.manualTime = null;
      if (wasActive) {
        player.updateProgressUI();
        player._emit('seeked', player.getCurrentTime());
      }
    };

    player._on(main, 'pointerdown', (event) => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (event.target.closest('button, [data-voice-scrubber]')) return;
      const duration = player.getDuration();
      if (!duration) return;
      player.swipe = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startTime: player.getCurrentTime(),
        active: false,
        pointerType: event.pointerType,
      };
      try {
        main.setPointerCapture(event.pointerId);
      } catch {
        // Optional; swipes still work while the pointer stays over the bubble.
      }
    });
    player._on(main, 'pointermove', (event) => {
      const swipe = player.swipe;
      if (!swipe || event.pointerId !== swipe.pointerId) return;
      const dx = event.clientX - swipe.startX;
      const dy = event.clientY - swipe.startY;
      if (!swipe.active) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > SWIPE_THRESHOLD) {
          cancelSwipe(event);
          return;
        }
        if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) < Math.abs(dy)) return;
        swipe.active = true;
        player.el.classList.add('is-swiping');
      }
      event.preventDefault();
      const duration = player.getDuration();
      const width = Math.max(1, main.getBoundingClientRect().width);
      const target = clamp(swipe.startTime + (dx / width) * duration, 0, duration);
      player.seek(target, { silent: true, keepManual: true });
      player._emit('seeking', player.getCurrentTime());
    });
    player._on(main, 'pointerup', cancelSwipe);
    player._on(main, 'pointercancel', cancelSwipe);
    player._on(main, 'lostpointercapture', cancelSwipe);
  }

  bindLongPress(button) {
    const player = this;
    const clear = () => {
      const state = player.longPress;
      if (!state || state.button !== button) return;
      window.clearTimeout(state.timer);
      window.removeEventListener('pointerup', state.cancel, true);
      window.removeEventListener('pointercancel', state.cancel, true);
      player.longPress = null;
      button.classList.remove('is-long-pressing');
    };
    player._on(button, 'pointerdown', (event) => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (player.params.preview) return;
      clear();
      const state = {
        button,
        pointerId: event.pointerId,
        timer: 0,
        fired: false,
        cancel: null,
      };
      state.cancel = (endEvent) => {
        if (endEvent.pointerId !== state.pointerId) return;
        clear();
      };
      state.timer = window.setTimeout(() => {
        if (player.longPress !== state) return;
        state.fired = true;
        button.dataset.voiceLongPress = 'true';
        button.classList.add('is-long-pressing');
        player.openSpeedPopover();
        window.clearTimeout(button._voiceLongPressTimer);
        button._voiceLongPressTimer = window.setTimeout(() => {
          delete button.dataset.voiceLongPress;
        }, 900);
      }, LONG_PRESS_MS);
      player.longPress = state;
      window.addEventListener('pointerup', state.cancel, true);
      window.addEventListener('pointercancel', state.cancel, true);
    });
    player._on(button, 'click', (event) => {
      if (button.dataset.voiceLongPress !== 'true') return;
      delete button.dataset.voiceLongPress;
      window.clearTimeout(button._voiceLongPressTimer);
      clear();
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    player._on(button, 'contextmenu', (event) => event.preventDefault());
  }

  applyParams() {
    const player = this;
    const audio = player.audioEl;
    if (!audio) return;
    const speed = player.params.speeds.includes(Number(player.params.speed)) ? Number(player.params.speed) : 1;
    audio.playbackRate = speed;
    player.updateDurationUI();
    player.updatePlayButton(false);
    player.updateTranscriptUI();
    player.updateProgressUI();
  }

  getDuration() {
    const mediaDuration = Number(this.audioEl?.duration);
    if (Number.isFinite(mediaDuration) && mediaDuration > 0) return mediaDuration;
    return Math.max(0, Number(this.params.duration) || 0);
  }

  getCurrentTime() {
    if (this.manualTime !== null) return this.manualTime;
    const current = Number(this.audioEl?.currentTime) || 0;
    return clamp(current, 0, this.getDuration());
  }

  play() {
    const player = this;
    const audio = player.audioEl;
    if (!audio) return Promise.resolve();
    if (audio.ended || (audio.currentTime >= player.getDuration() - 0.01 && player.getDuration() > 0)) {
      try {
        audio.currentTime = 0;
      } catch {
        // Metadata may still be loading.
      }
    }
    let attempt;
    try {
      attempt = audio.play();
    } catch (error) {
      player._emit('error', error);
      return Promise.resolve();
    }
    if (attempt && typeof attempt.catch === 'function') {
      return attempt.catch((error) => {
        player.isPlaying = false;
        player.updatePlayButton(false);
        player._emit('error', error);
      });
    }
    return Promise.resolve();
  }

  pause() {
    try {
      this.audioEl?.pause();
    } catch {
      // The media element may already be torn down.
    }
    return this;
  }

  toggle() {
    if (!this.audioEl) return this;
    if (this.audioEl.paused) this.play();
    else this.pause();
    return this;
  }

  /**
   * Seek to an absolute position. The component manages the drag override so
   * timeupdate events cannot fight a pointer that is still moving.
   */
  seek(seconds, { silent = false, keepManual = false } = {}) {
    const player = this;
    const audio = player.audioEl;
    if (!audio) return;
    const duration = player.getDuration();
    const target = clamp(Number(seconds) || 0, 0, duration);
    player.manualTime = keepManual ? target : null;
    try {
      if (audio.readyState >= 1) {
        audio.currentTime = target;
      } else {
        player.pendingSeek = target;
      }
    } catch {
      player.pendingSeek = target;
    }
    player.updateProgressUI();
    if (!silent) player._emit('seeking', target);
  }

  finishScrub() {
    const wasScrubbing = this.scrubbing;
    this.scrubbing = false;
    this.scrubPointerId = null;
    this.manualTime = null;
    this.el.classList.remove('is-scrubbing');
    this.updateProgressUI();
    if (wasScrubbing) this._emit('scrubend');
  }

  setSpeed(speed, { silent = false } = {}) {
    const player = this;
    const value = Number(speed);
    if (!player.params.speeds.includes(value)) return player;
    player.params.speed = value;
    if (player.audioEl) player.audioEl.playbackRate = value;
    if (player.speedButton) {
      player.speedButton.textContent = `${value}×`;
      player.speedButton.setAttribute('aria-label', `Playback speed ${value}×. Open speed menu.`);
    }
    if (!silent) player._emit('speedchange', value);
    return player;
  }

  updatePlayButton(playing) {
    const button = this.playButton;
    if (!button) return;
    const label = playing
      ? this.params.a11y?.pause || (this.params.preview ? 'Pause recording' : 'Pause voice message')
      : this.params.a11y?.play || (this.params.preview ? 'Play recording' : 'Play voice message');
    button.innerHTML = icon(playing ? 'pause_fill' : 'play_fill');
    button.setAttribute('aria-label', label);
    button.title = label;
    this.el.classList.toggle('is-playing', playing);
    this.updateProgressUI();
  }

  updateProgressUI() {
    const player = this;
    if (!player.scrubberEl) return;
    const duration = player.getDuration();
    const current = player.getCurrentTime();
    const preview = Boolean(player.params.preview);
    const padded = !preview;
    const ratio = duration > 0 ? clamp(current / duration, 0, 1) : 0;
    player.scrubberEl.style.setProperty('--voice-progress', `${ratio * 100}%`);
    player.scrubberEl.setAttribute('aria-valuemin', '0');
    player.scrubberEl.setAttribute('aria-valuemax', String(Math.max(duration, 0.01)));
    player.scrubberEl.setAttribute('aria-valuenow', String(current));
    player.scrubberEl.setAttribute(
      'aria-valuetext',
      `${formatVoiceElapsed(current, { padded })} of ${formatVoiceDuration(duration, { padded })}`,
    );
    const playhead = player.el.querySelector('.voice-player__playhead');
    if (playhead) playhead.hidden = current <= 0.01;
    player.el.querySelectorAll('[data-voice-elapsed]').forEach((label) => {
      label.textContent = formatVoiceElapsed(current, { padded });
    });
  }

  updateDurationUI() {
    const player = this;
    const audio = player.audioEl;
    if (!audio) return;
    const duration = player.getDuration();
    const preview = Boolean(player.params.preview);
    const padded = !preview;
    player.el.querySelectorAll('[data-voice-total]').forEach((label) => {
      label.textContent = formatVoiceDuration(duration, { padded });
    });
    if (player.continueButton) {
      player.continueButton.setAttribute(
        'aria-label',
        `Continue recording, ${formatVoiceDuration(duration, { padded: false })}`,
      );
    }
    player.updateProgressUI();
  }

  updateTranscriptUI() {
    const player = this;
    if (!player.transcriptEl) return;
    if (player.params.transcriptMode === 'inline') {
      player.transcriptEl.hidden = !player.params.transcript;
      return;
    }
    if (!player.transcriptButton) return;
    const control = transcriptCopy({
      transcribed: Boolean(player.params.transcribed),
      transcribing: player.transcribing,
      transcriptOpen: Boolean(player.params.transcriptOpen),
    });
    player.transcriptButton.textContent = control.label;
    player.transcriptButton.setAttribute('aria-label', control.aria);
    player.transcriptButton.disabled = control.disabled;
    player.transcriptButton.classList.toggle('disabled', control.disabled);
    if (control.expanded === null) player.transcriptButton.removeAttribute('aria-expanded');
    else player.transcriptButton.setAttribute('aria-expanded', control.expanded);
    player.transcriptEl.hidden = !(player.params.transcribed && !player.transcribing && player.params.transcriptOpen);
  }

  handleTranscript() {
    const player = this;
    if (!player.params.transcript || !player.transcriptButton) return;
    if (!player.params.transcribed) {
      if (player.transcribing) return;
      player.transcribing = true;
      player.updateTranscriptUI();
      player._emit('transcribestart');
      player.transcribeTimer = window.setTimeout(() => {
        player.transcribeTimer = 0;
        if (player.destroyed) return;
        player.transcribing = false;
        player.params.transcribed = true;
        player.params.transcriptOpen = true;
        player.updateTranscriptUI();
        player._emit('transcriptready');
        player.notifyTranscriptChange();
      }, Math.max(0, Number(player.params.transcribeDelay) || 0));
      return;
    }
    player.params.transcriptOpen = !player.params.transcriptOpen;
    player.updateTranscriptUI();
    player.notifyTranscriptChange();
  }

  notifyTranscriptChange() {
    this._emit('transcriptchange', {
      transcribed: Boolean(this.params.transcribed),
      transcriptOpen: Boolean(this.params.transcriptOpen),
    });
  }

  showTranscript(show = true) {
    if (!this.params.transcript) return this;
    this.params.transcribed = true;
    this.params.transcriptOpen = Boolean(show);
    this.updateTranscriptUI();
    this.notifyTranscriptChange();
    return this;
  }

  setWaveform(values, bars = this.params.bars) {
    const player = this;
    if (!player.el) return player;
    player.params.bars = Math.max(4, Number(bars) || 38);
    player.params.waveform = Array.isArray(values) ? values.slice() : [];
    const markup = waveformBarsMarkup(normalizeWaveform(player.params.waveform, player.params.bars), {
      interpolate: player.params.preview,
    });
    player.el.querySelectorAll('.voice-player__wave-bg, .voice-player__wave-fg').forEach((layer) => {
      layer.innerHTML = markup;
    });
    return player;
  }

  closeSpeedPopover() {
    const player = this;
    if (player.activePopover) {
      const popover = player.activePopover;
      try {
        popover.close();
      } catch {
        // The popover may already be closing.
      }
    }
    if (player.speedButton) player.speedButton.setAttribute('aria-expanded', 'false');
  }

  openSpeedPopover() {
    const player = this;
    if (player.params.preview || !player.params.showSpeed) return;
    player.closeSpeedPopover();
    if (player.activePopover) return;
    const target = player.isPlaying && player.speedButton ? player.speedButton : player.playButton;
    if (!target) return;
    if (target === player.speedButton) player.speedButton.setAttribute('aria-expanded', 'true');
    const currentSpeed = Number(player.params.speed) || 1;
    const options = player.params.speeds
      .map((speed) => {
        const selected = Math.abs(currentSpeed - speed) < 0.001;
        return `<button type="button" class="button voice-speed-option" role="menuitemradio" aria-checked="${selected}" data-voice-speed-option="${speed}">
          <span class="voice-speed-check" aria-hidden="true">${selected ? icon('checkmark') : ''}</span>
          <span>${speed}×</span>
        </button>`;
      })
      .join('');
    let popover;
    popover = player.app.popover.create({
      content: `<div class="popover voice-speed-popover">
        <div class="popover-inner">
          <div class="voice-speed-menu" role="menu" aria-label="Playback speed">${options}</div>
        </div>
      </div>`,
      targetEl: target,
      backdrop: false,
      closeByOutsideClick: true,
      closeOnEscape: true,
      animate: true,
      on: {
        popoverClosed() {
          const focusInside = Boolean(popover.el?.contains(document.activeElement));
          if (player.activePopover === popover) player.activePopover = null;
          if (player.speedButton) player.speedButton.setAttribute('aria-expanded', 'false');
          try {
            popover.destroy();
          } catch {
            // Already removed.
          }
          if (focusInside && !player.destroyed && target.getClientRects().length) {
            window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
          }
        },
      },
    });
    player.activePopover = popover;
    player.bindSpeedMenu(popover);
    popover.open();
    window.requestAnimationFrame(() => {
      if (player.activePopover !== popover || !popover.el) return;
      popover.el
        .querySelector('.voice-speed-option[aria-checked="true"]')
        ?.focus({ preventScroll: true });
    });
  }

  bindSpeedMenu(popover) {
    const player = this;
    const menu = popover.el?.querySelector('.voice-speed-menu');
    if (!menu) return;
    menu.addEventListener('click', (event) => {
      const option = event.target.closest('[data-voice-speed-option]');
      if (!option) return;
      const speed = Number(option.dataset.voiceSpeedOption);
      player.setSpeed(speed);
      player.closeSpeedPopover();
      const focusTarget = player.isPlaying && player.speedButton ? player.speedButton : player.playButton;
      window.requestAnimationFrame(() => focusTarget?.focus({ preventScroll: true }));
    });
    menu.addEventListener('keydown', (event) => {
      const options = Array.from(menu.querySelectorAll('.voice-speed-option'));
      const currentIndex = options.indexOf(document.activeElement);
      let nextIndex = -1;
      if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1 + options.length) % options.length;
      else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + options.length) % options.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = options.length - 1;
      if (nextIndex >= 0) {
        event.preventDefault();
        options[nextIndex]?.focus({ preventScroll: true });
      }
    });
  }

  destroy() {
    const player = this;
    if (player.destroyed) return;
    player._emit('beforedestroy');
    player.destroyed = true;
    window.clearTimeout(player.transcribeTimer);
    if (player.longPress) {
      window.clearTimeout(player.longPress.timer);
      window.removeEventListener('pointerup', player.longPress.cancel, true);
      window.removeEventListener('pointercancel', player.longPress.cancel, true);
      player.longPress = null;
    }
    window.clearTimeout(player.playButton?._voiceLongPressTimer);
    window.clearTimeout(player.speedButton?._voiceLongPressTimer);
    player.closeSpeedPopover();
    try {
      player.audioEl?.pause();
    } catch {
      // Ignore teardown errors.
    }
    player.listeners.forEach((remove) => remove());
    player.listeners = [];
    if (player.audioEl) {
      try {
        player.audioEl.removeAttribute('src');
        player.audioEl.load();
      } catch {
        // Ignore teardown errors.
      }
    }
    if (player.containerEl) delete player.containerEl.f7VoicePlayer;
    if (player.el) delete player.el.f7VoicePlayer;
    if (player.containerEl && player.containerEl !== player.el) player.containerEl.innerHTML = '';
    else if (player.el) player.el.innerHTML = '';
    player.el = null;
    player.containerEl = null;
  }
}

function styleProgress(value) {
  return `${Math.round(clamp(value, 0, 1) * 100)}%`;
}

function pointerTime(player, clientX) {
  const scrubber = player.scrubberEl;
  const rect = scrubber.getBoundingClientRect();
  if (!rect.width) return 0;
  let ratio = (clientX - rect.left) / rect.width;
  if (window.getComputedStyle(scrubber).direction === 'rtl') ratio = 1 - ratio;
  return clamp(ratio, 0, 1) * player.getDuration();
}

function scrubberTimeFromEvent(player, event) {
  return pointerTime(player, event.clientX);
}

const VoicePlayerPlugin = {
  name: 'voicePlayer',
  static: { VoicePlayer },
  create() {
    const app = this;
    app.voicePlayer = ConstructorMethods({
      defaultSelector: '.voice-player',
      constructor: VoicePlayer,
      app,
      domProp: 'f7VoicePlayer',
      addMethods: [
        'play',
        'pause',
        'toggle',
        'seek',
        'setSpeed',
        'setWaveform',
        'showTranscript',
        'openSpeedPopover',
        'closeSpeedPopover',
        'destroy',
      ],
    });
  },
};

export default VoicePlayerPlugin;
