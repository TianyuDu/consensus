/**
 * Glass that bends what is behind it.
 *
 * A pane of glass over the page blurs the page (`--frost-thin` in styles.css). Clear glass also
 * bends it: near the rim the page looks pulled in toward the middle, as through the rounded edge
 * of a lens. CSS has no filter for that, so this module draws a displacement map for the pane's
 * own shape (its size and corner radius), wraps it in an SVG filter, and gives the filter to the
 * stylesheet as `--lens`, which the pane's `backdrop-filter` starts with.
 *
 * It is for thin glass only, the toolbar's capsules: under the heavier blur of a menu or a sheet
 * the bend can't be seen. A pane without the variable is plain frosted glass, so nothing breaks
 * where this hasn't run. An SVG filter as a backdrop filter is Chromium's alone, which is what
 * Electron is.
 */

const SVG = 'http://www.w3.org/2000/svg'

/** How much glass slows light: the refractive index of window glass. */
const INDEX = 1.5
/** The rim that bends, in px: as wide as the corner radius, up to this. */
const MAX_BEZEL = 20
/**
 * How far the page moves at the very edge, as a multiple of the rim's width. Past 1 the edge
 * shows the page from beyond the rim, folded over, as the edge of thick glass does.
 */
const STRENGTH = 1.8

interface Shape {
  width: number
  height: number
  radius: number
}

interface Lens {
  id: string
  node: SVGFilterElement
  /** Panes of this shape on screen. */
  users: number
}

/** One filter per shape, shared by the panes that have it. */
const lenses = new Map<string, Lens>()
let serial = 0

/**
 * How far glass shifts the page at each step from the rim's inner edge (0) to the pane's edge
 * (1), as a fraction of the most it shifts. The rim is rounded like a quarter circle, so its
 * surface is flat where it meets the pane's face and steep at the edge. A ray entering straight
 * on is bent toward the surface's normal (Snell's law), which moves what is seen through it
 * toward the middle of the pane: hardly at all on the flat part, a lot at the edge.
 */
const BEND: number[] = (() => {
  const steps = 256
  const most = Math.tan(Math.PI / 2 - Math.asin(1 / INDEX))
  const table: number[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const tilt = Math.atan(t / Math.sqrt(Math.max(1e-6, 1 - t * t)))
    table.push(Math.tan(tilt - Math.asin(Math.sin(tilt) / INDEX)) / most)
  }
  return table
})()

/**
 * The displacement map of a rounded rectangle, as a PNG data URL. Red is the shift along x and
 * green the shift along y; 128 is none. Only the rim bends, so only the rim is computed.
 */
