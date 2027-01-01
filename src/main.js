import Framework7 from 'framework7/bundle';
import 'framework7/css/bundle';
import '@codedgar/puppertino/css/puppertino.min.css';
import 'framework7-icons/css/framework7-icons.css';
import './styles.css';

import { EMOJI, LOCATIONS, REPLY_POOLS, VOICE_WAVEFORMS, createInitialMessages } from './data.js';
import { asset, escapeAttr, escapeHtml, formatElapsed, icon, uid } from './lib.js';

const app = new Framework7({
  el: '#app',
  name: 'Tandem',
  theme: 'ios',
  darkMode: 'auto',
  colors: { primary: '#0060c0' },
});

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const cssEscape = (value) =>
  window.CSS && typeof window.CSS.escape === 'function'
    ? window.CSS.escape(String(value))
    : String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');

const MAX_RECORD_SECONDS = 120;
const MAX_VIDEO_SECONDS = 60;
const MAX_ATTACHMENTS = 6;
const SPEEDS = [1, 1.25, 1.5, 2];
const VOICE_BARS = 32;
const RECORD_BARS = 48;
const HOLD_TO_RECORD_MS = 220;
const VOICE_CLICK_SUPPRESSION_MS = 400;
const SILENT_EMPTY_STOP_SECONDS = 0.7;
const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition || null;
const AudioContextApi = window.AudioContext || window.webkitAudioContext || null;
const VIDEO_FALLBACK_POSTER = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#3a3a3c"/><path d="M38 30l30 18-30 18z" fill="#fff"/></svg>',
)}`;

const dom = {
  chatBody: $('#chatBody'),
  messages: $('#messages'),
  textComposer: $('#textComposer'),
  messagebarEl: $('#chatMessagebar'),
  recordPanel: $('#recordPanel'),
  previewPanel: $('#previewPanel'),
  moreBtn: $('#moreBtn'),
  composerInput: $('#composerInput'),
  composerAction: $('#composerAction'),
  composerActionIcon: $('#composerActionIcon'),
  imageInput: $('#imageInput'),
  srLive: $('#srLive'),
};

const desktopMq = window.matchMedia('(min-width: 720px)');
const coarsePointerMq = window.matchMedia('(pointer: coarse)');

let f7Messages = null;
let messagebar = null;
let activeEmojiPopover = null;
let activeSpeedPopover = null;
let activeTranscriptPopover = null;
let activeVoiceErrorPopover = null;
let emojiCaret = null;
let announceTimer = 0;
let composerHold = null;
let suppressVoiceClick = false;
let suppressVoiceClickTimer = 0;
let voiceReleaseBarrier = Promise.resolve();
let composerActionObserver = null;

const attachmentsMeta = new Map();
const attachmentTimers = new Map();

function createVoiceState() {
  return {
    mode: 'idle',
    error: null,
    stream: null,
    recorder: null,
    inputLabel: '',
    chunks: [],
    mimeType: '',
    startedAt: 0,
    elapsed: 0,
    timer: 0,
    speechSupported: Boolean(SpeechRecognitionApi),
    speechUnavailable: false,
    speechStopped: false,
    speechActive: false,
    speechRetries: 0,
    recognition: null,
    preview: null,
    sendTimer: 0,
    editedTranscript: '',
    finalTranscript: '',
    interimTranscript: '',
    audioContext: null,
    mediaSource: null,
    analyser: null,
    levelData: null,
    levelUseFloat: false,
    levelTimer: 0,
    levels: [],
    snapshotBlob: null,
    sending: false,
    discard: false,
  };
}

const state = {
  messages: createInitialMessages(),
  voice: createVoiceState(),
  camera: null,
  replyIndex: 0,
  pending: { showTimer: 0, replyTimer: 0 },
};

function announce(message) {
  window.clearTimeout(announceTimer);
  dom.srLive.textContent = '';
  announceTimer = window.setTimeout(() => {
    dom.srLive.textContent = message;
  }, 30);
}

function toast(message) {
  app.toast
    .create({
      text: escapeHtml(message),
      closeTimeout: 2200,
      destroyOnClose: true,
    })
    .open();
}

function formatText(text = '') {
  return escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`)
    .replace(/\n/g, '<br />');
}

function focusedOnComposer() {
  if (!coarsePointerMq.matches && state.voice.mode === 'idle') {
    dom.composerInput.focus({ preventScroll: true });
  }
}

/* --------------------------------------------------------------------------
   Bubble list — F7 Messages handles rendering, bubbles and auto-layout.
   Only text, voice, and composer-driven media are shown.
   -------------------------------------------------------------------------- */

function getVoiceMessageById(id) {
  if (id === 'preview') return state.voice.preview;
  return state.messages.find((message) => message.kind === 'voice' && message.id === id) || null;
}

function fallbackVoiceWaveform(count = VOICE_BARS, seed = 7) {
  let value = (Number(seed) || 7) * 9301 + 49297;
  return Array.from({ length: count }, () => {
    value = (value * 9301 + 49297) % 233280;
    return 0.3 + (value / 233280) * 0.58;
  });
}

