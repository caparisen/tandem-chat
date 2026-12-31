# Tandem — bubble list + composer

A responsive, conversation-only chat prototype built with **Framework7 Core 9.4.0**, **Puppertino 2.0.0** and plain JavaScript. There is no React or Vue.

The page contains exactly what a mobile conversation screen needs: **a bubble list and a composer**. There is no conversation list, chat header, details panel, sidebar, title bar or window chrome beyond Puppertino's window surface on wide screens.

Voice messages now use an **iMessage-inspired custom player and recorder**: round play/pause buttons, measured waveforms, scrubbable progress, a red live recording waveform, pause/resume, and a preview before sending.

**Live demo:** https://benisen.com/tandem-chat/

![Desktop light](docs/screenshots/desktop-light.png)

| Mobile light | Mobile dark | Desktop dark |
| --- | --- | --- |
| ![Mobile light](docs/screenshots/mobile-light.png) | ![Mobile dark](docs/screenshots/mobile-dark.png) | ![Desktop dark](docs/screenshots/desktop-dark.png) |

## Run it

Requires Node.js `^20.19.0 || >=22.12.0` (Vite 8).

```bash
npm install
npm run dev        # http://127.0.0.1:5173
# or
npm run build
npm run preview    # http://127.0.0.1:4173
```

A production build is included in `dist/`. Vite uses a relative base, so the build can be served from a subdirectory.

## Deployment

GitHub Pages deploys `main` automatically through [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml). The workflow installs dependencies with `npm ci`, runs `npm run build`, and publishes `dist/` with the official GitHub Pages Actions.

The live URL is **https://benisen.com/tandem-chat/** (GitHub Pages, served through the account's custom domain). The `caparisen.github.io/tandem-chat/` URL redirects there.

## Scope and design decisions

`prototype.md` asks for the composer to support images and camera capture, while also limiting information types to text and voice. The implementation resolves that as follows:

- **The seeded conversation and all information cards use text and voice only.** The thread contains three text bubbles and one received voice note. The earlier location, contact, file, poll, event, cost-split, plan and album cards are gone.
- **The composer still supports photo and camera capture**, because those are explicit composer requirements. Photos use Framework7's native `.message-image` bubble. Captured video uses a minimal native `<video controls>` bubble because F7 has no equivalent default video-message component.
- **Location is sent as a plain text bubble** containing a pin, the place name, its address and an OpenStreetMap link. It does not introduce another card type.
- **Emoji** are inserted into the text composer. They are not a separate message type.

Only text, voice, photo and video bubbles exist. A message has no footer, delivery receipt, read state or timestamp beyond the seeded day heading.

| Phone width actions | Desktop actions | Emoji |
| --- | --- | --- |
| ![Mobile actions](docs/screenshots/actions-mobile.png) | ![Desktop actions](docs/screenshots/actions-desktop.png) | ![Emoji](docs/screenshots/emoji-picker.png) |

## Voice messages and recording

The voice surface follows the current iMessage model: a **play button, waveform and duration** in each bubble, and a **red recording state** with cancel, pause/resume and stop controls. The player is custom because neither Framework7 nor Puppertino provides a voice-message player or recorder.

| Voice message playing | Sent voice and reply | Preview before sending |
| --- | --- | --- |
| ![Voice message playing](docs/screenshots/voice-playing.png) | ![Sent voice and reply](docs/screenshots/voice-sent.png) | ![Voice preview](docs/screenshots/voice-preview.png) |
| **Voice recording** | **Recording paused** | **Camera** |
| ![Voice recording](docs/screenshots/voice-recording.png) | ![Recording paused](docs/screenshots/voice-paused.png) | ![Camera](docs/screenshots/camera-live.png) |

### Player

