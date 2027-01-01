# Tandem — bubble list + composer

A responsive, conversation-only chat prototype built with **Framework7 Core 9.4.0**, **Puppertino 2.0.0** and plain JavaScript. There is no React or Vue.

The page contains exactly what a mobile conversation screen needs: **a bubble list and a composer**. There is no conversation list, chat header, details panel, sidebar, title bar or window chrome beyond Puppertino's window surface on wide screens.

Voice messages follow the supplied **iOS 27 iMessage reference**: press-and-hold (or tap) recording, a compact recording capsule, a stop-to-preview capsule with `+ duration` to continue the same recording, a speed pill that appears only during playback, a four-option speed menu, and separate idle/playing time states. Voice actions are Framework7 Buttons with F7 icons; only the audio-specific shapes F7 does not provide are drawn locally.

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

[`prototype.md`](prototype.md) asks for the composer to support images and camera capture, while also limiting information types to text and voice. The implementation resolves that as follows:

- **The seeded conversation and all information cards use text and voice only.** The thread contains three text bubbles and one received voice note. The earlier location, contact, file, poll, event, cost-split, plan and album cards are gone.
- **The composer still supports photo and camera capture**, because those are explicit composer requirements. Photos use Framework7's native `.message-image` bubble. Captured video uses a minimal native `<video controls>` bubble because F7 has no equivalent default video-message component.
- **Location is sent as a plain text bubble** containing a pin, the place name, its address and an OpenStreetMap link. It does not introduce another card type.
- **Emoji** are inserted into the text composer. They are not a separate message type.

Only text, voice, photo and video bubbles exist. A message has no footer, delivery receipt, read state or timestamp beyond the seeded day heading.

| Phone width actions | Desktop actions | Emoji |
| --- | --- | --- |
| ![Mobile actions](docs/screenshots/actions-mobile.png) | ![Desktop actions](docs/screenshots/actions-desktop.png) | ![Emoji](docs/screenshots/emoji-picker.png) |

## Voice messages and recording

The voice surface follows the supplied iOS 27 Messages recording: **press and hold to record**, a **compact red recording capsule**, a **stop-to-preview capsule** with a separate discard X and `+ duration` continue control, a speed pill that appears only while a message is playing, and a **four-option speed menu**. F7 has no voice-message or recorder component, so the waveform, capsule layout and audio state machine are local. **Every voice action control is an F7 Button** (`.button`, `.button-round`, `.button-fill` and occasional `.button-small`) with F7 icons: record, stop, play/pause, discard, continue, send, speed-menu rows, transcript actions and recorder error actions.

| Voice message playing | Speed menu | Sent voice and reply |
| --- | --- | --- |
| ![Voice message playing](docs/screenshots/voice-playing.png) | ![Speed menu](docs/screenshots/voice-speed-menu.png) | ![Sent voice and reply](docs/screenshots/voice-sent.png) |
| **Voice recording** | **Preview before sending** | **Editable transcript** |
| ![Voice recording](docs/screenshots/voice-recording.png) | ![Voice preview](docs/screenshots/voice-preview.png) | ![Editable transcript](docs/screenshots/voice-transcript.png) |

### Player

- A round play/pause F7 Button, a 32-bar waveform, an accessible duration state and a compact time slot. Waveform shapes for the two bundled WAV files are computed from their actual amplitudes; recorded notes use live microphone RMS levels.
- **Idle**: the bubble shows the total in two-digit-minute form, such as `00:06`.
- **Playing**: the total is replaced by the speed pill (`1×`, plus any speed the user chose) and the elapsed time (`00:00`). The waveform shows a progress layer and a vertical playhead. When playback pauses or ends, the pill and elapsed time disappear and the total returns.
- **Scrub** by clicking or dragging the waveform on touch, mouse or pen. An invisible native range input sits over the bars and provides keyboard arrows, Home and End as well as `aria-valuetext` such as `00:03 of 00:15`.
- **Speed** opens an F7 Popover menu with **1× / 1.25× / 1.5× / 2×** and a checkmark beside the current value. Its rows and its speed pill are F7 Buttons. While playback is paused the speed pill is hidden and removed from the accessibility tree. Closing the menu with Escape or selection returns focus to the pill when the pill is still visible.
- **Transcript** is a compact F7 text button inside the bubble. Received notes start with **Transcribe**; after a short simulated processing delay they can be shown and hidden. Sent notes show **Show text / Hide text**. Opening or closing the transcript updates the bubble in place, so playback is not interrupted.
- Only one voice message plays at a time. Starting a recording or opening the camera pauses any playing voice.
- When a voice note finishes, the player resets to the start and restores the play affordance.
- Control names follow state: `Play voice message` / `Pause voice message`. The range exposes current and total time through `aria-valuetext`.

