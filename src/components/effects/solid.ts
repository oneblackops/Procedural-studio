import { mixHex } from '../../lib/color'
import { readableOn } from '../../poster/colors'
import { ui, type Effect } from '../../poster/types'
import { solidView, type Pose, type ViewSettings } from '../../three/view'
import { TAU } from './shared'

interface P extends Omit<ViewSettings, 'regions'> {
  color: string; tint: string; sides: string; sideTint: string
  lightTint: string; rimTint: string
  move: string; turns: number; swing: number; phase: number
  backdrop: string; seal: boolean
}

const c = ui<P>()
const many = (p: P) => p.copies !== 'single'
const real = (p: P) => p.shading === 'real'

/** Surfaces to start from; every slider stays free afterwards. */
export const FINISHES: { label: string; set: Partial<P> }[] = [
  { label: 'Clay', set: { shading: 'real', roughness: 0.95, metalness: 0, coat: 0, reflections: 0.6 } },
  { label: 'Plastic', set: { shading: 'real', roughness: 0.35, metalness: 0, coat: 0.5, reflections: 0.7 } },
  { label: 'Metal', set: { shading: 'real', roughness: 0.32, metalness: 1, coat: 0, reflections: 1.2 } },
  { label: 'Chrome', set: { shading: 'real', roughness: 0.04, metalness: 1, coat: 1, reflections: 1.5 } },
]

function poseOf(p: P): { pose: Pose; sway: { tilt: number; lift: number } } {
  // Whole turns per loop, so the last frame always meets the first.
  const a = p.phase * TAU * Math.round(p.turns)
  const reach = (p.swing * Math.PI) / 180
  const still = { yaw: 0, tilt: 0, roll: 0, lift: 0 }
  if (p.turns < 1) return { pose: still, sway: { tilt: 0, lift: 0 } }
  if (p.move === 'swing') return { pose: { ...still, yaw: Math.sin(a) * reach }, sway: { tilt: 0, lift: 0 } }
  if (p.move === 'float') {
    return {
      pose: { yaw: Math.sin(a) * reach * 0.6, tilt: Math.cos(a) * reach * 0.2, roll: Math.sin(a) * reach * 0.12, lift: Math.sin(a) * 0.1 },
      sway: { tilt: reach * 0.32, lift: 0.1 },
    }
  }
  if (p.move === 'tumble') return { pose: { ...still, yaw: a, tilt: a }, sway: { tilt: Math.PI / 2, lift: 0 } }
  return { pose: { ...still, yaw: a }, sway: { tilt: 0, lift: 0 } }
}

