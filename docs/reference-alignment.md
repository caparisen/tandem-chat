# iMessage reference alignment

## Latest corrections (authoritative)

Later reference images and feedback revised five parts of this pass:

- **Send buttons use iOS continuous corners, not CSS circular arcs.** They are inline **SVG squircles** generated as 38×28 with radius 14 and 60% corner smoothing, drawn in a 44px transparent hit box. Typed/staged send uses `#65c467`; preview send uses `#36c759` and sits 18px inside the preview capsule's right edge. This supersedes both the earlier CSS-pill approximation and the blue circular preview send from the first reference. The preview capsule/play geometry stays as aligned below.
- **Preview waveform no longer overlaps `+ duration`.** Bars may shrink and are clipped to the waveform box; below 520px alternating bars are hidden, and below 360px the set is thinned again, so the waveform stays legible and inside the scrubber before the duration pill.
- **Recording state now follows the wide iMessage capsule.** At a 393px viewport it is one 337×63px capsule at x=28, y=4 with no separate leading +/X button, 53 red bars across 209px, an `0:06` timer, and a 31px red stop circle (16px right inset) with a 9px stop square. Use `/?reference=recording` to inspect it. Geometry deltas versus the native 3× reference are ≤1px; the visual comparison is [recording-comparison.png](overlays/recording-comparison.png).
- **Holding the preview waveform morphs the capsule into a scrub view.** The user described the iMessage behavior in text rather than supplying another crop: while the waveform is pressed/dragged, only the waveform and total time remain inside the capsule. The play button and send action leave toward their edges, capsule side padding and the time slot widen, and `+ duration` becomes a plain larger total time. At 390px the waveform grows 65px → 160px and the time slot 70px → 84px; the morph reverses on release or `pointercancel`. Details, timings and responsive measurements are in [Preview scrub-expanded state](#preview-scrub-expanded-state).
- **Play/pause/stop glyphs are optically centred.** The play and pause glyphs in Framework7's icon font sat 0.5px above the circle centre and now receive a 0.5px downward translate. The stop glyph sat 2px to the right because VoiceComposer's injected SVG surface `<span>` triggered F7's `.button > span ~ i { margin-left: 4px }` rule; that inherited margin is now zeroed and the stop square gets the same 0.5px vertical nudge. Rendered glyph offsets are ≤0.2px. See [Icon-centring result](#icon-centring-result).

The baseline sections below record the initial size/layout pass on the first reference crops. Color, gradients and liquid-glass rendering are deliberately ignored. The send buttons, waveform clipping, recording capsule, scrub morph and icon centring above reflect the later supplied references and feedback.

## Original reference files

All six supplied images are archived **unmodified** under [docs/references/](references/README.md); only their file names were normalised. That includes superseded images and the overlap feedback crop, so the folder is a complete audit trail rather than a set of current implementation targets.

| File | Original size | Role |
| --- | --- | --- |
| [01-preview-capsule.png](references/01-preview-capsule.png) | 765×192 | First dark preview reference; capsule, play, pill and waveform baseline. Its blue send circle is superseded. |
| [02-sent-bubble.png](references/02-sent-bubble.png) | 441×242 | Sent voice bubble, transcript, footer and light composer. |
| [03-typed-send.png](references/03-typed-send.png) | 1179×180 | Dark typed composer and green 38×28px SVG send target. |
| [04-preview-compact-feedback.png](references/04-preview-compact-feedback.png) | 379×87 | Light compact preview feedback crop showing the waveform/pill overlap that was fixed; bug evidence, not a target. |
| [05-recording.png](references/05-recording.png) | 1179×224 | Dark recording state with the wide capsule, 53 bars, timer and red stop control. |
| [06-preview-green-send.png](references/06-preview-green-send.png) | 1179×239 | Later preview crop; only its green 38×28px SVG send control was adopted. |

## Baseline and normalization

The left `+` / `X` button is the anchor. It is owned by Framework7 and is left at Framework7's default: **40×40 px** at every viewport. The earlier mobile-only 44px override and the textarea/capsule height overrides were removed. The two reference images have different scales, so each is normalized independently until its left button is 40px:

- Dark preview reference: its non-black `X` circle is 61px wide; scale = `40 / 61`. After scaling, the reference is translated so that circle's centre coincides with the F7 pane centre.
- Sent-bubble reference: its light `+` button is 44px wide; scale = `40 / 44`, then translated so that button's centre coincides with the F7 pane centre.

The F7-owned toolbar gap, message margins, message footer and textarea are not overridden to chase the screenshots.

## Demo states

Four reproducible demo states were added:

- `/?reference=preview` — dark, no messages, four seconds of simulated recording, then the preview with the reference's 38-bar waveform and `0:04` duration.
- `/?reference=sent` — a two-message conversation: a previous outgoing bubble and the reference's sent four-second voice note with an inline two-line transcript, `Delivered` and `Keep`.
- `/?reference=typed` — dark composer with the reference text already typed, so the typed send button can be inspected directly.
- `/?reference=recording` — dark recording state with the wide capsule, 53 reference bars, live timer and red stop button; the preview send uses the later green SVG squircle.

| State | Reference normalized | Demo | 50/50 overlay |
| --- | --- | --- | --- |
| Dark preview | ![](overlays/preview-reference-normalized.png) | ![](overlays/preview-demo.png) | ![](overlays/preview-overlay.png) |
| Sent voice | ![](overlays/sent-reference-normalized.png) | ![](overlays/sent-demo.png) | ![](overlays/sent-overlay.png) |

Combined strips: [preview comparison](overlays/preview-comparison.png), [sent comparison](overlays/sent-comparison.png).  
Geometry-only edge overlays: [preview edges](overlays/preview-geometry-overlap.png), [sent edges](overlays/sent-geometry-overlap.png).

## Dark preview result

The capsule and play geometry from the first preview reference overlap almost completely; the send row below is historical because the send button was later changed to the green SVG squircle:

| Item | Reference normalized | Demo | Delta |
| --- | --- | --- | --- |
| Leading F7 `X` | 40×40 (anchor) | 40×40 | 0 |
| Capsule | about 407×78 at (75,32) | 407×78 at (75,32) | ≤0.5px |
| Play circle | about 40.7×40 at (93.7,51.3) | 40×40 at (93,51) | ≤0.8px |
| Send button | earlier reference: 40px blue circle | later override: 38×28 SVG squircle, `#36c759` | revised by later reference |
| `+ 0:04` pill | about 70.2×29.5 at (339.5,56.6) | 70×30 at (340,56) | ≤1.0px |
| Waveform region | about 176×19 at (149.3,61.8) | 177×19 at (148,61.5) | ≤1.4px |
| Waveform bars | 38 | 38 | 0 |

The capsule therefore matches the reference's roughly **1.95× left-button height** relationship (78px vs the untouched 40px F7 button). The large preview uses a 40px play circle and a 30px pill; its original 40px blue send circle was later superseded by the green 38×28px SVG squircle above. Ordinary message-bubble play buttons remain 30px.

## Sent bubble result

The sent state is close but **cannot be a complete pixel overlay without overriding Framework7 defaults**:

| Item | Reference normalized | Demo | Observation |
| --- | --- | --- | --- |
| Leading F7 `+` | 40×40 (anchor) | 40×40 | anchor, 0 |
| Voice bubble body | 280×118.2 | 280×118 | size matches |
| Play visual circle | 30×29 relative to bubble at (16.4,24.5) | 30×30 at (16,24.5) | matches within 1px |
| Waveform | about 155.5×27.3, starts 58.2px inside bubble | 152×28, starts 54px inside bubble | F7 bubble padding leaves less right-side room |
| Transcript block | two lines, line pitch about 16.4px | two lines, line pitch 16.5px | block box 244×33; F7 bubble height unchanged at 118px |
| Bubble position | left 95.5, top 3.2 relative to the anchored `+` | left 105, top 6.8 | +9.5px right, +3.6px down from F7 message margins |
| `Delivered Keep` footer | about 86px wide, right inset about 22.7px | 76.4px wide, right inset 16px | F7 footer font 11px and message padding retained |
| Input area | about 291px wide after normalization | 313px | F7 messagebar consumes the full available row |

The custom bubble itself has the right dimensions. The residual offsets come from F7's own message-list spacing, bubble right padding, footer typography and full-width messagebar. Forcing those to match would mean overriding Framework7 defaults, which this pass explicitly avoids.

## Geometry edge checks

The following edge-only overlays record the initial pass. They use red for the normalized reference, cyan for the demo and white where edges coincide. The preview demo now shows the later green SVG send button, so its earlier blue-circle send row is intentionally superseded:

| Preview edges | Sent edges |
| --- | --- |
| ![](overlays/preview-geometry-overlap.png) | ![](overlays/sent-geometry-overlap.png) |

## Typed send button result

The third reference is a 1179×180 screenshot, exactly 393×60 CSS at 3×. Its leading `+` is 120px = 40px CSS and its input is 121px ≈ 40.3px CSS, so the F7 defaults already match without any size override. Aligning on the leading `+` gives:

| Item | Reference | Demo | Delta |
| --- | --- | --- | --- |
| Green SVG squircle send | 114×84px = **38×28px CSS** | 114×84px = **38×28px CSS** | exact |
| Pill background | median `#65c467` | median `#65c467` | exact |
| Pill position | x 998–1111, y 30–113 (3×) | x 999–1112, y 18–101 (3×) | +1px x, and y matches after the leading-button anchor is applied (−11.5px at 3×) |
| Right inset in input | 6.3px | 6px | 0.3px |
| White arrow glyph | 42×48px = 14×16px CSS | 42×48px (`font-size:22px`, `scaleY(0.92)`) | 0 |
| Leading F7 `+` | 40px CSS | 40px CSS, untouched | anchor |

The send button is the **SVG squircle**, not a CSS border-radius pill or circle. It is used for typed/staged content (`#65c467`) and now also for preview (`#36c759`); recording keeps its red stop circle. The 44px hit box is transparent around the 38×28px visible shape.

![Typed send button comparison](overlays/typed-send-comparison.png)

F7's input/font metrics are left untouched, so the demo text in this 393px viewport wraps one word earlier than the SF Pro reference; that does not affect the send button bounds.

## Conclusion

- **Preview state:** practically overlays at the size level after anchoring on the untouched F7 button; remaining box deltas are within about 1.4px.
- **Sent state:** the voice bubble, play circle, transcript spacing and waveform bar count/size are aligned, but the overall state is offset horizontally/vertically and in the composer width because of F7's own defaults. A literal full-screen overlap would require changing those defaults, so it was not forced.
- **Typed send button:** the green SVG squircle overlaps the reference almost exactly: identical 38×28px visual size, identical sampled color, matching arrow bounds, and sub-pixel-to-1px placement after anchoring the untouched F7 `+` button.

## Recording state result

| Item | Reference (3×) | Demo | Delta |
| --- | --- | --- | --- |
| Capsule | 337×62.7px CSS at x=28, y=4.7 | 337×63px at x=28, y=4 | ≤0.7px |
| Waveform | 53 bars, 209.3px wide, max 21.3px high | 53 bars, 209px wide, 22px box | ≤0.7px |
| Timer | 25.7px wide, `0:06` | 26.0px wide, `0:06` | 0.3px |
| Red stop circle | 30.7px, right inset 16px | 31px, right inset 16px | 0.3px |
| Stop square | 9.3px | 9.3×9.7px | ≤0.3px |

![Recording state comparison](overlays/recording-comparison.png)

## SVG squircle send result

The visible send surface is an inline SVG path (38×28, radius 14, 60% smoothing) with CSS `border-radius` removed from the visible shape; only the transparent 44px hit box remains rounded for pointer handling. Typed send matches the reference's 114×84px/3× shape, sampled color and 42×48px/3× white arrow almost exactly after anchoring the untouched 40px F7 leading button. Preview send uses the same SVG geometry in `#36c759` per the later supplied reference.

## Preview scrub-expanded state

No additional reference crop was supplied for this interaction; it implements the described iMessage behavior and was verified from the rendered geometry. While a primary pointer holds or drags the preview waveform, `VoicePlayer` emits `scrubstart`; `VoiceComposer` adds `is-scrubbing-preview` and animates only the preview capsule's contents. The capsule's outer box stays fixed, and the leading F7 `X` is not part of the morph. On release, pointer cancel or lost capture, `scrubend` removes the state and the reverse transition runs.

At the 390px reference viewport:

| Item | Rest | While waveform is held | Change |
| --- | --- | --- | --- |
| Capsule | 295×78px at x=75, y=26 | 295×78px, same position | unchanged |
| Capsule padding | 18px left / 72px right | 18px / 18px | right padding −54px |
| Play button | 40px circle, opacity 1 | width 0, opacity 0, shifted −10px and scaled to 0.78 | leaves to the left |
| Waveform scrubber | 65px | **160px** | +95px |
| Time slot | 70px | **84px** | +14px |
| `+ duration` | 70×30px filled pill, 13px, plus icon 16px | 84×30px, transparent, 17px semibold, plus icon width 0, text right-aligned | becomes the plain total time |
| Send action | opacity 1, pointer-active | opacity 0, shifted +22px and scaled to 0.86, `pointer-events: none` | leaves to the right |

The width-bearing properties (play width/min-width/margin, capsule padding, time min-width, pill min-width/padding/font-size) animate over **280ms** with `cubic-bezier(0.32, 0.72, 0, 1)`; send/action and pill fill fade over 160–180ms. Enter samples on 390px: waveform 65 → 120.1 → 153 → 159 → 160px; reverse: 160 → 88.1 → 72 → 65.6 → 65px. Under `prefers-reduced-motion` every computed transition duration is `0s` and the held state applies immediately.

During the drag the time area always shows the total duration, even when audio is playing; the normal elapsed counter is suppressed. After release, playback keeps running if it was active, so the capsule contracts back around the pause button and elapsed counter; in the paused/ended state it rebuilds the `+ duration` pill. The waveform remains a live seek surface throughout: dragging across the enlarged 160px scrubber maps across its full width, and touch, mouse and touch-cancel were all exercised.

The same state was measured at other widths (time slot always 84px, play always 0px): at 320px the waveform grows **23 → 109px** with an 8px gap and 10 visible bars; at 360px 35 → 130px (15px gap, 10 bars); at 720px 363 → 458px (38 bars); at 1440px 395 → 490px (38 bars). In every case the scrubber and total time remain inside the capsule and the capsule stays inside the viewport. Light mode was also checked; it uses the same geometry with F7's light surfaces.

![Preview held in the scrub-expanded state](screenshots/voice-preview-scrubbing.png)

## Icon-centring result

Glyph offsets below are measured from rendered 3× pixels relative to each circular button's centre. Positive vertical values mean below the centre.

| Control | Before | After | Correction |
| --- | --- | --- | --- |
| Preview play (`play_fill`, 20px) | centred horizontally, 0.5px high | centred horizontally, ≤0.2px low | 0.5px downward nudge |
| Preview pause (`pause_fill`, 20px) | centred horizontally, 0.5px high | centred horizontally, ≤0.2px low | same rule |
| Sent-bubble play/pause (16px) | centred horizontally, 0.5px high | centred horizontally, ≤0.2px low | same rule |
| Recording stop (`stop_fill`, 13.5px) | 2.2px right, 0.7px high | ≤0.2px horizontal, vertically centred | zero F7 `.button > span ~ i` margin plus 0.5px downward nudge |

The stop offset was structural rather than a font-metric issue: the SVG send surface is injected as the action button's first child while it is hidden, and F7's generic icon-spacing rule still applied to the following `<i>` in the flex row. It shifted the flex-centred icon by 2px. Removing only that inherited voice-action margin leaves F7's own icon box and glyph untouched.
