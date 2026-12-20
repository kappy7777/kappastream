<script lang="ts">
  import { picture } from './outside'
  import type { SearchChannelResult } from './gql'
  import { KICK_SEARCH_MIN, searchChannels } from './channel-data'
  import { channelLabel, typedChannel, type Platform } from './channel-name'
  import { platformRing } from './platform-mark'
  import PlatformSwitch from './PlatformSwitch.svelte'
  import { settings } from './settings.svelte.ts'
  import { t } from './i18n/index.svelte'
  import { formatCompact } from './format'

  /*
   * Channel search box — replaces the bare `.channel-input` in the title bar.
   *
   * PRESERVES the existing muscle memory: typing an exact channel name and
   * pressing Enter connects directly with no extra click (the fast path). Live
   * search results appear in a dropdown as you type; arrow-key + Enter, or a
   * click, connects to a highlighted result instead. Both paths funnel through
   * the single `onselect(login)` callback, which App.svelte routes into its
   * existing selectChannel() → connect() logic (validation + toast included).
   *
   * With Kick switched on, a Twitch / Kick choice at the top of the dropdown
   * decides which platform is searched. Enter goes there too.
   *
   * A transport failure is surfaced in the dropdown as a visible, non-blocking
   * error — never silently shown as "no results". An empty result set is a
   * success (a distinct "no channels found" row that still leaves the Enter
   * fast path available).
   *
   * Input is debounced ~300ms; each new keystroke aborts the in-flight request
   * via AbortController (gqlRequest checks the signal before AND after the
   * transport resolves, so a superseded result is dropped).
   */

  interface Props {
    onselect: (login: string) => void
  }

  const { onselect }: Props = $props()

  const DEBOUNCE_MS = 300

  let value = $state('')
  let results = $state<SearchChannelResult[]>([])
  // -1 = no row highlighted (Enter uses the fast path).
  let activeIndex = $state(-1)
  type Phase = 'idle' | 'short' | 'loading' | 'results' | 'empty' | 'error'
  let phase = $state<Phase>('idle')
  let errorMessage = $state('')
  let focused = $state(false)
  let chosen = $state<Platform>('twitch')
  const platform = $derived<Platform>(settings.kickEnabled ? chosen : 'twitch')

  let searchTimer: ReturnType<typeof setTimeout> | null = null
  let searchController: AbortController | null = null

  // The dropdown panel is visible only while focused and there is something to
  // show (a query in flight, results, an empty-success notice, or an error).
  // Escape / blur / choosing all collapse back to 'idle'.
  const show = $derived(focused && phase !== 'idle')

  // Debounced search. Re-runs on every keystroke (value change) and when the
  // other platform is chosen. The returned cleanup cancels the pending timer and
  // aborts any in-flight request before the next run (and on unmount), so only
  // the latest query's result applies.
  $effect(() => {
    const q = value.trim()
    const on = platform
    if (q.length === 0) {
      results = []
      activeIndex = -1
      phase = 'idle'
      errorMessage = ''
      return
    }
    // Opening a query flips to loading immediately so the panel appears. The
    // previous query's rows are dropped too: they are no longer rendered, and
    // keeping them let ArrowDown + Enter act on a HIDDEN stale row while the
    // new query was still in flight (Enter then joins a channel the user can
    // no longer see). With the rows gone, keys fall back to the fast path on
    // the typed text until real results arrive.
    phase = 'loading'
    results = []
    activeIndex = -1
    errorMessage = ''
    if (on === 'kick' && q.length < KICK_SEARCH_MIN) {
      phase = 'short'
      return
    }
    const query = q
    searchTimer = setTimeout(async () => {
      const controller = new AbortController()
      searchController = controller
      try {
        const res = await searchChannels(on, query, controller.signal)
        // Drop results that lost the race against a newer keystroke.
        if (searchController !== controller) return
        results = res
        activeIndex = -1
        phase = res.length > 0 ? 'results' : 'empty'
      } catch (err) {
        if (searchController !== controller) return
        // An abort from a newer keystroke is not a user-facing error.
        if (controller.signal.aborted) return
        results = []
        activeIndex = -1
        errorMessage = err instanceof Error ? err.message : ''
        phase = 'error'
      } finally {
        if (searchController === controller) searchController = null
      }
    }, DEBOUNCE_MS)

    // Cleanup runs before the next keystroke's re-run AND on unmount — so an
    // in-flight request is always aborted rather than resolving into state
    // that may no longer be mounted.
    return () => {
      if (searchTimer) {
        clearTimeout(searchTimer)
        searchTimer = null
      }
      if (searchController) {
        searchController.abort()
        searchController = null
      }
    }
  })

  function onFocus(e: FocusEvent): void {
    focused = true
    ;(e.currentTarget as HTMLInputElement).select()
  }

  // Tab goes on to the platform choice, which is part of the panel.
  function onFocusOut(e: FocusEvent): void {
    focused = (e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)
  }

  function clampActive(i: number): number {
    if (results.length === 0) return -1
    if (i < 0) return -1
    if (i >= results.length) return results.length - 1
    return i
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown') {
      if (results.length === 0) return
      e.preventDefault()
      activeIndex = clampActive(activeIndex < 0 ? 0 : activeIndex + 1)
      return
    }
    if (e.key === 'ArrowUp') {
      if (results.length === 0) return
      e.preventDefault()
      activeIndex = clampActive(activeIndex - 1)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (activeIndex >= 0 && results[activeIndex]) {
        choose(results[activeIndex])
      } else {
        submitDirect()
      }
      return
    }
    if (e.key === 'Escape') {
      if (phase !== 'idle') {
        // Close the dropdown but keep input focus so a new query can be typed
        // immediately (re-typing reopens the panel via the value effect). The
        // pending work is cancelled too — a query left in flight would land
        // afterwards, flip the phase back, and pop the panel open again.
        e.preventDefault()
        cancelPendingSearch()
        phase = 'idle'
        activeIndex = -1
      }
    }
  }

  // Fast path: connect directly to whatever is typed. Only whitespace is
  // handled here (an empty Enter is a no-op, not an error); the trimmed text
  // goes to onselect → App.openChannel, which normalizes and validates it for
  // BOTH views and shows the invalid-name toast — multi-view used to bypass
  // that validation and open the raw text as a tile.
  function submitDirect(): void {
    const name = value.trim()
    reset()
    if (name) onselect(typedChannel(name, platform))
  }

  function choose(r: SearchChannelResult): void {
    reset()
    onselect(r.login)
  }

  function reset(): void {
    value = ''
    results = []
    activeIndex = -1
    phase = 'idle'
    errorMessage = ''
    cancelPendingSearch()
  }

  /** Clear the debounce timer and abort the in-flight request, if any. */
  function cancelPendingSearch(): void {
    if (searchTimer) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    if (searchController) {
      searchController.abort()
      searchController = null
    }
  }

  function onAvatarError(e: Event): void {
    ;(e.currentTarget as HTMLImageElement).style.visibility = 'hidden'
  }

  // Keep the highlighted row scrolled into view as the arrows move.
  $effect(() => {
    const i = activeIndex
    if (i < 0) return
    const el = document.getElementById(`search-opt-${i}`)
    el?.scrollIntoView({ block: 'nearest' })
  })
