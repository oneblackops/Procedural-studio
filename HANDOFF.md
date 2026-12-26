# Procedural Studio: handoff

Last updated 26 December 2026.

Tab 1 (Procedural Vector & Textures) is complete and waiting for the owner's final approval. **Tab 2 (Motion & Lottie) is next and has not been started.** Tab 3 (3D Studio) follows it. Do not start a tab until the owner says go; they test each one before the next begins.

## Rules that apply to everything

- **Fully offline.** No external APIs, AI calls, CDNs or web fonts. Every dependency is installed through npm and bundled.
- **Tab 1 stays static.** It has no motion, timeline, GIF or video controls. All of that belongs in Tab 2.
- **The build must work by double-clicking `dist/index.html`.** Browsers block ES modules on `file://`, so `vite.config.ts` emits one classic script. Code splitting and separate worker files will not load that way.
- **Same settings and seed, same result.** Use `createRng` / `hashSeed` from `src/lib/random.ts`, not `Math.random()`, for anything that affects the artwork.
- `npm run build` must pass with zero TypeScript errors.

## Running it

```
npm install
npm run dev       # development server
npm run build     # type-check, then build into dist/
npm run lint
```

`dist/index.html` and the dev server are different origins, so saved work and added fonts do not carry between them.

Stack: Vite 8, React 19, TypeScript 7, Tailwind CSS 4, roughjs, imagetracerjs, lucide-react. `three` and `@types/three` are installed for Tab 3 but not used yet.

## What is built

### Shared sidebar

- **Brand artwork:** SVG, PNG or JPG by browse or drag and drop. PNG and JPG files are traced to vectors, as a line sketch or a colour image. A sample plant loads by default.
- **Seed:** number field and Randomize Seed.
- **Colour palette:** editable swatches (up to 12) and preset palettes. The first two swatches are treated as the neutrals (ink and paper); the rest are colours.

### Tab 1: eight modes

| Mode id | Label | SVG export |
|---|---|---|
| `hand` | Hand-drawn | Yes |
| `perspective` | Perspective grid | Yes |
| `particles` | Particle waves | Yes |
| `dipole` | Field lines | Yes |
| `halftone` | Halftone & stripes (two styles) | Yes |
| `woven` | Woven plaid | Yes |
| `mosaic` | Tile mosaic (three formations) | Yes |
| `painterly` | Painterly grain | No, drawn per pixel |

Every mode also has:

- its own remembered settings, text, brand placement and colours
- aspect ratios 1:1, 4:5, 9:16 and 16:9, and film grain
- brand artwork as hero, stamp, tiled or scattered, with scale, opacity, rotation, offset and blend mode
- six alternative-seed previews
- PNG and JPEG export at 1x, 2x or 3x

### Fonts

The picker is under **Text > Font** and applies to the current mode's headline and subheadline. Badge tags always use the monospace font.

- **Standard:** system serif, sans and mono.
- **Installed on this PC:** uses the browser's Local Font Access API (`queryLocalFonts`), which asks for permission. The family list is cached in localStorage. Browsers without the API get a field for typing a font name.
- **Downloaded files:** TTF, OTF, WOFF and WOFF2, by button or by dropping them on the window. They are stored in IndexedDB and reloaded at startup. They are not installed into Windows.
- Weight menu, italic switch, search, removal of added fonts, and a notice when a chosen font is missing.
- SVG exports embed added font files as base64. Installed fonts are referenced by name only.

In saved settings a font is `serif`, `sans`, `mono`, or `custom:Family Name`. `fontOf()` in `src/poster/text.ts` turns that into something drawable.

### Send to Motion Studio

The button stores a snapshot in shared state as `handoff`, and it survives a reload. The Motion tab currently shows only a placeholder: a still preview drawn from that snapshot.

## How the code fits together

| Path | Purpose |
|---|---|
| `src/App.tsx` | Tabs and page layout |
| `src/state/StudioContext.tsx` | Shared state, saving to localStorage, `useStudio()` |
| `src/state/fontStore.ts` | Installed and added fonts, `useFonts()` |
| `src/studios/` | One file per tab; `ComingNext.tsx` holds the placeholders |
| `src/components/effects/` | One file per mode, plus the registry in `index.ts` |
| `src/components/ParamControls.tsx` | Builds a mode's sliders from its `controls` list |
| `src/components/PosterCanvas.tsx` | Live preview canvas |
| `src/poster/surface.ts` | Drawing interface with canvas and SVG versions |
| `src/poster/render.ts` | `renderPoster`, `renderToCanvas`, `renderToSvg` |
| `src/poster/types.ts` | `PosterDoc`, `MotionHandoff`, `Effect`, settings types |
| `src/lib/` | SVG import, tracing, geometry, noise, colour, hand-drawn engine |

