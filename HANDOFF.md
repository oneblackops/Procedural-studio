# Procedural Studio: handoff

Last updated 28 December 2026.

All three tabs are built. The newest work, **waiting for the owner to test it**, is the Domain-warped noise engine, Post-FX, and painting from an uploaded picture.

## Rules that apply to everything

- **Fully offline.** No external APIs, AI calls, CDNs or web fonts. Every dependency is installed through npm and bundled.
- **The build must work by double-clicking `dist/index.html`.** Browsers block ES modules on `file://`, so `vite.config.ts` emits one classic script. Code splitting and separate worker files will not load that way.
- **Same settings and seed, same result.** Use `createRng` / `hashSeed` from `src/lib/random.ts`, not `Math.random()`, for anything that affects the artwork.
- **No fixed looks.** An engine is a set of parameters driven by the brand asset, palette and seed, not a preset.
- `npm run build` must pass with zero TypeScript errors.

## Running it

```
npm install
npm run dev       # development server
npm run build     # type-check, then build into dist/
npm run lint
```

`dist/index.html` and the dev server are different origins, so saved work and added fonts do not carry between them.

Stack: Vite 8, React 19, TypeScript 7, Tailwind CSS 4, roughjs, imagetracerjs, gifenc, mp4-muxer, webm-muxer, three, lucide-react.

## What is built

### Shared sidebar

- **Brand asset:** SVG, PNG or JPG (browse or drop), or an editable wordmark. A sample plant loads by default.
- **Brand role:** Hero, Mask, Tile, Repel, Scatter, Stamp or Off, with scale, rotation, offset, opacity, blend and colour.
- **Seed** and **colour palette** (up to 12 swatches; the first two are the neutrals).
- **Canvas:** 1:1, 4:5, 9:16, 16:9 or custom size, grain, vignette and frame.
- **Preset:** load a brand system JSON. It is saved from Tab 1's export bar.

### Tab 1: 18 engines

| Id | Label | Vector (SVG) | Lottie |
|---|---|---|---|
| `hand` | Hand-drawn | Yes | Yes |
| `grid` | Modular grid | Yes | Yes |
| `particles` | Dots & dither | Yes | Yes |
| `field` | Field lines | Yes | Yes |
| `halftone` | Collage & stripes | Yes | Yes, large |
| `woven` | Woven plaid | Yes | Yes |
| `mosaic` | Tile mosaic | Yes | Yes |
| `painterly` | Painterly grain | No, per pixel | No |
| `warped` | Domain-warped noise (liquid, silk, contours) | No, per pixel | No |
| `ascii` | Glyph matrix | Yes | No, too many letters |
| `mesh` | Mesh & glass | No, per pixel | No |
| `type` | Repeating type | Yes | Yes |
| `sorting` | Sorting bars | Yes | Yes |
| `sunburst` | Sunburst (halftone arc, fan, dashes, ripples) | Yes | Yes |
| `ribbons` | Ribbons & tubes | Yes | Yes |
| `bubbles` | Bubble pack | Yes | Yes |
| `wireframe` | Wireframe sphere, or torus | Yes | Yes |
| `optical` | Optical (checkerboard, dot-ring) | Yes | Yes |