function resampleVoiceWaveform(values, count) {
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

function visibleVoiceWaveform(values, count = VOICE_BARS) {
  const source = Array.isArray(values) && values.length ? values : fallbackVoiceWaveform(count);
  const samples = source.length === count ? source : resampleVoiceWaveform(source, count);
  return samples.map((value) => Math.max(0.12, Math.min(1, Number(value) || 0.12)));
}

function recordedVoiceWaveform(levels, count = VOICE_BARS) {
  if (!Array.isArray(levels) || !levels.length) return fallbackVoiceWaveform(count, 11);
  const samples = resampleVoiceWaveform(levels, count);
  const peak = Math.max(...samples, 0.0001);
  return samples.map((value) =>
    Math.max(0.12, Math.min(1, Math.round(Math.pow(value / peak, 0.65) * 100) / 100)),
  );
}

function liveRecordingWaveform(levels, count = RECORD_BARS) {
  const recent = (Array.isArray(levels) ? levels : []).slice(-count).map((value) => Number(value) || 0);
  const samples = Array.from({ length: count - recent.length }, () => 0).concat(recent);
  const peak = Math.max(...recent, 0.0001);
  return samples.map((value) =>
    value <= 0 ? 0.12 : Math.max(0.12, Math.min(1, Math.pow(value / peak, 0.62))),
  );
}

function waveformBarsMarkup(values, className, count = VOICE_BARS) {
  return visibleVoiceWaveform(values, count)
    .map(
      (value) =>
        `<span class="${className}" style="--voice-bar-height:${Math.round(value * 100)}%"></span>`,
    )
    .join('');
}

function transcriptControlCopy(message) {
  if (!message.transcript) return null;
  if (!message.transcribed) {
    if (message.transcribing) {
      return { label: 'Transcribing…', aria: 'Transcribing…', disabled: true, expanded: null };
    }
    return { label: 'Transcribe', aria: 'Transcribe voice message', disabled: false, expanded: null };
  }
  const label = message.transcriptOpen ? 'Hide text' : 'Show text';
  return {
    label,
    aria: `${label} of the voice message`,
    disabled: false,
    expanded: String(Boolean(message.transcriptOpen)),
  };
}

function formatVoiceClock(totalSeconds, padded = false) {
  const total = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const minutes = Math.floor(total / 60);
  return `${padded ? String(minutes).padStart(2, '0') : minutes}:${String(total % 60).padStart(2, '0')}`;
}

function formatVoiceLength(seconds = 0, { padded = false } = {}) {
  const value = Number(seconds) || 0;
  if (value <= 0) return padded ? '00:00' : '0:00';
  return formatVoiceClock(Math.max(1, Math.round(value)), padded);
}

function formatVoiceElapsed(seconds = 0, { padded = false } = {}) {
  return formatVoiceClock(Math.max(0, Number(seconds) || 0), padded);
}

function isVoicePreviewWrap(wrap) {
  return Boolean(wrap?.classList?.contains('voice-message--preview'));
}

function voiceWaveformLayersMarkup(message) {
  const bars = waveformBarsMarkup(message.waveform, 'voice-bar');
  return `<div class="voice-wave-bg" aria-hidden="true">${bars}</div><div class="voice-wave-fg" aria-hidden="true">${bars}</div><span class="voice-playhead" aria-hidden="true" hidden></span>`;
}

function voiceMessageMarkup(message) {
  const id = message.id;
  const speed = Number(message.speed) || 1;
  const duration = Number(message.duration) || 0;
  const transcriptId = `voice-transcript-${id}`;
  const control = message.transcript ? transcriptControlCopy(message) : null;
  let transcriptButton = '';
  if (control) {
    transcriptButton = `<button type="button" class="button button-round button-small voice-transcript-toggle${control.disabled ? ' disabled' : ''}" data-voice-action="transcript" data-msg-id="${escapeAttr(id)}" aria-label="${escapeAttr(control.aria)}" aria-controls="${escapeAttr(transcriptId)}"${control.expanded !== null ? ` aria-expanded="${control.expanded}"` : ''}${control.disabled ? ' disabled' : ''}>${control.label}</button>`;
  }
  const transcript =
    message.transcript
      ? `<div class="voice-transcript" id="${escapeAttr(transcriptId)}"${message.transcribed && message.transcriptOpen ? '' : ' hidden'}>${formatText(message.transcript)}</div>`
      : '';
  const groupLabel = message.type === 'sent' ? 'Sent voice message' : 'Received voice message';
  return `<div class="voice-message" data-voice-msg="${escapeAttr(id)}" role="group" aria-label="${groupLabel}">
    <div class="voice-player">
      <button type="button" class="button button-round button-fill voice-button voice-play" data-voice-action="play" data-msg-id="${escapeAttr(id)}" aria-label="Play voice message" title="Play">${icon('play_fill')}</button>
      <div class="voice-waveform" data-voice-waveform style="--voice-progress: 0%">
        ${voiceWaveformLayersMarkup(message)}
        <input type="range" class="voice-seek" min="0" max="${duration || 1}" step="0.01" value="0" aria-label="Voice message playback position" aria-valuetext="${formatVoiceElapsed(0, { padded: true })} of ${formatVoiceLength(duration, { padded: true })}" />
      </div>
      <div class="voice-time-slot">
        <button type="button" class="button button-round button-fill voice-speed-pill" data-voice-action="speed" data-msg-id="${escapeAttr(id)}" aria-label="Playback speed ${speed}×. Open speed menu." aria-haspopup="menu" aria-expanded="false">${speed}×</button>
        <span class="voice-total" data-voice-total aria-hidden="true">${formatVoiceLength(duration, { padded: true })}</span>
        <span class="voice-elapsed" data-voice-elapsed aria-hidden="true">00:00</span>
      </div>
    </div>
    ${transcriptButton}
    ${transcript}
    <audio class="voice-audio" preload="metadata" src="${escapeAttr(message.audioUrl)}" aria-hidden="true"></audio>
  </div>`;
}

function previewVoiceMarkup(message, { disabled = false } = {}) {
  const duration = Number(message.duration) || 0;
  const disabledAttr = disabled ? ' disabled' : '';
  const disabledClass = disabled ? ' disabled' : '';
  return `<div class="voice-message voice-message--preview" data-voice-msg="preview" role="group" aria-label="Recording preview">
    <div class="voice-player">
      <button type="button" class="button button-round button-fill voice-button voice-play${disabledClass}" data-voice-action="play" data-msg-id="preview" aria-label="Play voice message" title="Play"${disabledAttr}>${icon('play_fill')}</button>
      <div class="voice-waveform" data-voice-waveform style="--voice-progress: 0%">
        ${voiceWaveformLayersMarkup(message)}
        <input type="range" class="voice-seek" min="0" max="${duration || 1}" step="0.01" value="0" aria-label="Voice message playback position" aria-valuetext="0:00 of ${formatVoiceLength(duration)}"${disabledAttr} />
      </div>
      <div class="voice-time-slot">
        <button type="button" class="button button-round button-fill voice-resume${disabledClass}" data-preview-action="resume" data-voice-resume aria-label="Continue recording, ${formatVoiceLength(duration)}"${disabledAttr}>
          ${icon('plus')}
          <span data-voice-total>${formatVoiceLength(duration)}</span>
        </button>
        <span class="voice-elapsed" data-voice-elapsed aria-hidden="true">0:00</span>
      </div>
    </div>
    <button type="button" class="button button-round button-fill voice-button voice-send${disabledClass}" data-preview-action="send-voice" aria-label="Send voice message" title="Send voice"${disabledAttr}>${icon('arrow_up')}</button>
    <audio class="voice-audio" preload="metadata" src="${escapeAttr(message.audioUrl)}" aria-hidden="true"></audio>
  </div>`;
}
function isTextCluster(message, nextMessage) {
  return Boolean(
    message &&
      nextMessage &&
      !message.isTitle &&
      !nextMessage.isTitle &&
      !message.isTyping &&
      !nextMessage.isTyping &&
      message.kind === 'text' &&
      nextMessage.kind === 'text' &&
      message.type === nextMessage.type,
  );
}

function toF7Message(message) {
  if (message.isTitle) {
    return { isTitle: true, text: escapeHtml(message.text) };
  }
  const result = {
    type: message.type,
    kind: message.kind,
    cssClass: '',
    attrs: { 'data-id': message.id },
  };
  if (message.kind === 'text') {
    result.text = formatText(message.text);
  } else if (message.kind === 'image') {
    result.image = `<img src="${escapeAttr(message.url)}" alt="${escapeAttr(message.alt || 'Shared photo')}" />`;
  } else if (message.kind === 'video') {
    result.cssClass = 'message-media';
    result.text = `<video controls playsinline preload="metadata" src="${escapeAttr(message.videoUrl)}"></video>`;
  } else if (message.kind === 'voice') {
    result.cssClass = 'message-voice';
    result.text = voiceMessageMarkup(message);
  }
  return result;
}

function createMessagesInstance() {
  f7Messages = app.messages.create({
    el: '#messages',
    autoLayout: true,
    newMessagesFirst: false,
    scrollMessages: true,
    scrollMessagesOnEdge: true,
    messages: [],
    firstMessageRule(message, previousMessage) {
      if (message.isTitle || message.isTyping) return false;
      return !isTextCluster(message, previousMessage);
    },
    lastMessageRule(message, nextMessage) {
      if (message.isTitle || message.isTyping) return false;
      return !isTextCluster(message, nextMessage);
    },
    tailMessageRule(message, previousMessage, nextMessage) {
      if (message.isTitle || message.isTyping) return false;
      return !isTextCluster(message, nextMessage);
    },
  });
}

function renderMessages() {
  f7Messages.messages = state.messages.map(toF7Message);
  f7Messages.$el.html('');
  f7Messages.renderMessages();
  f7Messages.layout();
  applyVoiceSpeeds();
  window.requestAnimationFrame(() => {
    f7Messages.scroll(0);
    window.setTimeout(() => f7Messages.scroll(0), 60);
  });
}

function addMessage(message) {
  state.messages.push(message);
  f7Messages.addMessage(toF7Message(message));
  applyVoiceSpeeds();
  if (message.type === 'sent') {
    window.requestAnimationFrame(() => f7Messages.scroll(240));
  }
}

function hideTypingIfVisible() {
  if (f7Messages && dom.messages.querySelector('.message-typing')) f7Messages.hideTyping();
}

function cancelPendingReply() {
  window.clearTimeout(state.pending.showTimer);
  window.clearTimeout(state.pending.replyTimer);
  state.pending = { showTimer: 0, replyTimer: 0 };
  hideTypingIfVisible();
}

const KIND_REPLIES = {
  image: 'Great shot! This is going to be a good weekend.',
  video: 'Love the clip — looks like the perfect spot.',
  location: 'Got the location — looks close!',
};

function buildReply(triggerKind) {
  if (triggerKind === 'voice') {
    return {
      id: uid('m'),
      type: 'received',
      kind: 'voice',
      audioUrl: asset('media/voice-reply.wav'),
      duration: 10.28,
      waveform: VOICE_WAVEFORMS.reply,
      transcript:
        'This sounds perfect. Count me in for Friday. Should I bring the board games and something for breakfast?',
      transcribed: false,
      transcriptOpen: false,
      speed: 1,
    };
  }
  if (KIND_REPLIES[triggerKind]) {
    return { id: uid('m'), type: 'received', kind: 'text', text: KIND_REPLIES[triggerKind] };
  }
  const pool = REPLY_POOLS.maya || REPLY_POOLS.default;
  const text = pool[state.replyIndex % pool.length];
  state.replyIndex += 1;
  return { id: uid('m'), type: 'received', kind: 'text', text };
}

function scheduleReply(triggerKind) {
  cancelPendingReply();
  state.pending.showTimer = window.setTimeout(() => {
    f7Messages.showTyping();
    f7Messages.scroll(200);
  }, 800);
  state.pending.replyTimer = window.setTimeout(() => {
    hideTypingIfVisible();
    addMessage(buildReply(triggerKind));
    state.pending = { showTimer: 0, replyTimer: 0 };
  }, 2000);
}

/* --------------------------------------------------------------------------
   Voice playback — the audio element stays headless; this layer supplies the
   iMessage-style play button, scrubbable waveform, duration and transcript.
   -------------------------------------------------------------------------- */

function voiceMessageContext(element) {
  const wrap = element?.closest?.('.voice-message') || null;
  const message = wrap ? getVoiceMessageById(wrap.dataset.voiceMsg) : null;
  return wrap && message ? { wrap, message, audio: $('.voice-audio', wrap) } : null;
}

function voiceDuration(wrap, audio, message) {
  const mediaDuration = Number(audio?.duration);
  if (Number.isFinite(mediaDuration) && mediaDuration > 0) return mediaDuration;
  return Math.max(0, Number(message?.duration) || 0);
}

function updateVoicePlayButton(wrap, playing) {
  const button = $('[data-voice-action="play"]', wrap);
  if (!button) return;
  const label = playing ? 'Pause voice message' : 'Play voice message';
  button.innerHTML = icon(playing ? 'pause_fill' : 'play_fill');
  button.setAttribute('aria-label', label);
  button.title = label;
  wrap.classList.toggle('is-playing', playing);
  if (!playing) closeSpeedPopover();
  updateVoiceProgressUI(wrap, $('.voice-audio', wrap));
}

function updateVoiceProgressUI(wrap, audio = $('.voice-audio', wrap)) {
  if (!wrap || !audio) return;
  const message = getVoiceMessageById(wrap.dataset.voiceMsg);
  const duration = voiceDuration(wrap, audio, message);
  const current = Math.max(0, Math.min(duration, Number(audio.currentTime) || 0));
  const preview = isVoicePreviewWrap(wrap);
  const padded = !preview;
  const range = $('.voice-seek', wrap);
  const waveform = $('[data-voice-waveform]', wrap);
  if (range) {
    range.max = String(Math.max(duration, 0.01));
    range.value = String(current);
    range.setAttribute(
      'aria-valuetext',
      `${formatVoiceElapsed(current, { padded })} of ${formatVoiceLength(duration, { padded })}`,
    );
  }
  if (waveform) {
    waveform.style.setProperty(
      '--voice-progress',
      `${duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0}%`,
    );
  }
  const playhead = $('.voice-playhead', wrap);
  if (playhead) playhead.hidden = current <= 0.01;
  $$('[data-voice-elapsed]', wrap).forEach((label) => {
    label.textContent = formatVoiceElapsed(current, { padded });
  });
}

function updateVoiceDurationUI(wrap, audio = $('.voice-audio', wrap)) {
  if (!wrap || !audio) return;
  const message = getVoiceMessageById(wrap.dataset.voiceMsg);
  if (message) audio.playbackRate = Number(message.speed) || 1;
  const duration = voiceDuration(wrap, audio, message);
  const padded = !isVoicePreviewWrap(wrap);
  $$('[data-voice-total]', wrap).forEach((label) => {
    label.textContent = formatVoiceLength(duration, { padded });
  });
  const resume = $('[data-voice-resume]', wrap);
  if (resume) resume.setAttribute('aria-label', `Continue recording, ${formatVoiceLength(duration)}`);
  updateVoiceProgressUI(wrap, audio);
}

function applyVoiceSpeeds() {
  $$('.voice-message').forEach((wrap) => {
    const message = getVoiceMessageById(wrap.dataset.voiceMsg);
    if (!message) return;
    const speed = Number(message.speed) || 1;
    const audio = $('.voice-audio', wrap);
    if (audio) audio.playbackRate = speed;
    const speedButton = $('.voice-speed-pill', wrap);
    if (speedButton) {
      speedButton.textContent = `${speed}×`;
      speedButton.setAttribute('aria-label', `Playback speed ${speed}×. Open speed menu.`);
    }
    updateVoiceProgressUI(wrap, audio);
  });
}
function syncTranscriptUI(id) {
  const message = getVoiceMessageById(id);
  const wrap = $(`.voice-message[data-voice-msg="${cssEscape(id)}"]`);
  if (!message || !wrap) return;
  const button = $('[data-voice-action="transcript"]', wrap);
  const transcript = $('.voice-transcript', wrap);
  const control = transcriptControlCopy(message);
  if (button && control) {
    button.textContent = control.label;
    button.setAttribute('aria-label', control.aria);
    button.disabled = control.disabled;
    button.classList.toggle('disabled', control.disabled);
    if (control.expanded === null) button.removeAttribute('aria-expanded');
    else button.setAttribute('aria-expanded', control.expanded);
  }
  if (transcript) transcript.hidden = !(message.transcribed && message.transcriptOpen);
  const body = dom.chatBody;
  const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  try {
    f7Messages.layout();
  } catch {
    // The list may be between renders while an async transcript arrives.
  }
  if (nearBottom) {
    window.requestAnimationFrame(() => f7Messages.scroll(160));
  }
}

function handleVoicePlay(button) {
  const context = voiceMessageContext(button);
  if (!context?.audio) return;
  const { audio, wrap } = context;
  if (audio.paused) {
    if (audio.ended) {
      try {
        audio.currentTime = 0;
      } catch {
        // Seek to the start may be deferred until metadata is ready.
      }
    }
    const attempt = audio.play();
    if (attempt?.catch) {
      attempt.catch(() => {
        updateVoicePlayButton(wrap, false);
        announce('Voice message could not play.');
      });
    }
  } else {
    audio.pause();
  }
}

function closeSpeedPopover() {
  if (!activeSpeedPopover) return;
  const popover = activeSpeedPopover;
  activeSpeedPopover = null;
  try {
    popover.close();
  } catch {
    // The popover may already be closing.
  }
}

function speedMenuMarkup(message) {
  const current = Number(message.speed) || 1;
  const options = SPEEDS.map((speed) => {
    const selected = Math.abs(current - speed) < 0.001;
    return `<button type="button" class="button voice-speed-option" role="menuitemradio" aria-checked="${selected}" data-voice-action="set-speed" data-msg-id="${escapeAttr(message.id)}" data-speed="${speed}">
      <span class="voice-speed-check" aria-hidden="true">${selected ? icon('checkmark') : ''}</span>
      <span>${speed}×</span>
    </button>`;
  }).join('');
  return `<div class="popover voice-speed-popover">
    <div class="popover-inner">
      <div class="voice-speed-menu" role="menu" aria-label="Playback speed">${options}</div>
    </div>
  </div>`;
}

function openSpeedPopover(button) {
  const message = getVoiceMessageById(button.dataset.msgId);
  if (!message) return;
  closeSpeedPopover();
  button.setAttribute('aria-expanded', 'true');
  let popover;
  popover = app.popover.create({
    content: speedMenuMarkup(message),
    targetEl: button,
    backdrop: false,
    closeByOutsideClick: true,
    closeOnEscape: true,
    animate: true,
    on: {
      popoverClosed() {
        const focusInside = Boolean(popover.el?.contains(document.activeElement));
        button.setAttribute('aria-expanded', 'false');
        if (activeSpeedPopover === popover) activeSpeedPopover = null;
        try {
          popover.destroy();
        } catch {
          // Already gone.
        }
        if (focusInside && button.getClientRects().length) {
          window.requestAnimationFrame(() => button.focus({ preventScroll: true }));
        }
      },
    },
  });
  activeSpeedPopover = popover;
  popover.open();
  window.requestAnimationFrame(() => {
    if (activeSpeedPopover !== popover) return;
    $('.voice-speed-option[aria-checked="true"]', popover.el)?.focus({ preventScroll: true });
  });
}

function setVoiceSpeed(button) {
  const message = getVoiceMessageById(button.dataset.msgId);
  const speed = Number(button.dataset.speed);
  if (!message || !SPEEDS.includes(speed)) return;
  message.speed = speed;
  const wrap = $(`.voice-message[data-voice-msg="${cssEscape(message.id)}"]`);
  const audio = wrap ? $('.voice-audio', wrap) : null;
  if (audio) audio.playbackRate = speed;
  const speedButton = wrap ? $('.voice-speed-pill', wrap) : null;
  if (speedButton) {
    speedButton.textContent = `${speed}×`;
    speedButton.setAttribute('aria-label', `Playback speed ${speed}×. Open speed menu.`);
  }
  closeSpeedPopover();
  window.requestAnimationFrame(() => speedButton?.focus({ preventScroll: true }));
  announce(`Playback speed set to ${speed}×.`);
}

function handleVoiceSpeed(button) {
  openSpeedPopover(button);
}

function handleTranscript(button) {
  const message = getVoiceMessageById(button.dataset.msgId);
  if (!message || !message.transcript || message.transcribing) return;
  if (!message.transcribed) {
    message.transcribing = true;
    syncTranscriptUI(message.id);
    const timer = window.setTimeout(() => {
      attachmentTimers.delete(timer);
      message.transcribing = false;
      message.transcribed = true;
      message.transcriptOpen = true;
      syncTranscriptUI(message.id);
      announce('Transcript ready.');
    }, 600);
    attachmentTimers.set(timer, timer);
    return;
  }
  message.transcriptOpen = !message.transcriptOpen;
  syncTranscriptUI(message.id);
  announce(message.transcriptOpen ? 'Transcript shown.' : 'Transcript hidden.');
}

function handleVoiceSeek(input) {
  const context = voiceMessageContext(input);
  if (!context?.audio) return;
  const { audio, wrap, message } = context;
  const duration = voiceDuration(wrap, audio, message);
  if (!duration) return;
  const nextTime = Math.max(0, Math.min(duration, Number(input.value) || 0));
  try {
    audio.currentTime = nextTime;
  } catch {
    // The browser may reject seeking until metadata has loaded.
  }
  updateVoiceProgressUI(wrap, audio);
}

function handleVoiceAction(action, button) {
  if (action === 'play') handleVoicePlay(button);
  else if (action === 'speed') handleVoiceSpeed(button);
  else if (action === 'set-speed') setVoiceSpeed(button);
  else if (action === 'transcript') handleTranscript(button);
}

function onVoiceAudioEvent(event) {
  const audio = event.target;
  if (!(audio instanceof HTMLAudioElement) || !audio.classList.contains('voice-audio')) return;
  const wrap = audio.closest('.voice-message');
  if (!wrap) return;
  if (event.type === 'play') updateVoicePlayButton(wrap, true);
  else if (event.type === 'pause') updateVoicePlayButton(wrap, false);
  else if (event.type === 'timeupdate' || event.type === 'seeking' || event.type === 'seeked') {
    updateVoiceProgressUI(wrap, audio);
  } else if (event.type === 'loadedmetadata' || event.type === 'durationchange') {
    updateVoiceDurationUI(wrap, audio);
  } else if (event.type === 'ended') {
    updateVoicePlayButton(wrap, false);
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore reset errors; playback has already completed.
    }
    updateVoiceProgressUI(wrap, audio);
  }
}

