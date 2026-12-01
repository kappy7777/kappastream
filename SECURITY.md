# Security Policy

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security-sensitive bugs.

Instead, report them privately via GitHub's _"Report a vulnerability"_
flow on the [Security tab](../../security/advisories/new), or email
**kappy777@proton.me**. Include:

- the app version (About modal, or the release page)
- your operating system and version (on Linux: distro / compositor, X11 or Wayland; on macOS: the macOS version)
- a description of the issue and, if possible, minimal reproduction steps

You should hear back within a few days. If confirmed, a fix and a
GitHub Security Advisory / new release will follow.

## Scope

kappastream is an **anonymous, read-only** Twitch viewer — there is no
Twitch login, no OAuth, and no credentials are ever stored or sent. All
persistence is local (`localStorage` only).

The desktop build (Tauri) exposes a small, fixed set of local IPC
commands plus one custom URI scheme to its WebView. The complete surface
(see `src-tauri/src/lib.rs`):

- **Stream resolution** (`resolve_stream`, `resolve_vod`, `resolve_clip`)
  and **mpv handoff** (`launch_player`) — shell out to the local
  `streamlink` binary (and `mpv`). Channel names, VOD IDs, and clip slugs
  are validated against strict patterns before any subprocess runs;
  stream qualities are validated structurally (lowercase alphanumeric
  tokens, length-bounded — Twitch's transcode ladder is dynamic, so a
  fixed allowlist would reject real variants), and the token reaches
  streamlink as a direct argv element, never through a shell. Every URL
  streamlink returns is itself re-validated (https-only, no userinfo,
  default port, allowlisted Twitch media host families) before the
  frontend ever sees it. The same validation gates the probe commands
  `stream_qualities` / `vod_qualities` (streamlink `--json` quality
  listings for an already-named channel or VOD) and `streamlink_status`
  (a read-only binary-presence probe); `external_player_supported` is a
  flatpak-sandbox check only, and the handoff itself (`launch_player`)
  refuses to spawn until an `mpv` binary answers `--version`.
- **Embedded mpv engine** (`mpv_*`, when the `mpv-embed` Cargo feature is
  compiled in — the default for LINUX release builds; Windows and macOS
  builds compile no mpv code at all) — libmpv renders video
  into a native surface. The URL handed to `mpv_load` is validated the
  same way resolver output is (https, no userinfo, default port, and the
  host family matching the media kind — live vs VOD/clip), so mpv can
  never be pointed at `file://`, `edl://`, `smb://` or any off-site host
  by the page. Engine ids are bounded to 0..=4 (single view + multi-view
  tiles); no command can mint extra mpv cores. The engine loads no
  scripts at all (`load-scripts`, `osc`, `ytdl` and
  `input-default-bindings` are all off, and the builtin console/stats
  scripts are disabled), so no Lua runs, yt-dlp is never invoked, and
  no page pixels are handed to mpv. The engine is a Linux-only
  feature by scope decision (2026-09-18): everywhere else the
  `mpv_available` / `mpv_supported` probes resolve false with
  "not supported on this platform" and the remaining `mpv_*` commands
  are not registered at all. `mpv_set_rect` only positions the native
  surface inside the window (a rectangle, nothing else), and
  `mpris_set_authority` only names which engine answers the MPRIS
  service below.
- **MPRIS D-Bus service** (Linux) — the
  `org.mpris.MediaPlayer2.kappastream` name exposes Play, Pause and
  Stop against the native engine, nothing more. It names the channel and
  shows its picture only while the setting for that is on
  (`mpris_set_named`, off by default). Its cover art comes
  from `mpris_set_art`, which downloads an https avatar from
  `static-cdn.jtvnw.net` only, time- and size-bounded, into the app
  cache. Flatpak builds additionally take webview-player reports via
  `mpris_note_page` (a playing/paused/stopped token, a length-capped
  title, and an avatar URL under the same rules; keyed to the calling
  window, recorded only inside the sandbox, where the webview's own
  media-session bridge never registers) and answer desktop play/pause
  with a plain play-or-pause request event to exactly that window —
  every other build records nothing and sends nothing.
- **Twitch GQL proxy** (`gql_fetch`) — a POST proxy to `gql.twitch.tv`
  that bypasses browser CORS, with Twitch's public web Client-ID pinned
  in the native binary so the page cannot change or omit it.
- **`ksvod` media proxy** — a custom URI scheme that fetches HLS VOD
  media from Twitch's CloudFront CDN through Rust (CloudFront sends no
  CORS headers, so the WebView's fetch is otherwise blocked) and returns
  it with `Access-Control-Allow-Origin: *`. Only allowlisted Twitch media
  hosts are fetched, redirects are disabled (so an allowlisted host can't
  bounce a fetch elsewhere), and response sizes are capped. Every
  response is served as inert data: a sandbox CSP and `nosniff`, with
  any content type that could name an active document neutralized.
- **URL opening** (`open_url_robust`) — opens `twitch.tv` HTTPS URLs
  through the system browser/opener; URLs are validated before launch.
  `open_release_page` opens one fixed GitHub releases URL through the
  same validated spawn path.
- **Release notice** (`release_notice`) — flatpak builds only: one GET
  of the project's `latest.json` on GitHub (bounded in time, size and
  redirect hops) to say "a newer release exists". Notify only — nothing
  is ever downloaded or installed by it.
- **Favorites export** (`save_favorites_export`, `save_theme_export`) —
  a native save dialog for backing up favorites to a JSON file (or a
  custom theme) the user chooses.
- **Platform query** (`target_os`) — returns the compile-time target OS
  string (read-only, no side effects).
- **Keep-awake** (`set_keep_awake`, `note_playing`) — two on/off values
  from the page: the setting, and whether the calling window plays
  something. While both are on, the app holds one sleep inhibitor: the
  `org.freedesktop.ScreenSaver` D-Bus service or the desktop portal on
  Linux (only the portal in the flatpak), a power assertion on macOS,
  the thread execution state on Windows. The desktop is given a fixed
  app name and reason, never a channel or a title.
- **Window / Picture-in-Picture controls and OS notifications** — core
  window APIs (Picture-in-Picture is a second always-on-top webview,
  running under its own reduced permission set: only the window and
  event APIs its code calls) and the notification plugin. The in-app
  updater (when the `updater` Cargo feature is compiled in — it is not
  in the AUR or flatpak builds) verifies a minisign signature before
  installing anything.

No command accepts arbitrary URLs, hosts, file paths, or shell arguments
from the page unvalidated.

## Supported versions

Only the latest release is supported. See the
[releases page](../../releases/latest).