### Recorder and preview

1. With an empty composer, the F7 waveform button is the recording gesture. A quick tap starts hands-free recording; **press and hold starts recording after a 220 ms hold and stops to preview when released**. Holding works with mouse, touch and pen through Pointer Events and never selects text. The button's title and hidden accessible hint both describe the gesture. **More → Audio** starts the same hands-free recorder. The limit is 2:00.
2. Recording is one compact pill: a red 48-bar live waveform, a red timer and an F7 stop button. There is **no title, cancel button, pause button or live-caption row**, matching the reference. If Stop is pressed before any usable audio exists, or a held gesture is released with no audio, the capture is silently cancelled and the composer returns: **no error is shown**. The composer text field and its keyboard remain the only text surface.
3. **Stop** freezes the timer and meter, detaches speech recognition, pauses the `MediaRecorder`, flushes pending audio data and builds a preview from the chunks captured so far. The stream and paused recorder stay alive.
4. The preview keeps **X outside the capsule**. Inside are the play/pause button, waveform and playhead, a `+ duration` pill and the send arrow. Tapping `+ duration` resumes the **same recording**; stopping again builds a new preview snapshot with the longer elapsed time. No explicit Pause control is needed: stop, preview and continue cover that flow, as in the reference.
5. The preview has no speed pill. When preview playback runs, `+ duration` is replaced by the elapsed time; pausing restores it. The preview can be discarded with X, sent as text, or sent as voice.
6. Under the capsule, a compact **Transcript** disclosure is collapsed by default. Expanded, it shows an editable field and **Send as text**. Transcript edits survive collapse/expand and are also preserved when the recording continues. Send as text is disabled while the field is empty.
7. Sending voice stops the recorder for the last time, creates the final blob URL from all recorded segments, adds the blue sent bubble and plays no audio automatically. Sending as text or discarding revokes the preview blob; a sent voice blob stays valid.
8. Live transcription uses the browser's `SpeechRecognition` / `webkitSpeechRecognition` where available. If it is unavailable or fails, the user can type the transcript or still send the voice note.
9. The seed and reply voice notes ship with transcripts so the receive-side Transcribe flow works consistently in every browser.

Discarding a preview, cancelling while the microphone request is pending, and stopping a capture with no usable audio all use one cleanup path. Recorder handlers are detached, active capture tracks are released, and a late-resolving pending stream is guarded and stopped. The automated suite runs repeated hold/cancel cycles and a cancelled-pending-request followed by another recording; recording works immediately afterward.

### Reference choices

The supplied recording is the iOS 27 Messages reference for this iteration. A few deliberate decisions keep the prototype aligned with its own requirements:

- **Hold starts, release previews.** The reference hint says to tap and hold to record and send audio. This prototype always keeps the play-before-send step, so releasing a hold opens the same stop-to-preview capsule and the F7 send button completes the send. A quick tap remains a hands-free start.
- **Blue iMessage theme, not green.** The reference uses green bubbles because that conversation is SMS/RCS. iMessage uses blue, so the project keeps its accessible blue theme and does not turn the whole conversation green.
- **Transcript disclosure remains.** The prototype requirements include send-as-text and receiver transcription. The reference has no transcript UI, so this is added as a compact disclosure under the preview and a small text control in the bubble.
- **No fake Keep button.** iOS keeps audio messages available for a limited time, but this prototype has no server-side audio expiry model. Nothing pretends to extend an expiry that does not exist.
- **No system keyboard or Control Center.** The reference's iOS keyboard and system Now Playing surface are OS-level UI, not part of a web page. The page only tracks the visual viewport so its composer stays above a real keyboard on mobile.