/* --------------------------------------------------------------------------
   Composer — F7 Messagebar handles the input, resizing and attachments.
   More, photo, camera, emoji and location are collapsed behind the + button.
   -------------------------------------------------------------------------- */

function composerHasContent() {
  return Boolean(dom.composerInput.value.trim().length || messagebar?.attachments.length);
}

function updateComposerAction() {
  if (!messagebar) return;
  const mode = state.voice.mode;
  const capturing = mode === 'recording' || mode === 'stopping';
  const previewing = mode === 'preview' || mode === 'sending';
  const hasContent = mode === 'idle' && composerHasContent();
  const button = dom.composerAction;

  button.classList.remove('button-fill', 'voice-button--stop', 'disabled');
  button.disabled = false;
  button.removeAttribute('aria-haspopup');
  button.removeAttribute('aria-expanded');
  button.removeAttribute('aria-controls');
  button.removeAttribute('aria-busy');

  if (capturing) {
    dom.composerActionIcon.textContent = 'stop_fill';
    button.classList.add('button-fill', 'voice-button--stop');
    const label = mode === 'stopping' ? 'Finishing recording' : 'Stop recording and preview';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.removeAttribute('aria-describedby');
    if (mode === 'stopping') {
      button.classList.add('disabled');
      button.disabled = true;
    }
    return;
  }

  if (previewing) {
    dom.composerActionIcon.textContent = 'text_alignleft';
    button.setAttribute('aria-label', 'Edit transcript');
    button.setAttribute('aria-haspopup', 'dialog');
    button.title = 'Transcript';
    button.removeAttribute('aria-describedby');
    if (activeTranscriptPopover) {
      button.setAttribute('aria-expanded', 'true');
      button.setAttribute('aria-controls', 'voiceTranscriptPopover');
    }
    if (mode === 'sending') {
      button.classList.add('disabled');
      button.disabled = true;
    }
    return;
  }

  dom.composerActionIcon.textContent = hasContent ? 'arrow_up' : 'waveform';
  button.classList.toggle('button-fill', hasContent);
  const label = mode === 'connecting' ? 'Waiting for microphone access' : hasContent ? 'Send message' : 'Record a voice message';
  button.setAttribute('aria-label', label);
  if (mode === 'connecting') {
    button.title = 'Waiting for microphone access';
    button.setAttribute('aria-describedby', 'composerHint');
    button.setAttribute('aria-busy', 'true');
  } else if (hasContent) {
    button.title = 'Send message';
    button.removeAttribute('aria-describedby');
  } else {
    button.title = 'Hold to record, or tap to start and stop';
    button.setAttribute('aria-describedby', 'composerHint');
  }
}

function addAttachmentObject({ kind, url, name, thumb }) {
  if (!messagebar) return false;
  if (messagebar.attachments.length >= MAX_ATTACHMENTS) {
    toast(`You can attach up to ${MAX_ATTACHMENTS} items at once.`);
    return false;
  }
  const key = thumb || url;
  messagebar.attachments.push(key);
  attachmentsMeta.set(key, { kind, url, name });
  messagebar.attachmentsShow();
  messagebar.renderAttachments();
  updateComposerAction();
  return true;
}

function clearRemovedAttachment(key) {
  const meta = attachmentsMeta.get(key);
  if (!meta) return;
  attachmentsMeta.delete(key);
  if (meta.kind !== 'video') {
    try {
      URL.revokeObjectURL(meta.url);
    } catch {
      // The URL may already be released.
    }
  }
}

function onAttachmentDelete(bar, attachmentEl, index) {
  const removed = messagebar.attachments[index];
  if (!removed) return;
  messagebar.attachments.splice(index, 1);
  clearRemovedAttachment(removed);
  messagebar.renderAttachments();
  if (!messagebar.attachments.length) messagebar.attachmentsHide();
  updateComposerAction();
}

function onImagePicked() {
  const files = Array.from(dom.imageInput.files || []);
  let added = 0;
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    if (messagebar.attachments.length >= MAX_ATTACHMENTS) {
      toast(`You can attach up to ${MAX_ATTACHMENTS} items at once.`);
      break;
    }
    const url = URL.createObjectURL(file);
    addAttachmentObject({ kind: 'image', url, name: file.name || 'Photo', thumb: url });
    added += 1;
  }
  dom.imageInput.value = '';
  if (added) {
    announce(`${added} photo${added === 1 ? '' : 's'} ready to send.`);
    focusedOnComposer();
  }
}

function sendCurrentTextAndAttachments() {
  if (state.voice.mode !== 'idle' || !messagebar) return;
  const text = dom.composerInput.value.trim();
  const attachments = messagebar.attachments.slice();
  if (!text && !attachments.length) return;

  messagebar.attachments = [];
  messagebar.attachmentsHide();
  messagebar.clear();
  updateComposerAction();

  let lastKind = 'text';
  for (const key of attachments) {
    const meta = attachmentsMeta.get(key);
    attachmentsMeta.delete(key);
    if (!meta) continue;
    if (meta.kind === 'video') {
      addMessage({ id: uid('m'), type: 'sent', kind: 'video', videoUrl: meta.url, name: meta.name });
      lastKind = 'video';
    } else {
      addMessage({ id: uid('m'), type: 'sent', kind: 'image', url: meta.url, alt: meta.name });
      lastKind = 'image';
    }
  }
  if (text) {
    addMessage({ id: uid('m'), type: 'sent', kind: 'text', text });
    lastKind = 'text';
  }
  scheduleReply(lastKind);
  focusedOnComposer();
  announce('Message sent.');
}

function handleActionClick() {
  if (state.voice.mode === 'recording') {
    stopVoiceRecording();
    return;
  }
  if (state.voice.mode === 'preview') {
    if (activeTranscriptPopover) closeVoiceTranscriptPopover();
    else openVoiceTranscriptPopover();
    return;
  }
  if (state.voice.mode !== 'idle') return;
  if (dom.composerInput.value.trim().length || messagebar.attachments.length) sendCurrentTextAndAttachments();
  else startVoiceRecording();
}

/* The composer action is an F7 Button. A quick tap keeps using its native
   click for hands-free recording. Holding the same button starts recording
   immediately, and releasing finishes the capture, as in iOS Messages. */
function suppressNextVoiceClick() {
  suppressVoiceClick = true;
  window.clearTimeout(suppressVoiceClickTimer);
  suppressVoiceClickTimer = window.setTimeout(() => {
    suppressVoiceClick = false;
  }, VOICE_CLICK_SUPPRESSION_MS);
}

function releaseComposerHold(hold) {
  if (!hold) return;
  window.clearTimeout(hold.timer);
  hold.timer = 0;
  if (hold.onPointerEnd) {
    window.removeEventListener('pointerup', hold.onPointerEnd, true);
    window.removeEventListener('pointercancel', hold.onPointerEnd, true);
  }
  if (composerHold === hold) composerHold = null;
}

