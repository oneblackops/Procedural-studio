import { cssToHex } from './color'
import { applyMatrix, mapSegs, pathToSegs, segsBounds, type Bounds } from './geometry'
import type { Matrix, Seg, Shape } from './types'

const SVG_NS = 'http://www.w3.org/2000/svg'
const GEOMETRY = 'path,rect,circle,ellipse,line,polyline,polygon'
const NOT_RENDERED = 'defs,clipPath,mask,pattern,marker,symbol'
const EXTERNAL_URL = /url\(\s*['"]?(?!['"]?#)/i

/** Removes scripts, event handlers and every reference that could reach the network. */
function sanitize(root: SVGSVGElement) {
  root.querySelectorAll('script,foreignObject,image,iframe,audio,video,animate,animateTransform,animateMotion,set')
    .forEach((el) => el.remove())
  root.querySelectorAll('style').forEach((el) => {
    el.textContent = (el.textContent ?? '')
      .replace(/\\/g, '')
      .replace(/@import[^;]*;?/gi, '')
      .replace(/url\(\s*['"]?(?!['"]?#)[^)]*\)/gi, 'none')
  })
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      const externalHref = /(^|:)href$/.test(name) && !attr.value.trim().startsWith('#')
      if (name.startsWith('on') || externalHref || EXTERNAL_URL.test(attr.value.replace(/\\/g, ''))) {
        el.removeAttribute(attr.name)
      }
    }
  }
}

/** Replaces <use> with copies of what it points at, so all geometry is reachable. */
function expandUses(root: SVGSVGElement) {
  let budget = 2000
  for (let depth = 0; depth < 8; depth++) {
    const uses = [...root.querySelectorAll('use')].filter((u) => !u.closest(NOT_RENDERED))
    if (!uses.length) return
    for (const use of uses) {
      const id = (use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? '').slice(1)
      const target = id && budget-- > 0 ? root.querySelector(`[id="${CSS.escape(id)}"]`) : null
      if (!target || target.contains(use)) {
        use.remove()
        continue
      }
      const group = document.createElementNS(SVG_NS, 'g')
      for (const attr of [...use.attributes]) {
        if (!/^(x|y|width|height|href|xlink:href|id)$/.test(attr.name)) group.setAttribute(attr.name, attr.value)
      }
      const offset = `translate(${parseFloat(use.getAttribute('x') ?? '0') || 0} ${parseFloat(use.getAttribute('y') ?? '0') || 0})`
      group.setAttribute('transform', `${use.getAttribute('transform') ?? ''} ${offset}`)
      if (target.localName === 'symbol') {
        const inner = document.createElementNS(SVG_NS, 'svg')
        const box = target.getAttribute('viewBox')
        if (box) inner.setAttribute('viewBox', box)
        for (const side of ['width', 'height']) {
          const value = use.getAttribute(side)
          if (value) inner.setAttribute(side, value)
        }
        inner.append(...[...target.childNodes].map((n) => n.cloneNode(true)))
        group.append(inner)
      } else {
        const copy = target.cloneNode(true) as Element
        copy.removeAttribute('id')
        group.append(copy)
      }
      use.replaceWith(group)
    }
  }
}

function elementToPath(el: SVGGeometryElement): string {
  if (el instanceof SVGPathElement) return el.getAttribute('d') ?? ''
  if (el instanceof SVGRectElement) {
    const [x, y, w, h] = [el.x, el.y, el.width, el.height].map((v) => v.baseVal.value)
    if (w <= 0 || h <= 0) return ''
    let rx = el.rx.baseVal.value
    let ry = el.ry.baseVal.value
    if (!el.hasAttribute('rx')) rx = ry
    if (!el.hasAttribute('ry')) ry = rx
    rx = Math.min(rx, w / 2)
    ry = Math.min(ry, h / 2)
    if (rx <= 0 || ry <= 0) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
    const arc = (ex: number, ey: number) => `A${rx} ${ry} 0 0 1 ${ex} ${ey}`
    return `M${x + rx} ${y}H${x + w - rx}${arc(x + w, y + ry)}V${y + h - ry}${arc(x + w - rx, y + h)}H${x + rx}${arc(x, y + h - ry)}V${y + ry}${arc(x + rx, y)}Z`
  }
  if (el instanceof SVGCircleElement || el instanceof SVGEllipseElement) {
    const cx = el.cx.baseVal.value
    const cy = el.cy.baseVal.value
    const rx = el instanceof SVGCircleElement ? el.r.baseVal.value : el.rx.baseVal.value
    const ry = el instanceof SVGCircleElement ? rx : el.ry.baseVal.value
    if (rx <= 0 || ry <= 0) return ''
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`
  }
  if (el instanceof SVGLineElement) {
    return `M${el.x1.baseVal.value} ${el.y1.baseVal.value}L${el.x2.baseVal.value} ${el.y2.baseVal.value}`
  }
  if (el instanceof SVGPolylineElement || el instanceof SVGPolygonElement) {
    const pts = [...el.points].map((p) => `${p.x} ${p.y}`)
    return pts.length < 2 ? '' : `M${pts.join('L')}${el instanceof SVGPolygonElement ? 'Z' : ''}`
  }
  return ''
}

function isHidden(el: Element, root: Element): boolean {
  if (getComputedStyle(el).visibility !== 'visible') return true
  for (let node: Element | null = el; node; node = node === root ? null : node.parentElement) {
    const style = getComputedStyle(node)
    if (style.display === 'none' || style.opacity === '0') return true
  }
  return false
}

/** Rough strokes are single-colour, so a gradient is represented by its middle stop. */
function gradientColor(root: SVGSVGElement, id: string, depth = 0): string | null {
  const gradient = root.querySelector(`[id="${CSS.escape(id)}"]`)
  if (!gradient) return null
  const stops = gradient.querySelectorAll('stop')
  if (stops.length) return cssToHex(getComputedStyle(stops[Math.floor(stops.length / 2)]).stopColor)
  const href = gradient.getAttribute('href') ?? gradient.getAttribute('xlink:href')
  return href && depth < 5 ? gradientColor(root, href.slice(1), depth + 1) : '#808080'
}

function resolvePaint(root: SVGSVGElement, paint: string, opacity: string): string | null {
  if (paint === 'none' || parseFloat(opacity) === 0) return null
  const ref = /^url\(\s*["']?#([^"')]+)["']?\s*\)/.exec(paint)
  return ref ? gradientColor(root, ref[1]) : cssToHex(paint)
}

const covers = (b: Bounds, box: Bounds) => {
  const tx = (box.x1 - box.x0) * 0.02
  const ty = (box.y1 - box.y0) * 0.02
  return b.x0 <= box.x0 + tx && b.y0 <= box.y0 + ty && b.x1 >= box.x1 - tx && b.y1 >= box.y1 - ty
}

/** A triangle or diamond can touch every edge of the page too, but only a rectangle fills it. */
function fillsItsBox(segs: Seg[]) {
  const pts = segs.filter((s) => s.p.length >= 2).map((s) => s.p.slice(-2))
  const area = pts.reduce((sum, [x, y], i) => {
    const [a, b] = pts[(i + 1) % pts.length]
    return sum + (x * b - a * y) / 2
  }, 0)
  const b = segsBounds(segs)
  return Math.abs(area) > (b.x1 - b.x0) * (b.y1 - b.y0) * 0.96
}

export function importSvg(text: string, removeBackground: boolean): { shapes: Shape[]; notes: string[] } {
  const source = /<svg[^>]*\sxmlns\s*=/.test(text) ? text : text.replace(/<svg/, `<svg xmlns="${SVG_NS}"`)
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') {
    throw new Error('This file is not valid SVG. Try exporting it again from your drawing app.')
  }
  // Cleaned while still in the inert parsed document: once imported, an <image>
  // starts loading straight away.
  const parsed = doc.documentElement as unknown as SVGSVGElement
  const notes: string[] = []
  if (parsed.querySelector('text')) notes.push('Text was skipped. Convert it to outlines before exporting to include it.')
  if (parsed.querySelector('image')) notes.push('Embedded images were skipped.')
  if (parsed.querySelector('[clip-path],[mask]')) notes.push('Clipping and masks were ignored.')
  sanitize(parsed)
  const root = document.importNode(parsed, true)
  expandUses(root)

  // Computed styles and transforms need a live element. The shadow root stops
  // the file's own <style> rules from leaking into the app.
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:2000px;height:2000px;pointer-events:none'
  host.attachShadow({ mode: 'open' }).append(root)
  document.body.append(host)
  try {
    const vb = root.viewBox.baseVal
    const hasBox = root.hasAttribute('viewBox') && vb.width > 0 && vb.height > 0
    const width = hasBox ? vb.width : root.width.baseVal.value
    const height = hasBox ? vb.height : root.height.baseVal.value
    const page: Bounds = {
      x0: hasBox ? vb.x : 0,
      y0: hasBox ? vb.y : 0,
      x1: (hasBox ? vb.x : 0) + width,
      y1: (hasBox ? vb.y : 0) + height,
    }
    const toRoot = root.getScreenCTM()?.inverse()
    const shapes: Shape[] = []
    const keys = new Map<string, number>()
    let unreadable = 0
    let backdrop: Shape | null = null

    for (const el of root.querySelectorAll<SVGGeometryElement>(GEOMETRY)) {
      if (el.closest(NOT_RENDERED) || isHidden(el, root)) continue
      let segs: Seg[]
      try {
        segs = pathToSegs(elementToPath(el))
      } catch {
        unreadable++
        continue
      }
      if (segs.length < 2) continue
      const ctm = el.getScreenCTM()
      let zoom = 1
      if (toRoot && ctm) {
        const m = toRoot.multiply(ctm)
        zoom = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c))
        const matrix: Matrix = [m.a, m.b, m.c, m.d, m.e, m.f]
        segs = mapSegs(segs, (x, y) => applyMatrix(matrix, x, y))
      }
      const style = getComputedStyle(el)
      const fill = el instanceof SVGLineElement ? null : resolvePaint(root, style.fill, style.fillOpacity)
      const stroke = parseFloat(style.strokeWidth) === 0 ? null : resolvePaint(root, style.stroke, style.strokeOpacity)
      if (!fill && !stroke) continue
      const isBackdrop =
        removeBackground && shapes.length === 0 && fill && segs.length <= 5 &&
        segs.every((s) => s.k !== 'C') && covers(segsBounds(segs), page) && fillsItsBox(segs)
      const paint = fill ?? stroke!
      if (isBackdrop) {
        backdrop = { segs, fill, stroke, strokeWidth: parseFloat(style.strokeWidth) * zoom, colorKey: 0, role: 'shape' }
        continue
      }
      if (!keys.has(paint)) keys.set(paint, keys.size)
      shapes.push({ segs, fill, stroke, strokeWidth: parseFloat(style.strokeWidth) * zoom, colorKey: keys.get(paint)!, role: 'shape' })
    }
    // With nothing in front of it, the rectangle is the artwork.
    if (!shapes.length && backdrop) shapes.push(backdrop)
    if (unreadable) notes.push(`${unreadable} damaged ${unreadable === 1 ? 'path was' : 'paths were'} skipped.`)
    return { shapes, notes }
  } finally {
    host.remove()
  }
}
