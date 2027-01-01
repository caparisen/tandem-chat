import Framework7Class from 'framework7/shared/class.js';
import ConstructorMethods from 'framework7/shared/constructor-methods.js';
import { extend } from 'framework7/shared/utils.js';
import './voice-composer.css';
import { formatVoiceClock, liveWaveform } from './voice-utils.js';

const icon = (name) => `<i class="icon f7-icons" aria-hidden="true">${name}</i>`;

// iOS uses continuous corners, not circular CSS border-radius arcs. This is a
// 38×28 Figma-flavored squircle (radius 14, 60% corner smoothing), rendered as
// SVG so the send surface keeps the native corner curvature at every DPR.
const SEND_SURFACE_PATH =
  'M 24 0 c 0.5602 0 3.3611 0 6.3559 1.5259 a 14 14 0 0 1 6.1182 6.1182 c 1.5259 2.9948 1.5259 5.7957 1.5259 6.3559 L 38 14 c 0 0.5602 0 3.3611 -1.5259 6.3559 a 14 14 0 0 1 -6.1182 6.1182 c -2.9948 1.5259 -5.7957 1.5259 -6.3559 1.5259 L 14 28 c -0.5602 0 -3.3611 0 -6.3559 -1.5259 a 14 14 0 0 1 -6.1182 -6.1182 c -1.5259 -2.9948 -1.5259 -5.7957 -1.5259 -6.3559 L 0 14 c 0 -0.5602 0 -3.3611 1.5259 -6.3559 a 14 14 0 0 1 6.1182 -6.1182 c 2.9948 -1.5259 5.7957 -1.5259 6.3559 -1.5259 Z';

const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const DEFAULT_LABELS = {
  more: 'More actions',
  moreTitle: 'More',
  record: 'Record a voice message',
  sendMessage: 'Send message',
  stopRecording: 'Stop recording',
  finishingRecording: 'Finishing recording',
  cancelRecording: 'Cancel recording',
  discardRecording: 'Discard recording',
  sending: 'Sending voice message',
  sendVoice: 'Send voice message',
  playPreview: 'Play recording',
  pausePreview: 'Pause recording',
  preview: 'Recording preview',
  recording: 'Recording voice message',
};

const EVENT_NAMES = {
  more: 'More',
  submit: 'Submit',
  recordstart: 'RecordStart',
  preview: 'Preview',
  resume: 'Resume',
  send: 'Send',
  cancel: 'Cancel',
  hint: 'Hint',
  modechange: 'ModeChange',
  beforedestroy: 'BeforeDestroy',
};