function finishComposerHold(hold, event) {
  if (composerHold !== hold) return;
  if (event.pointerId !== hold.pointerId) return;
  releaseComposerHold(hold);
  if (!hold.started) return;
  suppressNextVoiceClick();
  const voice = hold.voice;
  if (!voice || state.voice !== voice) return;
  if (event.type === 'pointercancel') {
    cancelVoiceCapture(voice);
    return;
  }
  if (voice.mode === 'connecting') {
    cancelVoiceCapture(voice);
  } else if (voice.mode === 'recording') {
    stopVoiceRecording();
  }
}

function onComposerActionPointerDown(event) {
  if (!event.isPrimary) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (state.voice.mode !== 'idle' || composerHasContent() || composerHold) return;
  suppressVoiceClick = false;
  window.clearTimeout(suppressVoiceClickTimer);
  const hold = {
    pointerId: event.pointerId,
    started: false,
    timer: 0,
    voice: null,
    onPointerEnd: null,
  };
  hold.onPointerEnd = (endEvent) => finishComposerHold(hold, endEvent);
  composerHold = hold;
  window.addEventListener('pointerup', hold.onPointerEnd, true);
  window.addEventListener('pointercancel', hold.onPointerEnd, true);
  hold.timer = window.setTimeout(() => {
    hold.timer = 0;
    if (composerHold !== hold || state.voice.mode !== 'idle' || composerHasContent()) return;
    hold.started = true;
    startVoiceRecording();
    if (state.voice.mode !== 'idle') hold.voice = state.voice;
  }, HOLD_TO_RECORD_MS);
}

function runAfterActions(callback) {
  window.setTimeout(() => callback(), 350);
}

function openLocationActions() {
  let actions;
  const placeButtons = LOCATIONS.map((location) => ({
    text: location.name,
    onClick: () => sendLocationText(location),
  }));
  const params = {
    closeOnEscape: true,
    buttons: [[{ text: 'Send a location', label: true }, ...placeButtons], [{ text: 'Cancel', color: 'red' }]],
  };
  // F7 converts to a popover when targetEl is set on a desktop device. Keep
  // the prototype breakpoint width-based: only request it from 720px up.
  if (desktopMq.matches) {
    params.convertToPopover = true;
    params.targetEl = dom.moreBtn;
  }
  actions = app.actions.create(params);

  actions.open();
}

function sendLocationText(location) {
  const url = `https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lon}#map=15/${location.lat}/${location.lon}`;
  addMessage({
    id: uid('m'),
    type: 'sent',
    kind: 'text',
    text: `📍 ${location.name}\n${location.address}\n${url}`,
  });
  scheduleReply('location');
  announce(`Location shared: ${location.name}`);
}

function openMoreActions() {
  if (state.voice.mode !== 'idle') return;
  if (activeEmojiPopover) activeEmojiPopover.close();
  closeSpeedPopover();
  let actions;
  const params = {
    grid: true,
    closeOnEscape: true,
    buttons: [
      [
        { text: 'Photo Library', icon: icon('photo_fill'), onClick: () => runAfterActions(() => dom.imageInput.click()) },
        { text: 'Camera', icon: icon('camera_fill'), onClick: () => runAfterActions(openCamera) },
        { text: 'Emoji', icon: icon('smiley_fill'), onClick: () => runAfterActions(openEmojiPicker) },
        { text: 'Audio', icon: icon('waveform'), onClick: () => runAfterActions(() => startVoiceRecording()) },
        { text: 'Location', icon: icon('location_fill'), onClick: () => runAfterActions(openLocationActions) },
      ],
    ],
  };
  // A phone-width viewport gets F7's grid Action Sheet; wider viewports get
  // the equivalent Actions popover. Decide by viewport, not by device.
  if (desktopMq.matches) {
    params.convertToPopover = true;
    params.targetEl = dom.moreBtn;
  }
  actions = app.actions.create(params);

  actions.open();
}

/* --------------------------------------------------------------------------
   Emoji popover — F7 Popover supplies the floating surface.
   -------------------------------------------------------------------------- */

function emojiPopoverMarkup() {
  return `<div class="popover emoji-popover">
    <div class="popover-inner">
      <div class="emoji-grid" role="group" aria-label="Emoji">
        ${EMOJI.map((emoji) => `<button type="button" class="emoji-btn" data-emoji="${emoji}" aria-label="Insert ${escapeAttr(emoji)}">${emoji}</button>`).join('')}
      </div>
    </div>
  </div>`;
}

function openEmojiPicker() {
  if (state.voice.mode !== 'idle') return;
  const input = dom.composerInput;
  emojiCaret =
    document.activeElement === input
      ? { start: input.selectionStart ?? input.value.length, end: input.selectionEnd ?? input.value.length }
      : { start: input.value.length, end: input.value.length };
  if (activeEmojiPopover) activeEmojiPopover.close();
  let popover;
  popover = app.popover.create({
    content: emojiPopoverMarkup(),
    targetEl: dom.moreBtn,
    backdrop: !desktopMq.matches,
    closeByOutsideClick: true,
    closeOnEscape: true,
    animate: true,
    on: {
      popoverClosed() {
        if (activeEmojiPopover === popover) activeEmojiPopover = null;
        try {
          popover.destroy();
        } catch {
          // Already gone.
        }
      },
    },
  });
  activeEmojiPopover = popover;
  popover.open();
}

function insertEmoji(emoji) {
  const input = dom.composerInput;
  const start = emojiCaret ? emojiCaret.start : input.value.length;
  const end = emojiCaret ? emojiCaret.end : input.value.length;
  input.value = `${input.value.slice(0, start)}${emoji}${input.value.slice(end)}`;
  const caret = start + emoji.length;
  emojiCaret = { start: caret, end: caret };
  input.focus({ preventScroll: true });
  input.setSelectionRange(caret, caret);
  updateComposerAction();
}

/* --------------------------------------------------------------------------
   Voice recording — browser MediaRecorder + SpeechRecognition.
   Custom UI is limited to the states F7 does not provide.
   -------------------------------------------------------------------------- */

function pickAudioMimeType() {
  if (!window.MediaRecorder?.isTypeSupported) return '';
  return (
    ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) =>
      window.MediaRecorder.isTypeSupported(type),
    ) || ''
  );
}

function micErrorCopy(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return {
      title: 'Microphone access is blocked',
      body: 'Allow microphone access in your browser’s site settings, then try again. Typing and attachments still work.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return { title: 'No microphone found', body: 'Connect a microphone and try again. Typing and attachments still work.' };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return { title: 'Microphone is busy', body: 'Another app is using your microphone. Close it and try again.' };
  }
  return { title: 'Microphone unavailable', body: 'We couldn’t start recording. Check your browser and device settings, then try again.' };
}

function sampleVoiceLevel(voice) {
  if (state.voice !== voice || voice.mode !== 'recording' || !voice.analyser) return;
  const analyser = voice.analyser;
  const data = voice.levelData;
  let sum = 0;
  if (voice.levelUseFloat) {
    analyser.getFloatTimeDomainData(data);
    for (let index = 0; index < data.length; index += 1) sum += data[index] * data[index];
  } else {
    analyser.getByteTimeDomainData(data);
    for (let index = 0; index < data.length; index += 1) {
      const value = (data[index] - 128) / 128;
      sum += value * value;
    }
  }
  const sampled = Math.sqrt(sum / data.length);
  const previous = voice.levels[voice.levels.length - 1] || 0;
  // A short peak-hold release keeps the live waveform legible between syllables.
  voice.levels.push(Math.max(sampled, previous * 0.84));
  updateRecordingWaveform(voice);
}

function startAudioMeter(voice) {
  if (state.voice !== voice || !AudioContextApi || !voice.stream) return;
  try {
    if (!voice.audioContext) {
      const context = new AudioContextApi();
      const source = context.createMediaStreamSource(voice.stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.35;
      source.connect(analyser);
      voice.audioContext = context;
      voice.mediaSource = source;
      voice.analyser = analyser;
      voice.levelUseFloat = typeof analyser.getFloatTimeDomainData === 'function';
      voice.levelData = voice.levelUseFloat
        ? new Float32Array(analyser.fftSize)
        : new Uint8Array(analyser.fftSize);
    }
    const resumed = voice.audioContext.resume?.();
    if (resumed?.catch) resumed.catch(() => {});
    if (!voice.levelTimer) {
      voice.levelTimer = window.setInterval(() => sampleVoiceLevel(voice), 80);
    }
  } catch {
    voice.analyser = null;
    voice.levelData = null;
    voice.levels = [];
  }
}

function stopAudioMeter(voice, close = false) {
  window.clearInterval(voice.levelTimer);
  voice.levelTimer = 0;
  if (!close) return;
  try {
    voice.mediaSource?.disconnect();
    voice.analyser?.disconnect();
    voice.audioContext?.close();
  } catch {
    // The context may already be closed by the browser.
  }
  voice.mediaSource = null;
  voice.analyser = null;
  voice.levelData = null;
  voice.audioContext = null;
}

function releaseCaptureMedia(voice) {
  window.clearInterval(voice.timer);
  voice.timer = 0;
  stopAudioMeter(voice, true);
  if (voice.stream) {
    voice.stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Already stopped.
      }
    });
    voice.stream = null;
  }
}

function detachSpeechRecognition(voice) {
  const recognition = voice.recognition;
  voice.recognition = null;
  voice.speechActive = false;
  if (!recognition) return;
  try {
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    recognition.abort();
  } catch {
    // Recognition may already have ended.
  }
}

function abandonVoice({ revokePreview = true } = {}) {
  const voice = state.voice;
  voice.discard = true;
  closeVoiceTranscriptPopover(false);
  window.clearTimeout(voice.sendTimer);
  window.clearInterval(voice.timer);
  voice.timer = 0;
  const recorder = voice.recorder;
  if (recorder) {
    recorder.ondataavailable = null;
    recorder.onstop = null;
    recorder.onerror = null;
    if (recorder.state !== 'inactive') {
      const stopped = new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          recorder.removeEventListener('stop', finish);
          window.clearTimeout(timer);
          resolve();
        };
        const timer = window.setTimeout(finish, 300);
        recorder.addEventListener('stop', finish, { once: true });
        try {
          recorder.stop();
        } catch {
          finish();
        }
      });
      voiceReleaseBarrier = Promise.allSettled([voiceReleaseBarrier, stopped]).then(() => {});
    }
  }
  detachSpeechRecognition(voice);
  releaseCaptureMedia(voice);
  if (revokePreview && voice.preview?.audioUrl) URL.revokeObjectURL(voice.preview.audioUrl);
  state.voice = createVoiceState();
}

function currentLiveTranscript(voice) {
  return `${voice.finalTranscript || ''} ${voice.interimTranscript || ''}`.replace(/\s+/g, ' ').trim();
}

function setupSpeechRecognition(voice) {
  voice.speechSupported = Boolean(SpeechRecognitionApi);
  if (!SpeechRecognitionApi) return;
  try {
    const recognition = new SpeechRecognitionApi();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      if (state.voice !== voice) return;
      if (voice.mode !== 'recording' && voice.mode !== 'stopping') return;
      let interim = '';
      let finalAdd = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript || '';
        if (result.isFinal) finalAdd += `${text} `;
        else interim += text;
      }
      if (finalAdd.trim()) voice.finalTranscript = `${voice.finalTranscript || ''} ${finalAdd}`.replace(/\s+/g, ' ').trim();
      voice.interimTranscript = interim.trim();
    };
    recognition.onerror = (event) => {
      if (state.voice !== voice) return;
      if (event.error === 'aborted') return;
      if (event.error === 'no-speech') {
        voice.interimTranscript = '';
        return;
      }
      voice.speechUnavailable = true;
    };
    recognition.onend = () => {
      if (state.voice !== voice) return;
      voice.speechActive = false;
      if (
        voice.mode === 'recording' &&
        !voice.speechStopped &&
        !voice.speechUnavailable &&
        voice.recognition === recognition &&
        voice.speechRetries < 2
      ) {
        voice.speechRetries += 1;
        window.setTimeout(() => {
          if (state.voice === voice && voice.mode === 'recording' && voice.recognition === recognition) {
            try {
              recognition.start();
              voice.speechActive = true;
            } catch {
              voice.speechUnavailable = true;
            }
          }
        }, 180);
      }
    };
    voice.recognition = recognition;
    recognition.start();
    voice.speechActive = true;
  } catch {
    voice.speechUnavailable = true;
    voice.recognition = null;
    voice.speechActive = false;
  }
}

