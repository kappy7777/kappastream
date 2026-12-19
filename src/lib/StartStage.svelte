<script lang="ts">
  // What the player area shows before a channel is joined: the favorites that
  // are live right now, as preview cards that open the channel.
  import { picture } from './outside'
  import { onMount } from 'svelte'
  import { channelLabel } from './channel-name'
  import { favoritesStore, type FavoriteStatus, type LiveStatus } from './favorites.svelte'
  import { previewImage } from './preview-image'
  import { formatCompact } from './format'
  import { t } from './i18n/index.svelte'

  interface Props {
    onselect: (channel: string) => void
    onbrowse: () => void
  }
  const { onselect, onbrowse }: Props = $props()

  // One large card and up to four beside it.
  const MAX_CARDS = 5
  // Twitch renders a new preview every few minutes.
  const PREVIEW_MS = 5 * 60_000

  type Live = Extract<LiveStatus, { state: 'live' }>
  let statuses = $state<FavoriteStatus[]>([])
  let tick = $state(Math.floor(Date.now() / PREVIEW_MS))
  onMount(() => favoritesStore.subscribe((s) => (statuses = s)))
  onMount(() => {
    const timer = setInterval(() => (tick = Math.floor(Date.now() / PREVIEW_MS)), 60_000)
    return () => clearInterval(timer)
  })

  const live = $derived(
    statuses
      .flatMap((f) => (f.status.state === 'live' ? [{ name: f.name, info: f.status as Live }] : []))
      .sort((a, b) => b.info.viewers - a.info.viewers),
  )
  const cards = $derived(live.slice(0, MAX_CARDS))
  const pending = $derived(statuses.some((f) => f.status.state === 'unknown'))

  // A preview that fails to load leaves the card's own fill until the next one.
  let broken = $state<string[]>([])
  $effect(() => {
    void tick
    broken = []
  })
</script>

<div class="start">
  {#if cards.length > 0}
    <h2 class="start-title">
      {live.length === 1 ? t('start_oneLive') : t('start_manyLive', { n: live.length })}
    </h2>
    <div class="start-cards" class:start-cards--one={cards.length === 1} class:start-cards--few={cards.length < 4}>
      {#each cards as card (card.name)}
        {@const src = previewImage(card.info.thumbnailUrl, 640, 360, tick)}
        <button type="button" class="start-card" onclick={() => onselect(card.name)}>
          {#if src && !broken.includes(src)}
            <img src={picture(src)} alt="" loading="lazy" onerror={() => (broken = [...broken, src])} />
          {/if}
          <span class="start-card-text">
            <span class="start-card-name">{channelLabel(card.name)}</span>
            <span class="start-card-meta">
              {#if card.info.game}<span class="start-card-game">{card.info.game}</span>{/if}
              <span class="start-card-viewers">
                <span class="start-card-dot" aria-hidden="true"></span>{formatCompact(card.info.viewers)}
              </span>
            </span>
          </span>
        </button>
      {/each}
    </div>
  {:else}
    <p class="start-hint">
      {statuses.length === 0 ? t('player_placeholder') : pending ? t('loading') : t('start_noneLive')}
    </p>
    <button type="button" class="start-browse" onclick={onbrowse}>{t('start_browse')}</button>
  {/if}
</div>

<style>
  .start {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    container-type: size;
    padding: clamp(10px, 3%, 28px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    color: var(--text-primary);
  }
  .start-title {
    align-self: flex-start;
    flex: 0 0 auto;
    margin: 0;
    font-size: 20px;
    font-weight: 650;
    letter-spacing: -0.015em;
  }
  .start-hint {
    margin: 0;
    color: var(--text-dim);
    font-size: 13px;
    text-align: center;
  }
  .start-browse {
    border: none;
    border-radius: 4px;
    padding: 7px 14px;
    background: var(--accent);
    color: var(--on-accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  :global(:root[data-gradient]) .start-browse {
    background: var(--fx-button);
    animation: var(--fx-button-motion, none);
  }
  /* The first card is the busiest channel and takes the large cell. */
  .start-cards {
    flex: 1 1 0;
    min-height: 0;
    width: 100%;
    display: grid;
    grid-template-columns: 1.62fr 1fr 1fr;
    grid-template-rows: 1fr 1fr;
    gap: 12px;
  }
  .start-card:first-child {
    grid-row: 1 / 3;
  }
  .start-cards--few {
    grid-template-columns: 1.62fr 1fr;
  }
  .start-cards--few .start-card:nth-child(2):last-child {
    grid-row: 1 / 3;
  }
  .start-card:nth-child(4):last-child {
    grid-column: 2 / 4;
  }
  .start-cards--one {
    grid-template-columns: 1fr;
  }
  .start-card {
    position: relative;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    border-radius: 6px;
    overflow: hidden;
    background: color-mix(in srgb, var(--accent) 22%, var(--bg-input));
    color: #fff;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .start-card img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 240ms ease;
  }
  .start-card:hover img {
    transform: scale(1.03);
  }
  .start-card-text {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 34px 12px 10px;
    background: linear-gradient(transparent, rgb(0 0 0 / 82%));
  }
  .start-card-name {
    font-size: 14px;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .start-card-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    font-size: 12px;
    color: rgb(255 255 255 / 85%);
  }
  .start-card-game {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .start-card-viewers {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-variant-numeric: tabular-nums;
  }
  .start-card-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--live);
  }
  /* A small player has no room for the grid: fewer cards, then one. */
  @container (max-width: 560px) or (max-height: 260px) {
    .start-title {
      font-size: 15px;
    }
    .start-cards {
      grid-template-columns: 1fr 1fr;
      grid-template-rows: 1fr;
    }
    .start-cards--one {
      grid-template-columns: 1fr;
    }
    .start-card:first-child,
    .start-cards--few .start-card:nth-child(2):last-child {
      grid-row: auto;
    }
    .start-card:nth-child(n + 3) {
      display: none;
    }
  }
  @container (max-width: 320px) {
    .start-cards {
      grid-template-columns: 1fr;
    }
    .start-card:nth-child(n + 2) {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .start-card img {
      transition: none;
    }
  }
</style>