function drawMap({ width, height, radius }: Shape, bezel: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return ''
  const image = context.createImageData(width, height)
  const data = image.data
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 128
    data[i + 3] = 255
  }

  const halfW = width / 2
  const halfH = height / 2
  // The rim is no wider than the corner radius, so a band this wide along each side holds all of it.
  const rim = Math.ceil(radius)
  const plot = (x: number, y: number) => {
    // From the middle of the pane to this pixel, and from there into its corner circle if it is in one.
    const px = x + 0.5 - halfW
    const py = y + 0.5 - halfH
    const cx = Math.abs(px) - (halfW - radius)
    const cy = Math.abs(py) - (halfH - radius)
    // Distance to the pane's edge, and the direction pointing out of the pane there.
    let inside: number
    let outX: number
    let outY: number
    if (cx > 0 && cy > 0) {
      const fromCentre = Math.hypot(cx, cy)
      inside = radius - fromCentre
      outX = (cx / fromCentre) * Math.sign(px)
      outY = (cy / fromCentre) * Math.sign(py)
    } else if (halfW - Math.abs(px) < halfH - Math.abs(py)) {
      inside = halfW - Math.abs(px)
      outX = Math.sign(px)
      outY = 0
    } else {
      inside = halfH - Math.abs(py)
      outX = 0
      outY = Math.sign(py)
    }
    if (inside < 0 || inside >= bezel) return
    const bend = BEND[Math.round((1 - inside / bezel) * (BEND.length - 1))]
    const i = (y * width + x) * 4
    // What shows here comes from further inside the pane, so the shift points inward.
    data[i] = Math.round(128 - outX * bend * 127)
    data[i + 1] = Math.round(128 - outY * bend * 127)
  }
  for (let y = 0; y < height; y++) {
    if (y < rim || y >= height - rim) {
      for (let x = 0; x < width; x++) plot(x, y)
    } else {
      for (let x = 0; x < Math.min(rim, width); x++) plot(x, y)
      for (let x = Math.max(rim, width - rim); x < width; x++) plot(x, y)
    }
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

function attribute(node: Element, values: Record<string, string | number>): void {
  for (const [name, value] of Object.entries(values)) node.setAttribute(name, String(value))
}

/** The filter for a shape, drawn on first use. null: the shape has no rim worth bending. */
function acquire(key: string, shape: Shape): Lens | null {
  const known = lenses.get(key)
  if (known) {
    known.users++
    return known
  }
  const defs = document.getElementById('glass-defs')
  const bezel = Math.min(MAX_BEZEL, shape.radius)
  if (!defs || bezel < 4) return null
  const map = drawMap(shape, bezel)
  if (!map) return null

  const box = { x: 0, y: 0, width: shape.width, height: shape.height }
  const node = document.createElementNS(SVG, 'filter')
  const id = `glass-lens-${++serial}`
  // Without sRGB the map's 128 would be read as a shift.
  attribute(node, { id, ...box, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })
  const image = document.createElementNS(SVG, 'feImage')
  attribute(image, { href: map, ...box, preserveAspectRatio: 'none', result: 'map' })
  const displace = document.createElementNS(SVG, 'feDisplacementMap')
  // A channel runs from -0.5 to 0.5 of the scale.
  attribute(displace, { in: 'SourceGraphic', in2: 'map', scale: 2 * STRENGTH * bezel, xChannelSelector: 'R', yChannelSelector: 'G' })
  node.append(image, displace)
  defs.append(node)

  const made: Lens = { id, node, users: 1 }
  lenses.set(key, made)
  return made
}

/** One pane fewer has this shape. The filter goes with the last of them. */
function release(key: string | null): void {
  const known = key ? lenses.get(key) : undefined
  if (!key || !known) return
  if (--known.users > 0) return
  known.node.remove()
  lenses.delete(key)
}

/** A corner radius in px, from a computed value in px or in percent of the pane's side. */
function cornerRadius(value: string, width: number, height: number): number {
  const number = parseFloat(value) || 0
  const radius = value.trim().endsWith('%') ? (number / 100) * Math.min(width, height) : number
  return Math.min(radius, width / 2, height / 2)
}

/**
 * Gives a pane of glass its lens, and keeps the lens in step with the pane's size.
 * Returns what takes it away again.
 */
function attachLens(pane: HTMLElement): () => void {
  // Where the system draws no transparency, glass is opaque and has nothing to bend.
  if (window.matchMedia('(prefers-reduced-transparency: reduce)').matches) return () => {}

  let key: string | null = null
  const fit = () => {
    const width = pane.offsetWidth
    const height = pane.offsetHeight
    const radius = Math.round(cornerRadius(getComputedStyle(pane).borderTopLeftRadius, width, height))
    const next = width > 0 && height > 0 ? `${width}x${height}r${radius}` : null
    if (next === key) return
    const found = next ? acquire(next, { width, height, radius }) : null
    release(key)
    key = found ? next : null
    if (found) pane.style.setProperty('--lens', `url(#${found.id})`)
    else pane.style.removeProperty('--lens')
  }
  const observer = new ResizeObserver(fit)
  observer.observe(pane)
  fit()

  return () => {
    observer.disconnect()
    release(key)
    key = null
    pane.style.removeProperty('--lens')
  }
}

/** `ref={lens}` on a pane of thin glass: it has its lens for as long as it is on the page. */
export function lens(pane: HTMLElement | null): (() => void) | undefined {
  return pane ? attachLens(pane) : undefined
}