function updateRecordingTimer(voice) {
  if (state.voice !== voice || voice.mode !== 'recording') return;
  voice.elapsed = Math.min(MAX_RECORD_SECONDS, (performance.now() - voice.startedAt) / 1000);
  const timer = $('#recordTimer');
  if (timer) timer.textContent = formatElapsed(voice.elapsed);
  if (voice.elapsed >= MAX_RECORD_SECONDS) stopVoiceRecording();
}

function recordWaveformMarkup(levels = []) {
  return liveRecordingWaveform(levels)
    .map(
      (value) =>
        `<span class="record-bar" style="--voice-bar-height:${Math.round(value * 100)}%"></span>`,
    )
    .join('');
}

function updateRecordingWaveform(voice) {
  const container = $('#recordWaveform');
  if (!container) return;
  const heights = liveRecordingWaveform(voice.levels);
  $$('.record-bar', container).forEach((bar, index) => {
    bar.style.setProperty('--voice-bar-height', `${Math.round((heights[index] || 0.12) * 100)}%`);
  });
}

function renderRecordPanel() {
  const voice = state.voice;
  const stopping = voice.mode === 'stopping';
  dom.recordPanel.innerHTML = `<div class="voice-record voice-record--active" data-record-state="${stopping ? 'stopping' : 'recording'}" role="group" aria-label="${stopping ? 'Finishing recording' : 'Recording voice message'}">
    <div class="voice-capsule voice-capsule--recording">
      <div class="record-waveform" id="recordWaveform" aria-hidden="true">${recordWaveformMarkup(voice.levels)}</div>
      <span class="record-timer" id="recordTimer" aria-hidden="true">${formatElapsed(voice.elapsed)}</span>
    </div>
  </div>`;
}

function autoResizeTranscript() {
  const field = $('#transcriptEdit');
  if (!field) return;
  field.style.height = 'auto';
  field.style.height = `${Math.min(132, Math.max(76, field.scrollHeight))}px`;
  field.style.overflowY = field.scrollHeight > 132 ? 'auto' : 'hidden';
}

function renderPreviewPanel() {
  const voice = state.voice;
  if (!voice.preview) return;
  const sending = voice.mode === 'sending' || voice.sending;
  if (sending) dom.previewPanel.setAttribute('aria-busy', 'true');
  else dom.previewPanel.removeAttribute('aria-busy');
  dom.previewPanel.innerHTML = `<div class="voice-preview" data-preview-state="${sending ? 'sending' : 'ready'}">
    <div class="voice-capsule voice-capsule--preview">${previewVoiceMarkup(voice.preview, { disabled: sending })}</div>
  </div>`;
  applyVoiceSpeeds();
}

function transcriptPopoverMarkup() {
  const voice = state.voice;
  const sending = voice.mode === 'sending' || voice.sending;
  const hasText = Boolean(voice.editedTranscript.trim());
  const sendTextDisabled = sending || !hasText;
  const disabledAttr = sending ? ' disabled' : '';
  return `<div class="popover voice-transcript-popover" id="voiceTranscriptPopover" role="dialog" aria-labelledby="voiceTranscriptTitle">
    <div class="popover-inner">
      <div class="voice-transcript-editor">
        <label class="voice-transcript-title" id="voiceTranscriptTitle" for="transcriptEdit">Transcript</label>
        <textarea id="transcriptEdit" class="p-field p-field-touch transcript-field" placeholder="No speech was recognized. Type it here to send it as text." aria-label="Voice note transcript"${disabledAttr}>${escapeHtml(voice.editedTranscript)}</textarea>
        <div class="voice-transcript-actions">
          <button type="button" class="button button-round button-fill voice-button--quiet voice-action-button" data-preview-action="close-transcript">Done</button>
          <button type="button" class="button button-round button-fill voice-action-button preview-text-action${sendTextDisabled ? ' disabled' : ''}" data-preview-action="send-text"${sendTextDisabled ? ' disabled' : ''}>Send as text</button>
        </div>
      </div>
    </div>
  </div>`;
}

function closeVoiceTranscriptPopover(animate = true) {
  if (!activeTranscriptPopover) return;
  const popover = activeTranscriptPopover;
  activeTranscriptPopover = null;
  try {
    popover.close(animate);
  } catch {
    // The popover may already be closing.
  }
  updateComposerAction();
}

function openVoiceTranscriptPopover() {
  const voice = state.voice;
  if (voice.mode !== 'preview' || !voice.preview || activeTranscriptPopover) return;
  let popover;
  popover = app.popover.create({
    content: transcriptPopoverMarkup(),
    targetEl: dom.messagebarEl,
    verticalPosition: 'top',
    backdrop: !desktopMq.matches,
    closeByOutsideClick: false,
    closeByBackdropClick: false,
    closeOnEscape: true,
    animate: true,
    on: {
      popoverClosed() {
        const focusInside = Boolean(popover.el?.contains(document.activeElement));
        if (activeTranscriptPopover === popover) activeTranscriptPopover = null;
        updateComposerAction();
        try {
          popover.destroy();
        } catch {
          // Already gone.
        }
        if (focusInside && state.voice.mode === 'preview' && dom.composerAction.getClientRects().length) {
          window.requestAnimationFrame(() => dom.composerAction.focus({ preventScroll: true }));
        }
      },
    },
  });
  activeTranscriptPopover = popover;
  updateComposerAction();
  popover.open();
  window.requestAnimationFrame(() => {
    if (activeTranscriptPopover !== popover) return;
    autoResizeTranscript();
    $('#transcriptEdit', popover.el)?.focus({ preventScroll: true });
  });
  announce('Transcript editor opened.');
}

function voiceErrorPopoverMarkup(title, body) {
  return `<div class="popover voice-error-popover" role="alertdialog" aria-labelledby="voiceErrorTitle" aria-describedby="voiceErrorBody">
    <div class="popover-inner">
      <div class="voice-error-content">
        <strong id="voiceErrorTitle">${escapeHtml(title)}</strong>
        <p id="voiceErrorBody">${escapeHtml(body)}</p>
        <div class="voice-error-actions">
          <button type="button" class="button button-round button-fill voice-button--quiet voice-action-button" data-voice-error-action="dismiss">Not now</button>
          <button type="button" class="button button-round button-fill voice-action-button" data-voice-error-action="retry">Try again</button>
        </div>
      </div>
    </div>
  </div>`;
}

function closeVoiceErrorPopover(animate = true) {
  if (!activeVoiceErrorPopover) return;
  const popover = activeVoiceErrorPopover;
  activeVoiceErrorPopover = null;
  try {
    popover.close(animate);
  } catch {
    // The popover may already be closing.
  }
}

function showVoiceError(title, body) {
  closeVoiceTranscriptPopover(false);
  closeVoiceErrorPopover(false);
  let popover;
  popover = app.popover.create({
    content: voiceErrorPopoverMarkup(title, body),
    targetEl: dom.messagebarEl,
    verticalPosition: 'top',
    backdrop: !desktopMq.matches,
    closeByOutsideClick: false,
    closeByBackdropClick: false,
    closeOnEscape: true,
    animate: true,
    on: {
      popoverClosed() {
        const focusInside = Boolean(popover.el?.contains(document.activeElement));
        if (activeVoiceErrorPopover === popover) activeVoiceErrorPopover = null;
        try {
          popover.destroy();
        } catch {
          // Already gone.
        }
        if (focusInside && state.voice.mode === 'idle') {
          window.requestAnimationFrame(() => dom.composerAction.focus({ preventScroll: true }));
        }
      },
    },
  });
  activeVoiceErrorPopover = popover;
  popover.open();
  window.requestAnimationFrame(() => {
    if (activeVoiceErrorPopover !== popover) return;
    $('[data-voice-error-action="retry"]', popover.el)?.focus({ preventScroll: true });
  });
}

function updateComposerMoreButton() {
  const mode = state.voice.mode;
  const cancelable = ['connecting', 'recording', 'stopping', 'preview'].includes(mode);
  const previewing = mode === 'preview';
  const sending = mode === 'sending';
  dom.moreBtn.innerHTML = icon(cancelable || sending ? 'xmark' : 'plus');
  let label = 'More actions';
  let title = 'More';
  if (mode === 'connecting') {
    label = 'Cancel microphone request';
    title = 'Cancel';
  } else if (mode === 'recording' || mode === 'stopping') {
    label = 'Cancel recording';
    title = 'Cancel';
  } else if (previewing) {
    label = 'Discard recording';
    title = 'Discard';
  } else if (sending) {
    label = 'Sending voice message';
    title = 'Sending';
  }
  dom.moreBtn.setAttribute('aria-label', label);
  dom.moreBtn.title = title;
  if (sending) dom.moreBtn.setAttribute('aria-disabled', 'true');
  else dom.moreBtn.removeAttribute('aria-disabled');
}

function renderComposerMode() {
  const mode = state.voice.mode;
  const recordModes = ['recording', 'stopping'];
  const previewModes = ['preview', 'sending'];
  const capturing = recordModes.includes(mode) || previewModes.includes(mode);
  dom.messagebarEl.classList.toggle('is-voice-capturing', capturing);
  dom.composerInput.hidden = capturing;
  dom.recordPanel.hidden = !recordModes.includes(mode);
  dom.previewPanel.hidden = !previewModes.includes(mode);
  if (!recordModes.includes(mode)) dom.recordPanel.innerHTML = '';
  if (!previewModes.includes(mode)) {
    dom.previewPanel.innerHTML = '';
    dom.previewPanel.removeAttribute('aria-busy');
  }
  if (previewModes.includes(mode)) renderPreviewPanel();
  else if (recordModes.includes(mode)) renderRecordPanel();
  if (mode === 'connecting' || mode === 'sending') dom.messagebarEl.setAttribute('aria-busy', 'true');
  else dom.messagebarEl.removeAttribute('aria-busy');
  updateComposerMoreButton();
  updateComposerAction();
}

