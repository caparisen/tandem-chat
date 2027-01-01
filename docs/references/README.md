# Supplied reference images

These are the six iMessage screenshots and feedback crops supplied during the voice-composer redesign. They are archived here as **unmodified copies** of the images used for the comparisons; only the file names were changed to make their role clear. They document visual-intent decisions, not bundled app assets, and some were superseded by later images (see the notes below and [reference alignment](../reference-alignment.md)).

| File | Original crop | What it governs |
| --- | --- | --- |
| [01-preview-capsule.png](01-preview-capsule.png) | 765×192 | First dark preview reference: the 78px capsule, 40px play button, 70×30px `+ duration` pill and general waveform placement. Its blue circular send button was later superseded by `06`. |
| [02-sent-bubble.png](02-sent-bubble.png) | 441×242 | Light sent-voice bubble: 30px play circle, white waveform, duration, inline transcript, delivered/keep footer, and the light composer below it. |
| [03-typed-send.png](03-typed-send.png) | 1179×180 (393×60 CSS at 3×) | Dark typed composer: the green 38×28px send shape, its continuous corners, white arrow and inset. |
| [04-preview-compact-feedback.png](04-preview-compact-feedback.png) | 379×87 | A feedback crop of a compact light preview, reporting that the waveform ran into the `+ 0:02` pill. This is bug evidence, not a geometry target. |
| [05-recording.png](05-recording.png) | 1179×224 (393×74.7 CSS at 3×) | Dark recording state: one wide 337×63px capsule, 53 red bars, `0:06` timer and the 31px red stop circle with its 9px square. |
| [06-preview-green-send.png](06-preview-green-send.png) | 1179×239 (393×79.7 CSS at 3×) | Later preview reference supplied with “发送按照这个”: the green 38×28px SVG send surface in `#36c759` and its inset. Only the send control was adopted from this image; the preview capsule/play/pill geometry stays as aligned in the earlier preview reference. |

The later images supersede earlier details, so the set is intentionally not mutually consistent. The authoritative resolution order is documented in [reference alignment](../reference-alignment.md): SVG continuous-corner send surfaces replace the first preview's blue circle, the overlapped waveform is fixed in code rather than matched, and the recording state replaces the earlier compact composer during capture.

All six files were copied byte-for-byte from the supplied attachments; their SHA-256 hashes are unchanged by the rename. The user-supplied preview-scrub-expanded behaviour (holding/dragging the preview waveform so only the waveform and total time remain) was described in text rather than supplied as an image, so it has no crop here; its implementation is described in the alignment document and shown in the demo screenshots.
