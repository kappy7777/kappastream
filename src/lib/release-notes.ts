// Per-version release highlights for the "what's new" screen.
//
// MUST STAY IN SYNC WITH CHANGELOG.md. The highlights below are the short-form
// companion to the CHANGELOG's long-form entry for each version: the sections
// mirror the CHANGELOG's Added / Changed / Fixed headings, every user-facing
// bullet for the version appears in exactly one section, and nothing appears
// here that isn't in the CHANGELOG. A version with a CHANGELOG section but no
// entry here falls back to a generic line; a version with an entry here but no
// CHANGELOG section is drift to fix.
//
// MAINTAINER CURATION (see CONTRIBUTING.md): this file is maintainer-
// controlled prose — entries are drafted and approved by the maintainer
// alongside the CHANGELOG in each release cycle (a PR should not add
// entries here), and every bullet starts with a fitting emoji (pinned by
// release-notes.test.ts).
//
// WHY CURATED (not generated from CHANGELOG.md): the CHANGELOG is
// maintainer-controlled prose, its format doesn't map cleanly to short bullets, and a
// build-time markdown parser would add complexity for no gain. A curated map
// ships in the bundle (offline — the what's-new screen adds NO network
// request) and is a one-line edit per release. The CHANGELOG remains the
// long-form record; this is the short-form companion a user sees once after
// updating.
//
// i18n DECISION: the per-version highlight TEXT stays English. The recurring
// per-release translation cost across the five locales (en/de/es/fr/pt) is
// not justified on this project's deliberately low release cadence, and
// highlights are often technical feature names. The surrounding chrome —
// title, buttons, the section headers, the streamlink hint — IS translated
// (see the i18n catalogue). Revisit if release cadence rises.

import { compareSemverCore, semverCore } from './version'

export interface VersionNotes {
  /** New features (mirrors the CHANGELOG's ### Added bullets). */
  added?: string[]
  /** Behaviour changes (mirrors ### Changed). */
  changed?: string[]
  /** Bug fixes (mirrors ### Fixed). */
  fixed?: string[]
}