async function startVoiceRecording() {
  const current = state.voice;
  if (
    current.mode === 'connecting' ||
    current.mode === 'recording' ||
    current.mode === 'stopping' ||
    current.mode === 'sending'
  ) return;
  if (current.mode !== 'idle') {
    abandonVoice({ revokePreview: true });
    renderComposerMode();
  }
  closeVoiceErrorPopover(false);
  if (activeEmojiPopover) activeEmojiPopover.close();
  if (document.activeElement === dom.composerInput) dom.composerInput.blur();
  $$('.voice-audio').forEach((audio) => {
    if (!audio.paused) audio.pause();
  });

  const voice = createVoiceState();
  state.voice = voice;
  voice.mode = 'connecting';
  renderComposerMode();
  announce('Requesting microphone access.');

  if (!navigator.mediaDevices?.getUserMedia) {
    failVoiceCapture(
      voice,
      'Recording needs a secure connection',
      'Open this prototype over HTTPS or localhost in a current browser. You can still type or attach photos.',
    );
    return;
  }
  if (typeof window.MediaRecorder === 'undefined') {
    failVoiceCapture(
      voice,
      'Recording isn’t supported here',
      'This browser can’t create voice notes. Try a current version of Chrome, Edge, Firefox, or Safari.',
    );
    return;
  }

  try {
    await voiceReleaseBarrier;
    if (state.voice !== voice || voice.mode !== 'connecting') return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (state.voice !== voice || voice.mode !== 'connecting') {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    voice.stream = stream;
    voice.inputLabel = stream.getAudioTracks()[0]?.label || '';
    const mimeType = pickAudioMimeType();
    let recorder;
    try {
      recorder = mimeType ? new window.MediaRecorder(stream, { mimeType }) : new window.MediaRecorder(stream);
    } catch {
      recorder = new window.MediaRecorder(stream);
    }
    voice.recorder = recorder;
    voice.mimeType = recorder.mimeType || mimeType || 'audio/webm';
    voice.chunks = [];
    recorder.ondataavailable = (event) => {
      if (state.voice === voice && event.data && event.data.size > 0) voice.chunks.push(event.data);
    };
    recorder.onstop = () => handleRecorderStopped(voice, recorder);
    recorder.onerror = () => {
      if (state.voice !== voice || voice.mode !== 'recording') return;
      failVoiceCapture(
        voice,
        'Recording stopped unexpectedly',
        'The microphone stopped providing audio. Check the selected input device, then try again.',
      );
    };
    setupSpeechRecognition(voice);
    voice.startedAt = performance.now();
    voice.elapsed = 0;
    voice.mode = 'recording';
    recorder.start(200);
    renderComposerMode();
    startAudioMeter(voice);
    voice.timer = window.setInterval(() => updateRecordingTimer(voice), 200);
    window.requestAnimationFrame(() => {
      if (state.voice === voice && voice.mode === 'recording') {
        dom.composerAction.focus({ preventScroll: true });
      }
    });
    announce('Recording started. Stop or release to preview it.');
  } catch (error) {
    if (state.voice !== voice || voice.mode !== 'connecting') return;
    const copy = micErrorCopy(error);
    failVoiceCapture(voice, copy.title, copy.body);
  }
}

function waitForRecorderData(recorder, timeoutMs = 250) {
  return new Promise((resolve) => {
    if (!recorder || recorder.state === 'inactive' || typeof recorder.requestData !== 'function') {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      recorder.removeEventListener('dataavailable', onData);
      resolve();
    };
    const onData = () => finish();
    const timer = window.setTimeout(finish, timeoutMs);
    recorder.addEventListener('dataavailable', onData);
    try {
      recorder.requestData();
    } catch {
      finish();
    }
  });
}

function failVoiceCapture(voice, title, body) {
  if (state.voice !== voice) return;
  abandonVoice({ revokePreview: true });
  renderComposerMode();
  showVoiceError(title, body);
  announce(title);
}

function emptyVoiceCaptureMessage(voice) {
  const device = voice.inputLabel ? ` (${voice.inputLabel})` : '';
  return `The selected microphone${device} opened, but it didn’t produce any audio. Check that it isn’t muted, or choose another input in your system or browser settings, then try again.`;
}

function cancelVoiceCapture(voice, announcement = 'Recording cancelled.') {
  if (state.voice !== voice) return;
  abandonVoice({ revokePreview: true });
  renderComposerMode();
  focusedOnComposer();
  announce(announcement);
}

async function stopVoiceRecording() {
  const voice = state.voice;
  if (voice.mode !== 'recording') return;
  const recorder = voice.recorder;
  if (!recorder || recorder.state === 'inactive') {
    failVoiceCapture(
      voice,
      'Recording stopped unexpectedly',
      'The recorder stopped before the preview could be prepared. Check the selected input device, then try again.',
    );
    return;
  }
  if (typeof recorder.pause !== 'function' || typeof recorder.resume !== 'function') {
    failVoiceCapture(
      voice,
      'Recording preview isn’t available',
      'This browser can’t pause and continue a recording. Try a current version of Chrome, Edge, Safari, or Firefox.',
    );
    return;
  }
  voice.elapsed = Math.min(MAX_RECORD_SECONDS, (performance.now() - voice.startedAt) / 1000);
  voice.mode = 'stopping';
  window.clearInterval(voice.timer);
  voice.timer = 0;
  stopAudioMeter(voice, false);
  detachSpeechRecognition(voice);
  renderComposerMode();
  try {
    if (recorder.state === 'recording') recorder.pause();
  } catch {
    failVoiceCapture(voice, 'The recording couldn’t be previewed', 'Try recording again. Typing and attachments still work.');
    return;
  }
  if (recorder.state !== 'paused') {
    failVoiceCapture(voice, 'The recording couldn’t be previewed', 'Try recording again. Typing and attachments still work.');
    return;
  }
  await waitForRecorderData(recorder);
  if (state.voice !== voice || voice.mode !== 'stopping') return;
  finalizeVoicePreview(voice, recorder);
}

function finalizeVoicePreview(voice, recorder) {
  if (state.voice !== voice || voice.recorder !== recorder || voice.mode !== 'stopping') return;
  const blob = new Blob(voice.chunks, { type: recorder.mimeType || voice.mimeType || 'audio/webm' });
  if (!blob.size) {
    if ((Number(voice.elapsed) || 0) < SILENT_EMPTY_STOP_SECONDS) {
      cancelVoiceCapture(voice);
    } else {
      failVoiceCapture(voice, 'Microphone returned no audio', emptyVoiceCaptureMessage(voice));
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const duration = Math.max(0.2, Math.min(MAX_RECORD_SECONDS, Number(voice.elapsed) || 0.2));
  const transcript = currentLiveTranscript(voice);
  voice.snapshotBlob = blob;
  voice.preview = {
    id: 'preview',
    type: 'sent',
    kind: 'voice',
    audioUrl: url,
    duration,
    waveform: recordedVoiceWaveform(voice.levels),
    transcript,
    transcribed: true,
    transcriptOpen: false,
    speed: 1,
  };
  voice.editedTranscript = transcript;
  voice.mode = 'preview';
  renderComposerMode();
  window.requestAnimationFrame(() => {
    if (state.voice !== voice) return;
    $('.voice-message--preview .voice-play', dom.previewPanel)?.focus({ preventScroll: true });
  });
  announce('Recording ready. Preview it, add more audio, or send.');
}

function resumeVoicePreview() {
  const voice = state.voice;
  if (voice.mode !== 'preview' || !voice.preview) return;
  const recorder = voice.recorder;
  if (!recorder || recorder.state !== 'paused' || typeof recorder.resume !== 'function') {
    announce('This recording can’t be continued in this browser. Send it or discard it.');
    return;
  }
  closeVoiceTranscriptPopover(false);
  $$('.voice-audio', dom.previewPanel).forEach((audio) => audio.pause());
  closeSpeedPopover();
  try {
    recorder.resume();
  } catch {
    announce('The recording could not be resumed.');
    return;
  }
  const oldUrl = voice.preview.audioUrl;
  voice.finalTranscript = voice.editedTranscript.trim();
  voice.interimTranscript = '';
  voice.speechStopped = false;
  voice.speechRetries = 0;
  voice.preview = null;
  voice.snapshotBlob = null;
  voice.sending = false;
  if (oldUrl) URL.revokeObjectURL(oldUrl);
  voice.mode = 'recording';
  voice.startedAt = performance.now() - voice.elapsed * 1000;
  startAudioMeter(voice);
  if (!voice.speechUnavailable) setupSpeechRecognition(voice);
  renderComposerMode();
  window.clearInterval(voice.timer);
  voice.timer = window.setInterval(() => updateRecordingTimer(voice), 200);
  window.requestAnimationFrame(() => {
    if (state.voice !== voice) return;
    dom.composerAction.focus({ preventScroll: true });
  });
  announce('Recording resumed. Stop to preview again.');
}

function discardVoicePreview() {
  if (state.voice.mode !== 'preview') return;
  abandonVoice({ revokePreview: true });
  renderComposerMode();
  focusedOnComposer();
  announce('Voice note discarded.');
}

function handleRecorderStopped(voice, recorder) {
  if (state.voice !== voice || voice.recorder !== recorder) return;
  if (voice.mode !== 'sending') return;
  finalizeVoiceSend(voice, recorder);
}

function finalizeVoiceSend(voice, recorder, { preferSnapshot = false } = {}) {
  if (state.voice !== voice || voice.recorder !== recorder || voice.mode !== 'sending') return;
  window.clearTimeout(voice.sendTimer);
  const type = recorder?.mimeType || voice.mimeType || 'audio/webm';
  let blob = null;
  if (!preferSnapshot) blob = new Blob(voice.chunks, { type });
  if ((!blob || !blob.size) && voice.snapshotBlob?.size) blob = voice.snapshotBlob;
  if (!blob || !blob.size) {
    failVoiceCapture(
      voice,
      'The voice message couldn’t be sent',
      'Try recording it again. Typing and attachments still work.',
    );
    return;
  }
  const finalUrl = URL.createObjectURL(blob);
  const message = {
    id: uid('m'),
    type: 'sent',
    kind: 'voice',
    audioUrl: finalUrl,
    duration: Math.max(0.2, Math.min(MAX_RECORD_SECONDS, Number(voice.elapsed) || 0.2)),
    waveform: recordedVoiceWaveform(voice.levels),
    transcript: voice.editedTranscript.trim(),
    transcribed: true,
    transcriptOpen: false,
    speed: 1,
  };
  dom.previewPanel.removeAttribute('aria-busy');
  abandonVoice({ revokePreview: true });
  renderComposerMode();
  addMessage(message);
  scheduleReply('voice');
  focusedOnComposer();
  announce('Voice message sent.');
}

function sendVoicePreview() {
  const voice = state.voice;
  if (voice.mode !== 'preview' || !voice.preview || voice.sending) return;
  const recorder = voice.recorder;
  closeVoiceTranscriptPopover(false);
  voice.sending = true;
  voice.mode = 'sending';
  voice.speechStopped = true;
  closeSpeedPopover();
  $$('.voice-audio', dom.previewPanel).forEach((audio) => audio.pause());
  renderComposerMode();
  if (!recorder || recorder.state === 'inactive') {
    finalizeVoiceSend(voice, recorder, { preferSnapshot: true });
    return;
  }
  window.clearTimeout(voice.sendTimer);
  voice.sendTimer = window.setTimeout(() => {
    if (state.voice === voice && voice.mode === 'sending') {
      finalizeVoiceSend(voice, recorder, { preferSnapshot: true });
    }
  }, 1500);
  try {
    recorder.stop();
  } catch {
    finalizeVoiceSend(voice, recorder, { preferSnapshot: true });
  }
}


function sendPreviewAsText() {
  const voice = state.voice;
  if (voice.mode !== 'preview' || voice.sending) return;
  const text = voice.editedTranscript.trim();
  if (!text) return;
  abandonVoice({ revokePreview: true });
  renderComposerMode();
  addMessage({ id: uid('m'), type: 'sent', kind: 'text', text });
  scheduleReply('text');
  focusedOnComposer();
  announce('Transcript sent as text.');
}

/* --------------------------------------------------------------------------
   Camera — F7 Sheet for the container, MediaRecorder for video.
   Captured media is added to the F7 Messagebar attachment strip.
   -------------------------------------------------------------------------- */

function cameraErrorCopy(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'Camera access is blocked. Allow camera access in your browser’s site settings, then try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'We couldn’t find a camera on this device. You can choose a photo instead.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your camera is busy in another app. Close that app and try again.';
  }
  return 'We couldn’t start the camera. Check your browser and device settings, then try again.';
}

function cameraSheetHtml() {
  return `<div class="sheet-modal camera-sheet" id="cameraSheet">
    <div class="sheet-modal-inner">
      <div class="page-content camera-content">
        <div class="camera-head">
          <strong>Camera</strong>
          <a href="#" class="link" id="cameraCancelBtn" role="button">Cancel</a>
        </div>
        <div class="camera-stage" id="cameraStage" data-phase="starting" data-mode="photo" data-facing="user">
          <video class="camera-preview" id="cameraPreview" autoplay playsinline muted></video>
          <div class="camera-loading" id="cameraLoading" role="status">Starting camera…</div>
          <div class="camera-error" id="cameraError" hidden>
            <strong>Camera unavailable</strong>
            <p id="cameraErrorText"></p>
            <div class="camera-error-actions">
              <button type="button" class="p-button p-button-touch" id="cameraPickFileBtn">Choose a photo</button>
              <button type="button" class="p-button p-button-touch p-button-primary" id="cameraRetryBtn">Try again</button>
            </div>
          </div>
          <div class="camera-rec-badge" id="cameraRecBadge" hidden>
            <span class="record-dot" aria-hidden="true"></span>
            <span>Recording</span>
            <strong id="cameraTimer">0:00</strong>
          </div>
          <div class="camera-review" id="cameraReview" hidden>
            <img id="cameraReviewImg" alt="Captured photo preview" hidden />
            <video id="cameraReviewVideo" controls playsinline preload="metadata" hidden></video>
          </div>
        </div>
        <div class="camera-controls" id="cameraControls">
          <div class="segmented camera-modes" id="cameraModeSwitch">
            <button type="button" class="button button-small button-fill" data-camera-mode="photo" aria-pressed="true">Photo</button>
            <button type="button" class="button button-small" data-camera-mode="video" aria-pressed="false">Video</button>
          </div>
          <div class="camera-buttons">
            <button type="button" class="p-button p-button-touch" id="cameraSwitchBtn">Flip</button>
            <button type="button" class="camera-shutter" id="cameraShutter" aria-label="Take photo" title="Take photo">
              <span aria-hidden="true"></span>
            </button>
            <button type="button" class="p-button p-button-touch" id="cameraRetakeBtn" hidden>Retake</button>
            <button type="button" class="p-button p-button-touch p-button-primary" id="cameraUseBtn" hidden>Use photo</button>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

function updateCameraUI() {
  const camera = state.camera;
  if (!camera) return;
  const els = camera.els;
  const phase = camera.phase;
  els.stage.dataset.phase = phase;
  els.stage.dataset.mode = camera.mode;
  els.stage.dataset.facing = camera.facing;
  els.loading.hidden = phase !== 'starting';
  els.error.hidden = phase !== 'error';
  els.preview.hidden = phase === 'review';
  els.review.hidden = phase !== 'review';
  els.recBadge.hidden = !camera.recording;
  els.controls.hidden = phase === 'starting' || phase === 'error';
  els.modeSwitch.hidden = phase !== 'live' || Boolean(camera.recording);
  $$('.button[data-camera-mode]', els.modeSwitch).forEach((button) => {
    const active = button.dataset.cameraMode === camera.mode;
    button.classList.toggle('button-fill', active);
    button.setAttribute('aria-pressed', String(active));
  });
  els.shutter.hidden = phase !== 'live';
  els.shutter.disabled = Boolean(camera.saving);
  els.shutter.classList.toggle('is-recording', Boolean(camera.recording));
  els.shutter.setAttribute(
    'aria-label',
    camera.mode === 'photo' ? 'Take photo' : camera.recording ? 'Stop recording video' : 'Start recording video',
  );
  els.shutter.title = els.shutter.getAttribute('aria-label');
  els.switchBtn.hidden = phase !== 'live' || Boolean(camera.recording);
  els.retakeBtn.hidden = phase !== 'review';
  els.useBtn.hidden = phase !== 'review';
  els.useBtn.disabled = Boolean(camera.saving);
  els.useBtn.textContent = camera.reviewKind === 'video' ? 'Use video' : 'Use photo';
  els.reviewImg.hidden = camera.reviewKind !== 'photo';
  els.reviewVideo.hidden = camera.reviewKind !== 'video';
  if (phase === 'error') els.errorText.textContent = camera.error || cameraErrorCopy();
}

function releaseCameraStream(camera) {
  if (!camera) return;
  if (camera.stream) {
    camera.stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Already stopped.
      }
    });
    camera.stream = null;
  }
  if (camera.els?.preview) camera.els.preview.srcObject = null;
}

function disposeCameraReview(camera) {
  if (!camera) return;
  if (camera.reviewUrl) {
    URL.revokeObjectURL(camera.reviewUrl);
    camera.reviewUrl = null;
  }
  camera.reviewBlob = null;
  camera.reviewKind = null;
  if (camera.els?.reviewVideo) {
    try {
      camera.els.reviewVideo.pause();
      camera.els.reviewVideo.removeAttribute('src');
      camera.els.reviewVideo.load();
    } catch {
      // Ignore teardown errors.
    }
  }
  if (camera.els?.reviewImg) camera.els.reviewImg.removeAttribute('src');
  camera.recorder = null;
  camera.chunks = [];
  camera.recording = false;
  camera.saving = false;
}

function cleanupCamera() {
  const camera = state.camera;
  if (!camera) return;
  state.camera = null;
  window.clearInterval(camera.recordTimer);
  camera.recordTimer = 0;
  camera.discard = true;
  if (camera.recorder && camera.recorder.state !== 'inactive') {
    try {
      camera.recorder.stop();
    } catch {
      // Recorder already stopped.
    }
  }
  releaseCameraStream(camera);
  disposeCameraReview(camera);
}

function closeCamera() {
  const camera = state.camera;
  if (!camera) return;
  if (camera.sheet) camera.sheet.close();
  else cleanupCamera();
}

function cameraVideoPoster(video) {
  try {
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return VIDEO_FALLBACK_POSTER;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth);
    canvas.height = Math.round(video.videoHeight);
    const context = canvas.getContext('2d');
    if (!context) return VIDEO_FALLBACK_POSTER;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return VIDEO_FALLBACK_POSTER;
  }
}

function setCameraReview(kind, blob) {
  const camera = state.camera;
  if (!camera) return;
  disposeCameraReview(camera);
  const url = URL.createObjectURL(blob);
  camera.reviewUrl = url;
  camera.reviewBlob = blob;
  camera.reviewKind = kind;
  camera.phase = 'review';
  camera.recording = false;
  camera.saving = false;
  releaseCameraStream(camera);
  if (kind === 'photo') {
    camera.els.reviewImg.src = url;
  } else {
    camera.els.reviewVideo.src = url;
    camera.els.reviewVideo.load();
  }
  updateCameraUI();
  announce(kind === 'photo' ? 'Photo captured. Review it, then use it or retake.' : 'Video captured. Review it, then use it or retake.');
}

function cameraCapturePhoto() {
  const camera = state.camera;
  if (!camera || camera.phase !== 'live' || camera.saving) return;
  const video = camera.els.preview;
  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 960;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    toast('This browser couldn’t capture the photo.');
    return;
  }
  if (camera.facing === 'user') {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(video, 0, 0, width, height);
  camera.saving = true;
  updateCameraUI();
  canvas.toBlob(
    (blob) => {
      if (state.camera !== camera) return;
      camera.saving = false;
      if (!blob) {
        updateCameraUI();
        toast('The photo couldn’t be captured. Try again.');
        return;
      }
      setCameraReview('photo', blob);
    },
    'image/jpeg',
    0.92,
  );
}

function pickVideoMimeType() {
  if (!window.MediaRecorder?.isTypeSupported) return '';
  return (
    ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((type) =>
      window.MediaRecorder.isTypeSupported(type),
    ) || ''
  );
}

function updateCameraTimer() {
  const camera = state.camera;
  if (!camera || !camera.recording) return;
  camera.recordElapsed = Math.min(MAX_VIDEO_SECONDS, (performance.now() - camera.recordStartedAt) / 1000);
  if (camera.els.timer) camera.els.timer.textContent = formatElapsed(camera.recordElapsed);
  if (camera.recordElapsed >= MAX_VIDEO_SECONDS) stopCameraVideo();
}

function startCameraVideo() {
  const camera = state.camera;
  if (!camera || !camera.stream || camera.recording) return;
  if (typeof window.MediaRecorder === 'undefined') {
    toast('Video recording isn’t supported in this browser. Try Photo instead.');
    return;
  }
  let recorder;
  try {
    const mimeType = pickVideoMimeType();
    recorder = mimeType ? new window.MediaRecorder(camera.stream, { mimeType }) : new window.MediaRecorder(camera.stream);
  } catch {
    toast('Video recording isn’t available with this camera. Try Photo instead.');
    return;
  }
  camera.recorder = recorder;
  camera.chunks = [];
  camera.recording = true;
  camera.discard = false;
  camera.recordStartedAt = performance.now();
  camera.recordElapsed = 0;
  recorder.ondataavailable = (event) => {
    if (state.camera === camera && event.data && event.data.size > 0) camera.chunks.push(event.data);
  };
  recorder.onstop = () => {
    window.clearInterval(camera.recordTimer);
    camera.recordTimer = 0;
    camera.recording = false;
    if (state.camera !== camera || camera.discard) return;
    const blob = new Blob(camera.chunks, { type: recorder.mimeType || 'video/webm' });
    if (!blob.size) {
      camera.phase = 'live';
      updateCameraUI();
      toast('The video couldn’t be recorded. Try again.');
      return;
    }
    setCameraReview('video', blob);
  };
  try {
    recorder.start(200);
  } catch {
    camera.recording = false;
    camera.recorder = null;
    toast('Video recording couldn’t start. Try Photo instead.');
    updateCameraUI();
    return;
  }
  camera.els.timer.textContent = '0:00';
  camera.recordTimer = window.setInterval(updateCameraTimer, 200);
  updateCameraUI();
  announce('Recording video. Press the stop button when you are finished.');
}

function stopCameraVideo() {
  const camera = state.camera;
  if (!camera || !camera.recording) return;
  camera.recording = false;
  window.clearInterval(camera.recordTimer);
  camera.recordTimer = 0;
  updateCameraUI();
  if (camera.recorder && camera.recorder.state !== 'inactive') {
    try {
      camera.recorder.stop();
    } catch {
      // Recorder already stopped.
    }
  }
}

function cameraShutterAction() {
  const camera = state.camera;
  if (!camera || camera.phase !== 'live') return;
  if (camera.mode === 'photo') cameraCapturePhoto();
  else if (camera.recording) stopCameraVideo();
  else startCameraVideo();
}

function retakeCamera() {
  const camera = state.camera;
  if (!camera || camera.phase !== 'review') return;
  disposeCameraReview(camera);
  camera.phase = 'live';
  updateCameraUI();
  startCameraStream(camera);
}

function useCameraCapture() {
  const camera = state.camera;
  if (!camera || camera.phase !== 'review' || !camera.reviewBlob) return;
  camera.saving = true;
  updateCameraUI();
  const isVideo = camera.reviewKind === 'video';
  const ext = isVideo ? (camera.reviewBlob.type.includes('mp4') ? 'mp4' : 'webm') : 'jpg';
  const name = `camera-${Date.now()}.${ext}`;
  const url = URL.createObjectURL(camera.reviewBlob);
  const thumb = isVideo ? `${cameraVideoPoster(camera.els.reviewVideo)}#${uid('v')}` : url;
  const added = addAttachmentObject({ kind: isVideo ? 'video' : 'image', url, name, thumb });
  if (!added) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Already released.
    }
    camera.saving = false;
    updateCameraUI();
    return;
  }
  closeCamera();
  focusedOnComposer();
  announce(`${isVideo ? 'Video' : 'Photo'} added to your message.`);
}