## What works

### Bubble list

- Framework7 `Messages` renders the thread, its default bubbles, tails, grouping, day heading, auto layout and typing indicator.
- Text, voice, image and video bubbles are supported. The seeded thread contains only text and voice.
- A short F7 typing indicator appears after a send, followed by a local mock reply. Replies are generated in the browser; there is no server or real delivery.
- `Messages.layout()` is called when a transcript opens or closes so the list reflows correctly. This method was verified through the official Framework7 MCP API search.

### Composer

- F7 `Messagebar` with its default toolbar layout, auto-growing textarea and attachment strip.
- **Text**: `Enter` sends on a desktop pointer; `Shift+Enter` inserts a newline. On a coarse pointer, `Enter` inserts a newline and `Ctrl/Cmd+Enter` sends. `Ctrl/Cmd+Enter` always sends.
- **Primary action**: an F7 Button. It is a clear waveform control when the composer is empty and no attachment is staged; typing or attaching turns it into F7's filled up-arrow button. The empty action is labelled **Record a voice message** and described as “Press and hold to record, or tap to start and stop.” Holding for 220 ms starts recording while the button is still pressed; releasing opens the preview. Text selection is disabled on the gesture surface.
- **Photo Library**: multi-select local images through the hidden native file input. Up to six items can be staged, previewed and removed in F7's default attachment strip. Text and media can be sent together; each media item is its own bubble, followed by the text bubble.
- **More (`+`)**: Photo Library, Camera, Emoji, Audio and Location. On a phone-width viewport it opens F7's grid Action Sheet; from 720px up it opens the Actions popover. The choice is recalculated each time from the viewport width, and closing uses F7's own modal cleanup.
- **Camera**: an F7 `Sheet` with live preview, front/rear flip, Photo/Video segment, capture, review, Retake and Use. Photos are captured through a canvas; videos use `MediaRecorder`, are capped at 60 seconds, and support audio when the microphone is available.
- **Emoji**: an F7 `Popover` anchored to `+` with a 48-emoji grid. Tapping inserts at the saved caret and returns focus to the textarea; the popover remains open for multiple picks. Outside click or Escape closes it.
- **Audio (More)**: a second entry point to the same compact recording capsule when the text composer is empty.
- **Location**: opens the second width-appropriate F7 Actions menu with three places; selecting one sends a text bubble and a mock reply.
- **Errors**: microphone and camera permission failures have specific copy, inline retry and cancel paths. Recorder error actions are F7 Buttons. A stopped recording with no audio is not an error: it is a silent cancel. A failed camera also offers **Choose a photo**, which closes the sheet and opens the native image picker.

## Defaults first

Most of the screen is library markup and library CSS:

- **Framework7 9.4.0**: `App`, `Messages`, `Messagebar` (including default attachments), `Actions` / Action Sheet, `Button`, `Popover`, `Sheet` and Framework7 Icons.
- **Puppertino 2.0.0**: the `p-window` desktop/tablet shell, `p-button` and `p-button-touch`, `p-field`, `p-auto-dark-mode`, system colors and light/dark surfaces.
- F7 APIs, parameters and markup in this prototype were checked against the official MCP server at `https://framework7.io/mcp/` and the installed 9.4.0 source. For this voice pass, the MCP Button response (including the iOS `--f7-button-height: 34px` and `--f7-button-small-height: 28px` defaults) and the official Button documentation were used to choose `.button`, `.button-round`, `.button-fill` and `.button-small`; the speed menu still uses the F7 Popover surface.
- The Puppertino agent skill and its references were consulted for component markup, tokens, spacing, focus, contrast, dark mode and motion.

Custom CSS is **961 lines / 19.4 KB** unminified (about **4.4 KB gzip**). The bundled CSS is about 936 KB raw / 137 KB gzip and the JS is about 851 KB raw / 226 KB gzip, dominated by the complete Framework7 and Puppertino libraries. The build warning about chunks over 500 KB is expected for this prototype; no code splitting or tree-shaking of the libraries was added.

The custom layer is limited to what F7 and Puppertino do not supply:

