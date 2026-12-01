// The elements the bar layers draw into. Each bar holds an empty one
// (BarLayer.svelte) and ThemeLayers.svelte fills them.

export type LayerPart = 'title' | 'side' | 'rows' | 'chat' | 'status' | 'stage'

const hosts = new Map<LayerPart, HTMLElement>()
let listener: (() => void) | null = null

export const layerHosts = (): ReadonlyMap<LayerPart, HTMLElement> => hosts

/** One listener: told whenever a bar appears or goes. */
export function onLayerHosts(fn: () => void): () => void {
  listener = fn
  return () => {
    if (listener === fn) listener = null
  }
}

export function layerHost(node: HTMLElement, part: LayerPart): { destroy: () => void } {
  hosts.set(part, node)
  listener?.()
  return {
    destroy() {
      if (hosts.get(part) === node) hosts.delete(part)
      listener?.()
    },
  }
}
