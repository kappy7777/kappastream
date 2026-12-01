<script lang="ts">
  // The element an animated theme's art for one bar is drawn into
  // (ThemeLayers.svelte fills it, theme-layers.css places it). Empty and hidden
  // under every other theme.
  import { layerHost, type LayerPart } from './theme-layers/hosts'
  import { settings } from './settings.svelte.ts'

  interface Props {
    part: LayerPart
  }
  const { part }: Props = $props()
</script>

{#if settings.themeMotion}
  <div class="bar-layer bar-layer--{part}" aria-hidden="true" use:layerHost={part}></div>
{/if}
