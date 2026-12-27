import {
  BackSide, BoxGeometry, Color, DataTexture, DirectionalLight, Euler, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshToonMaterial, NearestFilter, NeutralToneMapping,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, RedFormat, Scene, ShadowMaterial, WebGLRenderer,
  type Material,
} from 'three'
import type { Asset, Shape } from '../lib/types'
import { arrange, copyCount, matrixOf, type CopySettings3D } from './copies'
import { buildSolid, type Part, type Solid, type SolidShape } from './geometry'

export interface ViewSettings extends SolidShape, CopySettings3D {
  ownSpin: boolean
  shading: string
  roughness: number
  metalness: number
  coat: number
  lightAngle: number
  lightHeight: number
  light: number
  rim: number
  reflections: number
  shadow: number
  yaw: number
  pitch: number
  roll: number
  distance: number
  lens: number
  x: number
  y: number
}

/** What changes from one moment of the loop to the next. Angles in radians. */
export interface Pose {
  yaw: number
  tilt: number
  roll: number
  lift: number
}

export interface Look {
  settings: ViewSettings
  pose: Pose
  /** Most the pose reaches during the loop, so the floor stays still beneath it. */
  sway: { tilt: number; lift: number }
  seed: number
  lightColor: string
  rimColor: string
  faceColor(shape: Shape, paint: Part['paint']): string
  sideColor(face: string): string
}

const RAD = Math.PI / 180
const SHADOW_REACH = 3

/** Three flat tones, for the drawn look. */
function toonSteps() {
  const steps = new DataTexture(new Uint8Array([90, 170, 255]), 3, 1, RedFormat)
  steps.minFilter = steps.magFilter = NearestFilter
  steps.needsUpdate = true
  return steps
}

/** A photo studio to reflect: grey walls, a wide lamp overhead, and tall ones in front and to the sides. */
function studioRoom() {
  const room = new Scene()
  const box = new BoxGeometry()
  const add = (level: number, at: [number, number, number], size: [number, number, number], walls = false) => {
    const mesh = new Mesh(box, new MeshBasicMaterial({ color: new Color(level, level, level), ...(walls && { side: BackSide }) }))
    mesh.position.set(...at)
    mesh.scale.set(...size)
    room.add(mesh)
  }
  add(0.42, [0, 0, 0], [20, 14, 20], true)
  add(0.16, [0, -6.8, 0], [19.8, 0.2, 19.8])
  add(7, [0, 6.6, 1], [9, 0.2, 7])
  add(4, [-7, 1.5, 7.5], [5, 8, 0.2])
  add(1.6, [6, 2, 9], [6, 6, 0.2])
  add(6, [9.6, 1, -2], [0.2, 9, 3])
  add(3, [-9.6, 2, -3], [0.2, 7, 4])
  return room
}