</script>

<div class="search-wrap" onfocusout={onFocusOut}>
  <input
    class="channel-input"
    type="text"
    placeholder={t('search_placeholder')}
    bind:value
    onfocus={onFocus}
    onkeydown={onKeyDown}
    role="combobox"
    aria-expanded={show}
    aria-controls="search-listbox"
    aria-autocomplete="list"
    aria-activedescendant={activeIndex >= 0 ? `search-opt-${activeIndex}` : undefined}
    spellcheck="false"
    autocomplete="off"
  />

  {#if show}
    <div class="search-dropdown">
      {#if settings.kickEnabled}
        <!-- A click here leaves the focus in the input, so typing goes on. -->
        <div class="search-platforms" role="presentation" onmousedown={(e) => e.preventDefault()}>
          <PlatformSwitch value={platform} onchange={(p) => (chosen = p)} />
        </div>
      {/if}
      <div class="search-list" id="search-listbox" role="listbox" aria-label={t('search_resultsAria')}>
        {#if phase === 'short'}
          <div class="search-status">{t('search_kickMinimum')}</div>
        {:else if phase === 'loading'}
          <div class="search-status">{t('search_searching')}</div>
        {:else if phase === 'error'}
          <div class="search-status search-status--error">
            {t('search_failed')}
            {#if errorMessage}<span class="search-status-reason">{errorMessage}</span>{/if}
          </div>
        {:else if phase === 'empty'}
          <div class="search-status">{t('search_empty')}</div>
        {:else}
          {#each results as r, i (r.id || r.login + i)}
            <button
              type="button"
              id="search-opt-{i}"
              class="search-opt"
              class:search-opt--active={i === activeIndex}
              role="option"
              tabindex="-1"
              aria-selected={i === activeIndex}
              onmousedown={(e) => e.preventDefault()}
              onclick={() => choose(r)}
              onmouseenter={() => (activeIndex = i)}
            >
              {#if r.avatarUrl}
                <img
                  class="search-opt-avatar"
                  data-platform={platformRing(r.login)}
                  src={picture(r.avatarUrl)}
                  alt=""
                  loading="lazy"
                  onerror={onAvatarError}
                />
              {:else}
                <span class="search-opt-avatar" data-platform={platformRing(r.login)}></span>
              {/if}
              <div class="search-opt-main">
                <span class="search-opt-name">{r.displayName}</span>
                {#if r.displayName.toLowerCase() !== channelLabel(r.login)}
                  <span class="search-opt-login">{channelLabel(r.login)}</span>
                {/if}
                {#if r.live && r.game}
                  <span class="search-opt-game">{r.game}</span>
                {/if}
              </div>
              {#if r.live}
                <div class="search-opt-live">
                  <span class="search-opt-badge">{t('liveBadge')}</span>
                  {#if r.viewersCount > 0}
                    <span class="search-opt-viewers">{formatCompact(r.viewersCount)}</span>
                  {/if}
                </div>
              {/if}
            </button>
          {/each}
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .search-wrap {
    position: relative;
    width: 100%;
    max-width: 336px;
  }

  .channel-input {
    width: 100%;
    min-width: 0;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 13px;
    outline: none;
    transition:
      border-color 150ms,
      box-shadow 150ms;
  }

  .channel-input::placeholder {
    color: var(--text-dim);
  }

  .channel-input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .search-dropdown {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    min-width: 0;
    /* viewport-unit term only — see Settings.svelte (dividing px arms too
       shrinks the box on macOS while its zoom-scaled content does not). */
    max-height: min(calc(60vh / var(--ui-zoom, 1)), 420px);
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: var(--shadow-menu);
    z-index: 40;
    padding: 4px;
    transform-origin: top center;
    animation: search-in 120ms ease-out;
  }

  @keyframes search-in {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .search-platforms {
    flex: 0 0 auto;
    padding: 4px 4px 8px;
  }

  .search-list {
    overflow-y: auto;
  }

  .search-status {
    padding: 8px 10px;
    font-size: 12px;
    color: var(--text-dim);
  }

  .search-status--error {
    color: var(--live);
  }

  .search-status-reason {
    display: block;
    margin-top: 4px;
    font-size: 11px;
    color: var(--text-dim);
    font-style: italic;
    word-break: break-word;
  }

  .search-opt {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 6px 8px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-primary);
    text-align: left;
    cursor: pointer;
    transition: background 100ms;
  }

  .search-opt:hover,
  .search-opt--active {
    background: var(--bg-hover);
  }

  .search-opt-avatar {
    flex: 0 0 auto;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    object-fit: cover;
    background: var(--bg-input);
  }

  .search-opt-main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .search-opt-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .search-opt-login {
    font-size: 11px;
    color: var(--text-dim);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .search-opt-game {
    font-size: 11px;
    color: var(--text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .search-opt-live {
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
  }

  .search-opt-badge {
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: var(--on-live);
    background: var(--live);
    border-radius: 3px;
    padding: 1px 4px;
    line-height: 1.4;
  }

  .search-opt-viewers {
    font-size: 11px;
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }
</style>
