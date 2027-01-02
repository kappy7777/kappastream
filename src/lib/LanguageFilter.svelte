<script lang="ts">
  import { contentLanguageOptions, type ContentLanguage } from './content-languages'
  import { getLocale, t } from './i18n/index.svelte'

  /** Picks the languages a stream list is narrowed to. None picked = all. */
  interface Props {
    value: ContentLanguage[]
    onchange: (value: ContentLanguage[]) => void
  }

  const { value, onchange }: Props = $props()

  let open = $state(false)
  let wrapEl: HTMLElement | undefined = $state()
  let buttonEl: HTMLButtonElement | undefined = $state()

  const options = $derived(contentLanguageOptions(getLocale()))
  const label = $derived.by(() => {
    if (value.length === 0) return t('browse_allLanguages')
    if (value.length > 2) return t('browse_nLanguages', { n: value.length })
    return options
      .filter((o) => value.includes(o.code))
      .map((o) => o.name)
      .join(', ')
  })

  function toggle(code: ContentLanguage): void {
    onchange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code])
  }

  // Tabbing out closes the menu. A press inside it must not: where the pressed
  // element takes no focus (buttons in WebKit on macOS, the padding anywhere)
  // the nearest focusable ancestor does, so the menu itself has a tabindex.
  function onFocusOut(e: FocusEvent): void {
    if (e.relatedTarget instanceof Node && !wrapEl?.contains(e.relatedTarget)) open = false
  }

  $effect(() => {
    if (!open) return
    function onDown(e: MouseEvent): void {
      if (!wrapEl?.contains(e.target as Node | null)) open = false
    }
    // Captured and stopped: Escape closes this menu, not the dialog around it.
    function onKey(e: KeyboardEvent): void {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      open = false
      buttonEl?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  })
</script>

{#snippet row(name: string, checked: boolean, onclick: () => void)}
  <button type="button" class="lang-item" role="checkbox" aria-checked={checked} {onclick}>
    <svg class="lang-check" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      {#if checked}
        <path
          d="M2.5 6.5 L5 9 L9.5 3.5"
          stroke="currentColor"
          stroke-width="1.6"
          fill="none"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      {/if}
    </svg>
    <span class="lang-name">{name}</span>
  </button>
{/snippet}

<div class="lang-filter" bind:this={wrapEl} onfocusout={onFocusOut}>
  <button
    type="button"
    class="lang-btn"
    class:lang-btn--on={value.length > 0}
    bind:this={buttonEl}
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-label="{t('browse_languageFilter')}: {label}"
    onclick={() => (open = !open)}
  >
    <span class="lang-label">{label}</span>
    <svg
      class="lang-chevron"
      class:lang-chevron--open={open}
      viewBox="0 0 12 12"
      width="10"
      height="10"
      aria-hidden="true"
    >
      <path
        d="M3 5 L6 8 L9 5"
        stroke="currentColor"
        stroke-width="1.5"
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </button>

  {#if open}
    <div class="lang-menu" role="dialog" tabindex="-1" aria-label={t('browse_languageFilter')}>
      <div class="lang-all">
        {@render row(t('browse_allLanguages'), value.length === 0, () => {
          if (value.length > 0) onchange([])
        })}
      </div>
      <div class="lang-list">
        {#each options as o (o.code)}
          {@render row(o.name, value.includes(o.code), () => toggle(o.code))}
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .lang-filter {
    position: relative;
    min-width: 0;
  }

  .lang-btn {
    display: flex;
    align-items: center;
    gap: 7px;
    max-width: 200px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg-input);
    color: var(--text-secondary);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition:
      border-color 120ms,
      color 120ms;
  }

  .lang-btn:hover {
    border-color: var(--accent);
    color: var(--text-primary);
  }

  .lang-btn--on {
    border-color: var(--accent);
    color: var(--text-primary);
  }

  .lang-label,
  .lang-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lang-chevron {
    flex: 0 0 auto;
    transition: transform 150ms;
  }

  .lang-chevron--open {
    transform: rotate(180deg);
  }

  .lang-menu {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    z-index: 5;
    width: 200px;
    /* The dialog clips what leaves it. Viewport-unit term only, see
       Settings.svelte. */
    max-height: min(calc(82vh / var(--ui-zoom, 1) - 60px), 380px);
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: var(--shadow-menu);
    overflow: hidden;
    outline: none;
  }

  .lang-all {
    flex: 0 0 auto;
    padding: 4px 0;
    border-bottom: 1px solid var(--border);
  }

  .lang-list {
    flex: 1 1 auto;
    min-height: 0;
    padding: 4px 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .lang-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 10px;
    border: none;
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .lang-item:hover {
    background: var(--bg-hover);
  }

  .lang-item[aria-checked='true'] {
    color: var(--accent);
    font-weight: 700;
  }

  .lang-check {
    flex: 0 0 auto;
  }
</style>
