import type { BackdropRect } from './native-aperture.svelte'
import type { Box } from './theme-layers/layout'
import type { VideoBackend } from './video-backend'

/** Reactive props for the ThemeLayers mount test. */
export const layerProps = $state<{
  rects: readonly BackdropRect[] | null
  picture: Box | null
  framed: Box | null
  win: { w: number; h: number }
  zoom: number
  backend: VideoBackend | null
}>({
  rects: null,
  picture: { x: 230, y: 60, w: 840, h: 472 },
  framed: { x: 222, y: 52, w: 856, h: 488 },
  win: { w: 1280, h: 660 },
  zoom: 1,
  backend: null,
})
