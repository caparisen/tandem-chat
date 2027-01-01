# Tandem — bubble list + composer

A responsive, conversation-only chat prototype built with **Framework7 Core 9.4.0**, **Puppertino 2.0.0** and plain JavaScript. There is no React or Vue.

The page contains only what a mobile conversation screen needs: **a bubble list and a composer**. Voice messages follow an iMessage-style press-and-hold recording model with an explicit red stop control, and the recorder sits inside the F7 input field instead of beside it.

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

A production build is included in `dist/`. Vite uses a relative base, so it can be served from a subdirectory.

## VoicePlayer and VoiceComposer

The voice experience is split into two standalone Framework7-style modules instead of living inside the page script:

| Module | Role |
| --- | --- |
| [`voice-player.js`](src/components/voice-player.js) + [`voice-player.css`](src/components/voice-player.css) | Audio bubble: play/pause, waveform scrubbing, bubble swipe seeking, speed menu, optional receiver transcript |
| [`voice-composer.js`](src/components/voice-composer.js) + [`voice-composer.css`](src/components/voice-composer.css) | F7 Messagebar enhancement: in-input action, hint, hold-to-record with inert release, hands-free recording, preview, continue, send/cancel |
| [`voice-utils.js`](src/components/voice-utils.js) | Shared waveform and clock helpers |
| [`demo-voice-capture.js`](src/demo-voice-capture.js) | Microphone-free capture adapter used by the demo |

They register with `Framework7.use(...)` and expose `app.voicePlayer` and `app.voiceComposer` factories, classes extending `Framework7Class`, normal `on: { event() {} }` callbacks, methods, events and `destroy()`. F7 provides the Messagebar, Buttons, Popover, icons, glass tokens and attachment strip; only audio-specific shapes are styled locally. See [docs/voice-components.md](docs/voice-components.md) for the full API, parameters, methods, events, capture-adapter contract and CSS custom properties.

The full component API is documented for reuse; the demo files only wire the components into the conversation. No upstream pull request was opened.

## What changed for this iteration

- **The recorder lives inside the input.** With an empty composer, the waveform action is the right-hand control of the same glass textarea, matching iMessage. With text or attachments it becomes the send arrow, as before.
- **A tap no longer starts a recording.** A quick tap shows the exact hint **“轻点并按住以录制和发送音频”** in a non-modal F7 Popover anchored above the action. Nothing is recorded, no microphone is opened, and the hint dismisses on its own.
- **Holding starts recording; releasing does not click the red stop/exit control.** After the hold threshold (350 ms) the composer becomes the iMessage recording state: one wide capsule replaces the leading `+` pane and textarea, with 53 live red bars, the timer and a red stop circle inside it. Lifting the finger or mouse button after recording has started is deliberately inert: it does **not** send, stop recording, open the preview, or trigger the red stop/exit action. Recording continues until the red stop is explicitly tapped to open preview. `pointercancel` still cancels quietly.
- **More → Audio remains the hands-free path.** It starts recording directly, including when a text draft is present (the draft is preserved and restored). The red stop inside the capsule opens a preview in the same composer. Preview has play/pause, a scrubbable wave, a `+ duration` button, send and discard; `+ duration` resumes the same capture, and stopping again creates a longer preview.
- **Send buttons use the iMessage rounded shape, drawn as SVG.** Typed/staged send is a **38×28px** `#65c467` button; preview send is the same **38×28px** shape in `#36c759`. Both use an inline SVG continuous-corner squircle (38×28, radius 14, 60% smoothing) rather than CSS `border-radius`, which only joins circular arcs. The hit box stays 44px.
- **Preview waveform never overlaps `+ duration`.** Bars are allowed to shrink and are clipped to the waveform box; below 520px alternating bars are hidden (and thinned again below 360px) so the waveform stays clean between the play button and the duration pill.
- **Holding the preview waveform expands it for scrubbing.** While a pointer presses or drags the preview waveform, the capsule animates to just that waveform and the total time: play collapses out to the left, the send action leaves to the right, and `+ duration` dissolves into a plain, larger total duration as its fill and plus icon fade. At 390px wide the waveform grows from **65px to 160px** and the time slot from **70px to 84px** inside the same 295px capsule; while the drag is active the display stays on the total time even if playback is running. Releasing or cancelling reverses the morph. The leading F7 `X` remains the discard control. The morph is immediate under `prefers-reduced-motion`.
- **Waveform dragging works anywhere while playing.** The whole waveform rectangle starts a seek, not just a bar, the thumb, or the already-played portion. Dragging from one edge to the other updates time, progress, playhead, ARIA values and the preview player. The audio starts if the waveform is tapped while paused. In addition, dragging the audio bubble horizontally seeks like the iPhone guide's swipe gesture.
- **Speed can be reached by click or press-and-hold.** The speed pill opens the four-option F7 Popover (1×, 1.25×, 1.5×, 2×). Pressing and holding either the play button or the speed pill also opens it; the follow-up click is suppressed so playback is not toggled by accident.
- **Send-time transcription is gone.** The pre-send transcript editor, send-as-text action, live SpeechRecognition wiring and outgoing transcript-generation controls are removed. Regular sent voice bubbles have no transcript affordance; only the static `reference=sent` demo seed displays a fixed inline transcript to reproduce the supplied iMessage screenshot. Received notes keep an optional **Transcribe / Hide text / Show text** reveal for mock content.
- **Microphone failure UI is gone.** Voice recording no longer calls `getUserMedia`, `MediaRecorder`, Web Audio or SpeechRecognition. The demo adapter shows a speech-like waveform, counts time and produces a silent WAV of the matching duration, so no permission prompt, no “microphone is silent” alert and no device-dependent error can interrupt the UI/UX. No voice error popover exists.
- **No notification sounds.** Sending a message, showing the hint, starting/stopping recording, receiving a mock reply and adding a bubble all stay silent. Only pressing a voice message's play control produces audio. No audio element is played automatically.
- **Apple guide alignment pass.** The table below records what from the supplied iPhone guide was mirrored and what is deliberately outside this web prototype.

