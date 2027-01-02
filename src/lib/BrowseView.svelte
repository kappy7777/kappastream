<script lang="ts">
  import { picture } from './outside'
  import { onMount } from 'svelte'
  import { fetchCategoryStreams, fetchTopCategories, fetchTopStreams } from './channel-data'
  import type { Platform } from './channel-name'
  import type { ContentLanguage } from './content-languages'
  import type { BrowseStream, BrowseCategory } from './gql'
  import LanguageFilter from './LanguageFilter.svelte'
  import PlatformSwitch from './PlatformSwitch.svelte'
  import { platformRing } from './platform-mark'
  import { settings } from './settings.svelte.ts'
  import { initialVisible, revealMore, hasMoreToShow } from './browse-reveal'
  import { dialogFocus } from './dialog-focus'
  import { t } from './i18n/index.svelte'
  import { formatCompact } from './format'

  /*
   * Channel discovery browse overlay — top live channels and top categories,
   * with the ability to drill into a category's live streams. Read-only and
   * anonymous; backed entirely by the GQL transport.
   *
   * Failure discipline matches the rest of the app: an empty result set is a
   * SUCCESS (just an empty grid), while a transport failure shows a visible,
   * non-blocking error with a Retry control — never silently "no results".
   * All data is user-triggered (on open); there is no background polling, so
   * the favorites loop and its refresh interval are untouched.
   *
   * PAGINATION: Twitch GQL rejects `after` cursors for anonymous clients, so
   * there is no server-side pagination. Each list over-fetches its hard cap in
   * one request (30 streams / 100 categories / 100 category streams) and Load
   * more is a purely LOCAL reveal of already-fetched rows — it issues NO
   * network request. Top channels caps at the 30-row API max, so it has no
   * Load more button at all.
   *
   * With Kick switched on, a Twitch / Kick choice in the header decides which
   * platform the page shows. The language filter next to it narrows both
   * stream lists on either platform; the category list stays complete.
   *
   * Selecting a stream funnels through the single `onselect(login)` callback,
   * which App.svelte routes into its existing selectChannel() → connect().
   */

  interface Props {
    onselect: (login: string) => void
    onclose: () => void
  }

  const { onselect, onclose }: Props = $props()

  type View = 'overview' | 'category'
  let view = $state<View>('overview')
  let activeCategory = $state<BrowseCategory | null>(null)

  // Overview: top live channels. Capped at the 30-row API max — no Load more.
  let streams = $state<BrowseStream[]>([])
  let streamsLoading = $state(false)
  let streamsError = $state(false)

  // Overview: top categories. Over-fetched (100); revealed 30 at a time.
  let categories = $state<BrowseCategory[]>([])
  let categoriesVisible = $state(initialVisible())
  let categoriesLoading = $state(false)
  let categoriesError = $state(false)

  // Category drill-in: that category's live streams. Over-fetched (100).
  let gameStreams = $state<BrowseStream[]>([])
  let gameStreamsVisible = $state(initialVisible())
  let gameLoading = $state(false)
  let gameError = $state(false)

  // Last failure reason for each section ('' when none). Surfaced from the
  // thrown Error so the Retry UI shows WHY a request failed, not just that it
  // did — e.g. the real "gql: IntegrityCheckFailed" instead of a bare "failed".
  let streamsErrorMessage = $state('')
  let categoriesErrorMessage = $state('')
  let gameErrorMessage = $state('')

  function errorMessage(err: unknown): string {
    return err instanceof Error ? err.message : err == null ? '' : String(err)
  }

  let platform = $state<Platform>('twitch')
  const filtered = $derived(settings.browseLanguages.length > 0)

  function setPlatform(next: Platform): void {
    if (next === platform) return
    platform = next
    closeCategory()
    streams = []
    categories = []
    void loadStreams()
    void loadCategories()
  }

  function setLanguages(next: ContentLanguage[]): void {
    settings.setBrowseLanguages(next)
    streams = []
    void loadStreams()
    if (!activeCategory) return
    gameStreams = []
    void loadGameStreams()
  }

  async function loadStreams(): Promise<void> {
    // A late answer must not land on the other platform's page, nor under
    // another choice of languages (every change stores a new array).
    const from = platform
    const languages = settings.browseLanguages
    const isStale = (): boolean => platform !== from || settings.browseLanguages !== languages
    streamsLoading = true
    streamsError = false
    streamsErrorMessage = ''
    try {
      const list = await fetchTopStreams(from, languages)
      if (isStale()) return
      streams = list
    } catch (err) {
      if (isStale()) return
      streamsError = true
      streamsErrorMessage = errorMessage(err)
    } finally {
      if (!isStale()) streamsLoading = false
    }
  }

  async function loadCategories(): Promise<void> {
    const from = platform
    categoriesLoading = true
    categoriesError = false
    categoriesErrorMessage = ''
    try {
      const list = await fetchTopCategories(from)
      if (platform !== from) return
      categories = list
      // Reset the reveal whenever the list is refetched.
      categoriesVisible = initialVisible()
    } catch (err) {
      if (platform !== from) return
      categoriesError = true
      categoriesErrorMessage = errorMessage(err)
    } finally {
      if (platform === from) categoriesLoading = false
    }
  }

  async function loadGameStreams(): Promise<void> {
    if (!activeCategory) return
    const category = activeCategory
    const languages = settings.browseLanguages
    // A late answer must not fill a DIFFERENT category's page (open A, go
    // back, open B quickly), nor show other languages than the chosen ones.
    // Identity, not a token counter: closing the category view also swaps the
    // target, and the retry button reuses this same path.
    const isStale = (): boolean => activeCategory !== category || settings.browseLanguages !== languages
    gameLoading = true
    gameError = false
    gameErrorMessage = ''
    try {
      const list = await fetchCategoryStreams(platform, category, languages)
      if (isStale()) return
      gameStreams = list
      // Reset the reveal whenever the list is refetched.
      gameStreamsVisible = initialVisible()
    } catch (err) {
      if (isStale()) return
      gameError = true
      gameErrorMessage = errorMessage(err)
    } finally {
      // A stale load must not clear the spinner of the load that replaced
      // it — that one clears its own.
      if (!isStale()) gameLoading = false
    }
  }

  /** Reveal another step of categories — local only, never hits the network. */
  function showMoreCategories(): void {
    categoriesVisible = revealMore(categoriesVisible, categories.length)
  }

  /** Reveal another step of category streams — local only. */
  function showMoreGameStreams(): void {
    gameStreamsVisible = revealMore(gameStreamsVisible, gameStreams.length)
  }

  function openCategory(cat: BrowseCategory): void {
    activeCategory = cat
    view = 'category'
    gameStreams = []
    // Reset the reveal whenever a different category is opened.
    gameStreamsVisible = initialVisible()
    gameError = false
    void loadGameStreams()
  }

  function closeCategory(): void {
    view = 'overview'
    activeCategory = null
  }

  function close(): void {
    onclose()
  }

  function onThumbError(e: Event): void {
    const img = e.currentTarget as HTMLImageElement
    img.style.visibility = 'hidden'
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (view === 'category') closeCategory()
      else close()
    }
  }

  onMount(() => {
    void loadStreams()
    void loadCategories()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
</script>

<div class="browse-backdrop" onclick={close} role="presentation"></div>
<div class="browse-modal" role="dialog" aria-modal="true" aria-label={t('browse_aria')} tabindex="-1" use:dialogFocus>
  <header class="browse-head">
    <div class="browse-head-left">
      {#if view === 'category' && activeCategory}
        <button type="button" class="browse-back" onclick={closeCategory} aria-label={t('browse_back')}>←</button>
        <span class="browse-title">{activeCategory.displayName}</span>
      {:else}
        <span class="browse-title">{t('browse')}</span>
      {/if}
      {#if settings.kickEnabled}
        <PlatformSwitch value={platform} onchange={setPlatform} />
      {/if}
    </div>
    <div class="browse-head-right">
      <LanguageFilter value={settings.browseLanguages} onchange={setLanguages} />
      <button type="button" class="browse-close" onclick={close} aria-label={t('close')}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        </svg>
      </button>
    </div>
  </header>

  <div class="browse-body">
    {#if view === 'overview'}
      <section class="browse-section">
        <h2 class="browse-section-title">{t('browse_topStreams')}</h2>
        {#if streamsLoading && streams.length === 0}
          <div class="browse-status">{t('browse_loadingStreams')}</div>
        {:else if streamsError && streams.length === 0}
          <div class="browse-status browse-status--error">
            {t('browse_failedStreams')}
            {#if streamsErrorMessage}<span class="browse-status-reason">{streamsErrorMessage}</span>{/if}
            <button type="button" class="retry-btn" onclick={() => loadStreams()}>{t('retry')}</button>
          </div>
        {:else if streams.length === 0}
          <div class="browse-status">{filtered ? t('browse_noStreamsInLanguages') : t('browse_noStreams')}</div>
        {:else}
          <div class="browse-grid browse-grid--streams">
            {#each streams as s (s.id)}
              <button type="button" class="stream-card" onclick={() => onselect(s.login)}>
                <div class="stream-card-thumb">
                  <img
                    src={picture(s.thumbnailUrl)}
                    alt=""
                    width="320"
                    height="180"
                    loading="lazy"
                    onerror={onThumbError}
                  />
                  <span class="stream-card-badge">{t('liveBadge')}</span>
                  {#if s.viewersCount > 0}
                    <span class="stream-card-viewers">{formatCompact(s.viewersCount)}</span>
                  {/if}
                </div>
                <div class="stream-card-meta">
                  <img
                    class="stream-card-avatar"
                    data-platform={platformRing(s.login)}
                    src={picture(s.avatarUrl)}
                    alt=""
                    loading="lazy"
                    onerror={onThumbError}
                  />
                  <div class="stream-card-text">
                    <span class="stream-card-name">{s.displayName}</span>
                    <span class="stream-card-title">{s.title || t('browse_untitled')}</span>
                    {#if s.game}<span class="stream-card-game">{s.game}</span>{/if}
                  </div>
                </div>
              </button>
            {/each}
          </div>
        {/if}
      </section>

      <section class="browse-section">
        <h2 class="browse-section-title">{t('browse_topCategories')}</h2>
        {#if categoriesLoading && categories.length === 0}
          <div class="browse-status">{t('browse_loadingCategories')}</div>
        {:else if categoriesError && categories.length === 0}
          <div class="browse-status browse-status--error">
            {t('browse_failedCategories')}
            {#if categoriesErrorMessage}<span class="browse-status-reason">{categoriesErrorMessage}</span>{/if}
            <button type="button" class="retry-btn" onclick={() => loadCategories()}>{t('retry')}</button>
          </div>
        {:else if categories.length === 0}
          <div class="browse-status">{t('browse_noCategories')}</div>
        {:else}
          <div class="browse-grid browse-grid--cats">
            {#each categories.slice(0, categoriesVisible) as c (c.id)}
              <button type="button" class="cat-card" onclick={() => openCategory(c)}>
                <img
                  class="cat-card-box"
                  src={picture(c.boxArtUrl)}
                  alt={c.displayName}
                  width="144"
                  height="192"
                  loading="lazy"
                  onerror={onThumbError}
                />
                <span class="cat-card-name">{c.displayName}</span>
              </button>
            {/each}
          </div>
          {#if hasMoreToShow(categoriesVisible, categories.length)}
            <button type="button" class="load-more" onclick={showMoreCategories}>{t('loadMore')}</button>
          {/if}
        {/if}
      </section>
    {:else}
      <section class="browse-section">
        {#if gameLoading && gameStreams.length === 0}
          <div class="browse-status">{t('browse_loadingGameStreams')}</div>
        {:else if gameError && gameStreams.length === 0}
          <div class="browse-status browse-status--error">
            {t('browse_failedGameStreams')}
            {#if gameErrorMessage}<span class="browse-status-reason">{gameErrorMessage}</span>{/if}
            <button type="button" class="retry-btn" onclick={() => loadGameStreams()}>{t('retry')}</button>
          </div>
        {:else if gameStreams.length === 0}
          <div class="browse-status">{filtered ? t('browse_noStreamsInLanguages') : t('browse_noGameStreams')}</div>
        {:else}
          <div class="browse-grid browse-grid--streams">
            {#each gameStreams.slice(0, gameStreamsVisible) as s (s.id)}
              <button type="button" class="stream-card" onclick={() => onselect(s.login)}>
                <div class="stream-card-thumb">
                  <img
                    src={picture(s.thumbnailUrl)}
                    alt=""
                    width="320"
                    height="180"
                    loading="lazy"
                    onerror={onThumbError}
                  />
                  <span class="stream-card-badge">{t('liveBadge')}</span>
                  {#if s.viewersCount > 0}
                    <span class="stream-card-viewers">{formatCompact(s.viewersCount)}</span>
                  {/if}
                </div>
                <div class="stream-card-meta">
                  <img
                    class="stream-card-avatar"
                    data-platform={platformRing(s.login)}
                    src={picture(s.avatarUrl)}
                    alt=""
                    loading="lazy"
                    onerror={onThumbError}
                  />
                  <div class="stream-card-text">
                    <span class="stream-card-name">{s.displayName}</span>
                    <span class="stream-card-title">{s.title || t('browse_untitled')}</span>
                    {#if s.game}<span class="stream-card-game">{s.game}</span>{/if}
                  </div>
                </div>
              </button>
            {/each}
          </div>
          {#if hasMoreToShow(gameStreamsVisible, gameStreams.length)}
            <button type="button" class="load-more" onclick={showMoreGameStreams}>{t('loadMore')}</button>
          {/if}
        {/if}
      </section>
    {/if}
  </div>
</div>

<style>
  .browse-backdrop {
    position: fixed;
    inset: 0;
    background: var(--bg-overlay-strong);
    z-index: 1000;
  }

  .browse-modal {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 1001;
    /* viewport-unit terms only — see Settings.svelte (dividing px arms too
       shrinks the box on macOS while its zoom-scaled content does not). */
    width: min(1100px, calc(100vw / var(--ui-zoom, 1) - 32px));
    max-width: 100%;
    height: min(calc(82vh / var(--ui-zoom, 1)), 820px);
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: var(--shadow-menu);
    color: var(--text-primary);
    overflow: hidden;
  }

  .browse-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
    flex: 0 0 auto;
  }

  .browse-head-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .browse-head-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
  }

  .browse-title {
    font-size: 16px;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .browse-back,
  .browse-close {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    transition:
      background 120ms,
      color 120ms;
  }

  .browse-back {
    width: auto;
    padding: 0 8px;
    font-size: 15px;
  }

  .browse-back:hover,
  .browse-close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .browse-body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .browse-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .browse-section-title {
    font-size: 12px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-secondary);
    margin: 0;
  }

  .browse-status {
    padding: 16px;
    font-size: 13px;
    color: var(--text-dim);
    text-align: center;
  }

  .browse-status--error {
    color: var(--live);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .browse-status-reason {
    font-size: 11px;
    color: var(--text-dim);
    font-style: italic;
    word-break: break-word;
  }

  .retry-btn {
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 12px;
    padding: 2px 8px;
    cursor: pointer;
  }

  .retry-btn:hover {
    background: var(--bg-hover);
  }

  .browse-grid {
    display: grid;
    gap: 12px;
  }

  /* Stream cards: 16:9 thumbnails tile across, collapsing gracefully. */
  .browse-grid--streams {
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  }

  /* Category box-art cards are narrower (3:4), so a tighter min width. */
  .browse-grid--cats {
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  }

  .stream-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
    text-align: left;
    cursor: pointer;
    min-width: 0;
  }

  .stream-card-thumb {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    background: var(--bg-input);
    border-radius: 6px;
    overflow: hidden;
  }

  .stream-card-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .stream-card-badge {
    position: absolute;
    top: 6px;
    left: 6px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: var(--on-live);
    background: var(--live);
    border-radius: 3px;
    padding: 1px 5px;
    line-height: 1.5;
  }

  .stream-card-viewers {
    position: absolute;
    bottom: 6px;
    left: 6px;
    font-size: 11px;
    font-weight: 600;
    color: #fff;
    background: rgba(0, 0, 0, 0.7);
    border-radius: 3px;
    padding: 1px 5px;
    font-variant-numeric: tabular-nums;
  }

  .stream-card-meta {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
  }

  .stream-card-avatar {
    flex: 0 0 auto;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    object-fit: cover;
    background: var(--bg-input);
  }

  .stream-card-text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .stream-card-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stream-card-title {
    font-size: 12px;
    color: var(--text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stream-card-game {
    font-size: 11px;
    color: var(--text-dim);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stream-card:hover .stream-card-name {
    color: var(--accent);
  }

  .cat-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
    text-align: left;
    cursor: pointer;
    min-width: 0;
  }

  .cat-card-box {
    width: 100%;
    aspect-ratio: 3 / 4;
    object-fit: cover;
    border-radius: 6px;
    background: var(--bg-input);
    display: block;
  }

  .cat-card-name {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cat-card:hover .cat-card-name {
    color: var(--accent);
  }

  .load-more {
    align-self: center;
    margin-top: 4px;
    padding: 7px 18px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 13px;
    cursor: pointer;
    transition: background 120ms;
  }

  .load-more:hover {
    background: var(--bg-hover);
  }
</style>
