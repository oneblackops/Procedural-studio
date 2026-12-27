# Procedural Studio: handoff

Last updated 27 December 2026.

Tab 1 (Brand Systems) and Tab 2 (Motion & Lottie) are built and **waiting for the owner to test them**. Tab 3 (3D Studio) is a placeholder. Do not start it until the owner says go.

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

Stack: Vite 8, React 19, TypeScript 7, Tailwind CSS 4, roughjs, imagetracerjs, gifenc, mp4-muxer, lucide-react. `three` is installed for Tab 3 but not used yet.

## What is built

### Shared sidebar

- **Brand asset:** SVG, PNG or JPG (browse or drop), or an editable wordmark. A sample plant loads by default.
- **Brand role:** Hero, Mask, Tile, Repel, Scatter, Stamp or Off, with scale, rotation, offset, opacity, blend and colour.
- **Seed** and **colour palette** (up to 12 swatches; the first two are the neutrals).
- **Canvas:** 1:1, 4:5, 9:16, 16:9 or custom size, grain, vignette and frame.
- **Preset:** load a brand system JSON. It is saved from Tab 1's export bar.

### Tab 1: 17 engines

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
- **Modular grid badges:** random scatter, aligned grid, or manual / edge, where they can be dragged on the Tab 1 canvas (`CanvasHandles.tsx`).
- **Dots & dither callouts** are off by default behind one toggle.

Each engine remembers its own settings, text layout, colours and motion. Words, font, brand and canvas are shared.

### Tab 2: motion

It animates the live brand system, not a copy, so changes made in either tab show in both.

- **Drivers:** any slider of the open engine, plus brand, text and seed, on a Sine, Spring, Step, Ease or Linear curve.
- **Timeline:** play, scrub, loop, 1 to 10 s, 15/24/30/60 fps, speed and intensity.
- **Exports:** MP4 through WebCodecs and mp4-muxer, falling back to recording in real time (MP4 or WebM); GIF; animated SVG; Lottie JSON.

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
| `src/poster/surface.ts` | Drawing interface with canvas, SVG and recorded-scene versions |
| `src/poster/render.ts` | `renderPoster`, `renderToCanvas`, `renderToSvg` |
| `src/poster/sampler.ts` | Brand silhouette, repulsion and tone sampling |
| `src/lib/` | Import, tracing, text outlines, geometry, noise, colour |

**To add an engine:** write one `Effect` file (defaults, controls, default motion, `render`), add its id to `MODE_IDS`, and register it in `effects/index.ts`. Mark a parameter `cyclic` when 0 and 1 look identical; motion can then run through it without a visible seam. Pass a `reach` to `define` for a mark that is stamped thousands of times: canvas then copies a small picture of it, because thousands of tiny outlines once made Chrome drop the canvas. Keep the number and order of marks steady while it animates, because vector exports match marks between frames.

## Testing so far, and known gaps

Checked by driving the built app in Chrome with the network off: all engines and their variants, playback, drivers, every export format, presets, uploads, wordmark, fonts and small screens. No network requests were made. Those checks were temporary scripts; **there is no automated test suite in the project**.

- Not tested in Edge, Firefox or Safari, or with a photo of a real paper sketch.
- Lottie files were checked in lottie-web only, not in LottieFiles or After Effects.
- **Painterly grain is slow:** about 95 seconds for a 4 s GIF at 720p. Its preview, and those of Mesh and Collage, drop sharpness or frames to keep up.
- **Vector files can be large** (Collage: 14 MB SVG, 25 MB Lottie). Above 30 MB the app stops and suggests MP4 or GIF.
- **Sharp turns:** a very thick ribbon on a tight turn can pinch on the inside.
- Grain and vignette are left out of Lottie. Frosted glass becomes a plain translucent panel in vector files.
- The recorded video fallback runs in real time. On a slow PC it can skip frames and lose up to about half a second.
- SVG text stays live, so it can look different where the font is missing. Lottie text is outlined.

## After that: Tab 3, 3D Studio

Extrude the brand asset with Three.js `SVGLoader` and `ExtrudeGeometry`. Controls: depth, bevel, rotation speed, lighting angle and colour, roughness, metalness and camera distance. Exports: PNG snapshot and WebM turntable loop.

The project is on GitHub at `oneblackops/Procedural-studio`, branch `main`.