- A round play/pause button, a 32-bar waveform, a duration label and a compact secondary row for speed and transcript.
- Waveform shapes for the two bundled WAV files are computed from their actual amplitudes. Recorded notes use live microphone RMS levels, so the waveform matches the recording rather than being random decoration.
- **Scrub** by clicking or dragging the waveform. An invisible native range input sits over the bars, preserving touch dragging and keyboard arrow/Home/End support.
- **Speed** cycles through **1× / 1.5× / 2×** and persists on each message, including after sending a recording.
- **Transcript** is a disclosure. Received notes start with **Transcribe**; after a short simulated processing delay they show the text with **Hide text / Show text**. Sent notes already have their transcript and show it on demand. Opening the transcript updates the bubble in place, so playback continues uninterrupted.
- Only one voice message plays at a time. Starting a recording or opening the camera pauses any playing voice.
- When a voice note finishes, the player resets to the start and restores the play affordance.
- The control names follow state: `Play voice message` → `Pause voice message`; the slider exposes the current and total time through `aria-valuetext`.

### Recorder and preview

1. With an empty composer, tapping the microphone requests the stream and starts recording immediately. The limit is 2:00.
2. The recording row shows a red live waveform, recording state, elapsed timer and the spoken transcript status. **Cancel (X)**, **Pause**, and **Stop** are circular controls. This differs from the text-only composer controls and follows iMessage's recording language.
3. **Pause** freezes the timer, level meter and MediaRecorder; **Resume** continues the same clip. Stopping directly from paused still produces a preview.
4. Stopping opens a preview inside the composer. Its blue play button uses the same measured waveform and supports scrubbing and speed changes before sending.
5. The preview can **Discard (X)**, **Send as text**, or **Send voice** with the blue up arrow. The transcript stays editable; **Send as text** enables only when that field has content.
6. Live transcription uses the browser's `SpeechRecognition` / `webkitSpeechRecognition` where available. If it is unavailable or fails, the user can type the transcript or still send the voice note.
7. The seed and reply voice notes ship with transcripts so the receive-side Transcribe flow works consistently in every browser.

iMessage is the reference for the composition and interaction model, not a pixel-for-pixel clone. The prototype keeps explicit, discoverable controls for the prototype requirements: speed is a visible cycle instead of a press-and-hold gesture, and transcription is an explicit disclosure instead of automatic text. A stopped preview can be sent or discarded; extending that same clip after returning to preview is not implemented.

## What works

### Bubble list

- Framework7 `Messages` renders the thread, its default bubbles, tails, grouping, day heading, auto layout and typing indicator.
- Text, voice, image and video bubbles are supported. The seeded thread contains only text and voice.
- A short F7 typing indicator appears after a send, followed by a local mock reply. Replies are generated in the browser; there is no server or real delivery.
- `Messages.layout()` is called when a transcript opens or closes so the list reflows correctly. This method was verified through the official Framework7 MCP API search.

### Composer

- F7 `Messagebar` with its default toolbar layout, auto-growing textarea and attachment strip.
- **Text**: `Enter` sends on a desktop pointer; `Shift+Enter` inserts a newline. On a coarse pointer, `Enter` inserts a newline and `Ctrl/Cmd+Enter` sends. `Ctrl/Cmd+Enter` always sends.
- **Primary action**: microphone when the composer is empty, send arrow when text or attachments are staged.
- **Photo Library**: multi-select local images through the hidden native file input. Up to six items can be staged, previewed and removed in F7's default attachment strip. Text and media can be sent together; each media item is its own bubble, followed by the text bubble.
- **More (`+`)**: Photo Library, Camera, Emoji and Location. On a phone-width viewport it opens F7's grid Action Sheet; from 720px up it opens the Actions popover. The choice is recalculated each time from the viewport width, and closing uses F7's own modal cleanup.
- **Camera**: an F7 `Sheet` with live preview, front/rear flip, Photo/Video segment, capture, review, Retake and Use. Photos are captured through a canvas; videos use `MediaRecorder`, are capped at 60 seconds, and support audio when the microphone is available.
- **Emoji**: an F7 `Popover` anchored to `+` with a 48-emoji grid. Tapping inserts at the saved caret and returns focus to the textarea; the popover remains open for multiple picks. Outside click or Escape closes it.
- **Location**: opens the second width-appropriate F7 Actions menu with three places; selecting one sends a text bubble and a mock reply.
- **Errors**: microphone and camera permission failures have specific copy, inline retry and cancel paths. A failed camera also offers **Choose a photo**, which closes the sheet and opens the native image picker.