**Text and brand overlay** (Tab 1's right panel; Tab 2 under Design):

- **Hidden** draws the engine's artwork only: no words, labels, badges or numbers, and every brand role is off (`driveOf` in `render.ts`). Three engines are made from the brand or the words, so they still draw them: Hand-drawn, Glyph matrix and Repeating type. So do settings that name the brand as a shape or picture, such as Bubble pack's "Brand shape".
- **Every other style** has a 3x3 pad, horizontal and vertical placement, and X/Y offsets (`placeBlock` in `text.ts`).
- **Text colour and background:** text colour for every style; box colour, opacity, width and height for Panel, Card, Glass and Banner (`look`, `fitHeight` in `text.ts`). Colours are Auto, a swatch or a custom hex. Stored with the words (`CopySettings`), so all three tabs and every engine share them; the text style and placement stay per engine. A size of 0 fits the words. In a box set by hand, the words wrap, and shrink only if they do not fit. A banner that is narrowed or see-through floats over the artwork instead of taking a strip of the page.
- **Modular grid line drawings:** six extra grid types (twisted ribbon, wave-stack, dual-focal lattice, asymptotic curves, orbital funnel, radar arcs) live in `effects/drafting.ts`. Each has its own settings; all share position, line and highlight colour, and a gap around plain text. The `phase` control drives their motion and has a different label for each type.
- **Modular grid badges:** random scatter, aligned grid, or manual / edge, where they can be dragged on the Tab 1 canvas (`CanvasHandles.tsx`).
- **Dots & dither callouts** are off by default behind one toggle.

- **Painterly grain** has an input source. *Procedural bands* is the original look. *Uploaded image / SVG* paints the brand asset (`effects/painting.ts`): colours are reduced to the picture's own or the brand palette's, a Kuwahara filter merges them into patches, and seeded strokes follow the shapes. The first two steps make a "study" of fixed size, cached per asset and settings, so motion only redraws the strokes and every export size gives the same painting. The picture is the artwork, so it still shows when the text style is Hidden.

**Post-FX** (last section of the right panel, in all three tabs):

- **Halftone & dither:** 4x4 and 8x8 Bayer, Floyd-Steinberg, dot and line screens, in two colours or the full palette. **Chromatic aberration:** radial or along one angle, with a sharp centre. The colour split runs last.
- One shared setting (`FxSettings`), saved and stored in presets, so it stays on when the engine changes. Off by default.
- It is plain Canvas 2D pixel work (`src/poster/fx.ts`), applied at the end of `renderToCanvas`. That is the only place, so the preview, PNG, JPEG, GIF, MP4 and WebM match. No WebGL is involved, so there is no drawing buffer to preserve. Sizes are in poster units.
- SVG, animated SVG and Lottie never include it, and the export bars say so while it is on.
- Its sliders can be animated from Tab 2 while the effect is on (`fxTargets` in `curves.ts`).

Each engine remembers its own settings, text layout, colours and motion. Words, font, brand and canvas are shared.

### Tab 2: motion

It animates the live brand system, not a copy, so changes made in either tab show in both.

- **Drivers:** any slider of the open engine, plus brand, text and seed, on a Sine, Spring, Step, Ease or Linear curve.
- **Wireframe tilt and roll** always turn full circles at a steady pace (`ui().turn`, `endless` in `curves.ts`), whatever curve an older save holds.
- **Timeline:** play, scrub, loop, 1 to 10 s, 15/24/30/60 fps, speed and intensity.
- **Exports:** MP4 through WebCodecs and mp4-muxer, falling back to recording in real time (MP4 or WebM); GIF; animated SVG; Lottie JSON.

### Tab 3: 3D Studio

The brand asset is extruded with `SVGLoader` and `ExtrudeGeometry`. Drawn lines have no inside, so their painted outline is traced first.

- **Stored like an engine** under the id `solid` (`SOLID` in `poster/types.ts`), but kept out of `ENGINE_IDS`, so it is not offered in Tabs 1 and 2. That is why text, placement, Hidden, grain, frame, presets, drivers and the timeline all work here unchanged. `StudioContext` swaps the open mode while the tab is showing.
- **Controls:** depth, bevel, layer relief; turntable, swing, float or tumble with a rotation speed; finish, roughness, metalness, gloss; light angle, height, colour, back light, room light, floor shadow; camera distance, lens and angle; seeded ring, grid, stack or cluster of copies; plain, glowing or Tab 1 backdrop.
- **Reset engine** (top of the right panel) restores the object, text layout, colour roles and drivers, with an undo until the next change to the object. Shared settings stay: words, text colours and box, palette, canvas and timeline.
- **On the picture:** drag to turn, scroll to zoom, or use the arrow keys.
- **Exports:** PNG of the frame on show (transparent if the background is), WebM, MP4 and GIF. Up to 2160p, except GIF.
- The flat Brand role panel is hidden here, because the brand is the object. "Flat brand mark with the text" adds a small stamp.

### Fonts

System serif, sans and mono; fonts installed on the PC (Local Font Access API); and TTF, OTF, WOFF and WOFF2 files kept in IndexedDB. Presets store a font's name, not its file.

## How the code fits together

| Path | Purpose |
|---|---|
| `src/state/StudioContext.tsx` | Shared state, saved under `procedural-studio/v3` (v2 is migrated) |
| `src/utils/presetIO.ts` | `BrandSystem`, defaults, and strict checking of loaded presets |
| `src/utils/exportMedia.ts` | Every file export |
| `src/components/effects/` | One file per engine, helpers in `shared.ts`, registry in `index.ts` |
| `src/components/ParamControls.tsx` | Builds an engine's controls from its `controls` list |
| `src/components/motion/curves.ts` | `applyMotion(doc, motion, t)`: returns the design at a moment in the loop |
| `src/components/motion/vectorMotion.ts` | Compares recorded frames and turns them into CSS or Lottie keyframes |
| `src/three/geometry.ts`, `copies.ts`, `view.ts` | Artwork to solids, arrangements of copies, and the one shared WebGL view |
| `src/components/effects/solid.ts` | The 3D engine: its controls, movement and colours |
| `src/poster/surface.ts` | Drawing interface with canvas, SVG and recorded-scene versions |
| `src/poster/render.ts` | `renderPoster`, `renderToCanvas`, `renderToSvg` |
| `src/poster/fx.ts` | Post-FX on finished pixels |
| `src/poster/sampler.ts` | Brand silhouette, repulsion and tone sampling |
| `src/lib/` | Import, tracing, text outlines, geometry, noise, colour |

**To add an engine:** write one `Effect` file (defaults, controls, default motion, `render`), add its id to `ENGINE_IDS`, and register it in `effects/index.ts`. Mark a parameter `cyclic` when 0 and 1 look identical; motion can then run through it without a visible seam. Pass a `reach` to `define` for a mark that is stamped thousands of times: canvas then copies a small picture of it, because thousands of tiny outlines once made Chrome drop the canvas. Keep the number and order of marks steady while it animates, because vector exports match marks between frames.

## Testing so far, and known gaps

Checked by driving the built app in Chrome with the network off: all engines and their variants, playback, drivers, every export format, presets, uploads, wordmark, fonts and small screens. No network requests were made. Those checks were temporary scripts; **there is no automated test suite in the project**.

- Not tested in Edge, Firefox or Safari, or with a photo of a real paper sketch.
- Lottie files were checked in lottie-web only, not in LottieFiles or After Effects.
- **Painterly grain is slow:** about 95 seconds for a 4 s GIF at 720p. Its preview, and those of Mesh and Collage, drop sharpness or frames to keep up.
- **Vector files can be large** (Collage: 14 MB SVG, 25 MB Lottie). Above 30 MB the app stops and suggests MP4 or GIF.
- **Sharp turns:** a very thick ribbon on a tight turn can pinch on the inside.
- **The first opening of the 3D tab takes a few seconds** while the graphics driver compiles its shaders. A message shows meanwhile.
- 3D has no SVG or Lottie export. It needs WebGL 2; without it the tab says so.
- Grain and vignette are left out of Lottie. Frosted glass becomes a plain translucent panel in vector files.
- The recorded video fallback runs in real time. On a slow PC it can skip frames and lose up to about half a second.
- SVG text stays live, so it can look different where the font is missing. Lottie text is outlined.

## What is next

Nothing is agreed beyond the three tabs. Wait for the owner's feedback on the newest work.

The project is on GitHub at `oneblackops/Procedural-studio`, branch `main`.