## Voice interactions

| Action | Result |
| --- | --- |
| Tap empty composer's waveform action | Shows `轻点并按住以录制和发送音频`; stays idle |
| Hold the waveform action about a third of a second, then release | Recording starts after the hold threshold and continues after release; no send, stop, preview or exit is triggered |
| Tap the red action while recording | Stops recording into preview |
| More (`+`) → Audio | Starts hands-free recording; tap the red action to stop into preview |
| Preview play/pause | Plays/pauses the snapshot; tapping or dragging its waveform seeks from anywhere |
| Preview `+ duration` | Continues the same capture and extends the final note |
| Preview send arrow / leading `X` | Sends the voice note / discards it and restores any draft |
| Play a sent or received voice note | Waveform shows progress and playhead; elapsed time and speed pill appear while playing |
| Tap or drag waveform in a message | Seeks immediately from any horizontal/vertical point inside the waveform; starts playback on pointerdown |
| Drag the message bubble horizontally | Seeks by timeline position |
| Tap speed pill or long-press play/speed | Opens the F7 speed menu; selecting a row updates `playbackRate` and preserves the choice |
| Transcribe on a received note | Reveals its bundled mock transcript after a short simulated pause; Hide/Show toggle reflows F7 Messages |

| Hint | Recording (hold or hands-free) | Preview |
| --- | --- | --- |
| ![Quick-tap hint](docs/screenshots/voice-hint.png) | ![Recording inside the composer](docs/screenshots/voice-recording.png) | ![Voice preview with continue and send](docs/screenshots/voice-preview.png) |

While holding the preview waveform, only the scrubber and total duration remain inside the capsule:

![Preview held in the scrub-expanded state](docs/screenshots/voice-preview-scrubbing.png)

| Playing | Speed menu | Sent voice |
| --- | --- | --- |
| ![Voice message playing](docs/screenshots/voice-playing.png) | ![Speed menu](docs/screenshots/voice-speed-menu.png) | ![Sent voice and reply](docs/screenshots/voice-sent.png) |

## Alignment with the Apple iPhone guide