function handleCameraModeChange(mode) {
  const camera = state.camera;
  if (!camera || camera.phase !== 'live' || camera.recording) return;
  if (mode !== 'photo' && mode !== 'video') return;
  camera.mode = mode;
  updateCameraUI();
}

function switchCameraFacing() {
  const camera = state.camera;
  if (!camera || camera.phase !== 'live' || camera.recording) return;
  camera.facing = camera.facing === 'user' ? 'environment' : 'user';
  releaseCameraStream(camera);
  startCameraStream(camera);
}

async function startCameraStream(camera) {
  if (!camera || state.camera !== camera) return;
  camera.phase = 'starting';
  camera.error = '';
  updateCameraUI();
  if (!navigator.mediaDevices?.getUserMedia) {
    camera.phase = 'error';
    camera.error = 'Camera access needs a secure connection (HTTPS or localhost) and a current browser. You can choose a photo instead.';
    updateCameraUI();
    return;
  }
  const constraints = { video: { facingMode: camera.facing, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: true };
  let stream = null;
  let lastError = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (error) {
    lastError = error;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: constraints.video, audio: false });
    } catch (fallbackError) {
      lastError = fallbackError;
    }
  }
  if (!stream) {
    if (state.camera !== camera) return;
    camera.phase = 'error';
    camera.error = cameraErrorCopy(lastError);
    updateCameraUI();
    announce('Camera unavailable.');
    return;
  }
  if (state.camera !== camera) {
    stream.getTracks().forEach((track) => track.stop());
    return;
  }
  camera.stream = stream;
  camera.els.preview.srcObject = stream;
  try {
    await camera.els.preview.play();
  } catch {
    // Autoplay can be deferred until the first frame; the UI remains usable.
  }
  if (state.camera !== camera) {
    releaseCameraStream(camera);
    return;
  }
  camera.phase = 'live';
  camera.mode = camera.mode || 'photo';
  camera.error = '';
  updateCameraUI();
  announce('Camera ready.');
}

