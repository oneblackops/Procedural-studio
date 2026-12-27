# Procedural Studio

An offline brand tool: one brand asset, one palette and 17 procedural engines and a 3D studio, as still images or seamless loops. No network access is needed after `npm install`.

```
npm run dev      # development server
npm run build    # type-check and build into dist/
```

After a build, open `dist/index.html` directly, or run `npm run preview`.

## Status

- **Brand Systems:** built. 17 engines; PNG, JPEG, SVG and preset JSON export
- **Motion & Lottie:** built. MP4 (or WebM), GIF, animated SVG and Lottie JSON export
- **3D Studio:** built. The brand asset as a solid object; PNG, WebM, MP4 and GIF export

## Where things are

- `src/components/effects/`: one file per engine
- `src/components/motion/`: curves, timeline preview, drivers, animated SVG and Lottie
- `src/three/`: the 3D object, its copies, and the lit scene
- `src/poster/`: the renderer. Engines draw through `surface.ts`, which outputs canvas, SVG or a recorded scene
- `src/utils/exportMedia.ts`, `src/utils/presetIO.ts`: file exports and brand system presets
- `src/state/StudioContext.tsx`: shared state, saved in localStorage

See `HANDOFF.md` for the details.