export const RELEASE_NOTES: Record<string, VersionNotes> = {
  '1.4.1': {
    added: ['🎨 Pick your tray icon: purple, white or black, at the bottom of Settings → Appearance.'],
    changed: ['🌸 Orchid Bloom leaves the corners of the video free.'],
    fixed: [
      '📏 Favorites sit in the middle of their row, in every theme.',
      "✨ The active favorite's highlight ends exactly on the theme's line, and moves with the wave in Coral Tide.",
      '🪄 Lines and highlight stay in place when favorites change order.',
      "🌊 Abyss Current's streaks follow its lines, tails included.",
      '☄️ Tails of light stay on the video frame at its corners in Dusk Gliders, Nebula Drift and New Year.',
      '🛡️ Dependencies updated past new security advisories, mainly for the media controls on Linux.',
    ],
  },
  '1.4.0': {
    added: [
      '🟢 Kick channels, as a beta: favorites, browsing, search, live streams, past broadcasts, clips and chat next to Twitch, also mixed in multi-view. Switch them on under Settings → General; needs streamlink 7.2 or newer.',
      '🎬 The mpv engine runs on Windows, in the single view and in multi-view. Turn it on under Settings → Playback.',
    ],
    changed: [
      '🔒 All network traffic goes through one module that connects only to a fixed list of hosts, checks certificates and sends no cookies. A proxy set in the environment now covers video too.',
      '⚡ mpv decodes in hardware by default. A decoder you picked yourself stays.',
      '🌆 Synthwave Grid no longer draws a sunset under the favorites.',
    ],
    fixed: [
      "🔍 Channel search works again after a change on Twitch's side.",
      '🖥️ Fullscreen covers the taskbar on Windows, also from a maximized window.',
      '🛡️ Video for the mpv engine is now always fetched with a certificate check, which older mpv versions skip.',
      '📶 A short network outage no longer ends the stream. The player keeps trying for about half a minute.',
      '📍 Past broadcasts keep their saved position when you switch between them.',
      '🎞️ Past broadcasts without your chosen quality play in the best one instead of failing.',
      '💬 Chat replay follows the video again after switching past broadcasts with the mpv engine.',
      '🧹 Channel pictures no longer pile up on disk on Linux, and what older versions left behind is deleted.',
      '🪟 A Picture-in-Picture window that hangs can be closed.',
      "⏯️ Multi-view's play button shows pause while a stream plays.",
      '📐 The Picture-in-Picture window snaps to 16:9 even if you pause while resizing it.',
      '💡 When a stream fails to start, the message now gives the reason.',
    ],
  },
  '1.3.1': {
    fixed: [
      '🎨 The picture under the favorites stays visible in fourteen scenes, among them the koi and the jellyfish, even when the list fills the sidebar.',
      "🎚️ The bar opacity setting now fades the art in the bars on animated themes when raised above the theme's default.",
      "🌊 Abyss Current's streaks keep off the video with the mpv engine; they go round it now.",
      '♻️ Dependencies refreshed: serde_json and the build tooling updated past new security advisories.',
    ],
  },
  '1.3.0': {
    added: [
      '🎨 Animated themes know the app now — each bar gets its own part of the scene, the art fills the space around the video, works in multi-view and rests while you pause.',
      "⭐ Live favorites wear a marker in the theme's own style.",
      '✨ Four new animated themes: Chladni, Kintsugi, Neon Coast and Silver Snowfall.',
      "🖼️ Every gradient theme wears its animated twin's frame as a still image, animated themes can hold theirs still, and a preset per theme brings the extras back whenever you pick it.",
      "🎚️ New in Settings → Appearance: the frame's speed, the glass bars' opacity, and two more bar line styles — a slow colour drift, and corner brackets that close into a frame under the pointer.",
      '☕ The screen stays awake while something plays — on by default under Settings → Playback.',
    ],
    changed: [
      '🎼 Bar lines no longer run past the video — Line, Outline and Trim brighten and dim slowly.',
      '🎦 Multi-view frames every stream — a still and dimmed gallery, thick and thin variants, or one frame around the whole grid with a light that follows the stream you hear.',
      '🎬 Frames follow the chat gradually — a rolling average of its activity instead of a jump every few seconds.',
      "🔒 The system's media controls keep the channel private by default; Settings → General brings back the name and picture.",
    ],
    fixed: [
      '⚡ Animated themes stay smooth at 4K on Linux — the window was partly painted by the processor every frame, the mpv engine above all.',
      '🎞️ Frames no longer stutter when their speed or direction differs — everything stays on the graphics card.',
      '▶️ The play button WebKit forced over the first multi-view stream is gone (Linux power saver + mpv engine).',
    ],
  },
  '1.2.2': {
    added: [
      '🖼️ Animated themes can frame the video — slim or full size, each of the 32 themes with its own. Off by default, and it reacts: faster while a stream connects, dim while paused, a flare when a raid comes in.',
      "✨ Lines around the bars for animated themes — a light circling the video, a glowing panel outline, or a trim in the theme's own style, off by default with their motion switchable.",
      '📺 The start screen shows which favorites are live — preview cards open the channel with a click, in every theme.',
    ],
    changed: [
      "🎯 Animated themes mark the channel you are watching with a highlight that slides over when you switch, and brackets in the theme's colour follow the keyboard focus instead of the blue ring.",
      '🪄 Favorites glide to their new place when their order changes, instead of jumping.',
    ],
    fixed: [
      '🎨 Animated themes look the same all the way up to the video — the space between the panels and the picture no longer shows the backdrop at full strength next to the dimmed chrome, on both engines.',
    ],
  },
  '1.2.1': {
    added: [
      '✨ Twenty new animated themes — stars, radar and waves frame the video, fireflies, monsoon rain, falling code and a neon skyline fill the window, koi and jellyfish swim the side columns — each with a static gradient twin except New Year fireworks and Sakura petals, which join Christmas as seasonal.',
    ],
    changed: [
      "🎨 Animated themes flavour their extras — the light sweep on buttons, the seek bar's pattern and the LIVE glow's rhythm follow the theme: candy-cane bar for Christmas, cursor-blink LIVE for Terminal Cascade, beat-keeping bars for Pulse Equalizer.",
    ],
    fixed: [
      '💬 Chat keeps following new messages — a late-loading emote no longer looks like a scroll up, and only your own scrolling stops it following.',
    ],
  },
  '1.2.0': {
    added: [
      '🌈 Eleven new gradient themes paint a glowing backdrop behind see-through panels, each with an animated twin (drifting glows, aurora curtains, a synthwave sunset) — plus a Christmas theme with falling snow, grouped Solid, Gradient and Animated in Settings → Appearance.',
      '⭐ The favorites list fades in on launch, its rows following one by one from the top.',
    ],
    fixed: [
      '♻️ Dependencies refreshed — the tauri log and notification plugins, the mpv engine binding, and the Rust web crates updated past new security advisories.',
    ],
  },
  '1.1.0': {
    added: [
      '📦 A Flatpak bundle joins the releases — the full native-engine stack and streamlink included, so playback works out of the box on any distro that runs Flatpak.',
    ],
    changed: [
      '🪪 The application ID is now io.github.kappy7777.kappastream; all existing data carries over automatically on the first launch of the renamed build.',
    ],
    fixed: [
      '🎬 Hardware video decoding engages where it previously could not, falling back to copy-based vaapi/nvdec instead of silently dropping to software.',
      '🔒 Hardened the trust boundary around third-party data: proxied responses served as inert data, bounded cover-art downloads, no referrer from the webview.',
      '⏯️ Desktop play/pause now toggles mpv playback — hardware media keys work while the native engine plays.',
      '🎛️ Desktop media controls work in the Flatpak while the hls engine plays: the widget shows the channel and its avatar, and play/pause goes through the player.',
      '♻️ Dependencies refreshed, notably the tauri window stack, the libmpv and D-Bus Rust bindings, and the Vite/Vitest tooling.',
    ],
  },
  '1.0.9': {
    fixed: [
      '🖱️ The control bar hides as soon as the pointer leaves the player, and clicking a control no longer pins it open.',
      '✨ No one-frame flicker when the cursor enters the video — the control bar appears instantly now.',
      '🤝 Stream Together badges clear the moment the session ends; no more empty badge with a stale combined viewer count.',
      '📡 No more "live statuses may be stale" flicker from momentary Twitch hiccups — the banner now appears only after two consecutive failed polls.',
      '🔒 Dependencies refreshed, clearing the current npm and cargo audit advisories.',
    ],
  },
  '1.0.8': {
    added: [
      'ℹ️ A channel-info panel next to the Videos button: avatar, bio, followers, account creation, live category and viewers, next scheduled stream, and the last broadcast for offline channels.',
    ],
    changed: [
      '🎞️ The native engine renders video behind the page now — tooltips, dialogs, toasts and menus draw over the video instantly, and scrolling behaves like hls.js. The snapshot lag of the early engine is gone.',
      '🎛️ Native playback uses the same HTML control bar as hls.js — play/pause, seek, volume, quality gear, VOD scrub extras — and native tiles regain the drag handle and reorder buttons. An accent "mpv" pill marks the active engine.',
      '🪟 Windows starts at 1× UI scale (WebView2 already sizes the 1× design right); Linux and macOS keep 1.25×, and an explicitly chosen scale is kept.',
    ],
    fixed: [
      '🐧 The AppImage launches again on systems without PipeWire or JACK — 1.0.6/1.0.7 could die in the dynamic loader before startup; a build guard now fails the build instead of letting that ship.',
      '⚙️ Opening Settings no longer boots the native engine when its toggle is off.',
      '🔧 AUR: kappastream-git builds again under a fresh rustup install.',
      '🔒 TLS dependencies refreshed, clearing nine RustSec advisories (two high-severity).',
    ],
  },
  '1.0.7': {
    changed: [
      '🔍 The UI now starts at 1.25× — the old 1× default read small on laptop and big screens alike. An explicitly chosen scale is kept.',
    ],
    fixed: [
      '📏 UI scale no longer overflows the window on WebKitGTK 2.54+: no band above the video, no chat past the bottom — the zoom compensation is measured at runtime now, so every engine gets exactly what it needs.',
      '⏯️ Media keys survive a D-Bus hiccup: the desktop-controls service restarts itself on a capped backoff instead of staying dead until an app restart.',
      "👤 Desktop media controls show the current channel's avatar — each avatar gets its own cache file instead of one stale file:// URI.",
      '🪞 The PiP window opens where it should: its monitor queries are finally permitted (the 1.0.6 size-healing never ran), and a position saved on an unplugged monitor reopens centered instead of off-screen.',
      '💬 Chat recovers within seconds after suspend/resume — a connection that cannot answer a liveness ping gets replaced instead of freezing until a six-minute watchdog fires.',
    ],
  },
  '1.0.6': {
    added: [
      "🪞 The PiP window grows a scrubber for VODs and clips — chapters, muted segments, storyboard previews — plus the player's quality menu and a two-way position handoff.",
      '🎛️ Real desktop media controls for the mpv engine (MPRIS), cover art on both engines, and media-key pauses that stick on live streams.',
      "⌨️ Every keyboard shortcut listed in Settings, straight from the ? overlay's list.",
      '💬 Chat-only channels join a merged chat from the picker — no tile needed.',
      '📝 Releases can carry a short note shown in the update banner.',
    ],
    changed: [
      '🔌 The player no longer waits on chat: streams start even when IRC is unreachable, and reconnect drops never unmount the video.',
      '🔁 Chat reconnects forever (30 s backoff cap), wakes the moment the network returns, and says "connection lost — retrying" when it\'s struggling.',
      '🔄 Multi-view tiles retry on their own after failures and reload when an offline channel goes live.',
      '🗑️ Deleting a custom theme takes a second click.',
      '📄 Release bundles ship a proper desktop category, AppStream metainfo, and the GPL license text.',
    ],
    fixed: [
      '🪟 The PiP window reopens at the size you left it — no more growing every open — and a hung floating window gets destroyed.',
      '📼 VOD quality menus list the rungs the VOD actually offers, on both engines, and the OSD gear works during VODs.',
      '🧭 VOD mode survives leaving, quality switches, engine flips, and loads that race.',
      '💀 Dead streams say so: fatal mid-playback errors surface instead of a black "playing" player, and slow links no longer kill proxied segments.',
      '🗨️ VOD chat replay shows "No chat messages" when there are none, and resyncs seeks at the real playhead.',
      '📜 Reading chat history stays put: no sliding text, no cancelled scrolls, correct pill counts, working mentions.',
      '😀 Emotes survive provider hiccups and render right after emoji, case-sensitively, without stacking.',
      '🎨 Readable colours on every theme — usernames and accent fills — and a theme editor that keeps slider positions and exports the draft.',
      '⭐ Favorites keep working with the sidebar hidden; a failed poll keeps the last known status, and the uptime line ticks.',
      '🖱️ Favorites drag-to-reorder rebuilt on pointer events — drops land where the line points; the UI-scale drag commits on release.',
      '🎹 Shortcuts hit the right target: the bar stays up while in use, tile pauses stick, no double-seeks, nothing fires behind Settings.',
      '⚡ A responsive mpv engine: the UI no longer throttles to video fps, it boots only when enabled, plus first-frame, pointer and OSD colour fixes.',
      '🖼️ Clean overlays over the native video (premultiplied alpha, rounded corners) and a harder engine (parsed URLs, addressed messages, bounded overlays).',
      '🐧 Better desktop citizenship: AppImage env forwarding, TTY-compositor Wayland detection, the tray dependency, full icon uninstall.',
      '🩹 Update failures speak plainly, dialogs trap focus, and a batch of search/tooltip/notification/translation fixes lands.',
    ],
  },
  '1.0.5': {
    added: [
      '🎞️ Experimental native video engine (mpv), Linux only — opt-in under Settings → Player. Video plays through embedded mpv, with its own on-screen bar (avatar and hover thumbnails included), in single view and multi-view alike.',
      '🪞 In mpv mode, page UI over the video (tooltips, banners, toasts) is snapshot-composited — it can appear a beat late and move less fluidly than in hls.js mode. That trade-off is why hls.js stays the default.',
      "🎚️ Quality menus list the variants the channel actually offers, intermediate rungs like 936p60 included (audio-only isn't offered in mpv mode).",
      '🔥 Watch-streak notices ("watched N streams in a row") in chat, with their own "Watch streaks" toggle in Settings → Chat.',
      '🧰 The Windows installer bundles streamlink — streams resolve out of the box, nothing to install separately.',
    ],
    changed: [
      '⚙️ Settings, redesigned: titled sections, a draggable UI-scale line (0.5×–4×) with keyboard access, an even language grid — and the changelog now lives there instead of in the About dialog.',
      '💬 The chat-event filters are on by default.',
      '🚪 Closing the window now quits — running in the tray is opt-in via Settings.',
      '🔔 Favorites that go live right after launch now notify; only channels already live at first sight stay silent.',
      '🎯 Controls track the video itself, and the letterbox bars scroll the page.',
      '🔴 Live streams show a red LIVE badge instead of the session uptime, and no longer show a seek bar. VODs and clips keep theirs.',
      '↕️ No minimum window size anymore — shrink the window as far as you like.',
      "🖱️ Right-click no longer opens the webview's stock context menu.",
    ],
    fixed: [
      '🧊 Toggling multi-view with a stream playing no longer freezes the app.',
      '🪟 The PiP window recovers from live stalls instead of staying paused forever.',
      '📦 Fresh Linux installs pull the right codec package — streams play again.',
      '🖥️ The AppImage runs as a native Wayland client, NVIDIA workaround included.',
      '🎬 mpv playback in the AppImage holds a steady 60 fps.',
      '🍎 macOS panels render at the right size under UI scale.',
      '🔒 Media URLs are validated against Twitch-only hosts; the Windows link opener dropped cmd.exe.',
      '📼 A stale VOD error no longer lands on a freshly started stream.',
    ],
  },
  '1.0.4': {
    added: [
      '🔀 Merge any subset of your multi-view chats into one interleaved stream.',
      '🪟 The window opens 1280×800 and centered on first launch and now remembers size, position, and maximized state.',
      "📜 A scrollable in-app changelog — in the what's-new screen and via a Changelog button in About.",
    ],
    changed: [
      "👤 Multi-view chat tabs are the channels' profile pictures, evenly spaced with live dots.",
      '🎠 Overflowing chat-mode labels glide back and forth inside the pill instead of wrapping.',
      "🧩 Multi-view chat renders with the single-view chat's polish: tooltips, bits badge, jump pill.",
    ],
    fixed: ['📌 A transient channel-id lookup failure no longer disables pinned messages until restart.'],
  },
  '1.0.3': {
    added: [
      '📌 Pinned chat messages — an opt-in banner floats over the chat, expandable and dismissable per pin.',
      '🔗 Twitch links in chat are clickable now; clip links play in-app.',
      '🗂️ The sub/raid notice toggle splits into four filters: subs & resubs, sub gifts, raids, and announcements.',
    ],
    changed: [
      '💬 Active chat modes float as a one-line pill at the bottom of the chat.',
      '🎛️ The favorites toggle got a proper panel icon, with balanced title-bar spacing.',
    ],
    fixed: [
      '📱 On narrow windows the sidebar minimizes to the proper icons mode with hover previews.',
      '📖 Sidebar channel names and the Stream Together "+N" chip are never cut off by the viewer count.',
    ],
  },
  '1.0.2': {
    added: [
      '🤝 Stream Together: favorites in a shared session show a +N chip, co-streamer avatars, and the combined viewership.',
      '📺 New "Watch together" button opens the whole Stream Together session in the multi-view grid.',
      '🎬 The VOD scrub bar gains chapter ticks, muted-segment stripes, and storyboard thumbnails on hover.',
      "👥 The status bar now shows the channel's follower count.",
    ],
    fixed: ['📐 The status bar no longer leaves an empty band below itself on tall windows.'],
  },
  '1.0.1': {
    added: [
      '🎨 Custom theme editor — duplicate any of the 34 built-ins, tune it with sliders and a swatch palette, and share themes as JSON files.',
      '🌈 Five new built-in themes: Riptide, Toxin, Redline, Hazard, and Blacklight.',
      '🎚️ Every tile in multi-view now has its own volume slider.',
    ],
    changed: [
      "💬 Multi-view: chat tabs switch only the chat — audio stays with the stream you're listening to.",
      "📊 Multi-view: the hidden status bar's show button is always visible.",
    ],
    fixed: [
      '🔊 Multi-view: unmuting a tile always works now, even under a global mute.',
      '🖱️ Multi-view: the chat tab strip scrolls when it overflows.',
    ],
  },
  '1.0.0': {
    added: [
      '👋 First-run welcome screen — intro, feature list, privacy summary, and a streamlink check with the right install command for your platform.',
      '✨ A "what\'s new" screen now appears once after each update, then never again until the next one.',
    ],
  },
  '0.3.1': {
    added: [
      '📺 Multi-stream split view — watch up to four live streams side by side, each with its own chat tab, quality, and volume.',
      '🔀 Reorder tiles by dragging; resize them with the splitters between tiles (double-click to reset).',
      '🔊 The focused tile is the audio authority; unmute any other tile to listen along.',
    ],
  },
  '0.3.0': {
    added: [
      '🍎 macOS support (Apple Silicon) — a .dmg alongside the Linux and Windows builds.',
      '🔍 Fixed UI scaling at non-1× zoom on macOS.',
    ],
  },
  '0.2.9': {
    added: [
      '💬 VOD chat replay, synced to the playhead.',
      '🌍 UI localization — English, Deutsch, Español, Français, Português.',
      '🏷️ VOD and clip titles in the status bar.',
    ],
    changed: ['▶️ A less intrusive "Back to live" banner while watching VODs or clips.'],
    fixed: ['🔄 The live status bar no longer goes stale — title, game, and viewers refresh with each poll.'],
  },
}

