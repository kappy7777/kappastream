// The motions that draw into the bars, each loaded when it is first shown.

import { adapt } from './adapt'
import type { LayerScene } from './kit'
import type { ThemeMotion } from '../settings.svelte'

type Loader = () => Promise<LayerScene>

const SCENES: Partial<Record<ThemeMotion, Loader>> = {
  contour: () => import('./contour').then((m) => m.scene),
  rain: () => import('./rain').then((m) => m.scene),
  cascade: () => import('./art/cascade').then((m) => adapt(m.theme)),
  petals: () => import('./art/petals').then((m) => adapt(m.theme)),
  snow: () => import('./art/snow').then((m) => adapt(m.theme)),
  grid: () => import('./art/grid').then((m) => adapt(m.theme)),
  skyline: () => import('./art/skyline').then((m) => adapt(m.theme)),
  koi: () => import('./art/koi').then((m) => adapt(m.theme)),
  equalizer: () => import('./art/equalizer').then((m) => adapt(m.theme)),
  lava: () => import('./art/lava').then((m) => adapt(m.theme)),
  radar: () => import('./art/radar').then((m) => adapt(m.theme)),
  fireflies: () => import('./art/fireflies').then((m) => adapt(m.theme)),
  hive: () => import('./art/hive').then((m) => adapt(m.theme)),
  lanterns: () => import('./art/lanterns').then((m) => adapt(m.theme)),
  jellies: () => import('./art/jellies').then((m) => adapt(m.theme)),
  fireworks: () => import('./art/fireworks').then((m) => adapt(m.theme)),
  gliders: () => import('./art/gliders').then((m) => adapt(m.theme)),
  curtains: () => import('./art/curtains').then((m) => adapt(m.theme)),
  current: () => import('./art/current').then((m) => adapt(m.theme)),
  eclipse: () => import('./art/eclipse').then((m) => adapt(m.theme)),
  tide: () => import('./art/tide').then((m) => adapt(m.theme)),
  sand: () => import('./art/sand').then((m) => adapt(m.theme)),
  rise: () => import('./art/rise').then((m) => adapt(m.theme)),
  caustics: () => import('./art/caustics').then((m) => adapt(m.theme)),
  bloom: () => import('./art/bloom').then((m) => adapt(m.theme)),
  warp: () => import('./art/warp').then((m) => adapt(m.theme)),
  plasma: () => import('./art/plasma').then((m) => adapt(m.theme)),
  chladni: () => import('./art/chladni').then((m) => adapt(m.theme)),
  sheen: () => import('./art/sheen').then((m) => adapt(m.theme)),
  fog: () => import('./art/fog').then((m) => adapt(m.theme)),
  kintsugi: () => import('./art/kintsugi').then((m) => adapt(m.theme)),
  drift: () => import('./art/drift').then((m) => adapt(m.theme)),
  coast: () => import('./art/coast').then((m) => adapt(m.theme)),
  prism: () => import('./art/prism').then((m) => adapt(m.theme)),
  snowfall: () => import('./art/snowfall').then((m) => adapt(m.theme)),
  night: () => import('./art/night').then((m) => adapt(m.theme)),
}

export const layerScene = (motion: ThemeMotion | undefined): Loader | undefined => (motion ? SCENES[motion] : undefined)
