# iPhone 16 bottom-capture alignment

## Authority and normalization

The four images supplied in `C:\Users\sen\Pictures\im` are the current authority. They show the bottom of the same iPhone 16 at its full screen width. The image bottom is the screen bottom, so both horizontal positions and the distance from the composer to the image bottom are meaningful.

They were archived unchanged as [empty.webp](references/empty.webp), [recording.webp](references/recording.webp), [typed.webp](references/typed.webp) and [preview.webp](references/preview.webp). The previous reference crops were removed.

The uploaded files arrived at different pixel sizes: `empty.webp` is 1160 wide while the other three are 1179 wide. Per the instruction, all comparisons use CSS to render each image at the **same width** and align their **bottoms**. The comparison sheet below does exactly that; no measurement trusts the unnormalised upload width.

![Four iPhone 16 references rendered at equal CSS width and bottom-aligned](overlays/same-phone-references.png)

All four contain the green sent voice bubble above the composer; that shared bubble is a separate target from the composer geometry. The four composer states are:

| State | Reference | What it establishes |
| --- | --- | --- |
| Empty / idle | `empty.webp` | Leading `+` disc, empty input, waveform action, placeholder `信息 · 短信`. |
| Recording | `recording.webp` | No leading disc. One capsule spans the same right edge as the other states but starts further left, with 53 bars, timer and stop control. |
| Typed | `typed.webp` | `+`, typed text `The only way you will 😁`, and the green send surface. |
| Preview | `preview.webp` | `X`, play circle, compact waveform, `+ duration` pill and green send surface. |

## The measured relationship

After normalising each image to the same CSS width and aligning image bottoms, the four captures agree on the following relationship. Values are expressed in rem at a 1rem = 16 CSS-unit root; viewport width is 24.5625rem and the reference capture is 393 CSS units wide.

| Property | Reference | Share of screen width | CSS implemented |
| --- | --- | --- | --- |
| Non-recording input / preview capsule right edge | x≈365 | 92.88% | right edge 364.48 (22.78rem); within 0.52 CSS unit |
| Non-recording input / preview capsule width | 283.67 | 72.18% | **283.66 (17.729rem)** |
| Preview capsule height / radius | 63 / 31.5 | 16.03% / 8.02% | **3.9375rem / 1.96875rem** |
| Recording capsule | 337×63 from x=28 to the common right edge | 85.75% wide | **21.0625rem×3.9375rem, x=1.75rem** |
| Bottom of input/capsule to screen bottom | 28.33 | 7.21% | **1.770625rem for every state** |
| Gap between leading disc and input | 12.33 | 3.14% | F7 row gap **0.770625rem** |
| Leading disc | about 41.33 wide at x≈28 | 10.52% | F7 default **2.5rem** at x≈28.5; F7 size kept |
| Typed/idle input height | about 40 | 10.18% | F7 default **2.5rem** |

The key finding is that **recording and preview do not have the same left edge**, but they do share the same right edge and bottom distance. Recording has no leading `X`, so its capsule extends into the space the disc occupies in the other three states. The empty, typed and preview input boxes share the narrower right-aligned width; the recording capsule is wider by the removed leading-control slot.

`empty.webp` arrived 19 image-pixels narrower than the other captures. After equal-width scaling, its far-right antialias edge lands a few image-units beyond the other three. The three native-width captures agree on the right edge, so the implementation uses that shared edge and the same capsule width for empty, typed and preview.

## Composer implementation

The old full-width input was replaced rather than cosmetically stretched.

- `.voice-composer .toolbar-inner` uses F7's flex row with the measured **0.770625rem** gap. That places the F7 2.5rem leading disc and the capsule at the reference positions when the toolbar centres the row.
- `.voice-composer:not(.voice-composer--recording) .messagebar-area` is `flex: 0 0 auto; width: calc(100% - 4.833125rem)`, giving the narrower input/capsule for idle, typed and preview. The input field itself fills that area.
- `.voice-composer--recording .messagebar-area` is `flex: 0 0 auto; width: calc(100% - 1.5rem)`. With the F7 1.5rem toolbar content padding, the single recording item is 337 CSS units wide at the 393-wide reference. F7's toolbar padding is not overridden.
- `.chat-composer` gets a state-dependent bottom inset: **0.520625rem** for idle/typed and **0.770625rem** for preview/recording. These compensate F7's different internal bottom gaps and make the input/capsule bottom **1.770625rem** from the viewport bottom in all four states.
- Dark chat background is `#000`; the F7 messagebar itself paints a transparent background, so the 28.33-unit bottom clearance and the area outside the capsule are black as in the captures.

Current geometry at the 24.5625rem reference width:

| State | Leading control | Input/capsule | Bottom gap |
| --- | --- | --- | --- |
| sent / empty | F7 `+`, 2.5rem at x=28.5 | 283.66×40 at x=80.83 | 28.33 |
| typed | F7 `+`, 2.5rem at x=28.5 | 283.66×40 at x=80.83; send surface 38×28 inside | 28.33 |
| preview | F7 `X`, 2.5rem at x=28.5 | 283.66×63 at x=80.83, radius 31.5 | 28.33 |
| recording | none | **337×63 at x=28** | 28.33 |

The difference from the reference is ≤0.52 CSS unit on each capsule edge except the F7 leading disc, which is 2.5rem instead of the reference's approximately 2.58rem. The F7 disc itself and its native press feedback remain untouched.

## Preview details

All values below are rem at the default root; the capsule is 17.729rem wide at the reference viewport.

