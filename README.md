# Procedural Studio

An offline creative studio for turning SVGs and sketches into procedural artwork. No network access is needed after `npm install`.

```
npm run dev      # development server
npm run build    # type-check and build into dist/
```

After a build, open `dist/index.html` directly, or run `npm run preview`.

## Status

- Procedural Vector & Textures: built (eight modes, one file each in `src/components/effects/`)
- Motion & Lottie, 3D Studio: not built yet. "Send to Motion Studio" stores a `MotionHandoff` (see `src/poster/types.ts`)

## Where things are

- `src/state/StudioContext.tsx`: shared artwork, palette and seed (saved in localStorage)
- `src/lib/svgImport.ts`, `src/lib/trace.ts`: SVG and PNG/JPG import
- `src/lib/vector.ts`: the hand-drawn engine
- `src/poster/`: poster renderer. Effects draw through `surface.ts`, which outputs canvas or SVG
- `src/studios/`: one file per tab
