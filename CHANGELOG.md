# Changelog

All notable changes to **kappastream** are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.1] - 2027-01-01

### Added

- **Pick your tray icon.** White and black join the purple one, which
  stays the default. The choice is at the bottom of Settings →
  Appearance. Thanks to zelect0r for the idea. (#169)

### Changed

- **Orchid Bloom leaves the corners of the video free.** The large
  blossoms behind them are gone.

### Fixed

- **Favorites sit in the middle of their row.** Their text was slightly
  too low in every theme. In most animated themes the lines between the
  favorites were also too high, by up to five pixels.

- **The active favorite's highlight ends on the theme's line.** Where
  that line is raised or curved, as in Nebula Drift and Bloodmoon
  Eclipse, a strip stayed open. In Coral Tide the highlight now moves
  with the wave.

- **Lines and highlight stay in place when favorites change order.** In
  animated themes they could be off for about half a second.

- **Abyss Current's streaks follow its lines,** tails included.

- **Tails of light stay on the video frame at its corners** in Dusk
  Gliders, Nebula Drift and New Year.

- **Dependencies updated past new security advisories.** On Linux,
  another program on the same computer could cut off kappastream's
  media controls or make it use up memory.

## [1.4.0] - 2026-12-20

### Added

- **Kick channels, as a beta.** Switch them on under Settings →
  General, and Kick works next to Twitch: favorites with live status
  and go-live alerts, browsing, search, live streams, past broadcasts,
  clips, and chat with emotes and badges. Multi-view can mix channels
  from both. It is as anonymous and read-only as the Twitch side, and
  while it is off, nothing is sent to Kick. It needs streamlink 7.2 or
  newer; Ubuntu 24.04 and Debian 12 ship an older one.

- **The mpv engine runs on Windows.** Turn it on under Settings →
  Playback. It works in the single view and in multi-view, with the
  same controls as before. mpv comes with the installer, which grows
  from about 24 to 59 MB. PCs without a Vulkan runtime, which graphics
  drivers normally install, stay on hls.js.

### Changed

- **All network traffic goes through one Rust module.** It connects
  only to a fixed list of hosts, over HTTPS with verified certificates,
  and sends no cookies and no referrer. streamlink is held to the hosts
  it needs. A proxy set in the environment applies to everything, video
  included.

- **mpv decodes in hardware by default.** The decoder setting now
  starts at `auto-safe`, on Linux too. A decoder you picked yourself
  stays.

- **Synthwave Grid no longer draws a sunset under the favorites.**

### Fixed

- **Channel search works again.** Twitch stopped answering the way the
  app searched for viewers without an account, so every search failed.

- **Fullscreen covers the taskbar on Windows.** From a maximized window,
  only the taskbar turned black and the player stayed as it was. (#159)

- **The mpv engine checks certificates.** mpv before 0.42 accepts any
  by default, so someone between you and Twitch could have seen or
  swapped the video. kappastream now fetches it itself, with the check,
  and passes it on. The Flatpak brings mpv 0.42 and was not affected.

- **A short network outage no longer ends the stream.** The hls.js
  player gave up after three seconds without a connection. It now keeps
  trying for about half a minute.

- **Past broadcasts keep their place.** Opening one could overwrite its
  saved position with that of the video before it.

- **Past broadcasts play without the chosen quality.** If one lacked
  it, opening it ended in an error. The best quality is used instead,
  as for live streams.

- **Chat replay follows the video with the mpv engine.** It could stand
  still after switching to another past broadcast.

- **Channel pictures no longer pile up on disk.** On Linux the web view
  kept them in its cache, with the names of watched channels in their
  addresses, and the covers for the media controls stayed there too.
  What earlier versions left behind is deleted.

- **A hung Picture-in-Picture window can be closed.** It stayed on top
  of everything for good.

- **Multi-view's play button shows pause while a stream plays.**

- **Picture-in-Picture always snaps to 16:9.** If you paused while
  dragging its edge, it could keep an odd shape.

- **A failed stream says why.** The message only named streamlink's
  exit code; it now adds the reason, such as the server's answer.

## [1.3.1] - 2026-12-14

### Fixed

- **The picture under the favorites stays visible.** Fourteen scenes
  draw one in the free space under the last favorite, among them the
  koi, the jellyfish and the paper planes. Once the favorites filled
  the sidebar there was no space left, so it was never seen. The
  picture now stays at the foot of the sidebar, behind the list, and
  the list keeps its full height.

- **The bar opacity setting fades the art in the bars.** On animated
  themes, raising it above the theme's default made no visible
  difference, because the scene draws into the bars on top of their
  glass. The bars' own fill is now laid over that art as well, up to
  fully opaque at 100%. At and below the default nothing changes.

- **Abyss Current's streaks keep off the video.** With the mpv engine,
  a streak that crossed the picture showed on top of it. The streaks
  now go round its edge, and grow shorter where a tail would reach in.

- **kappastream-git keeps makepkg's build flags.** Only link-time
  optimization stays off, because it breaks the final link; the
  hardening flags are kept. kappastream-bin no longer builds a debug
  package, which had nothing useful in it.

- **Dependencies refreshed** (notably serde_json, minimatch and ws,
  each updated past new security advisories, and Svelte with the ESLint
  tooling).

## [1.3.0] - 2026-12-01

### Added

- **Animated themes know the layout.** Instead of one picture behind the
  whole window, each bar gets a part of its own. The art also fills the
  space around the video, works in multi-view, and rests while you pause.

- **Live favorites are marked in the theme's own style,** along the lower
  edge of their card: a string of tiny lanterns, a lapping wave, icicles
  under the snow.

- **Four new animated themes:** Chladni, sand that gathers into sound
  figures; Kintsugi, lacquer mended with gold; Neon Coast, a city at
  sunset by the water; and Silver Snowfall, snow in several depths.

- **Two more bar line styles.** Slow color drifts a thin line through the
  theme's colours, and Corners puts brackets in each bar's corners that
  close into a frame under the pointer.

- **Video frames can hold still, and gradient themes have them too.**
  Every gradient theme wears the frame of its animated twin as a still
  image. On animated themes a new switch stops the frame's motion.

- **Frame speed and bar opacity** (Settings → Appearance). The frame runs
  at 25 to 200% of its own pace, and the glass bars can be made more or
  less see-through. Both start out as before, and holding a slider clears
  the dark background so the change shows live.

- **Presets per theme.** Save the theme extras for one theme, and they
  come back whenever you pick it. They can be restored or removed at any
  time; themes without a preset share the general settings.

- **Keep the screen awake** (Settings → Playback, on by default). The
  screen no longer times out and the computer no longer goes to sleep
  while something plays, with the mpv engine too. (#79)

### Changed

- **Bar lines no longer run past the video.** Line, Outline and Trim
  brighten and dim slowly, all bars together and in one colour.

- **Multi-view frames every stream,** not only the one you hear. Choose
  between a gallery where the others are still and dimmed, a thick and
  thin version, and one frame around the whole grid with a light that
  moves to the stream you hear.

- **Frames follow the chat gradually.** Their speed comes from a rolling
  average of the chat's activity instead of jumping every few seconds.

- **Media controls keep the channel private.** The system's media
  controls, which other programs can read, now show only "Kappastream".
  Settings → General brings back the channel's name and picture.

### Fixed

- **Animated themes stay smooth at 4K on Linux.** The window was partly
  painted by the processor for every frame, which did not fit into
  60 Hz, with the mpv engine above all.

- **Animated frames no longer stutter.** A frame whose speed differed
  from its own pace was drawn by the page instead of the graphics card,
  and so were animations that ran backwards. Both now stay on the
  graphics card.

- **The play button over a playing stream is gone.** On Linux with the
  power saver on and the mpv engine, the first stream in multi-view
  showed one that never went away.

## [1.2.2] - 2026-11-30

### Added

- **Animated themes can frame the video.** Settings → Appearance adds a
  video frame, off by default, in a slim or a full size. Each of the 32
  themes has its own: bent neon tubes for Neon Skyline, a pond rim with
  swimming koi for Jade Koi, a burning fuse that goes round once a
  minute for New Year, LED meters for Pulse Equalizer, a flowering
  branch for Sakura, cracked basalt for Magma Lamp. The video gets
  slightly smaller to make room, so the frame never covers it or the
  panels. The frame speeds up while a stream connects and when chat is
  busy, dims while paused, and flares when a stream starts or a raid
  comes in. In multi-view it marks the stream you hear.

- **Lines around the bars for animated themes.** Also off by default,
  in three styles: a thin line with a light circling the video, a
  glowing outline around each panel, or a trim in the theme's own
  style. Their motion can be switched off.

- **The start screen shows which favorites are live.** Preview cards
  open the channel with a click, in every theme.

### Changed

- **Animated themes mark the active favorite and the keyboard focus.**
  The channel you are watching gets a highlight that slides over when
  you switch, in place of the solid block, and brackets in the theme's
  colour follow the focused control instead of the blue ring.

- **Favorites glide to their new place** when their order changes,
  instead of jumping.

### Fixed

- **Animated themes look the same all the way up to the video.** The
  space between the panels and the picture showed the moving backdrop at
  full strength while the title bar, favorites, chat and status bar dim
  it, so a shape drifting from one to the other changed brightness and
  colour at a hard edge. That space now has the same tint as the chat,
  on both engines. The panels themselves look as before.

## [1.2.1] - 2026-11-29

### Added

- **Twenty new animated themes.** Stars stream out of the video in
  Starlight Warp, a radar sweeps around it in Amber Radar, and waves
  roll up to its bottom edge in Coral Tide. Others fill the whole
  window: fireflies in the dark, monsoon rain with the odd flash of
  lightning, a sandstorm over low dunes, falling code, a slowly turning
  spectrum, the light net of a pool floor, sky lanterns drifting up, a
  honeycomb dripping honey, map contours under a scanning line, a neon
  skyline with sweeping searchlights, and an LED equalizer keeping the
  beat. Koi, lava-lamp blobs and glowing jellyfish swim the columns
  beside the video, behind the chat and the favorites, and paper planes
  glide and loop across them. Each comes with a static gradient twin,
  except New Year (fireworks) and Sakura (falling cherry petals), which
  join Christmas as seasonal themes.

### Changed

- **Every animated theme flavours its extras.** The light sweep across
  primary buttons, the pattern flowing along the seek bar and the
  rhythm of the LIVE glow now follow the theme: a candy-cane seek bar
  for Christmas, a cursor-blink LIVE badge for Terminal Cascade, and
  bars that keep the beat for Pulse Equalizer.

### Fixed

- **Chat keeps following new messages.** On busy channels, and more
  often under the animated themes, chat could stop scrolling and show
  "Back to bottom" without any input, when an emote finishing loading or
  another late layout change was mistaken for a scroll up. Now only your
  own scrolling (wheel, touchpad, keys, dragging or tabbing into the
  chat) stops it following, and content that grows after it arrives no
  longer leaves the newest line cut off.

## [1.2.0] - 2026-11-28

### Added

- **Gradient and animated themes.** Eleven gradient themes paint a
  glowing backdrop behind see-through panels, with accent fills that run
  into a lighter companion colour. Each has an animated twin that sets
  the backdrop in slow motion (drifting glows, rising embers, a
  blood-moon eclipse, aurora curtains, a synthwave sunset and more),
  framed around the video so the player never hides it, along with a
  light sweep across primary buttons, a flowing seek bar and a pulsing
  LIVE badge. A twelfth animated theme, Christmas, lets snow fall over
  deep red. Settings → Appearance groups the themes into Solid, Gradient
  and Animated; the default theme is unchanged.

- **The favorites list fades in on launch**, its rows following one by
  one from the top.

### Fixed

- **Dependencies refreshed** (notably the tauri log and notification
  plugins, the mpv engine binding, the Rust web crates updated past new
  security advisories, and the Vite and ESLint tooling).

## [1.1.0] - 2026-11-11

### Added

- **A Flatpak bundle joins the release artifacts.** A single-file
  `.flatpak` built on the GNOME 51 runtime, bundling the full embedded
  engine stack (libmpv with its ffmpeg/libplacebo/libass dependencies
  and the GStreamer codecs) plus streamlink, so playback works out of
  the box on any distro that runs Flatpak. New versions arrive as newer
  bundles from the release page (flatpak replaces the old install in
  place), so the in-app updater stays out of the way there; a small
  notice points at the release page when a new version is available.

### Changed

- **The application ID is now `io.github.kappy7777.kappastream`.** The
  old `dev.kappy.kappastream` ID named a domain the project does not
  own; the io.github form is verifiable through the project's GitHub
  account. All existing data — favorites, settings, VOD positions —
  carries over automatically on the first launch of the renamed build.

### Fixed

- **Hardware video decoding engages where it previously could not.**
  The render context now hands libmpv the display it renders on, so the
  VA-API interop can resolve a device; where zero-copy cannot engage —
  X11's GLX context, or the Flatpak sandbox — the engine falls back to
  copy-based `vaapi-copy`/`nvdec-copy` instead of silently dropping to
  software.

- **Hardened the trust boundary around third-party data.** Proxy
  responses are served as inert data, the cover-art download is
  bounded, the webview sends no Referrer, storyboard file names are
  validated, and the picture-in-picture window holds only the
  permissions it uses.

- **Desktop play/pause now toggles mpv playback.** The play-pause
  media-key action re-applied the current state instead of flipping it,
  so hardware media keys and desktop players did nothing while the
  embedded engine played.

- **Desktop media controls work in the Flatpak while the default engine
  plays.** Inside the sandbox the webview's media-session bridge never
  registers, so media keys and the desktop media widget did nothing
  while the hls engine played. The app's own media-control service now
  stands in there: the widget shows the channel and its avatar, and
  desktop play/pause goes through the player's own controls.

- **Dependencies refreshed** (notably the tauri window stack, the libmpv
  and D-Bus Rust bindings, the save-dialog crate, and the Vite/Vitest
  and ESLint tooling).

## [1.0.9] - 2026-11-04

### Fixed

- **The control bar now hides as soon as the pointer leaves the player,
  and clicking a control no longer pins it open.** On Linux a click
  focuses the clicked control, and that focus read as engagement: after
  clicking the theater button (or any control) the bar stayed up until
  something else took focus. The idle hold now tracks real keyboard
  interaction, and a click ends it immediately.

- **No more one-frame flicker when the cursor enters the video.** The
  webview synthesizes a spurious pointer-leave as the cursor crosses
  onto the video, which momentarily hid the freshly shown control bar.
  The hide decision now hit-tests the real pointer position, so only a
  genuine exit hides the bar — and the bar now appears instantly,
  without the mount fade that read as a blink.

- **Stream Together badges clear when the session ends.** Twitch keeps
  serving a stale combined viewer count after a session is over, which
  left an empty badge shell and the combined count on screen
  indefinitely; the collaboration roster is now treated as the
  authority, so the badge resets the moment it no longer lists the
  channel.

- **No more "live statuses may be stale" flicker from Twitch hiccups.**
  Twitch intermittently fails just the follower-count field of the
  favorites status query while the rest of the answer arrives intact;
  the app treated that as a full outage and showed the stale-status
  banner for ~30 seconds. Those partial answers are now accepted (the
  follower count simply shows as unknown for a cycle), a failed request
  no longer discards the channels that already resolved, and the banner
  only appears after two consecutive failed polls — so it now means
  Twitch really is unreachable, not momentarily flaky.

- **Dependencies refreshed** (notably the updater and notification
  plugins, hls.js, Svelte/Vite tooling, and the Rust TLS/webpki
  chain), clearing the current npm and cargo audit advisories.

## [1.0.8] - 2026-10-17

### Added

- **A channel-info panel next to the Videos button.** Avatar, bio,
  follower count, account-creation date, live category and viewer count,
  the next scheduled stream, and — for offline channels — the last
  broadcast, from one anonymous request that fires only when the panel
  opens. Escape closes it, like the other modals.

### Changed

- **The native engine renders video behind the page.** mpv now draws
  into a surface below a transparent webview, and the page opens holes
  where video should appear — so tooltips, dialogs, toasts, menus and
  the Settings and About panels draw over the video as ordinary,
  instant, fluid web content. 1.0.5 shipped the engine with
  snapshot-composited overlays that could appear a beat late and move
  less fluidly; that trade-off is gone. Pointer input reaches the page
  directly, and scrolling a native stream under the top bar now behaves
  exactly like hls.js. The engine stays opt-in under Settings → Player.

- **The native engine uses the player's own HTML controls.** The
  mpv-styled on-screen bar is gone: play/pause, seeking, volume, the
  quality gear and the VOD scrub extras are the same HTML control bar
  hls.js uses, through the same code path. Native multi-view tiles get
  the standard tile bar again — drag handle and reorder buttons
  included. A small accent "mpv" pill in the control bar (and in each
  tile's bar) marks which engine is playing.

- **Windows starts at 1× UI scale.** WebView2 already renders the 1×
  design at the size Windows users expect; the 1.25× default (kept on
  Linux and macOS) simply oversized the interface there. Fresh Windows
  installs start at 1×, and Windows users who never moved the scale
  slider move to 1× with this update — an explicitly chosen scale is
  never overridden.

### Fixed

- **The AppImage launches again on systems without PipeWire or JACK.**
  The bundler's library excludelist silently dropped libpipewire from
  the 1.0.6 and 1.0.7 images, and libjack had been missing from every
  AppImage since the native engine shipped — the bundled mpv hard-links
  both, so on a host without the system twins the AppImage died in the
  dynamic loader before the app even started. Both libraries ship
  inside the image again, and the release build now walks the startup
  library closure and fails on anything unresolved, so this class of
  breakage can't ship silently again.

- **Opening Settings no longer starts the native engine when its
  toggle is off.** The availability probe created the engine — and with
  it the overlay layout, at the cost of native edge-resize for the
  session — the first time Settings opened, whatever the toggle said.
  The Settings row now consults a side-effect-free probe; the engine
  boots only when the toggle is on.

- **kappastream-git builds again under a fresh rustup install.** A
  brand-new rustup has no default toolchain, so the package's first
  cargo call aborted; the build now pins RUSTUP_TOOLCHAIN=stable, which
  the distro-package cargo path ignores.

- **TLS dependencies refreshed** (rustls and quinn-proto), clearing
  nine published RustSec advisories — two of them high-severity —
  against the stack under the app's HTTP client and updater.

## [1.0.7] - 2026-10-09

### Changed

- **The UI now starts at 1.25× scale.** The 1× default read small both on
  laptop-density panels and on large displays. Only the out-of-the-box
  value changes — an explicitly chosen scale is kept.

### Fixed

- **UI scale no longer overflows the window on WebKitGTK 2.54 and newer.**
  Whether zooming the document rescales viewport-unit sizes is a
  per-engine property, and WebKit flipped it for every port in 2.54 — so
  Linux builds on newer WebKitGTK stacks grew the same overflow macOS has
  always had: an empty band above the video and chat running past the
  bottom. The compensation is now decided by a runtime measurement instead
  of a platform guess, so it engages exactly where the engine needs it and
  nowhere else. The welcome, about, shortcuts and theme-editor dialogs were
  also re-taught the divide-only-the-viewport-term rule — on affected
  engines they had shrunk to design size instead of the scaled size.

- **Media keys survive a D-Bus hiccup.** A single failed operation inside
  the MPRIS service loop used to end the service for the rest of the
  session — engines are never rebuilt, so the desktop controls stayed dead
  until an app restart. The service is now supervised: it comes back on a
  capped backoff, and failures inside the loop retry quietly on the next
  tick.

- **Desktop media controls show the current channel's avatar.** Cover art
  was downloaded to one file per player, so switching channels republished
  the same file:// URI with new bytes, and widgets that cache art by URL
  kept showing the old avatar. Each avatar now gets its own cache file
  named after its URL, the superseded file is removed on publish, and the
  cache stays bounded.

- **The PiP window opens where it should.** The monitor queries the
  restore path depends on were never granted in the capability set, so the
  1.0.6 size-healing never actually ran — and a position saved on a
  monitor that is no longer connected reopened the undecorated,
  taskbar-less window off-screen, with nothing to drag it back by. The
  queries are granted now, and a saved position is kept only when it still
  lands on a connected monitor; otherwise the window opens centered
  (Wayland ignores saved positions anyway).

- **Chat recovers within seconds after suspend/resume.** A socket that
  died silently across a suspend kept the reconnect logic believing it was
  still connected, so only a six-minute silence watchdog brought chat
  back. The connection now has to answer a liveness ping within ten
  seconds — on the network's return, and on the watchdog's first quiet
  minute — or it is replaced immediately.

## [1.0.6] - 2026-10-09

### Added

- **A scrub bar, a quality menu, and a two-way position handoff in the PiP
  window.** VODs and clips in the floating window get a miniature of the
  main player's scrubber — chapter ticks, muted-segment stripes, buffered
  extent, storyboard hover previews with chapter labels — seekable by
  click, arrow keys, and Home/End; live streams show no bar, matching the
  main player. A gear next to the close button opens the quality menu,
  listing the variants the channel or VOD actually offers, just like the
  in-player gear: picking a rung re-resolves through the main window
  (proxy routing, per-channel preference, and the unavailable→best
  fallback included) and a VOD continues at the floating window's
  position; clips show no menu, their quality is fixed. The handoff is
  two-way now — the floating window continues a VOD at the watched
  position, and on close the main player resumes from where it left off,
  chat replay aligned — and the window inherits the low-latency setting
  and continues the persisted mute.

- **Desktop media controls for the native engine — with cover art.** The
  mpv engine now owns a real MPRIS D-Bus service, so Linux desktop shells
  and media keys control it directly, and both engines show the channel
  avatar as cover art (the Windows and macOS bridges included). Media-key
  and desktop-control pauses also stick on live streams now — stall
  recovery no longer force-resumes them a second later.

- **Every keyboard shortcut in Settings.** The Keyboard shortcuts section
  lists the same rows the ? overlay shows, from one shared source.

- **Chat-only channels in a merged chat.** The multi-view merge picker
  accepts a bare channel name and joins its chat headlessly — no tile
  needed — interleaving it with the merged view (up to six sources). A
  chat-only channel that later gets a tile migrates to it instead of
  holding a second connection, and a typo'd name is rejected with a
  "channel not found" line in the picker.

- **Notes in the update banner.** A release can now carry a short
  plain-text note shown right in the update banner.

### Changed

- **The player no longer depends on chat.** Joining a channel starts the
  stream immediately — an unreachable IRC endpoint no longer leaves an
  empty player — and a chat reconnect drop never unmounts the video.

- **Chat reconnects forever.** The IRC client retries with backoff capped
  at 30 s instead of giving up after about three minutes, reconnects at
  once when the network returns, watchdogs a silently dead socket, and
  past a few minutes of failures the status says "connection lost —
  retrying".

- **Multi-view tiles recover on their own.** A failed tile retries on a
  doubling backoff (a Retry button forces an immediate attempt), and a
  tile opened on an offline channel reloads when the channel goes live
  again.

- **Deleting a custom theme takes a second click.** The first click arms
  the delete button — filled with the destructive colour, clearing itself
  after a few idle seconds — instead of destroying the theme outright.

- **A proper desktop-entry category, AppStream metainfo so software
  catalogs list the app, and the GPL license text with every artifact.**

### Fixed

- **The PiP window reopens at the size you left it.** A unit mismatch in
  the save/restore path grew the window on every open/close cycle on
  scaled displays (KDE at 200% doubled it each time); the rect is now
  relayed in raw physical pixels on every settled resize and move, and a
  grown stored rect heals to 60% of the monitor at open. A hung floating
  window is destroyed by the close fallback instead of floating
  unreachable forever.

- **VOD quality menus list what the VOD offers.** The menus no longer show
  the full generic vocabulary — a rung the VOD never transcoded was a
  guaranteed failure — on either engine, and an unoffered pick falls back
  to Source once instead of erroring. The native OSD gains the quality
  gear during VODs and hides its live-only handoff button during VODs and
  clips.

- **VOD mode survives leaving, switching, and racing loads.** Leaving a
  VOD (multi-view, close-to-tray, a channel switch) returns the app to
  live cleanly with the checkpoint saved; a quality change or engine flip
  continues at the watched position without the "Resumed from" bar; and a
  stale resolve that lost the race to a newer load can no longer play
  over it.

- **Dead streams say so.** A fatal hls error after playback started (a
  playlist that 404s once the broadcast ends, a network drop, exhausted
  retries) no longer leaves a black player claiming "playing" — the live
  player re-resolves, tiles surface an error, PiP shows its error state —
  and slow proxied segments no longer exhaust the retry budget on laggy
  links.

- **VOD chat replay behaves.** A VOD without comments (or seeked past
  them) shows "No chat messages" instead of Loading forever, seeks resync
  chat at the real playhead instead of the pre-seek one, and a scrub no
  longer fetches every page twice.

- **Reading chat history stays put.** Incoming messages no longer slide
  the text up while you're scrolled back (the buffer holds a 2000-entry
  ceiling until you return to the bottom), busy merged chat no longer
  cancels your wheel scrolls, quiet chats stay on the bottom line, and
  the unseen-message pill keeps counting past the 500-entry cap. A direct
  channel switch resets the follow state, mention highlights work with
  punctuation before the @, malformed clip links are rejected safely,
  and a link no browser can open says so instead of failing silently.

- **Emotes survive provider hiccups — and render right.** A transient
  7TV/BTTV/FFZ failure is no longer cached as "no emotes" for the rest of
  the session (and global sets are fetched once per process), Twitch
  emote positions after emoji no longer slice mid-glyph, third-party
  codes match case-sensitively (EZ is not ez), and an emote shadowed by a
  same-name Twitch emote renders once, not stacked.

- **Readable colours on every theme.** Chatters without a picked colour
  get a deterministic one from Twitch's own palette, every username is
  contrast-adjusted to WCAG AA against the theme's panels, and accent/
  live fills get readable ink across all built-in themes. The
  custom-theme editor also keeps its slider positions (dragging L to 0
  and back no longer eats hue and saturation), exports the draft under
  the draft's name, and re-saving the active theme live-updates the
  native OSD and chat colours.

- **Favorites keep working when the sidebar is hidden.** Launching in the
  hidden-sidebar mode no longer disables go-live notifications and status
  polling, the heart and bell react to sidebar edits and imports, adding
  several favorites in a row no longer stalls the batch poll, and a
  failed status fetch keeps the last known state — the status bar never
  blanks and tiles keep their live marker. The status bar also stays
  fresh for non-favorite channels, survives a favorite flip, and the
  uptime line ticks every second instead of freezing between polls.

- **Favorites drag-to-reorder, rebuilt.** The HTML5 drag stopped working
  once rows changed at runtime (no drop indicator, no accepted drop until
  restart); the drag is pointer-driven now, drops land exactly where the
  drop line points (a row's bottom half means "after"), reordering
  follows the displayed order, and dragging is offered in Manual sort
  only. The UI-scale slider likewise applies its drag once, on release,
  instead of ping-ponging between stops.

- **Keyboard and controls act on the right thing.** The control bar and
  an open quality menu no longer vanish mid-use; the keyboard pause
  routes through the tile's own session (stall recovery used to
  force-resume it on hls tiles); arrows on the VOD scrubber no longer
  double-seek; M/T/F/Space no longer fire behind the Settings modal; ?
  toggles the shortcuts help from Settings and from behind the help
  itself; the low-latency toggle only reloads live playback; the
  unavailable→best fallback no longer overwrites the saved quality
  preference; the sleep timer survives a quality switch; and unmuting at
  volume 0 restores the last audible volume.

- **A responsive mpv engine.** The UI thread no longer blocks on every
  rendered frame (which throttled the whole interface to video fps),
  engine commands run off the GTK main thread and overlays issue without
  lock contention, the engine only boots when it's actually enabled, and
  renders without a fold skip the offscreen copy entirely. Correctness:
  no frozen first frame when the previous item was paused, the on-screen
  bar's pointer wakes again after an idle reload at an unchanged size, a
  seek while paused updates the position immediately, and custom themes
  reach the OSD in the right colours.

- **Clean overlays and a harder engine.** Page-UI snapshots composited
  over the native video render correctly now — premultiplied alpha
  (tooltips were darkened and barely readable), rounded corners instead
  of black wedges, opaque strip styling over native tiles — and the
  engine is harder to misuse: media URLs reach mpv as the validator's own
  parsed serialization (a backslash-laced URL can no longer redirect the
  connection), OSD script messages are addressed to their client instead
  of broadcast, and overlay allocations are bounded against crafted
  geometry.

- **Better desktop citizenship.** The AppImage forwards proxy variables
  and XDG dirs plus BROWSER to spawned children (browsers open again on
  Flatpak-desktop systems like Bazzite and Silverblue); Wayland detection
  trusts live display sockets, so TTY-launched compositors (sway, river)
  get the native Wayland path with the NVIDIA workaround; the tray's
  dlopen'd appindicator dependency is declared in the hand-written
  packages; and the uninstaller actually removes every icon size.

- **Update troubles speak plainly.** The updater's real failure strings
  are classified (offline, a download that died mid-body, a package
  install failure, a dismissed password prompt), a successful install
  whose relaunch throws says "restart to finish" instead of spinning
  forever, and the what's-new log leads with the running version even
  when it has no curated notes. Modal dialogs trap and restore focus,
  the search dropdown drops stale rows and cancels its pending query on
  Escape, notification dismiss buttons appear on keyboard focus and the
  promised unread stripe shows, tooltips refresh when their label changes
  and clear when their host unmounts, the chat resizer hides in stacked
  layout, and the translated catalogues fix drifted wording and a
  $-pattern bug in placeholder substitution.

## [1.0.5] - 2026-09-23

### Linux .deb / .rpm users: update manually this once

**The in-app updater cannot install this release by itself.** v1.0.5's
Linux packages declare libmpv as a dependency (the .deb additionally
the GStreamer libav codecs, so fresh installs can play HLS at all) —
and the updater installs updates with plain `dpkg -i` / `rpm -U`,
which don't resolve dependencies.

- **rpm:** the update is refused up front. Nothing breaks — the old
  version keeps running, only the update fails.
- **deb:** the new files unpack, package configuration then fails, and
  the app may not start again until libmpv is installed. If an in-app
  attempt already left the package half-installed,
  `sudo apt --fix-broken install` finishes the job.

To update, download the package from the releases page and install it
with the package manager, which pulls the new dependencies in:

    sudo apt install ./kappastream_*_amd64.deb     # .deb
    sudo dnf install ./kappastream-*_x86_64.rpm    # .rpm (zypper on openSUSE)

This is a one-time break at the 1.0.4 → 1.0.5 boundary: once the
dependencies are in place, in-app updates install normally again.
AppImage, AUR, Windows, and macOS updates are not affected.

**Also note the raised system requirements:** the .deb and .rpm are
built on Debian 12 and need glibc 2.36 or newer (Debian 12+,
Ubuntu 24.04+, Fedora 40+), and the AppImage is built on a newer
stack still. Older distributions that ran 1.0.4 — Debian 11,
Ubuntu 22.04, RHEL 9 — can no longer run either.

### Added

- **Native video engine (mpv) — experimental, Linux only.** A second,
  opt-in playback engine renders video through an embedded mpv instead
  of hls.js: flip it on under Settings → Player (off by default), with
  a hardware-decoding option beneath it. It works in the single view
  and in multi-view tiles, and its own on-screen control bar matches
  the hls one — channel avatar, storyboard hover thumbnails included.
  It ships with every Linux package: bundled in the AppImage, a
  dependency of the .deb, .rpm, and AUR packages.

  Be aware of what you're opting into. The video plays in a native
  surface that sits above the web page, and the webview cannot draw on
  top of it — WebKitGTK offers no transparency on this stack, so a
  hole in the page is not possible. Page UI that overlaps the video
  (tooltips, banners, toasts, open panels) is therefore captured as
  snapshots of the page and composited over the video by mpv. That
  screenshot round-trip costs tens of milliseconds per update, and
  rapid changes are coalesced, so overlaid UI can appear a beat late
  and move less fluidly than in hls.js mode, where the page simply
  draws everything itself. The video playback is native mpv throughout
  — it's the page furniture on top that degrades. That trade-off is
  exactly why hls.js remains the default; treat the engine as the
  experiment it is.

- **Quality menus list what the stream actually offers.** Joining a
  channel now probes the channel's real variant ladder, so the quality
  menus — both engines, single view and tiles alike — show the
  qualities that actually exist, intermediate rungs like 936p60
  included, instead of a fixed generic list. (The mpv engine doesn't
  offer audio-only playback; a stored audio-only preference falls back
  to best there.)

- **Watch-streak notices.** Twitch's consecutive-watching milestones
  ("watched N streams in a row") now show in chat, with their own
  "Watch streaks" toggle under Settings → Chat (on by default, like
  every notice group).

- **The Windows installer bundles streamlink.** A portable streamlink
  ships inside the installer and kappastream prefers it over anything
  on `PATH`, so stream resolution works out of the box — installing
  streamlink separately on Windows is no longer necessary. Set
  `STREAMLINK_BIN` to point at a different copy.

### Changed

- **Redesigned Settings.** The panel is organized into titled sections
  — Appearance, General, Playback, Chat, Favorites — UI scale is a
  draggable scale line (0.5×–4×) with keyboard access, the language
  picker is an even grid of buttons, and the release log lives in its
  own Settings section now (the About dialog's Changelog button is
  gone).

- **Chat-event filters are on by default.** Sub & gift notices, raids,
  announcements, the chat-mode indicator, moderation actions, and bits
  no longer need to be enabled first — existing opt-outs survive
  untouched.

- **Closing the window now quits.** Running in the tray is opt-in via
  Settings; installs that already enabled close-to-tray keep it.

- **Notifications for every real offline→live transition.** The old
  10-minute startup grace swallowed genuine transitions inside its
  window; it's replaced by a state gate — channels that were already
  live when first seen still stay silent, so launch remains quiet.

- **Controls track the video, not the player box.** The control bar and
  overlays now align to the fitted video image in both engines, and the
  scroll wheel over the letterbox bars scrolls the page — the wheel only
  claims volume over the video itself.

- **Red LIVE badge, no seek bar on live.** On live streams the player
  bar shows the red dot + LIVE badge instead of an uptime that tracked
  your session rather than the stream, and the seek scrubber is gone —
  the live edge is all there is to see. VODs and clips keep their
  position/duration readout and full scrubber.

- **No minimum window size.** The 960×600 floor from earlier releases
  is gone — shrink the window as far as your window manager allows.

- **Right-click no longer opens the webview's stock context menu** — the
  controls it offered (reload, inspector) are gone from release builds
  anyway.

### Fixed

- **Toggling multi-view with a stream playing no longer freezes the
  app.** Two feedback loops (pinned-chat bookkeeping and the tile
  session registries) could wedge the whole UI — streams kept playing
  under a stuck loading spinner and clicks stopped registering.

- **The PiP window recovers from live stalls.** A buffer underrun used to
  leave the floating window paused forever until reopened; it now seeks
  back to the live edge and resumes, and a blocked resume shows the
  tap-for-sound prompt.

- **Streams play on fresh Linux installs again.** The .deb and .rpm now
  pull the GStreamer libav codec package — without it, a clean system
  opened every stream with "HLS playback is not supported".

- **The AppImage runs as a native Wayland client** on Wayland sessions,
  instead of the forced detour through XWayland — with the NVIDIA
  explicit-sync workaround applied automatically.
  `KAPPASTREAM_GDK_BACKEND=x11` restores the old behavior if you need it.

- **Steady 60 fps mpv playback in the AppImage.** The bundled PipeWire
  client periodically stalled the audio clock against a system PipeWire
  server, dropping 4–6 frames a second; the system client is now
  preloaded instead.

- **macOS panels render at the right size under UI scale.** Settings and
  other panels no longer shrink while their zoom-scaled contents spill
  out of them.

- **Hardened media and link handling.** Every media URL now passes one
  shared validator with a Twitch-only host allowlist before any player
  or the VOD proxy touches it, the mpv engine runs with a private
  runtime directory and a generic browser user agent, and the Windows
  link opener no longer routes through cmd.exe.

- **A stale VOD error no longer lands on a freshly started stream.**

## [1.0.4] - 2026-09-06

### Added

- **Merged chats in multi-view.** A merge button at the left of the chat
  tab strip combines any subset of the open chats into one interleaved
  stream — merged channels share a single tab with their avatars stacked,
  and every message carries its origin channel's mini avatar.

- **Remembered window geometry.** kappastream now opens 1280×800 and
  centered on first launch (960×600 minimum), and remembers size,
  position, and maximized state across restarts.

- **In-app changelog.** The what's-new screen after an update now lists
  every recorded release in a scrollable log, and the About dialog gained
  a Changelog button that reopens it at any time.

### Changed

- **Avatar chat tabs in multi-view.** The chat tab strip shows the
  channels' circular profile pictures — channel initial as fallback, a
  live dot, offline grayscaled — sharing the strip's width evenly.

- **Marquee chat-mode labels.** When the chat-mode pill's labels would
  overflow its one line, they glide back and forth inside the pill instead
  of wrapping (respects prefers-reduced-motion).

- **One chat renderer everywhere.** Multi-view chat now renders through
  the same component as the single-stream chat: timestamp and badge
  tooltips, the bits badge, and the newer jump-to-live pill included.

### Fixed

- **Pinned messages survive a lookup hiccup.** A transient failure
  resolving a channel's id no longer silences that channel's pinned
  messages until restart — the lookup retries every five minutes.

## [1.0.3] - 2026-09-06

### Added

- **Pinned chat messages.** The channel's pinned message shows as a compact
  banner floating over the chat — click to expand, dismiss per pin. Opt-in
  via Settings → Chat (default off); with the toggle off no pinned-message
  request is made at all.

- **Clickable Twitch links in chat.** twitch.tv links in chat messages,
  notices, and the pinned banner are now clickable. Clip links play right
  inside kappastream; every other Twitch link opens in your browser.

- **Granular chat-event filters.** The single "sub & raid notices" toggle is
  now four independent ones — subs & resubs, gifted subs, raids, and
  announcements. Existing settings migrate automatically.

### Changed

- **Chat-mode indicator, redesigned.** Active chat modes (slow mode,
  followers-only, …) float as a single-line pill at the bottom of the chat,
  led by an info symbol — no stacked lines and no parenthesized thresholds.
  The pinned-message banner got the same floating treatment, and the
  open-on-Twitch button sits beside the modes pill on one row.

- **Refreshed title bar.** The favorites toggle got a proper panel icon,
  and the spacing between logo, toggle, and Discover is balanced now.

### Fixed

- **Small windows minimize the sidebar properly.** Narrow windows no longer
  squeeze the favorites sidebar into a broken half-hidden layout — it
  switches to the same profile-picture icons mode the panel button uses,
  hover previews included.

- **Sidebar channel names are never cut off.** The viewer count no longer
  overlaps the channel name's line: names ellipsize cleanly and the
  Stream Together "+N" chip stays visible.

## [1.0.2] - 2026-08-21

### Added

- **Stream Together awareness.** Favorites in a shared Stream Together
  session now show a "+N" chip, stacked co-streamer avatars, and the
  combined viewership. Rosters come from the same anonymous GQL operation the
  twitch.tv channel page uses: one extra request per refresh, and only when
  a session is actually live in your list.

- **"Watch together" button.** Watching a Stream Together session? One click
  opens the whole session in the multi-view grid — the leader's stream
  first, filling up to the four tiles.

- **VOD chapters, muted segments, and seek previews.** Past broadcasts now
  show chapter ticks on the scrub bar, striped spans where Twitch muted the
  audio, and a storyboard thumbnail plus the in-effect chapter label in the
  hover bubble. All of it is optional data — live and clip playback are
  unchanged, and a failed fetch renders the plain scrubber.

- **Follower count in the status bar.** The live status bar shows the
  channel's follower count next to the uptime, carried by the existing
  status poll — no new request.

### Fixed

- **No more empty band under the status bar.** The bar is pinned to the
  window bottom and always fully visible, whatever the window shape or UI
  scale; the growing gap it used to leave below itself on tall windows is
  gone.

## [1.0.1] - 2026-08-17

### Added

- **Custom theme editor.** Build your own theme on top of any built-in:
  duplicate it, adjust every colour with sliders and a swatch palette — no hex
  codes — with a live preview of each change, and save it alongside the
  built-ins. Themes stay on your device, and export/import as small JSON
  files; imported files are strictly validated, so a broken or tampered file
  is rejected whole rather than half-applied.

- **Five new built-in themes.** Riptide (blue), Toxin (green), Redline (red),
  Hazard (orange), and Blacklight (violet) — saturated themes with genuinely
  coloured backgrounds, each tuned so text and live markers stay readable.

- **Per-tile volume sliders in multi-view.** Every tile's control bar shows a
  volume slider now, not just the audio authority's. Each tile keeps its own
  volume; dragging a slider up (or scrolling over the tile) unmutes it, and
  dragging to zero mutes it again.

### Changed

- **Multi-view: chat tabs no longer move the audio.** Clicking a chat tab
  switches only the chat pane; the audio stays with the tile you are listening
  to. Clicking a tile still moves both, and the media keyboard shortcuts act
  on the audible stream.

- **Multi-view: the hidden status bar's show button is always visible.** It
  no longer waits for a hover on the bottom edge.

### Fixed

- **Multi-view: unmuting a tile could silently do nothing.** After muting the
  audio-authority tile and moving audio to another tile, the old tile's
  unmute button had no effect while the global mute was on. Unmuting now
  reliably makes the tile audible, clearing the global mute when that is what
  silences it.

- **Multi-view: chat tabs beyond the pane edge were unreachable.** The chat
  tab strip now scrolls with the mouse wheel when the tabs overflow.

## [1.0.0] - 2026-08-10

kappastream 1.0 — the feature set and architecture are stable. This release
marks the milestone; it is not a breaking change.

### Added

- **First-run welcome and "what's new" screens.** A welcome screen is shown
  once on first install — a short intro, the feature list, the privacy
  posture, and a streamlink check that shows the platform-appropriate install
  command (pacman / apt / dnf on Linux, brew on macOS, pip on Windows) only
  when streamlink is missing. After each update, a "what's new" screen lists
  the highlights. Neither appears on a normal launch or a downgrade, and both
  are dismissed in one click or with Escape.

## [0.3.1] - 2026-08-05

### Added

- **Multi-stream split view.** Watch up to four live streams simultaneously in a
  tile grid, each with its own independent chat tab, quality selector, and
  volume. Toggle the grid on or off from the top bar; opening a channel while the
  grid is active adds a tile instead of replacing the current stream. Tiles can
  be reordered by dragging a grip handle (or arrow buttons for keyboard users),
  resized by dragging the splitter handles between them (double-click to reset),
  and closed individually. The focused tile is the audio authority — its volume
  and mute persist to settings, while other tiles can be independently unmuted to
  play alongside it. A status bar lists every open stream and is hideable to
  reclaim space; clicking a stream in the bar focuses its tile.

## [0.3.0] - 2026-08-02

### Added

- **macOS support (Apple Silicon).** kappastream now ships a macOS `.dmg`
  alongside the Linux AppImage / `.deb` / `.rpm` and the Windows installer.
  Live and VOD/clip playback, chat, favorites, notifications, and
  Picture-in-Picture all work on macOS. The build targets Apple Silicon
  (arm64) only and is ad-hoc signed rather than notarized, so a
  browser-downloaded copy is gated by Gatekeeper on first launch (see the new
  macOS install notes). The in-app self-updater is unaffected — it uses its own
  minisign keypair, independent of Apple code signing. streamlink and mpv
  remain runtime dependencies (`brew install streamlink`, optional `mpv`).

- **UI scaling fixed on macOS.** At any interface scale other than 1×, the
  video sat with an empty band above it and the stacked-chat panel extended
  past the window bottom on macOS (Linux and Windows were unaffected). macOS's
  WKWebView scales a `zoom`ed element's paint without rescaling its
  viewport-unit sizes, so those sizes are now divided by a `--ui-zoom` factor
  applied only on macOS.

## [0.2.9] - 2026-08-01

### Added

- **VOD chat replay, synced to the playhead.** Past-broadcast chat now plays
  back in step with the video, reusing the live chat renderer — Twitch and
  third-party emotes, badges, the mute list, and timestamps all apply. It
  streams through the same anonymous GQL path as everything else (no new host
  or login), fetching a bounded window ahead of the playhead and never the
  whole VOD.

- **UI localization.** kappastream now ships in English, Deutsch, Español,
  Français, and Português, with a language selector under Settings.

- **VOD and clip titles in the status bar.** Watching a past broadcast or clip
  now shows its title — plus game, view count, and broadcast age — in the
  status bar, instead of the channel's current live or offline state.

### Changed

- **A less intrusive "Back to live" banner.** While watching a VOD or clip it
  now hides with the player controls during playback and reappears on mouse
  activity, and it only appears at all when the channel is actually live right
  now (when the channel is offline there's nothing to go back to).

### Fixed

- **The live status bar no longer goes stale.** The active channel's title,
  game, and viewer count were resolved once on join and never refreshed; they
  now update on each favorites poll using the same batched data the sidebar
  already fetches, with no extra network request.

## [0.2.8] - 2026-07-30

### Changed

- **Corrected inaccurate product descriptions.** The `.deb`, `.rpm`,
  AppStream metainfo, and AUR summaries no longer claim "no client ID" —
  kappastream sends Twitch's public web Client-ID (the one twitch.tv
  itself uses), pinned in the native binary. The stale "circuit breaker"
  phrasing was replaced with a plain description of the actual behaviour:
  on a network failure each channel keeps its last-known status and the
  request is retried with backoff. `package.json` and `Cargo.toml` now
  describe the app as available for Linux and Windows rather than a
  Linux-only AppImage, and the tagline adjective was standardised to
  "anonymous" across the README, package metadata, desktop entry, and
  metainfo. SECURITY.md's IPC surface list now also covers the `ksvod`
  media proxy, the URL opener, favorites export, mpv handoff, and the
  `target_os` query.

### Added

- The README features table now lists the chat mute list, sleep timer,
  VOD resume, and player keyboard shortcuts shipped in 0.2.7.

- **Richer chat badges.** Global chat-badge art is now generated from
  Twitch's badge data and refreshed weekly (cached locally), so newly
  introduced badges — including transient event and game-promo badges —
  render instead of being silently dropped. Per-channel custom subscriber
  and founder badge art is now shown for the channel you're watching
  (applied to every visible message once it loads, and cleared when you
  switch channels). A shipped baseline keeps every known badge rendering
  on a cold start or when the refresh fails.

## [0.2.7] - 2026-07-28

### Added

- **Chat mute list.** Hide messages from users you don't want to see, entirely
  client-side (it never touches Twitch). Add a login under Settings → Chat and
  their messages — and their sub/raid notices — disappear (hidden, not struck
  through; strikethrough is the moderator-transparency treatment). Matching is
  on the stable account login, never a display name, and adding or removing a
  name re-applies to messages already in the buffer with no reconnect.

- **Sleep timer.** Stop playback after a chosen time — presets or a custom
  1–600 minutes. The remaining time shows in the top bar while armed.

- **VOD resume.** kappastream now remembers where you got to in a past broadcast
  and resumes from there next time, with a one-click "Restart" to start over.
  Positions below 30s or past 95% aren't stored, and the cache is capped
  (oldest dropped first) so it can't grow without bound. Clips are out of scope.

- **Player keyboard shortcuts.** Space/K play-pause, M mute, F fullscreen, T
  theater, and arrows that seek on a VOD/clip but adjust volume on a live
  stream. They never fire while typing in any text field, and ? shows the full
  list.

## [0.2.6] - 2026-07-26

### Added

- **In-app updates (AppImage, .deb, .rpm, Windows).** kappastream now checks
  GitHub Releases on startup and, when a newer version exists, shows a small
  dismissible banner to download, verify (minisign signature), and install it
  — relaunching automatically. The check is silent on any failure (no banner),
  nothing auto-downloads, and nothing installs without an explicit click. AUR
  installs are deliberately excluded: those packages are built without the
  updater and stay on pacman for updates. **Existing 0.2.5-and-earlier installs
  cannot self-update to 0.2.6** (the updater ships with it) — one manual
  install is needed, after which all future updates are in-app.

### Changed

- **DecAPI removed; Twitch GQL is now the sole data source.** The DecAPI
  HTTP fallback service is gone entirely (the Rust `decapi_fetch` proxy,
  the per-channel fallback path, and the request rate limiter). Favorites
  and the active-channel status bar now resolve exclusively through the
  batched anonymous Twitch GQL request. On a GQL transport failure the app
  no longer falls over to a second service: it keeps each channel's last
  known live/offline status, shows a "having trouble reaching Twitch"
  banner, and retries the same GQL batch with exponential backoff (30s →
  5 min). Because GQL already returns avatar, title, viewers, game, and
  stream-start in one request, the separate two-phase avatar/metadata
  enrichment pass is gone too.

### Fixed

- **The chat-popout button did nothing on Windows.** `open_url_robust` only
  knew Linux browser-openers (xdg-open / gio / sensible-browser /
  x-www-browser with hardcoded Unix paths), so on Windows every candidate
  failed and clicking the popout never opened twitch.tv. It now opens the
  URL via `cmd.exe /C start "" <url>` (primary, registered https handler)
  with a `rundll32 url.dll,FileProtocolHandler` fallback, both resolved
  under `%SystemRoot%\System32` without flashing a console. Linux is
  unchanged.

## [0.2.5] - 2026-07-24

### Added

- **Windows support.** kappastream now ships a Windows installer alongside
  the Linux packages — live and VOD/clip playback, chat, favorites,
  notifications, and Picture-in-Picture all work on Windows.
- **Clearer errors when streamlink or mpv is missing.** Neither is bundled, so
  when one isn't installed the affected feature now explains what's missing
  and how to install it, instead of failing with an obscure error.

### Fixed

- **Live streams didn't play on Windows** (VODs and clips were fine). Live
  now works on Windows.

## [0.2.4] - 2026-07-23

### Added

- **Channel content: past broadcasts, highlights, and clips.** With a
  channel open in side-by-side mode, scroll past the status bar to browse
  that channel's Past Broadcasts, Highlights, Recent Clips, and Popular
  Clips. A **Videos** button next to the notify toggle smooth-scrolls down
  to the content.
- **VOD and clip playback.** Selecting a past broadcast, highlight, or clip
  plays it in the main player. mpv handoff and Picture-in-Picture work for
  VODs and clips too. A **Back to live** control returns to the stream.

### Fixed

- **Seek-bar offset at UI scale above 1×.** The seek bar tooltip and click
  position no longer drift to the right when the UI scale is increased.

## [0.2.3] - 2026-07-22

### Added

- **Channel discovery.** A search box and a browse overlay find live channels
  and categories via Twitch's anonymous GQL endpoint (no login). Selecting a
  result joins the channel.
- **Opt-in chat-completeness features.** Four new toggles, all defaulting off
  so the baseline chat is byte-identical with every toggle off, grouped under a
  new **Chat** dropdown in Settings:
  - **Sub and raid notices** (`USERNOTICE`) — subs, resubs, gifts, raids,
    announcements. Prefers Twitch's own `system-msg`; unknown `msg-id`s render
    generically rather than being dropped.
  - **Chat mode indicator** (`ROOMSTATE`) — subscribers-only, followers-only,
    slow mode, emote-only, r9k. Partial change messages merge into the
    accumulated state instead of resetting it.
  - **Show moderation actions** (`CLEARMSG` + `CLEARCHAT`) — single-message
    deletions and timeouts/bans, shown struck through (matched by message id /
    user id, never display name).
  - **Show bits** — cheer amounts on messages (amount only; animated
    cheermotes are out of scope).
- Parsing runs continuously regardless of settings; only presentation is
  gated, so toggling a feature applies live with no reconnect and
  retroactively (e.g. enabling moderation immediately strikes messages deleted
  earlier in the session).

## [0.2.2] - 2026-07-21

### Changed

- **The Twitch GQL transport now sends a generic browser User-Agent** instead
  of an app-identifying `Kappastream/<version>` one. `gql.twitch.tv` is
  Twitch's unofficial internal endpoint, and an app-specific User-Agent was a
  single-rule block target — one server-side filter on that string would have
  disabled every kappastream install at once. (The DecAPI transport
  intentionally continues to identify itself honestly, since DecAPI is a
  small donation-funded service the project depends on as a guest.) A unit
  test guards the constant against a silent revert.

## [0.2.1] - 2026-07-21

### Changed

- **Favorites now resolve via Twitch GQL as the primary data source.** A
  single batched anonymous `users(logins:)` request per refresh covers the
  whole list (live/offline, title, game, viewers, avatar, thumbnail) — what
  previously took 4–5 DecAPI calls per channel is now one round trip for
  everyone. DecAPI remains as a per-channel fallback, used only when the GQL
  request fails at the transport layer (network error / non-2xx / timeout);
  a channel GQL reports as offline is a success and never triggers the
  fallback. Refresh interval is 150 s.
- **Favorites limit raised from 100 to 1000.** Larger lists are fetched as
  sequential chunks of 100 logins (still well inside the refresh window).
- **Removed the 1-hour localStorage status cache** (`fav-status-cache-v1` /
  `fav-status-cache-ts-v1`). Every channel now starts fresh on launch and is
  repopulated by the first GQL poll (~1 s), so stale up-to-1-hour-old
  live/title/viewers state is no longer shown. Old keys left in localStorage
  are ignored.
- Emote user-ID lookups (for 7TV/BTTV/FFZ channel emotes) now go through the
  same batched GQL path instead of per-user DecAPI `/twitch/id` calls.

## [0.2.0] - 2026-07-20

### Added

- **Stop / Disconnect button** in the video controls (between play/pause and
  mute). It fully tears down the active stream — video playback, HLS segment
  fetching, and the IRC chat connection — and returns the UI to its idle
  "no stream loaded" state.
- **Pause button in the PiP window**, and the PiP volume slider no longer
  stretches across the whole window.

### Changed

- **mpv handoff now frees the in-app player.** Launching a stream in mpv stops
  playback inside kappastream (HLS + video) so it is no longer fetching segments
  or using resources in parallel with mpv. The IRC chat connection is left
  running.
- **Close-to-tray disconnects the stream.** When the window is hidden to the
  tray, both video and chat are torn down so nothing keeps downloading or
  playing audio in the background.
- **PiP now takes over the stream.** Because the PiP window is a separate
  webview with its own `<video>`/hls.js instance, opening PiP disconnects the
  main-window player (freeing its resources) while the floating window is the
  active player; closing PiP resumes the main stream automatically.
- GitHub release notes now use a short, consistent body (a link to CHANGELOG.md
  and a pointer to SHA256SUMS) instead of the per-artifact breakdown.

### Fixed

- **Chat no longer jumps while reading history.** The 500-message buffer trim
  previously fired unconditionally; trimming from the front while you were
  scrolled up shifted the visible messages. The trim now only runs while
  following live at the bottom, so the history stays frozen until you press
  "Back to bottom".

## [0.1.10] - 2026-07-19

### Fixed

- **Third-party emote rendering** — a cluster of bugs that together left many
  emotes rendering as plain text:
  - **7TV channel-set aliases.** A 7TV v3 emote-set entry's top-level `name`
    is the alias active in that set (the string chatters actually type), while
    `data.name` is the emote's original name. The map was keyed on
    `data.name`, so a channel that renamed `catErm` to `erm` returned
    `{ name: "erm", data: { name: "catErm" } }` and no chatter's "erm" ever
    matched. Now keyed on the set-entry name.
  - **7TV `PERSONAL` filter.** `data.state` describes the emote globally, and
    `PERSONAL` there means "approved for personal-emote use" — an eligibility
    flag, not "this entry is a personal emote". Real channel-set responses
    carry `state: ["PERSONAL", "LISTED"]` on ordinary public listed emotes,
    so the old `isPublicSevenTv` filter silently deleted part of the map.
    Removed.
  - **FFZ global emotes were never fetched.** `loadGlobalEmotes` only called
    `fetch7TVGlobal` + `fetchBTTVGlobal`, so every FFZ global emote rendered
    as text. Added `fetchFFZGlobal` hitting `/v1/set/global`, iterating only
    the sets listed in `default_sets` (not every key of `sets`).
  - **Trailing punctuation absorbed into emote spans.** `thirdPartyRanges`
    looked up the punctuation-stripped token but emitted a range covering the
    full word, so "omE!" matched the emote and then rendered the "!" inside
    the emote `<img>`. The range now covers only the stripped token; the
    punctuation stays as a separate text part.
  - **Broken emote images were indistinguishable from lookup misses.** Emote
    `<img>` elements had no `onerror` handler, so a broken URL silently fell
    back to the alt text. Added an `erroredEmotes` set + `markEmoteErrored`
    mirroring the badge pattern; on error the emote's name renders as a plain
    text span.
  - **Emote-only styling was inert.** The `class:emote-only` expression could
    only ever be true for a whitespace-only message and no `.emote-only` CSS
    rule existed. The flag is now derived once from the rendered parts
    (`parts.some(emote) && parts.every(emote || whitespace-only)`) and stored
    on the `ChatMessage`; the new `.message.emote-only .emote` rule doubles
    the emote height (with an explicit `.emote--twitch` companion so it wins
    over the twitch-specific height rule).
  - **Failed channel-emote lookups were cached forever.** When
    `getTwitchUserId` returned `null` (typically a transient DecAPI
    429/timeout), the empty result was written to the channel cache, so one
    failure cost that channel its third-party emotes for the rest of the
    process while `loadEmotes` still reported `emoteStatus = 'ready'`. The
    empty result is no longer cached; a later rejoin retries.

### Added

- Vitest suite for `src/lib/emotes.ts` (`src/lib/emotes.test.ts`) covering
  the 7TV alias keying, the `PERSONAL`/`LISTED` filter removal, FFZ global
  `default_sets` parsing, trailing-punctuation rendering, and the
  `emoteOnly` predicate.

## [0.1.9] - 2026-07-19

### Changed

- Chat timestamps now render **before** the badges (timestamp → badges →
  username) instead of after them, matching the layout users expect from web
  Twitch chat.
- The DecAPI HTTP client's `User-Agent` is now derived from the crate version
  (`Kappastream/<version>`) instead of a hardcoded `Kappastream/0.1` that had
  to be bumped manually each release.

### Fixed

- IRCv3 tag-value escape decoding no longer mis-decodes `\\` followed by `s`.
  The previous sequential `.replace()` chain ran `\\` → `\` before `\s` could
  match against the original input, so a raw `a\\sb` decoded to `a\ b` instead
  of `a\sb`. The decoder is now a single `\\(.)` regex pass with a map for the
  five defined escapes (`\s`, `\n`, `\r`, `\:`, `\\`) and a fallback that
  drops the backslash for unknown escapes (per the IRCv3 spec). Covered by a
  new Vitest suite (`src/lib/irc.test.ts`).
- The AppStream metainfo's `<releases>` block now lists every released
  version (0.1.0 through 0.1.9), each with a `<url>` pointing at its GitHub
  release. Previously it listed only 0.1.0, which blocked Flathub submission.
  Two pre-existing `appstreamcli validate` findings were fixed in passing:
  `<control type="…">` (needs AppStream 1.0+) was switched to the universally
  accepted value form, and screenshot URLs pointing at the stale `Screenshots/`
  path were corrected to `docs/screenshots/` (where the tracked images live).

### Added

- **Metainfo drift guard.** `scripts/check-versions.sh` now asserts that the
  latest `<release version="…">` in the AppStream metainfo matches the current
  `package.json` version, so the metainfo and CHANGELOG can't silently drift
  apart on a future release. The `Releasing` checklist in `CONTRIBUTING.md`
  was updated to include the metainfo bump.
- **RustSec audit in CI.** `ci.yml` runs `cargo audit` after the Rust tests,
  blocking on any non-ignored advisory. `src-tauri/.cargo/audit.toml` ignores
  two `quick-xml` DoS advisories (reached only via plist and wayland-scanner;
  kappastream parses no untrusted XML at runtime). `--deny warnings` /
  `--deny unmaintained` are deliberately not passed — the gtk3-rs 0.18 stack
  Tauri v2 pins on Linux is flagged unmaintained upstream and would keep CI
  permanently red.
- **Supply-chain pin.** `dtolnay/rust-toolchain@stable` (the only moving
  branch ref in either workflow) is pinned to a commit SHA in `ci.yml` and
  both `release.yml` jobs. Dependabot keeps SHA pins updated.

### Removed

- Dead `ParsedMessage.emoteOnly` field and its computation in `parseIrcLine`.
  The predicate was always true for any string without consecutive whitespace,
  and the actual emote-only styling is derived inline in `App.svelte`.

## [0.1.8] - 2026-07-17

### Changed

- AppImage releases are now built on **Ubuntu 24.04**, bundling the newer
  WebKitGTK 2.44 and GStreamer stack. On the target NVIDIA/Wayland system this
  is dramatically smoother than the previous Ubuntu 22.04 AppImage (which was
  effectively unusable). The build pipeline measures and reports the AppImage's
  highest `GLIBC_*` requirement, which is recorded in the release notes.
- **DEB, RPM and the AUR `kappastream-bin` tarball remain built on Ubuntu
  22.04** to preserve their existing (wider) glibc compatibility baseline; only
  the AppImage uses the newer stack. The release workflow was split into
  separate `build-native-packages` (ubuntu-22.04) and `build-appimage`
  (ubuntu-24.04) jobs feeding a single `publish-release` job, so the release
  is still published as one draft with one `SHA256SUMS` and only goes public
  once every artifact and its checksums are attached.

### Fixed

- NVIDIA users on **X11** no longer get a blank/invisible window. Kappastream
  now sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` only on X11 sessions with the
  NVIDIA kernel driver loaded, applied inside the binary at the very start of
  `main()` (before WebKitGTK picks its renderer). This prevents WebKitGTK from
  attempting the NVIDIA GBM/DMA-BUF renderer path that fails with `Failed to
  create GBM buffer of size 800x600: Invalid argument` and leaves the webview
  blank — without disabling compositing globally. The NVIDIA **Wayland**
  `__NV_DISABLE_EXPLICIT_SYNC=1` fix from 0.1.7 is unchanged; the two paths are
  mutually exclusive (Wayland selects explicit-sync, X11 selects DMA-BUF
  renderer). AMD, Intel and unknown sessions are unaffected. A user-supplied
  `WEBKIT_DISABLE_DMABUF_RENDERER` value (including `0`) is always preserved.

## [0.1.7] - 2026-07-17

### Fixed

- NVIDIA Wayland users no longer need WebKitGTK compositing disabled globally.
  Kappastream now disables NVIDIA EGL-Wayland explicit sync (`__NV_DISABLE_EXPLICIT_SYNC=1`)
  only for Wayland launches on systems with the NVIDIA kernel driver loaded,
  applied inside the binary at the very start of `main()` (before GTK/WebKitGTK/EGL
  initialize). This avoids the `Error 71 (Protocol error) dispatching to Wayland
  display` crash while keeping WebKitGTK's accelerated compositing path enabled
  — a substantial improvement to maximized-window UI and video performance that
  the previous broad `WEBKIT_DISABLE_COMPOSITING_MODE=1` workaround had cost.
  AMD, Intel and X11 sessions are unaffected. A user-supplied
  `__NV_DISABLE_EXPLICIT_SYNC` value (including `0`) is always preserved, and
  the old fallback can still be forced with `WEBKIT_DISABLE_COMPOSITING_MODE=1
  kappastream`.

### Added

- `scripts/check-versions.sh`: a version-drift guard asserting the version
  matches across `package.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`,
  with no stale hardcoded version in the packaging docs. It runs in CI before
  the type-check and is part of the release checklist in `CONTRIBUTING.md`.

## [0.1.6] - 2026-07-16

### Fixed

- The hls.js low-latency mode now follows the Low Latency setting instead of
  being hardcoded on. Previously `lowLatencyMode` was always enabled and the
  `liveSyncDurationCount` default was clobbered to `undefined` (hls.js's shallow
  config merge does not skip `undefined`), so with Low Latency off the player
  chased the live edge with a tiny buffer and no partial segments — causing
  constant micro-underruns and, on webkit2gtk, the picture freezing while audio
  kept going. Both the main player and the PiP window now share one config
  builder (`buildHlsConfig`).

## [0.1.5] - 2026-07-16

### Added

- Frontend test suite (Vitest) covering favorite synchronization:
  cooldown deferral, stale-response guards, rate limiting,
  status-before-enrichment, and live-channel enrichment priority.
- CI now runs frontend tests (`npm test`) and enforces `cargo fmt`.

### Fixed

- Favorites no longer get stuck in the loading/"unknown" state for
  ~10 minutes after startup. Channels skipped during a DecAPI rate-limit
  cooldown are retried after the cooldown instead of being dropped, and
  the aggressive startup poll now includes every non-live favorite.
- Live/offline status is published as soon as the uptime check resolves,
  before avatars and live metadata are fetched, so the loading indicator
  clears after a single request per channel.
- The DecAPI request limiter was slowed to 650 ms (~92 req/min) to stay
  safely under DecAPI's ~100 req/60s limit, eliminating the 429 bursts
  that triggered the cooldown.
- Global-cooldown deferrals no longer count as per-channel failures or
  mark channels stale; only real network failures consume the retry
  budget.
- After a classification batch, enrichment is prioritized — live
  metadata, then live avatars, then offline avatars — so offline avatars
  can't delay titles/games/viewer counts for live channels.
- Persisted avatar and metadata hydrate the in-memory caches on restart.

## [0.1.4] - 2026-07-15

### Added

- mpv handoff: open the current stream in a standalone `mpv` player via
  `streamlink --player=mpv` (new `launch_player` command in `player.rs`).
- Low-latency playback mode (~1-segment buffer) with a toggle in Settings.
- System tray icon with Show / Hide / Quit menu and close-to-tray
  (enabled by default; `tray.rs`).
- `SECURITY.md`.

### Changed

- All frontend ↔ Rust IPC now goes through the typed `@tauri-apps/api`
  package; the untyped `window.__TAURI__` global is disabled
  (`withGlobalTauri: false`).
- Release workflow upgraded to `tauri-apps/tauri-action@v1`.

### Fixed

- Tooltip positioning under UI-scale `zoom` now measures the real zoom
  factor instead of assuming a formula (fixes misaligned tooltips in the
  AppImage's webkit2gtk engine).
- Low-latency stall recovery: webkit2gtk pauses (rather than just
  buffering) on an underrun; playback now auto-seeks to the live edge and
  resumes while respecting a deliberate user pause.

## [0.1.3] - 2026-07-14

### Changed

- Dependency bumps: svelte 5.56.4 → 5.56.5, vite 8.1.3 → 8.1.4,
  `@types/node` 24 → 26, `tauri-plugin-log` 2.8 → 2.9.
- CI/release workflows now use `actions/checkout@v7` and `actions/setup-node@v7`.

### Fixed

- `dependabot.yml` now ignores `typescript` major updates (7.x breaks the
  `svelte-check` type-check gate).

## [0.1.2] - 2026-07-14

### Fixed

- Release workflow once again publishes the `kappastream-<ver>-x86_64.tar.gz`
  consumed by the `kappastream-bin` AUR package (it was dropped in v0.1.1);
  its checksum is now included in `SHA256SUMS`.
- The `.deb` and `.rpm` bundles now declare `streamlink` as a dependency
  (`bundle.linux.deb.depends` / `rpm.depends` in `tauri.conf.json`).
- The About modal now shows the real release version instead of a hardcoded
  `v0.1.0` (injected at build time via Vite `define`).

## [0.1.1] - 2026-07-14

### Added

- GitHub Actions CI: type-check (`npm run check`), `cargo clippy -D warnings`,
  and `cargo test` on every push to `main` and pull request.
- GitHub Actions release workflow: building the AppImage / `.deb` / `.rpm`
  bundles on `v*` tags, publishing a GitHub Release with a `SHA256SUMS`
  checksum file.
- GitHub issue templates (bug report, feature request) and Dependabot
  configuration (npm, cargo, github-actions).

### Changed

- The frontend is now built before Rust checks in CI (`tauri::generate_context!`
  embeds `frontendDist` at compile time).
- Resolved clippy lints in `decapi.rs` and `resolve.rs` (use `.contains()`,
  inline nested `format!`).

## [0.1.0] - 2026-07-14

### Added

- Lightweight, anonymous (no-login) Twitch viewer shipped as a Linux
  AppImage / `.deb` / `.rpm` and as a browser SPA.
- Live stream playback via streamlink + hls.js.
- Read-only IRC chat over the public Twitch WebSocket, with emotes
  (Twitch, 7TV, BTTV, FFZ) and badges.
- Favorites with DecAPI live-status polling, retry backoff, circuit
  breaker, and per-channel desktop notifications.
- 29 themes, configurable UI scale, theater mode, fullscreen, and
  per-channel quality preference. All state persisted to `localStorage`.

[Unreleased]: https://github.com/kappy7777/kappastream/compare/v1.4.1...HEAD
[1.4.1]: https://github.com/kappy7777/kappastream/releases/tag/v1.4.1
[1.4.0]: https://github.com/kappy7777/kappastream/releases/tag/v1.4.0
[1.3.1]: https://github.com/kappy7777/kappastream/releases/tag/v1.3.1
[1.3.0]: https://github.com/kappy7777/kappastream/releases/tag/v1.3.0
[1.2.2]: https://github.com/kappy7777/kappastream/releases/tag/v1.2.2
[1.2.1]: https://github.com/kappy7777/kappastream/releases/tag/v1.2.1
[1.2.0]: https://github.com/kappy7777/kappastream/releases/tag/v1.2.0
[1.1.0]: https://github.com/kappy7777/kappastream/releases/tag/v1.1.0
[1.0.9]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.9
[1.0.8]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.8
[1.0.7]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.7
[1.0.6]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.6
[1.0.5]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.5
[1.0.4]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.4
[1.0.3]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.3
[1.0.2]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.2
[1.0.1]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.1
[1.0.0]: https://github.com/kappy7777/kappastream/releases/tag/v1.0.0
[0.3.1]: https://github.com/kappy7777/kappastream/releases/tag/v0.3.1
[0.3.0]: https://github.com/kappy7777/kappastream/releases/tag/v0.3.0
[0.2.9]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.9
[0.2.8]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.8
[0.2.7]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.7
[0.2.6]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.6
[0.2.5]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.5
[0.2.4]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.4
[0.2.3]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.3
[0.2.2]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.2
[0.2.1]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.1
[0.2.0]: https://github.com/kappy7777/kappastream/releases/tag/v0.2.0
[0.1.10]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.10
[0.1.9]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.9
[0.1.8]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.8
[0.1.7]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.7
[0.1.6]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.6
[0.1.5]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.5
[0.1.4]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.4
[0.1.3]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.3
[0.1.2]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.2
[0.1.1]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.1
[0.1.0]: https://github.com/kappy7777/kappastream/releases/tag/v0.1.0
