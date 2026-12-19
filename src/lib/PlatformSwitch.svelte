<script lang="ts">
  import { PLATFORM_NAMES } from './platform-mark'
  import { t } from './i18n/index.svelte'
  import type { Platform } from './channel-name'

  /** Twitch / Kick choice. Rendered by callers only while Kick is on. */
  interface Props {
    value: Platform
    onchange: (value: Platform) => void
  }

  const { value, onchange }: Props = $props()
  const platforms: Platform[] = ['twitch', 'kick']
</script>

<div class="platform-switch" role="group" aria-label={t('platform')}>
  {#each platforms as p (p)}
    <button
      type="button"
      class="platform-option"
      class:platform-option--on={value === p}
      data-platform-color={p}
      aria-pressed={value === p}
      onclick={() => onchange(p)}>{PLATFORM_NAMES[p]}</button
    >
  {/each}
</div>

<style>
  .platform-switch {
    display: inline-flex;
    flex: 0 0 auto;
    padding: 2px;
    gap: 2px;
    border-radius: 6px;
    background: var(--bg-input);
  }

  .platform-option {
    padding: 3px 12px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition:
      background 120ms,
      color 120ms;
  }

  .platform-option:hover {
    color: var(--text-primary);
  }

  .platform-option--on {
    background: var(--bg-panel);
    color: var(--text-primary);
    box-shadow: inset 0 -2px 0 var(--platform-color);
  }
</style>