// No sections when a version has no curated notes — the component renders a
// generic translated line in that case (never an empty screen).
const FALLBACK_NOTES: VersionNotes = {}

/** The curated highlights for `version`, or empty sections if none are recorded. */
export function releaseNotesFor(version: string): VersionNotes {
  return RELEASE_NOTES[version] ?? FALLBACK_NOTES
}

/**
 * The version log's entries, NEWEST FIRST, capped at `currentVersion` (the
 * running build): every recorded version that has curated notes, plus the
 * running version itself when it has none — a build shipped before its
 * notes were drafted must still lead with its own block (rendered with the
 * generic line), not the previous release's highlights. Versions NEWER
 * than the running build are excluded: a draft of the next release's entry
 * written before tagging it must never surface unreleased notes in a
 * shipped build. Comparison is SemVer-core (rc tails compare as their
 * core); an unparseable current version yields the plain recorded list.
 */
export function releaseNoteVersions(currentVersion: string): string[] {
  const versions = Object.keys(RELEASE_NOTES)
    .filter((v) => compareSemverCore(v, currentVersion) <= 0)
    .sort((a, b) => compareSemverCore(b, a))
  const core = semverCore(currentVersion)
  if (core && (versions.length === 0 || versions[0] !== core)) {
    versions.unshift(core)
  }
  return versions
}