export class VoiceComposer extends Framework7Class {
  constructor(app, params = {}) {
    super(params, [app]);

    const composer = this;
    composer.app = app;
    composer.useModulesParams({});
    composer.params = extend(
      {
        el: null,
        textareaEl: null,
        leadingEl: null,
        leadingIconEl: null,
        actionEl: null,
        actionIconEl: null,
        stageEl: null,
        hintEl: null,
        maxHeight: 132,
        resizePage: false,
        maxDuration: 120,
        holdDelay: 350,
        hintDuration: 2800,
        recordBars: 53,
        hint: '轻点并按住以录制和发送音频',
        capture: null,
        labels: {},
      },
      params,
    );
    composer.params.labels = extend({}, DEFAULT_LABELS, params.labels || {});

    const el = typeof composer.params.el === 'string' ? document.querySelector(composer.params.el) : composer.params.el;
    if (!el) return composer;
    if (el.f7VoiceComposer) return el.f7VoiceComposer;

    composer.el = el;
    composer.textareaEl =
      composer.params.textareaEl || el.querySelector('textarea');
    composer.leadingEl =
      composer.params.leadingEl || el.querySelector('[data-voice-composer-leading]');
    composer.leadingIconEl =
      composer.params.leadingIconEl || composer.leadingEl?.querySelector('.f7-icons, .icon');
    composer.actionEl =
      composer.params.actionEl || el.querySelector('[data-voice-composer-action]');
    composer.actionIconEl =
      composer.params.actionIconEl || composer.actionEl?.querySelector('.f7-icons, .icon');
    composer.stageEl =
      composer.params.stageEl || el.querySelector('[data-voice-composer-stage]');
    composer.hintEl =
      composer.params.hintEl || el.querySelector('[data-voice-composer-hint]');

    if (!composer.textareaEl || !composer.actionEl) return composer;

    if (!composer.stageEl) {
      composer.stageEl = document.createElement('div');
      composer.stageEl.className = 'voice-composer__stage';
      composer.stageEl.setAttribute('data-voice-composer-stage', '');
      composer.stageEl.hidden = true;
      composer.actionEl.parentElement.insertBefore(composer.stageEl, composer.actionEl);
    }
    if (!composer.hintEl) {
      composer.hintEl = document.createElement('span');
      composer.hintEl.className = 'sr-only';
      composer.hintEl.id = `voice-composer-hint-${Math.random().toString(36).slice(2, 8)}`;
      composer.hintEl.setAttribute('data-voice-composer-hint', '');
      composer.hintEl.textContent = composer.params.hint;
      (composer.el.parentElement || composer.el).appendChild(composer.hintEl);
    }
    if (!composer.hintEl.id) composer.hintEl.id = `voice-composer-hint-${Math.random().toString(36).slice(2, 8)}`;
    composer.hintEl.textContent = composer.params.hint;

    composer.sendSurfaceEl = composer.actionEl?.querySelector('.voice-composer__send-surface');
    if (composer.actionEl && !composer.sendSurfaceEl) {
      composer.sendSurfaceEl = document.createElement('span');
      composer.sendSurfaceEl.className = 'voice-composer__send-surface';
      composer.sendSurfaceEl.setAttribute('aria-hidden', 'true');
      composer.sendSurfaceEl.innerHTML = `<svg viewBox="0 0 38 28" aria-hidden="true" focusable="false"><path d="${SEND_SURFACE_PATH}"></path></svg>`;
      composer.actionEl.insertBefore(composer.sendSurfaceEl, composer.actionEl.firstChild);
    }

    const existingMessagebar = app.messagebar.get(el);
    composer._ownsMessagebar = !existingMessagebar;
    composer.messagebar =
      existingMessagebar ||
      app.messagebar.create({
        el,
        textareaEl: composer.textareaEl,
        maxHeight: composer.params.maxHeight,
        resizePage: composer.params.resizePage,
      });
    composer._messagebarChangeHandler = () => composer.refreshAction();
    composer.messagebar.on('change', composer._messagebarChangeHandler);

    composer.mode = 'idle';
    composer.capture = null;
    composer.preview = null;
    composer.previewPlayer = null;
    composer.levels = [];
    composer.elapsed = 0;
    composer.source = '';
    composer.starting = false;
    composer.stopping = false;
    composer.sending = false;
    composer.destroyed = false;
    composer._destroying = false;
    composer._captureToken = 0;
    composer.hold = null;
    composer._ignoreNextClick = false;
    composer._ignoreClickTimer = 0;
    composer.recordTimer = 0;
    composer.previewFocusTimer = 0;
    composer.hintPopover = null;
    composer.hintTimer = 0;
    composer.actionObserver = null;
    composer.listeners = [];
    composer._triggered = new WeakSet();

    el.f7VoiceComposer = composer;
    composer.bindEvents();
    composer.syncActionWidth();
    composer._setMode('idle', { silent: true });
    return composer;
  }

  _emit(name, ...args) {
    if (this._destroying && name !== 'beforedestroy') return;
    const suffix = EVENT_NAMES[name] || name;
    this.emit(`local::${name} voiceComposer${suffix}`, this, ...args);
    this.el?.dispatchEvent(
      new CustomEvent(`voicecomposer:${name}`, {
        bubbles: true,
        detail: { composer: this, args },
      }),
    );
  }