## Defaults first

Most of the screen is library markup and library CSS:

- **Framework7 9.4.0**: `App`, `Messages`, `Messagebar` (including default attachments), `Actions` / Action Sheet, `Popover`, `Sheet` and Framework7 Icons.
- **Puppertino 2.0.0**: the `p-window` desktop/tablet shell, `p-button` and `p-button-touch`, `p-field`, `p-auto-dark-mode`, system colors and light/dark surfaces.
- F7 APIs, parameters and markup were checked against the official MCP server at `https://framework7.io/mcp/` and the installed 9.4.0 source. No F7 markup was written from memory.
- The Puppertino agent skill and its references were consulted for component markup, tokens, spacing, focus, contrast, dark mode and motion.

Custom CSS is **779 lines / 13.8 KB** unminified (about **3.4 KB gzip**). The bundled CSS is about 931 KB raw / 136 KB gzip and the JS is about 843 KB raw / 224 KB gzip, dominated by the complete Framework7 and Puppertino libraries. The build warning about chunks over 500 KB is expected for this prototype; no code splitting or tree-shaking of the libraries was added.

The custom layer is limited to what F7 and Puppertino do not supply:

- single-column layout and the full-bleed phone layout;
- the iMessage-inspired voice player, waveform, transcript disclosure, recorder and preview;
- the camera sheet's live stage, review state and shutter;
- the emoji grid and the minimal video-message player;
- touch hit areas and accessibility tokens described below.

F7's text and image bubble shapes, grouping, tails, messagebar, action sheets, popovers, sheets and icons, and Puppertino's buttons, fields, window and dark-mode surfaces are not restyled. The voice player is the largest custom component because F7 and Puppertino have no equivalent audio player or recorder.

The few departures from stock colors and sizes are functional, not cosmetic:

- F7's stock `#0088ff` with white text is 3.52:1, and Puppertino's stock primary fill is the same. The shared blue is set to **`#0060c0`**, which passes AA for white text and for the blue text used on translucent controls. This is done through the F7 primary-color config and Puppertino color tokens.
- F7's 45% gray day heading and Puppertino's 50% black secondary text are too light for small text on white. Accessible neutral grays replace them, including a dark-mode value. Puppertino's secondary token is only overridden in light mode.
- The recording accent uses accessible red values for the timer and waveform, and the stop button uses a darker red so its white icon passes AA.
- On phone-width or coarse-pointer layouts, F7's 40px messagebar icon buttons, F7's smaller voice controls and Puppertino's 34px touch buttons are enlarged to **44px** hit targets, the iOS minimum. On coarse-pointer tablets this applies even when the wider two-mode layout is active.

## Responsive behaviour

| Viewport | Layout |
| --- | --- |
| `< 720px` | Full-bleed conversation. No rounded window shell. Actions use F7's grid Action Sheet. |
| `≥ 720px` | The conversation sits in a centered Puppertino window, up to 720 × 900px. Actions use F7's popover. |
| Coarse pointer at any width | The layout still follows width, but touch targets use the 44px rules. |

- Width switching is dynamic: resizing across 720px changes the Actions presentation on the next open. This logic intentionally branches on viewport width rather than F7's device-desktop detection.
- Widths 320, 360, 390, 768, 1024, 1440 and 1920 were checked for overflow, docked composer, voice player fit, target sizes and browser errors.
- At 320px the voice bubble, recorder and preview all stay inside the viewport. The preview actions and all round recorder controls remain at least 44px on touch.
- Touch, mouse and stylus were exercised. Stylus checks used Chrome DevTools events with `pointerType: 'pen'`; the pen played, paused, scrubbed, changed speed, recorded and sent a voice note.
- The visual viewport height is tracked so the composer stays above the on-screen keyboard. Safe-area insets are respected.
- Dark mode follows the operating system automatically via Framework7 `darkMode: 'auto'` and Puppertino `p-auto-dark-mode`. There is no manual theme switch.
- Framework7, Puppertino and the voice layer include reduced-motion handling. The custom waveform transition and press scaling are disabled when `prefers-reduced-motion` is set.

