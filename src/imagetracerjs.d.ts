declare module 'imagetracerjs' {
  export interface TraceColor { r: number; g: number; b: number; a: number }
  export interface TraceSegment {
    type: 'L' | 'Q'
    x1: number; y1: number
    x2: number; y2: number
    x3?: number; y3?: number
  }
  export interface TracePath {
    segments: TraceSegment[]
    boundingbox: [number, number, number, number]
    holechildren: number[]
    isholepath: boolean
  }
  export interface TraceData {
    layers: TracePath[][]
    palette: TraceColor[]
    width: number
    height: number
  }
  export interface TraceOptions {
    ltres?: number
    qtres?: number
    pathomit?: number
    rightangleenhance?: boolean
    colorsampling?: 0 | 1 | 2
    numberofcolors?: number
    colorquantcycles?: number
    pal?: TraceColor[]
  }
  const tracer: { imagedataToTracedata(image: ImageData, options?: TraceOptions): TraceData }
  export default tracer
}
