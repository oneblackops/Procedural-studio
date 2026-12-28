import type { Effect, ModeId } from '../../poster/types'
import { ascii } from './ascii'
import { bubbles } from './bubbles'
import { field } from './field'
import { grid } from './grid'
import { halftone } from './halftone'
import { handDrawn } from './handDrawn'
import { mesh } from './mesh'
import { mosaic } from './mosaic'
import { optical } from './optical'
import { painterly } from './painterly'
import { particles } from './particles'
import { ribbons } from './ribbons'
import { solid } from './solid'
import { sorting } from './sorting'
import { sunburst } from './sunburst'
import { typeBands } from './typeBands'
import { warped } from './warped'
import { wireframe } from './wireframe'
import { woven } from './woven'

/** Each engine is typed by its own parameters; from here on they are plain data. */
export const EFFECTS = {
  hand: handDrawn, grid, particles, field, halftone, woven, mosaic, painterly, warped, ascii, mesh, type: typeBands, sorting,
  sunburst, ribbons, bubbles, wireframe, optical, solid,
} as unknown as Record<ModeId, Effect>
