import Framework7 from 'framework7/bundle';
import 'framework7/css/bundle';
import '@codedgar/puppertino/css/puppertino.min.css';
import 'framework7-icons/css/framework7-icons.css';
import './styles.css';

import VoicePlayerPlugin from './components/voice-player.js';
import VoiceComposerPlugin from './components/voice-composer.js';
import { createDemoVoiceCapture } from './demo-voice-capture.js';
import {
  EMOJI,
  LOCATIONS,
  REFERENCE_WAVEFORMS,
  REPLY_POOLS,
  VOICE_WAVEFORMS,
  createInitialMessages,
  createReferenceSentMessages,
} from './data.js';
import { asset, escapeAttr, escapeHtml, formatElapsed, icon, uid } from './lib.js';

Framework7.use(VoicePlayerPlugin);
Framework7.use(VoiceComposerPlugin);

const app = new Framework7({
  el: '#app',
  name: 'Tandem',
  theme: 'ios',
  darkMode: 'auto',
  colors: { primary: '#0060c0' },
});

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const MAX_VIDEO_SECONDS = 60;
const MAX_ATTACHMENTS = 6;
const REFERENCE_MODE = new URLSearchParams(window.location.search).get('reference');
const VIDEO_FALLBACK_POSTER = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#3a3a3c"/><path d="M38 30l30 18-30 18z" fill="#fff"/></svg>',
)}`;

const dom = {
  chatBody: $('#chatBody'),
  messages: $('#messages'),
  messagebarEl: $('#chatMessagebar'),
  moreBtn: $('#moreBtn'),
  moreIcon: $('#moreIcon'),
  composerInput: $('#composerInput'),
  composerAction: $('#composerAction'),
  composerActionIcon: $('#composerActionIcon'),
  composerStage: $('#voiceComposerStage'),
  composerHint: $('#composerHint'),
  imageInput: $('#imageInput'),
  srLive: $('#srLive'),
};

const desktopMq = window.matchMedia('(min-width: 720px)');
const coarsePointerMq = window.matchMedia('(pointer: coarse)');

let f7Messages = null;
let voiceComposer = null;
let activeEmojiPopover = null;
let emojiCaret = null;
let announceTimer = 0;

const attachmentsMeta = new Map();
const state = {
  messages:
    REFERENCE_MODE === 'sent'
      ? createReferenceSentMessages()
      : REFERENCE_MODE === 'preview' || REFERENCE_MODE === 'typed' || REFERENCE_MODE === 'recording'
        ? []
        : createInitialMessages(),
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
  if (!coarsePointerMq.matches && voiceComposer?.mode === 'idle') {
    dom.composerInput.focus({ preventScroll: true });
  }
}

/* --------------------------------------------------------------------------
   Bubble list — F7 Messages renders bubbles, grouping, titles and typing.
   Voice bubbles are hydrated into the independent VoicePlayer component.
   -------------------------------------------------------------------------- */

function getVoiceMessageById(id) {
  return state.messages.find((message) => message.kind === 'voice' && message.id === id) || null;
}

function relayoutMessagesAfterTranscript() {
  const body = dom.chatBody;
  const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  try {
    f7Messages.layout();
  } catch {
    // The list may be between renders while an async transcript arrives.
  }
  if (nearBottom) window.requestAnimationFrame(() => f7Messages.scroll(160));
}

function enhanceVoicePlayers(root = dom.messages) {
  if (!root) return;
  $$('.voice-player-slot', root).forEach((slot) => {
    if (slot.f7VoicePlayer) return;
    const message = getVoiceMessageById(slot.dataset.voiceSlot);
    if (!message) return;
    app.voicePlayer.create({
      el: slot,
      id: message.id,
      type: message.type,
      audioUrl: message.audioUrl,
      duration: message.duration,
      waveform: message.waveform,
      bars: Number(message.bars) || 38,
      speed: Number(message.speed) || 1,
      transcript: message.transcript || '',
      transcribed: Boolean(message.transcribed),
      transcriptOpen: Boolean(message.transcriptOpen),
      transcriptMode: message.transcriptMode || 'toggle',
      on: {
        speedchange(player, speed) {
          message.speed = speed;
        },
        transcriptchange(player, detail) {
          message.transcribed = Boolean(detail?.transcribed ?? player.params.transcribed);
          message.transcriptOpen = Boolean(detail?.transcriptOpen ?? player.params.transcriptOpen);
          relayoutMessagesAfterTranscript();
          announce(message.transcriptOpen ? 'Transcript shown.' : 'Transcript hidden.');
        },
        transcriptready() {
          announce('Transcript ready.');
        },
        error() {
          announce('Voice message could not play.');
        },
      },
    });
  });
}

function destroyVoicePlayers() {
  $$('.voice-player-slot', dom.messages).forEach((slot) => {
    slot.f7VoicePlayer?.destroy();
  });
}

function pauseAllVoicePlayers(except = null) {
  $$('.voice-player', dom.messages).forEach((root) => {
    const player = root.f7VoicePlayer || root.closest('.voice-player-slot')?.f7VoicePlayer;
    player?.closeSpeedPopover?.();
    if (player && player !== except && player.audioEl && !player.audioEl.paused) player.pause();
  });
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
    cssClass: message.referencePrevious ? 'reference-previous' : '',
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
    result.text = `<div class="voice-player-slot" data-voice-slot="${escapeAttr(message.id)}"></div>`;
    const footer = [];
    if (message.delivery) footer.push(`<span>${escapeHtml(message.delivery)}</span>`);
    if (message.keepable) {
      footer.push(
        `<a href="#" class="link voice-keep" data-keep-voice="${escapeAttr(message.id)}">Keep</a>`,
      );
    }
    if (footer.length) result.footer = footer.join(' ');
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
  destroyVoicePlayers();
  f7Messages.messages = state.messages.map(toF7Message);
  f7Messages.$el.html('');
  f7Messages.renderMessages();
  f7Messages.layout();
  enhanceVoicePlayers();
  window.requestAnimationFrame(() => {
    f7Messages.scroll(0);
    window.setTimeout(() => f7Messages.scroll(0), 60);
  });
}

function addMessage(message) {
  state.messages.push(message);
  f7Messages.addMessage(toF7Message(message));
  enhanceVoicePlayers();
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
   Composer — F7 Messagebar + VoiceComposer. The component owns the record
   gesture, simulated capture lifecycle and preview; this file owns message
   rendering, attachments and the collapsed "+" menu.
   -------------------------------------------------------------------------- */

function sendCurrentTextAndAttachments(payload = null) {
  if (!voiceComposer || voiceComposer.mode !== 'idle') return;
  const bar = voiceComposer.messagebar;
  const text = String(payload?.text ?? dom.composerInput.value).trim();
  const attachments = payload?.attachments ? payload.attachments.slice() : bar.attachments.slice();
  if (!text && !attachments.length) return;

  bar.attachments = [];
  bar.attachmentsHide();
  bar.clear();
  voiceComposer.refreshAction();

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

function addAttachmentObject({ kind, url, name, thumb }) {
  const bar = voiceComposer?.messagebar;
  if (!bar) return false;
  if (bar.attachments.length >= MAX_ATTACHMENTS) {
    toast(`You can attach up to ${MAX_ATTACHMENTS} items at once.`);
    return false;
  }
  const key = thumb || url;
  bar.attachments.push(key);
  attachmentsMeta.set(key, { kind, url, name });
  bar.attachmentsShow();
  bar.renderAttachments();
  voiceComposer.refreshAction();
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
  const removed = bar.attachments[index];
  if (!removed) return;
  bar.attachments.splice(index, 1);
  clearRemovedAttachment(removed);
  bar.renderAttachments();
  if (!bar.attachments.length) bar.attachmentsHide();
  voiceComposer?.refreshAction();
}

function onImagePicked() {
  const bar = voiceComposer?.messagebar;
  if (!bar) return;
  const files = Array.from(dom.imageInput.files || []);
  let added = 0;
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    if (bar.attachments.length >= MAX_ATTACHMENTS) {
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

function runAfterActions(callback) {
  window.setTimeout(() => callback(), 350);
}

function openLocationActions() {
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
  const actions = app.actions.create(params);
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
  if (!voiceComposer || voiceComposer.mode !== 'idle') return;
  if (activeEmojiPopover) activeEmojiPopover.close();
  let actions;
  const params = {
    grid: true,
    closeOnEscape: true,
    buttons: [
      [
        {
          text: 'Photo Library',
          icon: icon('photo_fill'),
          onClick: () => runAfterActions(() => dom.imageInput.click()),
        },
        {
          text: 'Camera',
          icon: icon('camera_fill'),
          onClick: () => runAfterActions(openCamera),
        },
        {
          text: 'Emoji',
          icon: icon('smiley_fill'),
          onClick: () => runAfterActions(openEmojiPicker),
        },
        {
          text: 'Audio',
          icon: icon('waveform'),
          onClick: () => runAfterActions(() => voiceComposer.startRecording('handsfree')),
        },
        {
          text: 'Location',
          icon: icon('location_fill'),
          onClick: () => runAfterActions(openLocationActions),
        },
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
  if (!voiceComposer || voiceComposer.mode !== 'idle') return;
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
  if (!voiceComposer || voiceComposer.mode !== 'idle') return;
  const input = dom.composerInput;
  const start = emojiCaret ? emojiCaret.start : input.value.length;
  const end = emojiCaret ? emojiCaret.end : input.value.length;
  input.value = `${input.value.slice(0, start)}${emoji}${input.value.slice(end)}`;
  const caret = start + emoji.length;
  emojiCaret = { start: caret, end: caret };
  input.focus({ preventScroll: true });
  input.setSelectionRange(caret, caret);
  voiceComposer.refreshAction();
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
  pauseAllVoicePlayers();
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
   Composer boot and input handling
   -------------------------------------------------------------------------- */

function initVoiceComposer() {
  const referenceRecordingCapture = ({ onLevel }) =>
    createDemoVoiceCapture({
      onLevel: () => onLevel?.(REFERENCE_WAVEFORMS.recording),
    });
  voiceComposer = app.voiceComposer.create({
    el: dom.messagebarEl,
    textareaEl: dom.composerInput,
    leadingEl: dom.moreBtn,
    leadingIconEl: dom.moreIcon,
    actionEl: dom.composerAction,
    actionIconEl: dom.composerActionIcon,
    stageEl: dom.composerStage,
    hintEl: dom.composerHint,
    maxHeight: 132,
    resizePage: false,
    capture: REFERENCE_MODE === 'recording' ? referenceRecordingCapture : createDemoVoiceCapture,
    on: {
      more() {
        openMoreActions();
      },
      submit(composer, payload) {
        sendCurrentTextAndAttachments(payload);
      },
      recordStart() {
        if (activeEmojiPopover) activeEmojiPopover.close();
        pauseAllVoicePlayers();
        announce('Recording started. Tap the red button when you are done.');
      },
      preview() {
        if (REFERENCE_MODE === 'preview') {
          voiceComposer.previewPlayer?.setWaveform(REFERENCE_WAVEFORMS.preview, 38);
          window.setTimeout(() => voiceComposer.previewPlayer?.playButton?.blur(), 60);
        }
        announce('Recording ready. Play to review, add more audio, or send.');
      },
      resume() {
        announce('Recording resumed.');
      },
      send(composer, result) {
        addMessage({
          id: uid('m'),
          type: 'sent',
          kind: 'voice',
          audioUrl: result.url,
          duration: result.duration,
          waveform: result.waveform,
          speed: 1,
        });
        scheduleReply('voice');
        focusedOnComposer();
        announce('Voice message sent.');
      },
      cancel(composer, detail) {
        focusedOnComposer();
        announce(detail?.preview ? 'Voice note discarded.' : 'Recording cancelled.');
      },
      hint(composer, detail) {
        announce(detail?.text || '');
      },
    },
  });
  voiceComposer.messagebar.on('messagebarAttachmentDelete', onAttachmentDelete);
}

function onDocumentClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const keepButton = target.closest('[data-keep-voice]');
  if (keepButton) {
    event.preventDefault();
    const message = state.messages.find((item) => item.id === keepButton.dataset.keepVoice);
    if (message) message.kept = true;
    keepButton.remove();
    announce('Voice message kept.');
    return;
  }
  const emojiButton = target.closest('[data-emoji]');
  if (emojiButton) insertEmoji(emojiButton.dataset.emoji);
}

function onDocumentKeydown(event) {
  if (event.key === ' ' && event.target.matches?.('a[role="button"]')) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (event.target !== dom.composerInput) return;
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  if (!voiceComposer || voiceComposer.mode !== 'idle') return;
  const sendByEnter = !coarsePointerMq.matches;
  const commandSend = event.metaKey || event.ctrlKey;
  if (!sendByEnter && !commandSend) return;
  if (!voiceComposer.hasContent()) return;
  event.preventDefault();
  voiceComposer.submit();
}

function onAnyAudioPlay(event) {
  if (!(event.target instanceof HTMLAudioElement) || !event.target.classList.contains('voice-player__audio')) return;
  $$('.voice-player__audio').forEach((audio) => {
    if (audio !== event.target) audio.pause();
  });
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
  dom.imageInput.addEventListener('change', onImagePicked);
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onDocumentKeydown);
  document.addEventListener('play', onAnyAudioPlay, true);
  window.addEventListener('beforeunload', () => {
    voiceComposer?.destroy();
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
  if (REFERENCE_MODE === 'preview' || REFERENCE_MODE === 'typed' || REFERENCE_MODE === 'recording') {
    app.setDarkMode(true);
  }
  createMessagesInstance();
  initVoiceComposer();
  bindEvents();
  renderMessages();
  setupViewportHeight();
  announce('Conversation with Maya Chen loaded.');
  if (REFERENCE_MODE === 'typed') {
    dom.composerInput.value = 'Texting me to say hi and I was just';
    voiceComposer.refreshAction();
    dom.composerInput.focus({ preventScroll: true });
    dom.composerInput.setSelectionRange(dom.composerInput.value.length, dom.composerInput.value.length);
  }
  if (REFERENCE_MODE === 'preview') {
    voiceComposer.startRecording('handsfree');
    window.setTimeout(() => {
      if (voiceComposer.mode === 'recording') voiceComposer.stopToPreview();
    }, 4000);
  }
  if (REFERENCE_MODE === 'recording') {
    voiceComposer.startRecording('handsfree');
  }
}

boot();
