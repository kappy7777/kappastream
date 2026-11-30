// Reactive props for theme-frame-mount.test.ts ($state compiles only here).

import type { FrameState } from './theme-frame'
import type { VideoBackend } from './video-backend'

interface Props {
  x: number
  y: number
  w: number
  h: number
  state: FrameState
  channel: string | null
  backend: VideoBackend | null
  glideKey: string | null
}

export function frameProps(patch: Partial<Props>): Props {
  const props = $state<Props>({
    x: 0,
    y: 0,
    w: 160,
    h: 90,
    state: 'idle',
    channel: null,
    backend: null,
    glideKey: null,
    ...patch,
  })
  return props
}