Reference: [Send and receive audio messages in Messages on iPhone](https://support.apple.com/zh-sg/guide/iphone/iph2e42d3117/ios) (the page's current iOS 27 revision, also checked against iOS 26/18 revisions).

| Guide behavior | This prototype |
| --- | --- |
| In a conversation, tap `+`, tap **Audio**, speak | Implemented through the F7 More menu's **Audio** action |
| Stop/pause recording, then send, listen to review, add at the end (`+` with duration), or cancel | Implemented: red stop opens preview; preview supports play, `+ duration`, green SVG send, leading `X` discard |
| Hold the waveform in the text field (the guide's quick-send shortcut) | Implemented with this iteration's explicit override: hold threshold enters recording, but release is inert and does not activate the red stop/exit control; recording continues until the red action is tapped to stop |
| Tap play on an audio message to listen | Implemented with a headless audio element and F7 button states |
| Swipe the audio message left/right to rewind/fast-forward | Implemented as horizontal pointer seeking on the bubble, in addition to the more direct full-width waveform drag |
| Press and hold play or speed to adjust playback speed | Implemented: long press on either opens the F7 speed menu; rate updates persist per message |
| Audio messages are transcribed for the recipient | Receiver-side **Transcribe** reveal is kept for received notes; outgoing transcription is intentionally removed per this iteration's requirements. It is a bundled reveal rather than real speech processing |
| Keep received/sent audio before it expires; audio removed after two minutes unless kept | Not implemented: the prototype has no retention service, expiry clock or Keep model |
| Save to Voice Memos; use Raise to Listen; switch to FaceTime from Messages | Not applicable to this browser surface; no proximity playback, Voice Memos handoff or FaceTime switch was invented |
| System keyboard, Control Center Now Playing, proximity sensor | OS-level surfaces outside a web page; the composer only tracks visual viewport height and safe areas |

## Reference states and overlap check

Four reproducible reference states are available:

- `/?reference=preview` — dark, empty conversation; after four seconds of simulated recording it shows the large preview state with the reference's 38-bar waveform.
- `/?reference=sent` — the previous outgoing bubble and the reference's sent four-second voice note, with its two-line inline transcript and `Delivered` / `Keep` footer.
- `/?reference=typed` — the typed dark composer with the reference's green send button.
- `/?reference=recording` — dark recording state: wide capsule, 53 reference bars, timer and red stop control. It keeps recording while open.

Sizes are compared with the **left F7 `+` / `X` button as the 40px anchor**; colors, gradients and glass are ignored, and F7-owned margins/padding/footer styles are not overridden. The preview capsule/play geometry from the first reference is within about **1.4px**; its send button was later revised by the supplied iMessage screenshot to the green **38×28px SVG squircle** (`#36c759`, 18px right inset) and no longer uses the earlier blue 40px circle. The sent bubble body matches at **280×118px** with a 30px play circle, but cannot become a complete pixel overlay without changing F7 default spacing (offsets about 9–10px horizontally and 3–4px vertically). The typed send button is a **38×28px SVG squircle** in `#65c467` with a 14×16px white arrow and a 44px transparent hit box; it overlaps its reference almost exactly. The recording state matches the third native 3× screenshot: **337×63px** capsule, 53 bars, `0:06` timer, 31px stop circle and 9px stop square. See [docs/reference-alignment.md](docs/reference-alignment.md) for measurements and overlays.

All six user-supplied reference images, including the superseded ones and the overlap feedback crop, are preserved unmodified in [docs/references/](docs/references/README.md).

| Typed send comparison | Recording comparison |
| --- | --- |
| ![Typed send reference comparison](docs/overlays/typed-send-comparison.png) | ![Recording reference comparison](docs/overlays/recording-comparison.png) |

[Sent comparison](docs/overlays/sent-comparison.png) · [Preview comparison (capsule/play; send button revised later)](docs/overlays/preview-comparison.png)

## Defaults first

- **Framework7 9.4.0**: `Messages` for bubbles/grouping/typing/layout, `Messagebar` for the composer shell and attachments, `Button`, `Popover`, Actions/Action Sheet, `Sheet` for camera, and Framework7 Icons. The voice modules add plugin/factory patterns and DOM events consistent with F7 Core components.
- **Puppertino 2.0.0**: `p-window` desktop shell, `p-button` pages/controls, `p-field` and automatic dark tokens.
- **F7 defaults are not restyled**: bubble shapes/tails, messagebar geometry, popover surface/arrow, button pressed states, attachment strip and icon font. Voice-specific CSS is limited to waveform bars, timeline text, capsule stages, speed rows, hint copy and focus/touch accessibility.
- **Accessible color adjustments**: theme blue is `#0060c0` (the stock `#0088ff` white text is below AA); gray labels are darkened; recording red uses `#c81e2b` light / `#ff6961` dark. Sent and received bubble palettes come from F7 variables.
- **F7's left button is the size baseline, untouched**: in idle and preview the leading `+` / `X` button and textarea keep Framework7's own 40px dimensions at every viewport; the earlier mobile-only 44px overrides were removed. Ordinary sent-bubble play and recording stop render as 30px circles. In preview, relative to that 40px F7 anchor, the capsule is 78px high with a 40px play circle, a 70×30px `+ duration` pill and the green 38×28px SVG send button. In recording, the reference replaces the leading pane and textarea with a 337×63px capsule containing 53 bars, the timer and a 31px red stop circle with a 9px square.
- **No custom icon set**: only Framework7 Icons are used. Play/pause glyphs are nudged half a pixel onto the optical centre of their circles, and the stop glyph's inherited margin from F7's `span ~ i` button rule is removed, so all three sit centred.

## Responsive, appearance and accessibility

- Width decides the presentation: below 720 px the conversation is full-bleed and Actions use F7's grid Action Sheet; at 720 px and above it sits in a Puppertino window and Actions use a popover. Width changes are handled on the next open.
- Checked at 320, 390, 720, 1440 px, light and dark where applicable. The composer capsule, action button, preview player and hint stay within the viewport. At 320 px the preview tightens its gap so a scrubbable waveform, play, `+ duration` and send still fit inside the same capsule; the scrub-expanded state also fits, with 10 bars and an 8px gap beside the total time.
- Focus-visible rings are explicit on scrubbers and buttons where F7 removes outlines. The waveform is a keyboard-operable `role="slider"` with numeric ARIA values and readable `aria-valuetext`. Speed rows use `role="menuitemradio"`, `aria-checked`, arrow/Home/End navigation, and Escape closes the F7 popover.
- The quick-tap hint is an F7 tooltip-style Popover, also present as the off-screen `aria-describedby`/`title` text. The action's accessible name changes for record, stop and send-voice states.
- The F7 Messages list is a labelled `role="log"` with a polite live region announcing hint, record start, preview, resume, send, cancel and receiver transcript actions. The page root is the single `main` landmark.
- Dark mode follows the OS through Framework7 `darkMode: 'auto'`, Puppertino and F7 variables. `prefers-reduced-motion` disables the recording-bar transition and the preview scrub morph; F7 handles popover motion.
- Verified in Chrome with mouse and touch input. Waveform taps/drags were exercised at edges and interior points while playing and paused, in both messages and preview. Mouse and touch press-hold-release both leave recording active without sending or entering preview; a subsequent explicit tap on the red control stops into preview. No page or console errors were observed.
- `axe-core` WCAG A/AA checks returned **0 violations** across 12 states: mobile light initial, hint, recording, preview, preview playing, **preview scrub-expanded**, speed menu and expanded transcript; mobile dark hint; desktop light initial; desktop dark hint and speed menu.
- The voice path made **0** `getUserMedia` calls in the test browsers, no voice error alert appeared, and no auto-play occurred on send or mock reply.

## Stack and files

- Framework7 Core 9.4.0, Framework7 Icons 5.0.5, Puppertino 2.0.0, Vite 8.4.6
- Plain JavaScript modules; no React/Vue. Voice transport uses a hidden `<audio>` and F7 components. Demo capture is simulated; camera still uses the browser camera and native `<video>`.

```text
index.html                       Single conversation surface, F7 messagebar markup
src/main.js                      F7 setup, Messages hydration, attachments, Actions, camera, emoji
src/components/voice-player.*    Standalone Framework7-style audio player component
src/components/voice-composer.*  Standalone Framework7-style voice composer component
src/components/voice-utils.js    Shared waveform and clock helpers
src/demo-voice-capture.js        Microphone-free capture adapter for the demo
src/data.js                      Seed conversation, waveform data, emoji, places, replies
src/lib.js                       Escaping, icons, ids and time formatting
src/styles.css                   Conversation shell, media, emoji and camera styles
public/media/                    Three locally generated demo audio files
docs/voice-components.md         Component API, events, adapter contract and decisions
docs/reference-alignment.md      Measured reference geometry and overlay conclusions
docs/references/                 Original user-supplied reference crops, unmodified (index in README)
docs/overlays/                   Normalized references, demo captures and overlays
docs/screenshots/                Captures from the final production build
dist/                            Production build
```

## Prototype limits

- Everything is in memory. Refreshing resets the conversation, speeds and staged attachments. Replies are local mocks; there is no account, network service, delivery status, persistence or push notification.
- Recorded voice is simulated: it looks and behaves like an iMessage voice note, and its audio is a silent WAV of matching length. It is not a real recording. A production integration can replace the `capture` adapter without changing VoiceComposer.
- No text or live speech recognition runs in the voice path. Received transcript copy is bundled in the seed/mock reply and is revealed after a short simulated delay. Regular new recordings have no transcript; the `reference=sent` demo seed carries a fixed inline transcript to reproduce the supplied iMessage screenshot.
- Photos, videos, location and camera behavior are retained from the prior prototype. Camera capture may request camera/microphone access; only the voice composer is microphone-free. Emoji insert into the draft. Location sends a text selection. Attachments use temporary object URLs.
- Delivery status is mocked only as the static `Delivered` footer in the reference seed; `Keep` removes that footer control but there is no expiry service. Timestamps beyond the seeded day heading, read receipts, conversation list, message reactions and pinned audio remain out of scope.

## Credits

- [Framework7](https://framework7.io/), [Puppertino](https://puppertino.com/) and Framework7 Icons provide the interface foundation.
- Voice interactions were checked against [Apple Support: send and receive audio messages in Messages on iPhone](https://support.apple.com/zh-sg/guide/iphone/iph2e42d3117/ios).
- The demo voice notes and app mark were generated locally for this prototype.