function openCamera() {
  if (state.camera) return;
  $$('.voice-audio').forEach((audio) => {
    if (!audio.paused) audio.pause();
  });
  let sheet;
  sheet = app.sheet.create({
    content: cameraSheetHtml(),
    backdrop: true,
    closeByBackdropClick: true,
    closeOnEscape: true,
    swipeToClose: false,
    on: {
      sheetClosed() {
        cleanupCamera();
        try {
          sheet.destroy();
        } catch {
          // Already gone.
        }
      },
    },
  });
  sheet.open();
  const root = document.getElementById('cameraSheet');
  if (!root) {
    sheet.close();
    return;
  }
  const camera = {
    sheet,
    phase: 'starting',
    mode: 'photo',
    facing: 'user',
    stream: null,
    recorder: null,
    chunks: [],
    recording: false,
    recordStartedAt: 0,
    recordElapsed: 0,
    recordTimer: 0,
    reviewBlob: null,
    reviewKind: null,
    reviewUrl: null,
    error: '',
    saving: false,
    discard: false,
    els: {},
  };
  camera.els = {
    stage: $('#cameraStage', root),
    preview: $('#cameraPreview', root),
    loading: $('#cameraLoading', root),
    error: $('#cameraError', root),
    errorText: $('#cameraErrorText', root),
    recBadge: $('#cameraRecBadge', root),
    timer: $('#cameraTimer', root),
    review: $('#cameraReview', root),
    reviewImg: $('#cameraReviewImg', root),
    reviewVideo: $('#cameraReviewVideo', root),
    controls: $('#cameraControls', root),
    modeSwitch: $('#cameraModeSwitch', root),
    shutter: $('#cameraShutter', root),
    switchBtn: $('#cameraSwitchBtn', root),
    retakeBtn: $('#cameraRetakeBtn', root),
    useBtn: $('#cameraUseBtn', root),
  };
  state.camera = camera;
  root.addEventListener('click', (event) => {
    const target = event.target.closest('button, a');
    if (!target) return;
    if (target.id === 'cameraCancelBtn') {
      event.preventDefault();
      closeCamera();
    } else if (target.id === 'cameraShutter') {
      cameraShutterAction();
    } else if (target.id === 'cameraSwitchBtn') {
      switchCameraFacing();
    } else if (target.id === 'cameraRetakeBtn') {
      retakeCamera();
    } else if (target.id === 'cameraUseBtn') {
      useCameraCapture();
    } else if (target.id === 'cameraRetryBtn') {
      releaseCameraStream(camera);
      startCameraStream(camera);
    } else if (target.id === 'cameraPickFileBtn') {
      closeCamera();
      window.setTimeout(() => dom.imageInput.click(), 100);
    } else if (target.dataset.cameraMode) {
      handleCameraModeChange(target.dataset.cameraMode);
    }
  });
  updateCameraUI();
  startCameraStream(camera);
}

/* --------------------------------------------------------------------------
   Input handling
   -------------------------------------------------------------------------- */

function clearVoiceClickSuppression() {
  suppressVoiceClick = false;
  window.clearTimeout(suppressVoiceClickTimer);
}

function onCapturingVoiceClick(event) {
  if (!suppressVoiceClick || event.detail === 0) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  clearVoiceClickSuppression();
}

function onDocumentClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  if (activeTranscriptPopover && !target.closest('.voice-transcript-popover') && !target.closest('#composerAction')) {
    closeVoiceTranscriptPopover();
  }
  if (activeVoiceErrorPopover && !target.closest('.voice-error-popover')) {
    closeVoiceErrorPopover();
  }

  const emojiButton = target.closest('[data-emoji]');
  if (emojiButton) {
    insertEmoji(emojiButton.dataset.emoji);
    return;
  }

  const voiceButton = target.closest('[data-voice-action]');
  if (voiceButton) {
    handleVoiceAction(voiceButton.dataset.voiceAction, voiceButton);
    return;
  }

  const voiceErrorButton = target.closest('[data-voice-error-action]');
  if (voiceErrorButton) {
    const action = voiceErrorButton.dataset.voiceErrorAction;
    closeVoiceErrorPopover(false);
    if (action === 'retry') startVoiceRecording();
    else focusedOnComposer();
    return;
  }

  const previewButton = target.closest('[data-preview-action]');
  if (previewButton) {
    const action = previewButton.dataset.previewAction;
    if (action === 'resume') resumeVoicePreview();
    else if (action === 'send-text') sendPreviewAsText();
    else if (action === 'send-voice') sendVoicePreview();
    else if (action === 'close-transcript') closeVoiceTranscriptPopover();
  }
}

function onDocumentInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.classList.contains('voice-seek')) {
    handleVoiceSeek(target);
    return;
  }
  if (target.id === 'transcriptEdit') {
    const voice = state.voice;
    if (voice.mode !== 'preview') return;
    voice.editedTranscript = target.value;
    autoResizeTranscript();
    const sendText = $('[data-preview-action="send-text"]');
    if (sendText) {
      const empty = !target.value.trim();
      sendText.disabled = empty;
      sendText.classList.toggle('disabled', empty);
    }
  }
}

function onDocumentKeydown(event) {
  if (event.key === 'Escape' && (activeTranscriptPopover || activeVoiceErrorPopover)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (activeTranscriptPopover) closeVoiceTranscriptPopover();
    else closeVoiceErrorPopover();
    return;
  }
  if (event.target instanceof Element) {
    const speedOption = event.target.closest('.voice-speed-option');
    if (speedOption) {
      const options = $$('.voice-speed-option', speedOption.closest('.voice-speed-menu'));
      const currentIndex = options.indexOf(speedOption);
      let nextIndex = -1;
      if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % options.length;
      else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + options.length) % options.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = options.length - 1;
      if (nextIndex >= 0) {
        event.preventDefault();
        options[nextIndex]?.focus({ preventScroll: true });
        return;
      }
    }
  }
  if (event.key === ' ' && event.target.matches?.('a[role="button"]')) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (event.target !== dom.composerInput) return;
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  const sendByEnter = !coarsePointerMq.matches;
  const commandSend = event.metaKey || event.ctrlKey;
  if (!sendByEnter && !commandSend) return;
  if (!dom.composerInput.value.trim().length && !messagebar.attachments.length) return;
  event.preventDefault();
  sendCurrentTextAndAttachments();
}

function onAnyAudioPlay(event) {
  if (!(event.target instanceof HTMLAudioElement) || !event.target.classList.contains('voice-audio')) return;
  $$('.voice-audio').forEach((audio) => {
    if (audio !== event.target) audio.pause();
  });
}

function initMessagebar() {
  messagebar = app.messagebar.create({
    el: dom.messagebarEl,
    textareaEl: dom.composerInput,
    maxHeight: 132,
    resizePage: false,
  });
  messagebar.on('messagebarAttachmentDelete', onAttachmentDelete);
}

function setupComposerActionWidth() {
  const sync = () => {
    const width = dom.composerAction.getBoundingClientRect().width;
    if (width > 0) {
      dom.messagebarEl.style.setProperty('--composer-action-width', `${width}px`);
    }
  };
  sync();
  window.addEventListener('resize', sync);
  if (typeof window.ResizeObserver === 'function') {
    composerActionObserver = new ResizeObserver(sync);
    composerActionObserver.observe(dom.composerAction);
  }
}

function setupViewportHeight() {
  const apply = () => {
    const height = window.visualViewport?.height || window.innerHeight;
    document.documentElement.style.setProperty('--app-height', `${Math.round(height)}px`);
    if (f7Messages) {
      window.requestAnimationFrame(() => f7Messages.scroll(0));
    }
  };
  apply();
  window.addEventListener('resize', apply);
  window.visualViewport?.addEventListener('resize', apply);
}

function bindEvents() {
  dom.moreBtn.addEventListener('click', (event) => {
    event.preventDefault();
    const mode = state.voice.mode;
    if (mode === 'connecting' || mode === 'recording' || mode === 'stopping') {
      cancelVoiceCapture(state.voice, 'Recording cancelled.');
    } else if (mode === 'preview') {
      discardVoicePreview();
    } else if (mode === 'idle') {
      openMoreActions();
    }
  });
  dom.composerAction.addEventListener('click', (event) => {
    event.preventDefault();
    handleActionClick();
  });
  dom.composerAction.addEventListener('pointerdown', onComposerActionPointerDown);
  dom.composerAction.addEventListener('contextmenu', (event) => event.preventDefault());
  dom.composerAction.addEventListener('selectstart', (event) => event.preventDefault());
  dom.composerInput.addEventListener('input', updateComposerAction);
  dom.composerInput.addEventListener('keydown', onDocumentKeydown);
  dom.imageInput.addEventListener('change', onImagePicked);
  document.addEventListener('pointerdown', clearVoiceClickSuppression, true);
  document.addEventListener('click', onCapturingVoiceClick, true);
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('input', onDocumentInput);
  document.addEventListener('keydown', onDocumentKeydown);
  document.addEventListener('play', onAnyAudioPlay, true);
  for (const type of ['play', 'pause', 'timeupdate', 'seeking', 'seeked', 'loadedmetadata', 'durationchange', 'ended']) {
    document.addEventListener(type, onVoiceAudioEvent, true);
  }
  window.addEventListener('beforeunload', () => {
    releaseComposerHold(composerHold);
    abandonVoice({ revokePreview: true });
    if (state.camera) {
      if (state.camera.recorder && state.camera.recorder.state !== 'inactive') {
        try {
          state.camera.recorder.stop();
        } catch {
          // Ignore teardown errors.
        }
      }
      releaseCameraStream(state.camera);
    }
  });
}

function boot() {
  createMessagesInstance();
  initMessagebar();
  setupComposerActionWidth();
  bindEvents();
  renderMessages();
  setupViewportHeight();
  updateComposerAction();
  announce('Conversation with Maya Chen loaded.');
}

boot();
