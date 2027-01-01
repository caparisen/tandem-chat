# Tandem — bubble list + composer

A mobile-only, conversation-only chat prototype built with **Framework7 Core 9.4.0** and plain JavaScript. There is no React, no Vue and no desktop window shell.

The page contains only what a mobile conversation screen needs: **a bubble list and a composer**. Voice messages follow an iMessage-style press-and-hold recording model with an explicit red stop control, and the recorder sits inside the F7 input field instead of beside it.

**Live demo:** https://benisen.com/tandem-chat/

| Mobile light | Mobile dark |
| --- | --- |
| ![Mobile light](docs/screenshots/mobile-light.png) | ![Mobile dark](docs/screenshots/mobile-dark.png) |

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
- **More → Audio remains the hands-free path.** It starts recording directly, including when a text draft is present (the draft is preserved and restored). The red stop inside the capsule opens a compact 3.9375rem-high preview in the same composer. Preview has play/pause, a scrubbable wave, a 3.645625rem by 1.520625rem `+ duration` pill, the green send action and discard; `+ duration` resumes the same capture, and stopping again creates a longer preview.
- **Composer and play-control geometry.** The four full-screen iPhone 16 bottom captures now define a shared right edge, width and bottom inset. On the 393-wide reference (24.5625rem; created with relative units), idle, typed and preview inputs/capsules are **17.729rem wide** and end 1.770625rem above the screen bottom; the recording capsule is **21.0625rem wide**, starts where the leading disc would be, ends on the same right edge, and uses the same 1.770625rem bottom inset. The preview capsule is **3.9375rem high with a 1.96875rem radius**, the same height/radius as recording. Input widths are set on `.messagebar-area`, which also makes preview's area equal its capsule so F7's native TouchHighlight wraps the visible shape. F7's leading `+`/`X` remains 2.5rem (the measured reference disc is slightly larger), and the F7 row gap is set to **0.770625rem** to match the capture. F7's default toolbar padding is kept; recording gets its width from `.messagebar-area`, not a toolbar-padding override.
- **Recording width is restored from the new full-screen captures.** The old 361-wide F7-default-width experiment is replaced by the measured **21.0625rem capsule at the 24.5625rem reference width**, from x=1.75rem to the common right edge. This is done without re-adding a custom `.toolbar-inner` padding rule: the recording `.messagebar-area` is sized to the reference and F7 centres that single item. The 53 reference bars, timer and stop circle with the measured red palette remain inside it; all four states share the 1.770625rem bottom clearance.
- **Send buttons use the iMessage rounded shape, drawn as SVG.** Typed/staged send is a **2.375rem by 1.75rem** `#65c467` button; preview send is the same shape and green in the new captures. Both use an inline SVG continuous-corner squircle (radius 0.875rem, 60% smoothing) rather than CSS `border-radius`, which only joins circular arcs. The hit box stays 2.75rem. The preview send surface sits inside the 63-high capsule with its measured right inset.
- **Sent voice bubbles match the full-screen iPhone captures.** The sent voice state is a **16.958rem by 3.9375rem** green bubble (`#65c766`) with a white 1.5rem play circle, green triangle, 39-bar waveform, 13-unit semibold time and the drop tail below its 3.520625rem body. It has no transcript, delivery footer, `Keep` link or earlier outgoing text bubble. All sent voice messages use this green bubble; sent text bubbles keep F7's blue theme surface and stock tail.
- **Preview waveform never overlaps `+ duration`.** The compact resting waveform shows **21 evenly distributed bars** at the reference width (13 at 350–360 wide, 5 below that). The bars are at most 0.125rem wide with 0.125rem gaps; the measured shape changes to the dotted ends/central peaks from the new preview capture. The preview keeps 38 source samples and adds 37 linearly interpolated midpoint bars; hidden samples remain in the DOM and all **75 bars** appear while scrubbing. Sent voice bubbles use their own 39-bar reference waveform.
- **Holding the preview waveform expands it for scrubbing.** While a pointer presses or drags the preview waveform, the capsule animates to just that waveform and the total time: play collapses out to the left, the send action leaves to the right, and `+ duration` dissolves into a plain, larger total duration as its fill and plus icon fade. At the 390-wide test width the waveform grows from **4.9375rem to 12.66875rem**, the time slot shrinks to **2.125rem**, and the capsule side padding shrinks from `1rem / 4.208125rem` to `1rem / 1rem`. The waveform switches from 21 rest bars to **75 bars** (38 samples plus 37 midpoints). While the drag is active the display stays on the total time even if playback is running. Releasing or cancelling reverses the morph. The leading F7 `X` remains the discard control. The morph is immediate under `prefers-reduced-motion`. During ordinary preview playback the elapsed label alone is shown; its slot shrinks to about its text width, so the waveform extends to about **7.24rem** and still sits **0.75rem** from the time. Pausing restores the 3.645625rem `+ duration` pill.
- **Authored CSS uses relative units only.** Every length in `src/styles.css`, `src/components/voice-player.css` and `src/components/voice-composer.css` was converted to `rem`, `%` or another relative unit at a 1rem = 16-unit root. JavaScript-written inline sizes use `rem` as well. Framework7's imported vendor CSS is unchanged upstream. The reference-driven sizes were first measured against equal-width, bottom-aligned captures, then implemented without fixed-unit CSS lengths.
- **Waveform dragging works anywhere while playing.** The whole waveform rectangle starts a seek, not just a bar, the thumb, or the already-played portion. Dragging from one edge to the other updates time, progress, playhead, ARIA values and the preview player. The audio starts if the waveform is tapped while paused. In addition, dragging the audio bubble horizontally seeks like the iPhone guide's swipe gesture.
- **Speed can be reached by click or press-and-hold.** The speed pill opens the four-option F7 Popover (1×, 1.25×, 1.5×, 2×). Pressing and holding either the play button or the speed pill also opens it; the follow-up click is suppressed so playback is not toggled by accident.
- **Send-time transcription is gone.** The pre-send transcript editor, send-as-text action, live SpeechRecognition wiring and outgoing transcript-generation controls are removed. No sent voice bubble has a transcript affordance or a transcript/footer seed; received notes keep an optional **Transcribe / Hide text / Show text** reveal for mock content.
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

