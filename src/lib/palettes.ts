import type { Swatch } from './types'

/** Every preset starts with ink, then paper, then the fill colours. */
export const PRESETS: { name: string; colors: string[] }[] = [
  { name: 'Terracotta', colors: ['#1f1d1a', '#f3ecdf', '#f2b134', '#2f7d5b', '#7fb069', '#d9572b', '#a63d1c'] },
  { name: 'Clay & rose', colors: ['#2e231b', '#fdf6ee', '#f2730a', '#ffc0d3'] },
  { name: 'Loom', colors: ['#16181d', '#ecefeb', '#247bff', '#f9702f', '#1a6124', '#93e6ff', '#f47dcc', '#d2f9d2', '#55000a', '#ffb784'] },
  { name: 'Signal', colors: ['#161616', '#ffffff', '#ff5200', '#2bc1ff', '#ffd60a', '#ff66ff', '#6cf035'] },
  { name: 'Meadow', colors: ['#0e3d10', '#fffdf8', '#6fb7dc', '#b5a62b', '#f58a5f', '#736b17', '#fab899', '#d3e1ef', '#e0981f', '#35d0bf'] },
  { name: 'Launch', colors: ['#212121', '#e8e6e0', '#ff6a00', '#8fc3e6'] },
  { name: 'Orchid', colors: ['#1d1d1d', '#f0f0f0', '#dc9cff', '#2a4bff', '#f5a50a'] },
  { name: 'Riso', colors: ['#22264b', '#f7f4ea', '#ff48b0', '#0078bf', '#ffe800', '#00a95c'] },
  { name: 'Harbour', colors: ['#102a43', '#e8eef2', '#f0803c', '#2c7da0', '#89c2d9', '#d62839'] },
  { name: 'Blueprint', colors: ['#e6f0ff', '#123c7c', '#7fb2ff', '#c7dcff', '#4d86dd', '#ffd166'] },
  { name: 'Night market', colors: ['#fdf0d5', '#17141f', '#ff6b4a', '#ffc145', '#3fb8af', '#b967c7'] },
  { name: 'Graphite', colors: ['#161616', '#fafafa', '#3d3d3d', '#6b6b6b', '#9a9a9a', '#c9c9c9'] },
]

/** Ids follow position, so ink and paper roles survive switching presets. */
export const toSwatches = (colors: string[]): Swatch[] => colors.map((color, i) => ({ id: `s${i}`, color }))