class View {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera()
  private key = new DirectionalLight()
  private rim = new DirectionalLight()
  private floor = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ transparent: true }))
  private steps = toonSteps()
  private meshes: { mesh: InstancedMesh; part: Part; side: boolean }[] = []
  private solid: Solid = { parts: [], half: { x: 1, y: 1, z: 0.1 } }
  private built: { asset: Asset | null; key: string; layout: string } = { asset: null, key: '', layout: '' }
  /** Freed only once their replacements are drawn, which spares the browser from compiling them anew. */
  private spent: { dispose(): void }[] = []
  lost = false
  ready = false

  constructor() {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    const { renderer, scene, key, rim, floor } = this
    renderer.toneMapping = NeutralToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    renderer.domElement.addEventListener('webglcontextlost', () => (this.lost = true))
    const maker = new PMREMGenerator(renderer)
    scene.environment = maker.fromScene(studioRoom(), 0.02).texture
    maker.dispose()
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.radius = 5
    key.shadow.normalBias = 0.035
    key.shadow.bias = -0.0004
    Object.assign(key.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 0.5, far: 16 })
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(key, rim, floor)
  }

  /** Compiles the shaders in the background, which can take seconds the first time. */
  async prepare() {
    const mesh = new InstancedMesh(new BoxGeometry(), new MeshPhysicalMaterial({ clearcoat: 0.5 }), 1)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    this.scene.add(mesh)
    // The lights only count once their shadow maps exist, so the first small render sets those up.
    await this.renderer.compileAsync(this.scene, this.camera)
    this.renderer.render(this.scene, this.camera)
    this.scene.remove(mesh)
    this.spent.push(mesh.material as Material, mesh.geometry, mesh)
    this.ready = true
  }

  dispose() {
    this.clear()
    this.renderer.dispose()
  }

  private clear() {
    for (const { mesh } of this.meshes) {
      this.scene.remove(mesh)
      this.spent.push(mesh.material as Material, mesh)
    }
    this.meshes = []
  }

  private build(asset: Asset, s: ViewSettings) {
    const { depth, bevel, bevelSteps, relief, regions } = s
    const key = [depth, bevel, bevelSteps, relief, regions].join()
    if (this.built.asset !== asset || this.built.key !== key) {
      for (const { caps, sides } of this.solid.parts) {
        caps.dispose()
        sides.dispose()
      }
      this.solid = buildSolid(asset, s)
      this.built = { asset, key, layout: '' }
    }
    const count = copyCount(s)
    const layout = `${count} ${s.shading}`
    if (this.built.layout === layout) return
    this.built.layout = layout
    this.clear()
    for (const part of this.solid.parts) {
      for (const side of [false, true]) {
        const material = s.shading === 'toon' ? new MeshToonMaterial({ gradientMap: this.steps }) : new MeshPhysicalMaterial()
        const mesh = new InstancedMesh(side ? part.sides : part.caps, material, count)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.frustumCulled = false
        this.meshes.push({ mesh, part, side })
        this.scene.add(mesh)
      }
    }
  }

  /** Draws one moment, and returns the canvas it is on. Copy it before the next call. */
  draw(asset: Asset, look: Look, width: number, height: number): HTMLCanvasElement {
    const { settings: s, pose, sway } = look
    const { renderer, scene, camera, key, rim, floor } = this
    this.build(asset, s)

    const size = renderer.domElement
    if (size.width !== width || size.height !== height) renderer.setSize(width, height, false)

    const { half } = this.solid
    const spin = new Quaternion().setFromEuler(new Euler(pose.tilt, pose.yaw, pose.roll, 'XYZ'))
    const stance = new Quaternion().setFromEuler(new Euler(0, s.yaw * RAD, s.roll * RAD, 'ZYX'))
    const whole = s.ownSpin && copyCount(s) > 1 ? stance : stance.clone().multiply(spin)
    const copies = arrange(s, half, look.seed)
    copies.forEach((copy, i) => {
      const own = s.ownSpin && copies.length > 1
      const matrix = matrixOf(copy, own ? spin : null)
      for (const { mesh } of this.meshes) mesh.setMatrixAt(i, matrix)
    })

    for (const { mesh, part, side } of this.meshes) {
      mesh.quaternion.copy(whole)
      mesh.position.y = pose.lift
      mesh.instanceMatrix.needsUpdate = true
      const face = look.faceColor(part.shape, part.paint)
      const material = mesh.material as MeshPhysicalMaterial | MeshToonMaterial
      material.color.set(side ? look.sideColor(face) : face)
      if (material instanceof MeshPhysicalMaterial) {
        material.roughness = s.roughness
        material.metalness = s.metalness
        material.clearcoat = s.coat
        material.clearcoatRoughness = 0.12
      }
    }

    scene.environmentIntensity = s.reflections
    const [around, up] = [s.lightAngle * RAD, s.lightHeight * RAD]
    key.position.set(Math.sin(around) * Math.cos(up), Math.sin(up), Math.cos(around) * Math.cos(up)).multiplyScalar(8)
    key.color = new Color(look.lightColor)
    key.intensity = s.light
    // Opposite the main light, to pick the object out from its background.
    rim.position.set(-key.position.x, 4, -Math.abs(key.position.z) - 2)
    rim.color = new Color(look.rimColor)
    rim.intensity = s.rim

    // Low enough that nothing passes through it at any point in the loop.
    const reach = Math.hypot(half.x, half.y)
    const r = Math.abs(s.roll * RAD)
    const upright = Math.abs(Math.cos(r)) * half.y + Math.abs(Math.sin(r)) * half.x
    const below = copies.length > 1 && s.vary > 0 ? reach : Math.min(reach, upright + Math.sin(Math.min(Math.PI / 2, sway.tilt)) * reach)
    const spread = s.roll || (sway.tilt && !s.ownSpin) ? copies.map((x) => -x.at.length()) : copies.map((x) => x.at.y)
    floor.position.y = Math.min(...copies.map((x, i) => spread[i] - below * x.size)) - sway.lift - 0.02
    floor.visible = s.shadow > 0
    ;(floor.material as ShadowMaterial).opacity = s.shadow

    const pitch = s.pitch * RAD
    camera.position.set(0, Math.sin(pitch), Math.cos(pitch)).multiplyScalar(s.distance)
    camera.lookAt(0, 0, 0)
    camera.aspect = width / height
    // The lens angle covers the shorter side, so a wide or tall page frames the object alike.
    const angle = s.lens * RAD
    camera.fov = (camera.aspect >= 1 ? angle : 2 * Math.atan(Math.tan(angle / 2) / camera.aspect)) / RAD
    camera.near = Math.max(0.05, s.distance - 5)
    camera.far = s.distance + 40
    camera.setViewOffset(width, height, -s.x * width, -s.y * height, width, height)
    renderer.render(scene, camera)
    for (const x of this.spent.splice(0)) x.dispose()
    return size
  }
}

let view: View | null = null

/** One shared view: browsers allow only a few 3D contexts at a time. */
export function solidView(): View {
  if (view?.lost) {
    view.dispose()
    view = null
  }
  return (view ??= new View())
}

export const solidReady = () => Boolean(view?.ready && !view.lost)

/** Null when 3D works here, otherwise what to tell the user. */
export async function prepareSolid(): Promise<string | null> {
  try {
    await solidView().prepare()
    return null
  } catch {
    return 'This browser could not start 3D graphics. Turn on hardware acceleration in its settings, then reload.'
  }
}