- `/?reference=preview` — dark, empty conversation; after four seconds of simulated recording it shows the compact 3.9375rem preview with the reference's 38-source/21-rest-bar waveform. The reference image also contains the sent bubble above it; this mode isolates the composer.
- `/?reference=sent` — dark mode: the `前天 00:32` title, the green 0.4-second sent voice note (`00:00`, first six bars highlighted, no transcript/footer), and the idle composer. The seeded initial 0.0615s seek reproduces the resting crop; normal playback advances the foreground bars.
- `/?reference=typed` — the typed dark composer with `The only way you will 😁` and the measured green send button.
- `/?reference=recording` — dark recording state: 21.0625rem wide capsule, 53 reference bars, running timer and red stop control. It keeps recording while open.

The four current references are the full-screen-width iPhone 16 bottom captures `empty`, `recording`, `typed` and `preview`, archived unchanged under [docs/references/](docs/references/README.md). After CSS-rendering all four at the same width and aligning their bottoms, the **idle, typed and preview input boxes share a 17.729rem width ending 22.78rem from the left edge** at the 24.5625rem reference width, while the **recording capsule is 21.0625rem wide** because it replaces the leading disc and gap but keeps the same right edge. All four keep **1.770625rem** clear below the input/capsule. F7's leading disc remains 2.5rem; the reference disc is about 2.58rem. The green sent bubble is unchanged in size but now uses the captures' `#65c766`; the preview uses the measured 21-bar waveform, play fill, pill and send green. See [docs/reference-alignment.md](docs/reference-alignment.md) for the normalization and measurements.

The current four user-supplied captures are preserved unmodified in [docs/references/](docs/references/README.md): `empty.webp`, `recording.webp`, `typed.webp` and `preview.webp` (originally `file (2).webp`, `file (1).webp`, `file (3).webp` and `file.webp`). The previous reference images and their overlays were superseded and removed.

| Equal-width, bottom-aligned reference set |
| --- |
| ![Four iPhone 16 references rendered at equal CSS width and bottom-aligned](docs/overlays/same-phone-references.png) |

The sheet is rendered with CSS at one width and one bottom line, so the differing upload sizes no longer affect the comparison. The reference folder keeps the original delivered WebP bytes; their differing image dimensions are documented there.

The four reference captures and the current implementation findings are documented in [reference-alignment.md](docs/reference-alignment.md).

## Defaults first