- single-column layout and the full-bleed phone layout;
- the audio-specific layout F7 does not supply: the capsule, waveform, time slot, speed-menu contents, transcript panel and recording state machine;
- the camera sheet's live stage, review state and shutter;
- the emoji grid and the minimal video-message player;
- touch hit areas and accessibility tokens described below.

F7's text and image bubble shapes, grouping, tails, messagebar, action sheets, popovers, sheets and icons, and Puppertino's buttons, fields, window and dark-mode surfaces are not restyled. F7 has no audio-message player or recorder component, so the capsule and waveform are local and are the largest custom layer. **Every voice action control is still an F7 Button**—record, stop, play/pause, discard, continue, send, speed-menu, transcript and recorder-error controls—and borrows F7's fill, rounding, pressed and disabled behavior.

The few departures from stock colors and sizes are functional, not cosmetic:

- F7's stock `#0088ff` with white text is 3.52:1, and Puppertino's stock primary fill is the same. The shared blue is set to **`#0060c0`**, which passes AA for white text and for the blue text used on translucent controls. This is done through the F7 primary-color config and Puppertino color tokens.
- F7's 45% gray day heading and Puppertino's 50% black secondary text are too light for small text on white. Accessible neutral grays replace them, including a dark-mode value. Puppertino's secondary token is only overridden in light mode.
- The recording accent uses accessible red values for the timer and waveform; the stop glyph uses the same accessible red over a translucent red fill instead of a white glyph on solid red.
- The recorder error **Cancel** action uses F7's neutral filled button style rather than clear theme-colored text, because the project's accessible primary blue is too dark for text on the dark surfaces (3.13:1). The quiet fill keeps that path AA in both themes.
- On phone-width or coarse-pointer layouts, F7's 40px messagebar icon buttons and Puppertino's 34px touch buttons are enlarged to **44px** hit targets. Voice icon buttons use F7 Button at 44px on coarse pointers; the compact `+ duration`, `1×` and Transcript controls keep F7's 28px visual height and add an invisible vertical hit area so their effective target is 44px.

## Responsive behaviour

| Viewport | Layout |
| --- | --- |
| `< 720px` | Full-bleed conversation. No rounded window shell. Actions use F7's grid Action Sheet. |
| `≥ 720px` | The conversation sits in a centered Puppertino window, up to 720 × 900px. Actions use F7's popover. |
| Coarse pointer at any width | The layout still follows width, but touch targets use the 44px rules. |

- Width switching is dynamic: resizing across 720px changes the surface and the Actions presentation on the next open. This logic intentionally branches on viewport width rather than F7's device-desktop detection.
- Checked widths: **320, 360, 390, 768 (PC and touch), 1024, 1440 and 1920**. Automated layout checks cover page overflow, bubble fit, waveform width, preview fit and the full recorder/preview flow at each width.
- At 320px the voice bubble, recorder, preview actions, speed menu and expanded transcript all stay inside the viewport. The preview capsule keeps its own width even with the outside discard button.
- Touch, mouse and stylus were exercised. Press-and-hold was checked with mouse, touch and pen; touch and mouse dragging were checked separately on the waveform. Pen checks used Chrome DevTools events with `pointerType: 'pen'`.
- The visual viewport height is tracked so the composer stays above the on-screen keyboard. Safe-area insets are respected.
- Dark mode follows the operating system automatically via Framework7 `darkMode: 'auto'` and Puppertino `p-auto-dark-mode`. There is no manual theme switch.
- Framework7, Puppertino and the voice layer include reduced-motion handling. The custom waveform transition and disclosure chevron rotation are disabled when `prefers-reduced-motion` is set.

## Accessibility and verification