## Accessibility and verification

- Accessible names are provided for icon-only controls, audio players, the transcript field and the emoji grid. Voice buttons keep their visible label in their accessible name and update it when speed or transcript state changes.
- The waveform scrubber is a native range input with a descriptive label and an `aria-valuetext` such as `0:03 of 0:15`. Focus-visible styling lands on the waveform, not the invisible native thumb.
- The transcript control is wired with `aria-controls`; once transcription is available it also exposes `aria-expanded`. The voice groups are labelled **Sent voice message**, **Received voice message** or **Recording preview**.
- A polite live region announces sent messages, staged photos, recording start/pause/resume and transcript state. The conversation is a labelled `role="log"`.
- Custom controls keep a visible `:focus-visible` ring. Escape closes F7 Actions, the emoji popover and the camera sheet.
- Automated `axe-core` checks reported **0 WCAG A/AA violations in 17 states**: desktop/mobile light and dark, mobile voice playing, transcribing and transcript-visible, mobile Action Sheet, emoji popover, camera live, recording, paused recording, preview, preview with transcript, microphone error, camera error and the desktop Actions popover.
- Automated Chrome checks covered: voice play/pause, waveform click/drag seeking, range keyboard semantics, speed, transcript disclosure during playback, record pause/resume, stop-from-paused, preview play and scrub before sending, send as voice, send as text, discard, single-audio handoff, permission errors, text/emoji/location/photos, camera photo and video capture, attachment deletion, dynamic resizing, dark mode, reduced-motion markup and stylus input.
- The dark and light screens were captured from the final production build.

## Stack and files

- Framework7 Core 9.4.0 and Framework7 Icons 5.0.5
- Puppertino 2.0.0
- Vite 8.4.6
- Plain JavaScript modules; native `MediaRecorder`, `SpeechRecognition`, Web Audio for the recording meter, a hidden `<audio>` element for voice playback, and `<video>` for camera playback

```text
index.html                  Single conversation surface and composer
src/main.js                 F7 setup, messages, composer, voice, camera, overlays
src/data.js                 Seed conversation, waveform data, emoji, places, replies
src/lib.js                  Escaping, icons, ids and time formatting
src/styles.css              Layout + custom voice/camera/emoji components
public/media/               Two locally generated demo voice notes
public/favicon.svg          Original app mark
docs/screenshots/           Captures from the final production build
dist/                       Production build
```

## Prototype limits

- Everything is in memory. Refreshing resets the conversation and any staged attachments.
- Replies are local mocks. There is no account, network service, delivery status or persistence.
- Attachments use temporary object URLs. Photos and videos are not uploaded and are revoked when removed or sent.
- Speech recognition depends on the browser. Chrome and Edge are the best targets; when unavailable, the editable transcript and send-as-text fallback still work.
- The receive-side **Transcribe** action reveals a bundled transcript after a short simulated delay; it is not live speech processing of the WAV file.
- Recording audio comes from MediaRecorder. Its container and codecs depend on the browser; Chrome reports a provisional duration before the recorded stream is fully indexed, so the UI displays the measured elapsed length and updates it when media metadata becomes available.
- Video playback and capture controls are the browser's native controls; the voice player is custom and no native audio controls are shown.
- Location is a text selection from three sample places. No geolocation permission or external map request is made.
- One English-language conversation with Maya Chen. No conversation list or multi-thread routing.
- iMessage-specific gestures are intentionally not copied: playback speed is a visible cycle control, receive-side transcription is an explicit action, and a recording cannot be extended after it has stopped into the preview.

## Credits

- [Framework7](https://framework7.io/), [Puppertino](https://puppertino.com/) and Framework7 Icons provide the interface foundation.
- Voice-message behavior was referenced against [Apple Support: send and receive audio messages in Messages on iPhone](https://support.apple.com/guide/iphone/send-and-receive-audio-messages-iph2e42d3117/ios) and [How-To Geek: how to send a voice message on an iPhone](https://www.howtogeek.com/how-to-send-a-voice-message-on-an-iphone/).
- The two demo voice notes and the favicon were generated locally for this prototype.