/** The brand asset as a solid object, lit and filmed. Drawn into the page like any other engine. */
export const solid: Effect<P> = {
  label: '3D object',
  vector: false,
  defaults: {
    depth: 0.16, bevel: 0.012, bevelSteps: 4, relief: 0.05,
    copies: 'single', count: 7, spacing: 1, vary: 0, ownSpin: true,
    color: 'original', tint: 'auto', sides: 'shade', sideTint: 'auto', shading: 'real', roughness: 0.35, metalness: 0, coat: 0.5,
    lightAngle: -35, lightHeight: 50, light: 2.6, lightTint: 'auto', rim: 1.5, rimTint: 'auto', reflections: 0.7, shadow: 0.35,
    yaw: 25, pitch: 14, roll: 0, distance: 5, lens: 32, x: 0, y: 0,
    move: 'turntable', turns: 1, swing: 40, phase: 0,
    backdrop: 'glow', seal: false,
  },
  layout: { style: 'none', align: 'left', position: 'bottom', size: 0.8 },
  controls: [
    c.heading('Shape'),
    c.slider('depth', 'Depth', 0.01, 1.2, 0.01),
    c.slider('bevel', 'Bevel', 0, 0.05, 0.001),
    c.slider('bevelSteps', 'Bevel roundness', 1, 8, 1, (p) => p.bevel > 0),
    c.slider('relief', 'Layer relief', 0, 0.4, 0.01),
    c.heading('Movement'),
    c.choice('move', 'Movement', { turntable: 'Turntable', swing: 'Swing', float: 'Float', tumble: 'Tumble' }),
    c.slider('turns', 'Rotation speed', 0, 8, 1, undefined, '/loop'),
    c.slider('swing', 'Swing angle', 5, 180, 1, (p) => p.move === 'swing' || p.move === 'float', '°'),
    c.cycle('phase', 'Moment in the loop', (p) => p.turns > 0),
    c.heading('Surface'),
    c.choice('shading', 'Shading', { real: 'Realistic', toon: 'Flat tones' }),
    c.slider('roughness', 'Roughness', 0, 1, 0.01, real),
    c.slider('metalness', 'Metalness', 0, 1, 0.01, real),
    c.slider('coat', 'Gloss coat', 0, 1, 0.01, real),
    c.choice('color', 'Colour', { original: 'Original', palette: 'Palette', single: 'One colour' }),
    c.swatch('tint', 'Object colour', (p) => p.color === 'single'),
    c.choice('sides', 'Sides', { same: 'Same', shade: 'Darker', single: 'One colour' }),
    c.swatch('sideTint', 'Side colour', (p) => p.sides === 'single'),
    c.heading('Light'),
    c.slider('lightAngle', 'Light angle', -180, 180, 1, undefined, '°'),
    c.slider('lightHeight', 'Light height', -20, 90, 1, undefined, '°'),
    c.slider('light', 'Brightness', 0, 8, 0.1),
    c.swatch('lightTint', 'Light colour'),
    c.slider('rim', 'Back light', 0, 10, 0.1),
    c.swatch('rimTint', 'Back light colour', (p) => p.rim > 0),
    c.slider('reflections', 'Room light', 0, 3, 0.05, real),
    c.slider('shadow', 'Floor shadow', 0, 1, 0.01),
    c.heading('Camera'),
    c.slider('distance', 'Camera distance', 2, 14, 0.1),
    c.slider('lens', 'Lens angle', 12, 90, 1, undefined, '°'),
    c.slider('yaw', 'Turn', -180, 180, 1, undefined, '°'),
    c.slider('pitch', 'Camera height', -80, 89, 1, undefined, '°'),
    c.slider('roll', 'Lean', -180, 180, 1, undefined, '°'),
    c.slider('x', 'Move across', -0.5, 0.5, 0.01),
    c.slider('y', 'Move down', -0.5, 0.5, 0.01),
    c.heading('Copies'),
    c.choice('copies', 'Arrangement', { single: 'Single', ring: 'Ring', grid: 'Grid', stack: 'Stack', cluster: 'Cluster' }, 3),
    c.slider('count', 'Copies', 2, 30, 1, many),
    c.slider('spacing', 'Spacing', 0.4, 2.5, 0.05, many),
    c.slider('vary', 'Seeded variation', 0, 1, 0.01, many),
    c.toggle('ownSpin', 'Each copy moves by itself', many),
    c.heading('Backdrop'),
    c.choice('backdrop', 'Backdrop', { color: 'Plain', glow: 'Glow', engine: 'Brand system' }),
    c.toggle('seal', 'Flat brand mark with the text'),
  ],
  motion: [{ target: 'p:phase', curve: 'linear', amount: 1, rate: 1 }],
  ground: () => 'light',
  render(env, p) {
    const { s, W, H, pal, palette, asset, seed } = env
    if (p.backdrop === 'engine') env.drawBehind()
    else if (p.backdrop === 'glow' && !env.clear) {
      const [x, y] = [W * (0.5 + p.x), H * (0.45 + p.y)]
      const glow = mixHex(pal.ground, pal.accent, 0.45)
      s.path(`M0 0H${W}V${H}H0Z`, {
        gradient: { kind: 'radial', from: [x, y], to: [x + Math.hypot(W, H) * 0.55, y], stops: [[0, glow, 1], [1, pal.ground, 1]] },
      })
    }
    if (!asset?.shapes.length || !s.picture) return
    const pick = (id: string, auto: string) => palette.find((x) => x.id === id)?.color ?? auto
    const tint = pick(p.tint, pal.accent)
    const ink = readableOn(pal.ground, pal.dark, pal.light)
    const { pose, sway } = poseOf(p)
    s.picture(0, 0, W, H, (pw, ph) => solidView().draw(asset, {
      settings: { ...p, regions: p.color === 'palette' }, pose, sway, seed,
      lightColor: pick(p.lightTint, '#ffffff'), rimColor: pick(p.rimTint, pal.accent),
      faceColor(shape, paint) {
        if (p.color === 'single') return tint
        if (p.color === 'palette') return shape.role === 'ink' ? ink : pal.colors[shape.colorKey % pal.colors.length]
        return (shape.role === 'ink' ? ink : shape[paint]) ?? ink
      },
      sideColor: (face) => (p.sides === 'single' ? pick(p.sideTint, pal.accent) : p.sides === 'shade' ? mixHex(face, '#000000', 0.35) : face),
    }, pw, ph))
  },
}