- Accessible names are provided for icon-only controls, audio players, the transcript field, speed options and the emoji grid. Icon-only voice actions name their result: `Play voice message`, `Stop recording and preview`, `Discard recording`, `Send voice message`.
- The composer action is an F7 Button with a title and an `aria-describedby` hint: “Press and hold to record, or tap to start and stop.” Holding it does not create a text selection.
- The speed control exposes `aria-haspopup="menu"` and `aria-expanded`; its menu uses `role="menu"` with four `role="menuitemradio"` buttons and `aria-checked`. Arrow keys, Home, End, Enter and Escape work in the menu.
- The waveform scrubber is a native range input with a descriptive label and an `aria-valuetext` such as `00:03 of 00:15`. Focus-visible styling lands on the waveform, not the invisible native thumb.
- Transcript controls are wired with `aria-controls`; once transcription is available they also expose `aria-expanded`. The preview uses a disclosure with the same semantics. Voice groups are labelled **Sent voice message**, **Received voice message** or **Recording preview**.
- A polite live region announces sent messages, staged photos, recording start, stop-to-preview and resume, and transcript state. The conversation is a labelled `role="log"`.
- Custom controls keep a visible `:focus-visible` ring. Escape closes F7 Actions, the emoji popover, the speed menu and the camera sheet. After a keyboard-focused speed menu closes, focus returns to the speed pill while it is visible.
- Automated `axe-core` checks reported **0 WCAG A/AA violations in 17 states**: light and dark initial conversation, playing, speed menu, transcript visible, recording capsule, preview capsule and expanded preview transcript (14), desktop initial and desktop playing-with-menu (2), and the dark microphone permission-error state (1).
- Automated checks passed **660 assertions** across seven suites: 76 for F7 Buttons, press-and-hold, preview, continue and voice send; 17 for touch/pen, pending-cancel and F7 recorder-error paths; 7 for silent empty-capture recovery; 47 for the text/emoji/location/photo/camera regression; 496 for responsive layout, touch targets and dynamic resizing; 6 for touch/mouse waveform scrubbing; and 11 for decoding the finalized two-segment recording with ffmpeg.
- Every screenshot in this README was captured from the final production build.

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
.github/workflows/          GitHub Pages build and deploy workflow
```

## Prototype limits

- Everything is in memory. Refreshing resets the conversation and any staged attachments.
- Replies are local mocks. There is no account, network service, delivery status or persistence.
- Attachments use temporary object URLs. Photos and videos are not uploaded and are revoked when removed or sent.
- Speech recognition depends on the browser. Chrome and Edge are the best targets; when unavailable or not permitted, the editable transcript and send-as-text fallback still work.
- The receive-side **Transcribe** action reveals a bundled transcript after a short simulated delay; it is not live speech processing of the WAV file.
- Recording audio comes from `MediaRecorder`. The stop-to-preview flow relies on its `pause()` / `resume()` support and on the browser emitting playable partial chunks. The automated verification for this iteration was done in Chrome; browsers that cannot pause and resume get an explicit retry error instead of a broken preview. Chrome reports a provisional or infinite duration for WebM recordings until the stream is fully indexed, so the UI displays the measured elapsed length.
- Video playback and capture controls are the browser's native controls; the voice player is custom and no native audio controls are shown.
- Location is a text selection from three sample places. No geolocation permission or external map request is made.
- One English-language conversation with Maya Chen. No conversation list or multi-thread routing.
- An explicit recording Pause control is intentionally absent. As in the reference, stop shows a preview and `+ duration` continues the same recording. A quick tap starts hands-free recording; pressing and holding starts recording while held and releasing opens the preview.
- A capture with no usable audio (for example, an accidentally tapped record button stopped immediately) is cancelled silently and returns to the composer. Permission failures and MediaRecorder features the browser cannot support remain real errors with F7 retry/cancel actions.
- iMessage's **Keep**/expiry flow is not implemented because the prototype has no audio-expiry server or retention model, and the system keyboard / Control Center Now Playing surface is OS-level UI outside the web page.
- The preview Transcript disclosure is additional to the reference, to satisfy the prototype's send-as-text and receiver-transcription requirements.

## Credits

- [Framework7](https://framework7.io/), [Puppertino](https://puppertino.com/) and Framework7 Icons provide the interface foundation.
- Voice-message behavior was referenced against the supplied iOS 27 recording and [Apple Support: send and receive audio messages in Messages on iPhone](https://support.apple.com/guide/iphone/send-and-receive-audio-messages-iph2e42d3117/ios).
- The two demo voice notes and the favicon were generated locally for this prototype.