  _on(target, type, handler, options) {
    if (!target) return;
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler, options));
  }

  bindEvents() {
    const composer = this;

    composer._on(composer.textareaEl, 'input', () => composer.refreshAction());
    composer._on(composer.leadingEl, 'click', (event) => composer.handleLeadingClick(event));
    composer._on(composer.actionEl, 'pointerdown', (event) => composer.handleActionPointerDown(event));
    composer._on(composer.actionEl, 'click', (event) => composer.handleActionClick(event));
    composer._on(composer.actionEl, 'keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') composer._ignoreNextClick = false;
    });
    composer._on(composer.actionEl, 'contextmenu', (event) => event.preventDefault());
    composer._on(composer.actionEl, 'selectstart', (event) => event.preventDefault());

    composer._on(window, 'resize', () => composer.syncActionWidth());
    if (typeof window.ResizeObserver === 'function') {
      composer.actionObserver = new ResizeObserver(() => composer.syncActionWidth());
      composer.actionObserver.observe(composer.actionEl);
    }
  }

  syncActionWidth() {
    if (!this.actionEl || !this.el) return;
    const width = this.actionEl.getBoundingClientRect().width;
    if (width > 0) this.el.style.setProperty('--voice-composer-action-width', `${(width / 16).toFixed(4)}rem`);
  }

  hasContent() {
    return Boolean(
      this.textareaEl?.value.trim().length ||
        (this.messagebar && this.messagebar.attachments && this.messagebar.attachments.length),
    );
  }

  refreshAction() {
    if (!this.el || !this.actionEl) return this;
    this.updateLeadingButton();
    this.updateActionButton();
    return this;
  }

  updateLeadingButton() {
    const composer = this;
    const button = composer.leadingEl;
    if (!button) return;
    const cancelable = composer.starting || composer.mode !== 'idle';
    const previewing = composer.mode === 'preview';
    const labels = composer.params.labels;
    const iconName = cancelable ? 'xmark' : 'plus';
    if (composer.leadingIconEl) composer.leadingIconEl.textContent = iconName;
    else button.innerHTML = icon(iconName);
    let label = labels.more;
    let title = labels.moreTitle;
    if (composer.starting || composer.mode === 'recording') {
      label = labels.cancelRecording;
      title = 'Cancel';
    } else if (previewing) {
      label = labels.discardRecording;
      title = 'Discard';
    }
    button.setAttribute('aria-label', label);
    button.title = title;
    if (composer.sending) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
  }

  updateActionButton() {
    const composer = this;
    const button = composer.actionEl;
    if (!button) return;
    const labels = composer.params.labels;
    const hasContent = composer.hasContent();
    const locked = composer.starting || composer.stopping || composer.sending;
    let iconName = 'waveform';
    let label = labels.record;
    let title = composer.params.hint;
    let fill = false;
    let stop = false;
    let sendText = false;
    let describedBy = composer.hintEl?.id || null;

    if (composer.mode === 'recording') {
      iconName = 'stop_fill';
      fill = true;
      stop = true;
      label = composer.stopping ? labels.finishingRecording : labels.stopRecording;
      title = label;
      describedBy = null;
    } else if (composer.mode === 'preview') {
      iconName = 'arrow_up';
      fill = true;
      sendText = true;
      label = labels.sendVoice;
      title = label;
      describedBy = null;
    } else if (hasContent) {
      iconName = 'arrow_up';
      fill = true;
      sendText = true;
      label = labels.sendMessage;
      title = label;
      describedBy = null;
    }

    button.classList.toggle('button-fill', fill);
    button.classList.toggle('voice-composer__action--stop', stop);
    button.classList.toggle('voice-composer__action--send', sendText);
    button.classList.toggle('disabled', locked);
    button.disabled = locked;
    if (composer.stopping || composer.sending) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
    button.setAttribute('aria-label', label);
    button.title = title;
    if (describedBy) button.setAttribute('aria-describedby', describedBy);
    else button.removeAttribute('aria-describedby');
    if (composer.actionIconEl) composer.actionIconEl.textContent = iconName;
    else button.innerHTML = icon(iconName);
    if (composer.stopping || composer.sending) composer.el.setAttribute('aria-busy', 'true');
    else composer.el.removeAttribute('aria-busy');
  }

  _setMode(mode, { silent = false } = {}) {
    const composer = this;
    const previous = composer.mode;
    composer.mode = mode;
    composer.el.classList.toggle('voice-composer--recording', mode === 'recording');
    composer.el.classList.toggle('voice-composer--preview', mode === 'preview');
    composer.el.classList.toggle('is-capturing', mode !== 'idle');
    composer._renderStage();
    composer.refreshAction();
    if (!silent && !composer._destroying && previous !== mode) {
      composer._emit('modechange', { from: previous, to: mode });
    }
  }

  _destroyPreviewPlayer() {
    if (!this.previewPlayer) return;
    this.previewPlayer.destroy();
    this.previewPlayer = null;
    this.el.classList.remove('is-scrubbing-preview');
  }

  _renderStage() {
    const composer = this;
    const mode = composer.mode;
    if (mode !== 'preview') {
      composer._destroyPreviewPlayer();
      if (composer.preview?.url) {
        try {
          URL.revokeObjectURL(composer.preview.url);
        } catch {
          // Already released.
        }
      }
      composer.preview = null;
    }
    composer.textareaEl.hidden = mode !== 'idle';
    composer.stageEl.hidden = mode === 'idle';
    if (mode === 'idle') {
      composer.stageEl.innerHTML = '';
      return;
    }
    if (mode === 'recording') {
      composer.stageEl.innerHTML = composer.recordingMarkup();
      composer.applyRecordingLevels();
      return;
    }
    if (mode === 'preview' && composer.preview) {
      composer.stageEl.innerHTML = `<div class="voice-composer__preview" data-preview-state="ready">
        <div class="voice-composer__capsule voice-composer__capsule--preview" data-voice-composer-player></div>
      </div>`;
      const host = composer.stageEl.querySelector('[data-voice-composer-player]');
      const labels = composer.params.labels;
      composer.previewPlayer = composer.app.voicePlayer.create({
        el: host,
        id: 'voice-composer-preview',
        audioUrl: composer.preview.url,
        duration: composer.preview.duration,
        waveform: composer.preview.waveform,
        preview: true,
        showSpeed: false,
        showContinue: true,
        showTranscript: false,
        type: 'sent',
        a11y: {
          group: labels.preview,
          play: labels.playPreview,
          pause: labels.pausePreview,
          scrubber: 'Playback position',
        },
        on: {
          continue: () => composer.resumeRecording(),
          scrubstart: () => composer.el.classList.add('is-scrubbing-preview'),
          scrubend: () => composer.el.classList.remove('is-scrubbing-preview'),
        },
      });
    }
  }

  recordingMarkup() {
    const labels = this.params.labels;
    const bars = liveWaveform(this.levels, Math.max(8, Number(this.params.recordBars) || 53));
    return `<div class="voice-composer__recording" role="group" aria-label="${escapeHtml(labels.recording)}">
      <div class="voice-composer__capsule voice-composer__capsule--recording">
        <div class="voice-composer__record-waveform" data-record-waveform aria-hidden="true">
          ${bars.map((value) => `<span class="voice-composer__record-bar" style="--voice-bar-height:${Math.round(value * 100)}%"></span>`).join('')}
        </div>
        <span class="voice-composer__record-timer" data-record-timer aria-hidden="true">${formatVoiceClock(this.elapsed)}</span>
      </div>
    </div>`;
  }

  applyRecordingLevels() {
    if (this.mode !== 'recording' || !this.stageEl) return;
    const container = this.stageEl.querySelector('[data-record-waveform]');
    if (!container) return;
    const bars = liveWaveform(this.levels, Math.max(8, Number(this.params.recordBars) || 53));
    const children = container.children;
    if (children.length !== bars.length) {
      container.innerHTML = bars
        .map((value) => `<span class="voice-composer__record-bar" style="--voice-bar-height:${Math.round(value * 100)}%"></span>`)
        .join('');
      return;
    }
    for (let index = 0; index < bars.length; index += 1) {
      children[index].style.setProperty('--voice-bar-height', `${Math.round(bars[index] * 100)}%`);
    }
  }

  updateRecordingTimer() {
    const timer = this.stageEl?.querySelector('[data-record-timer]');
    if (timer) timer.textContent = formatVoiceClock(this.elapsed);
  }

  _startTimer() {
    window.clearInterval(this.recordTimer);
    this.recordTimer = window.setInterval(() => this._tickRecording(), 100);
    this._tickRecording();
  }

  _stopTimer() {
    window.clearInterval(this.recordTimer);
    this.recordTimer = 0;
  }

  _tickRecording() {
    const composer = this;
    if (composer.mode !== 'recording' || !composer.capture || composer.stopping || composer.sending) return;
    const elapsed = Number(composer.capture.getElapsed?.());
    composer.elapsed = Number.isFinite(elapsed) ? elapsed : composer.elapsed;
    composer.updateRecordingTimer();
    if (composer.elapsed >= composer.params.maxDuration) composer.stopToPreview({ reason: 'limit' });
  }

  _setIgnoreClick() {
    const composer = this;
    // A pointer release can synthesize one compatibility click on the red
    // action. Swallow that click, but let the next intentional pointer/key
    // gesture proceed by clearing the flag in its own handler.
    composer._ignoreNextClick = true;
    window.clearTimeout(composer._ignoreClickTimer);
    composer._ignoreClickTimer = window.setTimeout(() => {
      composer._ignoreNextClick = false;
      composer._ignoreClickTimer = 0;
    }, 1500);
  }

  handleActionPointerDown(event) {
    const composer = this;
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    composer._ignoreNextClick = false;
    if (composer.mode !== 'idle' || composer.hasContent() || composer.starting || composer.sending || composer.hold) return;
    event.preventDefault();
    const hold = {
      pointerId: event.pointerId,
      started: false,
      timer: 0,
      onEnd: null,
    };
    hold.onEnd = (endEvent) => composer.finishHold(hold, endEvent);
    composer.hold = hold;
    window.addEventListener('pointerup', hold.onEnd, true);
    window.addEventListener('pointercancel', hold.onEnd, true);
    hold.timer = window.setTimeout(() => {
      hold.timer = 0;
      if (composer.hold !== hold || composer.mode !== 'idle' || composer.hasContent()) return;
      hold.started = true;
      composer.startRecording('hold');
    }, Math.max(0, Number(composer.params.holdDelay) || 0));
  }

  _clearHold() {
    const composer = this;
    const hold = composer.hold;
    if (!hold) return;
    window.clearTimeout(hold.timer);
    window.removeEventListener('pointerup', hold.onEnd, true);
    window.removeEventListener('pointercancel', hold.onEnd, true);
    composer.hold = null;
  }

  finishHold(hold, event) {
    const composer = this;
    if (composer.hold !== hold) return;
    if (event.pointerId !== undefined && event.pointerId !== hold.pointerId) return;
    window.clearTimeout(hold.timer);
    window.removeEventListener('pointerup', hold.onEnd, true);
    window.removeEventListener('pointercancel', hold.onEnd, true);
    composer.hold = null;
    composer._setIgnoreClick();
    const cancelled = event.type === 'pointercancel';
    if (!hold.started) {
      if (!cancelled && composer.mode === 'idle' && !composer.hasContent()) composer.showHint();
      return;
    }
    if (cancelled) {
      composer.cancel();
      return;
    }
    // Once the hold threshold has started recording, lifting the pointer is
    // deliberately inert. It must not click the red stop control, open the
    // preview, send the note or cancel the capture. The recording continues
    // until the user explicitly taps the stop control (or cancels with X).
  }

  handleActionClick(event) {
    const composer = this;
    if (event) {
      event.preventDefault();
      if (composer._ignoreNextClick) {
        composer._ignoreNextClick = false;
        window.clearTimeout(composer._ignoreClickTimer);
        composer._ignoreClickTimer = 0;
        event.stopImmediatePropagation();
        event.stopPropagation();
        return;
      }
    }
    if (composer.starting || composer.stopping || composer.sending) return;
    if (composer.mode === 'idle') {
      if (composer.hasContent()) composer.submit();
      else composer.showHint();
      return;
    }
    if (composer.mode === 'recording') {
      composer.stopToPreview();
      return;
    }
    if (composer.mode === 'preview') composer.sendPreview();
  }

  handleLeadingClick(event) {
    const composer = this;
    if (event) event.preventDefault();
    if (composer.sending) return;
    if (composer.mode === 'idle' && !composer.starting && !composer.capture) {
      composer._emit('more');
      return;
    }
    composer.cancel();
  }

  showHint() {
    const composer = this;
    if (composer.mode !== 'idle' || composer.hasContent() || !composer.actionEl) return;
    composer.closeHint();
    const hint = escapeHtml(composer.params.hint);
    let popover;
    popover = composer.app.popover.create({
      content: `<div class="popover voice-composer-hint-popover" role="tooltip">
        <div class="popover-inner">
          <p class="voice-composer__hint-text">${hint}</p>
        </div>
      </div>`,
      targetEl: composer.actionEl,
      verticalPosition: 'top',
      backdrop: false,
      closeByOutsideClick: true,
      closeOnEscape: true,
      animate: true,
      on: {
        popoverClosed() {
          if (composer.hintPopover === popover) {
            composer.hintPopover = null;
            window.clearTimeout(composer.hintTimer);
            composer.hintTimer = 0;
          }
          try {
            popover.destroy();
          } catch {
            // Already gone.
          }
        },
      },
    });
    composer.hintPopover = popover;
    popover.open();
    composer.hintTimer = window.setTimeout(() => composer.closeHint(), Math.max(600, composer.params.hintDuration));
    composer._emit('hint', { text: composer.params.hint });
  }

  closeHint() {
    const composer = this;
    window.clearTimeout(composer.hintTimer);
    composer.hintTimer = 0;
    const popover = composer.hintPopover;
    composer.hintPopover = null;
    if (!popover) return;
    try {
      popover.close();
    } catch {
      // The popover may already be closing.
    }
  }

  submit() {
    const composer = this;
    if (composer.mode !== 'idle' || composer.starting || composer.sending) return false;
    if (!composer.hasContent()) return false;
    const text = composer.textareaEl.value.trim();
    const attachments = (composer.messagebar?.attachments || []).slice();
    composer._emit('submit', { text, attachments });
    return true;
  }

  async startRecording(source = 'handsfree') {
    const composer = this;
    if (
      composer.mode !== 'idle' ||
      (source === 'hold' && composer.hasContent()) ||
      composer.starting ||
      composer.sending ||
      typeof composer.params.capture !== 'function'
    ) {
      return;
    }
    composer.closeHint();
    if (source !== 'hold') composer._clearHold();
    const token = ++composer._captureToken;
    const capture = composer.params.capture({
      onLevel: (levels) => {
        if (composer.capture !== capture) return;
        composer.levels = Array.isArray(levels) ? levels.slice() : [];
        composer.applyRecordingLevels();
      },
    });
    composer.capture = capture;
    composer.starting = true;
    composer.source = source;
    composer.levels = [];
    composer.elapsed = 0;
    composer.refreshAction();
    try {
      await capture.start();
    } catch {
      if (composer.capture === capture) {
        try {
          await capture.cancel?.();
        } catch {
          // Capture teardown is best-effort.
        }
        if (token === composer._captureToken) composer._teardown();
      }
      return;
    }
    if (token !== composer._captureToken || composer.capture !== capture) {
      try {
        await capture.cancel?.();
      } catch {
        // The capture was already cancelled.
      }
      return;
    }
    composer.starting = false;
    composer.levels =
      typeof capture.getLevels === 'function' && Array.isArray(capture.getLevels())
        ? capture.getLevels().slice()
        : composer.levels;
    const elapsed = Number(capture.getElapsed?.());
    composer.elapsed = Number.isFinite(elapsed) ? elapsed : 0;
    composer._setMode('recording');
    composer._startTimer();
    composer._emit('recordStart', { source });
  }

  async stopToPreview({ reason = 'stop' } = {}) {
    const composer = this;
    if (composer.mode !== 'recording' || composer.stopping || composer.sending) return;
    const capture = composer.capture;
    const token = composer._captureToken;
    composer.stopping = true;
    composer._stopTimer();
    const elapsed = Number(capture.getElapsed?.());
    composer.elapsed = Number.isFinite(elapsed) ? elapsed : composer.elapsed;
    composer.updateRecordingTimer();
    composer.refreshAction();
    let result = null;
    try {
      await capture.pause?.();
      if (token !== composer._captureToken) return;
      result = await capture.snapshot();
    } catch {
      result = null;
    }
    if (token !== composer._captureToken || composer.capture !== capture) return;
    composer.stopping = false;
    if (!result?.url) {
      try {
        await capture.cancel?.();
      } catch {
        // Capture teardown is best-effort.
      }
      composer._teardown();
      return;
    }
    composer.preview = result;
    composer.elapsed = Number(result.duration) || composer.elapsed;
    composer._setMode('preview');
    composer._emit('preview', result, { reason });
    window.clearTimeout(composer.previewFocusTimer);
    composer.previewFocusTimer = window.setTimeout(() => {
      composer.previewFocusTimer = 0;
      if (composer.mode !== 'preview') return;
      composer.previewPlayer?.playButton?.focus({ preventScroll: true });
    }, 0);
  }

  async resumeRecording() {
    const composer = this;
    if (composer.mode !== 'preview' || !composer.preview || composer.sending) return;
    const capture = composer.capture;
    const token = composer._captureToken;
    composer.sending = true;
    composer.previewPlayer?.pause();
    composer.refreshAction();
    try {
      await capture.resume?.();
    } catch {
      if (token === composer._captureToken) {
        composer.sending = false;
        try {
          await capture.cancel?.();
        } catch {
          // Capture teardown is best-effort.
        }
        composer._teardown();
      }
      return;
    }
    if (token !== composer._captureToken || composer.capture !== capture) return;
    composer.sending = false;
    composer.source = 'handsfree';
    composer.stopping = false;
    composer._setMode('recording');
    const elapsed = Number(capture.getElapsed?.());
    composer.elapsed = Number.isFinite(elapsed) ? elapsed : composer.elapsed;
    composer._startTimer();
    composer._emit('resume');
  }

  async sendPreview() {
    const composer = this;
    if (composer.mode !== 'preview' || !composer.preview || composer.sending) return;
    const capture = composer.capture;
    const token = composer._captureToken;
    composer.sending = true;
    composer.previewPlayer?.pause();
    composer.refreshAction();
    let result = null;
    try {
      result = await capture.finish();
    } catch {
      result = null;
    }
    if (token !== composer._captureToken) return;
    if (!result?.url) {
      composer.sending = false;
      try {
        await capture.cancel?.();
      } catch {
        // Capture teardown is best-effort.
      }
      composer._teardown();
      return;
    }
    composer._teardown();
    composer._emit('send', result, { source: 'preview' });
  }

  cancel() {
    const composer = this;
    if (composer.mode === 'idle' && !composer.starting && !composer.capture) return;
    const capture = composer.capture;
    const preview = composer.mode === 'preview' || Boolean(composer.preview);
    try {
      const pending = capture?.cancel?.();
      pending?.catch?.(() => {});
    } catch {
      // Capture teardown is best-effort.
    }
    composer._teardown();
    composer._emit('cancel', { preview });
  }

  _teardown() {
    const composer = this;
    composer._captureToken += 1;
    composer._clearHold();
    composer._stopTimer();
    window.clearTimeout(composer.previewFocusTimer);
    composer.previewFocusTimer = 0;
    composer.capture = null;
    composer.levels = [];
    composer.elapsed = 0;
    composer.source = '';
    composer.starting = false;
    composer.stopping = false;
    composer.sending = false;
    composer._setMode('idle');
  }

  destroy() {
    const composer = this;
    if (composer.destroyed) return;
    composer._emit('beforedestroy');
    composer._destroying = true;
    composer.destroyed = true;
    const capture = composer.capture;
    try {
      const pending = capture?.cancel?.();
      pending?.catch?.(() => {});
    } catch {
      // Capture teardown is best-effort.
    }
    composer._teardown();
    composer.closeHint();
    window.clearTimeout(composer._ignoreClickTimer);
    if (composer.actionObserver) {
      composer.actionObserver.disconnect();
      composer.actionObserver = null;
    }
    composer.listeners.forEach((remove) => remove());
    composer.listeners = [];
    if (composer._ownsMessagebar) {
      try {
        composer.messagebar.destroy();
      } catch {
        // The messagebar may already be destroyed.
      }
    } else {
      composer.messagebar.off('change', composer._messagebarChangeHandler);
    }
    composer.el.classList.remove('is-capturing', 'voice-composer--recording', 'voice-composer--preview');
    composer.textareaEl.hidden = false;
    composer.stageEl.hidden = true;
    composer.stageEl.innerHTML = '';
    composer.sendSurfaceEl?.remove();
    delete composer.el.f7VoiceComposer;
  }
}

const VoiceComposerPlugin = {
  name: 'voiceComposer',
  static: { VoiceComposer },
  create() {
    const app = this;
    app.voiceComposer = ConstructorMethods({
      defaultSelector: '.voice-composer',
      constructor: VoiceComposer,
      app,
      domProp: 'f7VoiceComposer',
      addMethods: [
        'submit',
        'startRecording',
        'stopToPreview',
        'resumeRecording',
        'sendPreview',
        'cancel',
        'refreshAction',
        'destroy',
      ],
    });
  },
};

export default VoiceComposerPlugin;