- **Framework7 9.4.0**: `Messages` for bubbles/grouping/typing/layout, `Messagebar` for the composer shell and attachments, `Button`, `Popover`, Actions/Action Sheet, `Sheet` for camera, and Framework7 Icons. The voice modules add plugin/factory patterns and DOM events consistent with F7 Core components.
- **F7 defaults are largely preserved**: grouping, messagebar shell, popover surface/arrow, button pressed states, attachment strip and icons; the leading `+`/`X` stays F7’s 2.5rem and the sent-text bubble keeps F7’s stock tail. The voice composer intentionally sizes `.messagebar-area`, the toolbar row gap and the dark fills to the new full-screen captures, as documented above. The one local shape override is the green sent-voice bubble silhouette required by those captures; voice-specific CSS otherwise covers waveform bars, timeline text, capsule stages, speed rows, hint copy and focus/touch accessibility.
- **Accessible color adjustments**: theme blue is `#0060c0`; gray labels are darkened; recording red uses `#c81e2b` light / `#ff6961` dark. The sent green reference’s time label uses the crop’s 60%-white color and is therefore the one documented axe contrast exception; the surrounding UI and all other reference states remain at zero violations.
- **F7's left button is the size baseline, untouched**: in idle, typed and preview states the leading `+` / `X` disc keeps Framework7's default 2.5rem at every viewport, and the input/capsule keeps F7's 2.5rem text-entry height. Relative to the new captures, the F7 row gap is 0.770625rem and the area widths are 17.729rem (non-recording) and 21.0625rem (recording) at the 24.5625rem reference width, with 1.770625rem bottom clearance. The visible preview play circle is 1.916875rem in a 2.75rem hit box; the pill is 3.645625rem by 1.520625rem. The sent green voice uses a 16.958rem by 3.9375rem clipped bubble, a 1.5rem play circle and 39 bars.
- **No custom icon set**: only Framework7 Icons are used. The 1rem play triangle is shifted horizontally by `0.09em` (or the matching relative factor) so its area centroid coincides with the circle centre; pause bars are symmetric and centred, and the stop glyph's inherited margin from F7's `span ~ i` button rule is removed. Play and pause area centroids sit within a small fraction of a rem of their circle centres.

## Mobile layout, appearance and accessibility

- The prototype is mobile-only: the conversation fills the viewport at every width, More and Location use Framework7's Action Sheet and Emoji uses an F7 Popover. There is no desktop window, width-triggered Actions popover or separate desktop appearance.
- Checked at 320, 360, 390 and 430 wide in light and dark mode. The composer capsule, action button, preview player and hint stay within the viewport. The preview rest view shows 21 bars at 390/430 wide, 13 at 360 and 5 at 320, while the scrub-expanded state always renders all 75 bars. The capsule is 13.166875rem wide at 320, 15.666875rem at 360, 17.541875rem at 390 and 20.041875rem at 430, with the 1.770625rem bottom clearance in every state, and its width/position stay fixed during the scrub morph.
- Focus-visible rings are explicit on scrubbers and buttons where F7 removes outlines. The waveform is a keyboard-operable `role="slider"` with numeric ARIA values and readable `aria-valuetext`. Speed rows use `role="menuitemradio"`, `aria-checked`, arrow/Home/End navigation, and Escape closes the F7 popover.
- The quick-tap hint is an F7 tooltip-style Popover, also present as the off-screen `aria-describedby`/`title` text. The action's accessible name changes for record, stop and send-voice states.
- The F7 Messages list is a labelled `role="log"` with a polite live region announcing hint, record start, preview, resume, send, cancel and receiver transcript actions. The page root is the single `main` landmark.
- Dark mode follows the OS through Framework7 `darkMode: 'auto'` and F7 variables. `prefers-reduced-motion` disables the recording-bar transition and the preview scrub morph; F7 handles popover motion.
- Verified in Chrome with mouse and touch input. Waveform taps/drags were exercised at edges and interior points while playing and paused, in both messages and preview. Mouse and touch press-hold-release both leave recording active without sending or entering preview; a subsequent explicit tap on the red control stops into preview. No page or console errors were observed.
- `axe-core` WCAG A/AA checks returned **0 violations** for mobile light/dark initial, hint, recording, preview, preview playing, preview scrub-expanded, speed menu, expanded transcript, typed-reference and recording-reference states. The sent reference has one `color-contrast` finding on `.voice-player__total`, whose 60%-white color over `#65c766` measures about 1.58:1; this is the measured reference style and is documented rather than silently darkened.
- The voice path made **0** `getUserMedia` calls in the test browsers, no voice error alert appeared, and no auto-play occurred on send or mock reply.

## Stack and files

- Framework7 Core 9.4.0, Framework7 Icons 5.0.5, Vite 8.4.6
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
public/media/                    Four locally generated demo audio files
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
- No text or live speech recognition runs in the voice path. Received transcript copy is bundled in the seed/mock reply and revealed after a short simulated delay. Outgoing voice notes have no transcript or footer; the new green sent reference carries none either.
- Photos, videos, location and camera behavior are retained from the prior prototype. Camera capture may request camera/microphone access; only the voice composer is microphone-free. Emoji insert into the draft. Location sends a text selection. Attachments use temporary object URLs.
- No delivery status or Keep link is shown in the current reference states. Timestamps beyond the seeded day heading and the sent reference's `前天 00:32` title, read receipts, conversation list, message reactions and pinned audio remain out of scope.

## Credits

- [Framework7](https://framework7.io/) and Framework7 Icons provide the interface foundation.
- Voice interactions were checked against [Apple Support: send and receive audio messages in Messages on iPhone](https://support.apple.com/zh-sg/guide/iphone/iph2e42d3117/ios).
- The demo voice notes and app mark were generated locally for this prototype.