- Capsule: 17.729rem wide, 3.9375rem high, radius 1.96875rem, dark fill `#1f1f1f`. Its `.messagebar-area` is the same box.
- Play circle: 1.916875rem visible circle inside a 2.75rem hit box; dark fill `#3d3c3f`; shared 1rem play glyph with the 0.09em area-centroid correction.
- Waveform: 5.125rem wide by 0.708rem high, 21 visible bars at the reference width, each at most 0.125rem wide with a 0.125rem gap. The 21 bar heights measured from `preview.webp` are `4,4,4,4,4,4,6,8.67,9.33,9.33,11.33,10,9.33,9.33,4,4,4,4,4,4,4` CSS units (at the 393-wide reference). The preview retains 38 source samples and 37 interpolated midpoints; at rest only 21 evenly distributed source bars are visible, and a scrub reveals all 75.
- `+ duration`: fixed 3.645625rem × 1.520625rem, dark fill `#363538`, 13-unit semibold text and the measured plus glyph. The reference shows `+ 0:05`; the live preview of a four-second simulated recording shows its actual total.
- Send: unchanged inline SVG squircle, 2.375rem × 1.75rem in `#65c467`, 1.083125rem inside the capsule's right edge, with the 2.75rem hit box.
- X/leading states: `.toolbar-pane` and input/capsule fill use the same `#1f1f1f` in dark mode.

### Scrub-expanded state

Holding or dragging the preview waveform still uses `scrubstart` / `scrubend`; the Native TouchHighlight implementation was not disabled. At the 390-wide test width:

| Item | Rest | Held |
| --- | --- | --- |
| Capsule | 280.7×63 | same size/position |
| Play button | visible 30.67 circle, still in its hit box | collapses to zero |
| Capsule padding | 1rem left / 4.208125rem right | 1rem / 1rem |
| Waveform | 79, 21 rest bars | **202.7**, all 75 bars |
| Time slot | 58.33 with pill | 34 plain total time |
| Gap to time | 12 | 12 |
| Send | visible | fades/slides out and is non-interactive |

Width/height/padding transitions remain 280ms with the same easing; reduced-motion sets them to `0s`. Releasing during playback lands on the playing layout: about 115.9-waveform and the 21.42 elapsed label with a 12 gap. Pausing restores the 79 waveform and the 58.33 pill. At 320, 360 and 430 wide the held waveform is 132.7, 172.7 and 242.7; the resting bar counts are 5, 13 and 21, and the scrub always shows 75. The capsule and all its content stayed within the viewport at every tested width.

## Sent voice bubble

The green bubble in all four captures is the same component. The implementation now matches the new capture rather than the removed earlier crop:

- fill `#65c766`; body 16.958×3.521rem plus a 0.396rem right drop tail in a 16.958×3.937rem box;
- white 1.5rem play circle with a `#65c766` triangle; 16-unit glyph; no speech-bubble transcript, footer or preceding text bubble;
- 39 bars, at most 0.125rem wide with a 0.125rem gap, maximum height 2.188rem, 13-unit semibold duration at 60% white;
- the first six bars are in the foreground/white state in the reference capture; the seeded reference clip starts at 0.0615 seconds, while the clock floors to zero;
- a scalable SVG alpha mask, sized with `mask-size: 100% 100%`, draws the body and overlapping drop tail. It replaced the fixed-coordinate path clip so the silhouette uses no fixed unit.

The avatar/title above it reads `前天 00:32`; the title uses the dark F7 title color `#8e8e93`.

The reference captures show the bubble at different moments (`00:00` in three and `00:01` with more foreground bars in typed); the app's reference seed represents the resting zero state and normal playback advances the foreground bars and elapsed clock.

## Colors from the new captures

- Sent bubble: `#65c766`; input/capsule, leading disc interior: `#1f1f1f`.
- Preview play circle: `#3d3c3f`; preview pill: `#363538`; waveform gray: about `#6c6c6c`; send: `#65c467`.
- Recording bars: `#e56565`; timer: `#dc8686`; stop-disc fill: `#6f3131`; stop glyph: `#eb534e`.
- Typed placeholder is `信息 · 短信`; the typed reference text is `The only way you will 😁`.

These replace the older reference colors. WebP compression and colour-profile conversion introduce a few levels of variation; the chosen values are the modal/median fills in the delivered files.

## Relative units

The authored CSS and the runtime inline sizes now use relative units only. All fixed lengths in `src/styles.css`, `src/components/voice-player.css` and `src/components/voice-composer.css` were converted from the measured values to `rem` at 1rem = 16 CSS units; percentages are used for layout widths, viewport share and state alignment. The two inline sizes written from JavaScript (composer action width and app viewport height) are also `rem`. No authored `.css` or `.js` file contains a fixed-unit `px` length. Framework7's own vendor CSS is imported unchanged and still uses its upstream units internally.

## Accessibility note

The reference sent bubble's duration is 60% white over its green fill. On the new `#65c766` it measures about **1.58:1**, so axe still reports exactly one `color-contrast` finding on `.voice-player__total` for `/?reference=sent`, just as it did against the earlier `#33c959`. The colour is kept to match the capture and the exception is documented; all other checked states, including the compact preview and scrub-expanded preview, have zero axe violations.

## Known limits

- The F7 leading disc stays at F7's default 2.5rem while the current reference disc measures about 2.58rem. Its centre and the capsule edges are nevertheless within about half a CSS unit after the row gap and area widths above are applied.
- `empty.webp` arrived at a different pixel size; its scaled right edge is the one outlier in the set. The other three captures agree on the common right edge and that is what the implementation follows.
- The reference captures are static moments of a live conversation. Timer text (`0:12`, `+ 0:05`) and the sent bubble's elapsed time vary with playback/recording state in the app.
- Framework7 internally still uses its own upstream units; the relative-unit rule applies to this project's authored CSS and inline length values.