A `PosterDoc` holds everything that defines a poster except the artwork. Effects never touch a canvas directly. They draw through the `Surface` interface, so the preview and all exports share the same code.

## Next: Tab 2, Motion & Lottie

### What the owner asked for

- **Animations:** Float, Draw-on Stroke, Pulse, Jitter/Boiler and Staggered Scale
- **Controls:** speed, amplitude and easing
- **Playback:** Play/Pause and Loop, with a live preview and no heavy external runtime
- **Exports:** animated SVG (CSS keyframes), Lottie JSON (basic vector path and transform schema), GIF and MP4
- **Input:** the current SVG, and posters sent from Tab 1

### What is already there to use

`useStudio().handoff` is `null` or:

```ts
interface MotionHandoff {
  doc: PosterDoc                // mode, params, text, brand, colors, aspect, grain, seed, palette
  source: AssetSource           // the uploaded file itself
  importOptions: ImportOptions
  sentAt: number
}
```

`MotionPlaceholder` in `src/studios/ComingNext.tsx` shows how to turn it back into a picture: `importAsset(handoff.source, handoff.importOptions)`, then render with `handoff.doc`. Without a handoff, `useStudio().asset` is the current sidebar artwork as vector shapes.

### Suggested approach

These are recommendations, not decisions the owner has made.

1. **Record the poster as a list of marks.** Add a third `Surface` that stores each path, rectangle, circle, text and group. The preview, animated SVG and Lottie export can then all animate the same list.
2. **Write each animation as a function of time** that returns a transform, opacity and stroke progress for a mark. Make loops end where they began.
3. **Build in this order:** preview and playback, animated SVG, Lottie, then GIF and MP4.
4. **For GIF and MP4,** render frames to a canvas and encode them locally. Look at a small bundled GIF encoder, and at WebCodecs with a bundled MP4 muxer. Check that H.264 encoding works in Chrome from `file://` before committing to it.

### Things to plan for

- **Grouping:** effects merge many marks into one path for speed (all dots of one colour, for example). Staggering individual dots or segments means splitting those paths or changing the effect.
- **Draw-on Stroke:** `Paint` has no dash option yet. Filled shapes, including the bands in Field lines, have no stroke to draw on.
- **Jitter/Boiler:** cycling through a few seeds suits Hand-drawn, but in most other modes a new seed changes the whole layout. Those need small offsets instead.
- **Painterly grain:** it has no vectors, and a 3x still took about 8 seconds. Render it once and move the image; it cannot export as vector Lottie.
- **Lottie limits:** film grain has no simple equivalent, and text needs either the font on the viewer's side or conversion to outlines, which the app cannot do yet.
- **Fonts:** the handoff stores the font name, not the file. Redraw when `useFonts().version` changes, as `PosterCanvas` does.
- **Saved handoffs:** poster settings gain missing defaults on load through `completePoster`, but a saved `handoff.doc` does not. Fill its defaults too if new settings are added.
- **Storage limit:** when localStorage is full, the saved handoff is dropped first, then the artwork.

### Questions for the owner

- Should the Motion tab animate the sidebar artwork when no poster has been sent, or ask for a poster first?
- What lengths, frame rates and sizes are needed for GIF and MP4?
- Should text animate separately from the background?

### Done when

- all five animations preview smoothly, with working Play/Pause and Loop
- the animated SVG plays in a browser, and the Lottie JSON plays in a standard Lottie player
- GIF and MP4 files play outside the app
- everything works offline from `dist/index.html`, and the build passes
- Tab 1 still behaves as before

## After that: Tab 3, 3D Studio

Extrude the artwork with Three.js `SVGLoader` and `ExtrudeGeometry`. Controls: depth, bevel, rotation speed, lighting angle and colour, roughness, metalness and camera distance. Exports: PNG snapshot and WebM turntable loop.

## Testing so far, and known gaps

Tab 1 was checked by driving the built app in Chrome with the network off. That covered all eight modes, 173 slider and switch checks, exports, reloads and the font features. No network requests or console errors were seen.

- **There is no automated test suite in the project.** Those checks were temporary scripts.
- The project is on GitHub at `oneblackops/Procedural-studio`, branch `main`. The first full commit is the restore point from before Tab 2.
- Not tested in Edge, Firefox or Safari.
- Not tested with a photo of a real paper sketch. Uneven lighting is the likeliest problem.
- SVG text stays live, so it can look different where the font is missing. Some design apps may ignore the grain filter or embedded fonts.
- Large exports freeze the page while they render.
- Lint reports four warnings and no errors.
