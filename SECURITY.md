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

kappastream is an **anonymous, read-only** viewer for Twitch and, if
switched on, Kick. There is no login, no OAuth, and no credentials are
ever stored or sent. All persistence is local (`localStorage` only).

The desktop build (Tauri) exposes a small, fixed set of local IPC
commands plus two custom URI schemes to its WebView. The complete surface
(see `src-tauri/src/lib.rs`):

- **Network** — everything kappastream requests goes through one module of
  the native binary (`src-tauri/src/net`); a unit test fails if other
  Rust code starts to use the network. The page has no way around it: its
  content policy names no outside host. All requests share these rules:
  https with verified certificates only, no redirects (except GitHub's own
  for releases), no cookies, no referrer, the user agent of a common
  browser, time and size limits, and a fixed list of hosts. A proxy from
  the environment or the system settings is used for all of it.
  - `gql_fetch` (Twitch) posts to `gql.twitch.tv` only, with Twitch's
    public web Client-ID pinned in the binary. `kick_fetch` (Kick) takes
    the name of a route and checked parameters, never an address, and
    pauses for a minute when Kick refuses a request. `emotes_fetch` takes
    a provider (7TV, BTTV, FFZ) and a numeric user id.
  - `twitch_chat_open`, `kick_chat_open`, `kick_live_open` and
    `socket_close` — chat and Kick's live events. The binary holds the
    connections and passes on what arrives; the page cannot send anything.
    They end with the window that opened them.
  - `ksvod` (scheme) and `video_source` — playlists, segments and clips
    from the media hosts of Twitch and Kick. `ksimg` (scheme) — pictures;
    only data that is a PNG, JPEG, GIF, WebP or AVIF is passed on. All of
    it is served as inert data: a sandbox CSP and `nosniff`, with any
    content type that could name an active document neutralized.
  - A server on `127.0.0.1` for the programs that fetch video themselves.
    It listens on a random port and answers only requests that carry a
    secret made up at each start. The embedded mpv (and on Linux the
    page's player, for clips) gets its video there, and `streamlink` uses
    it as its proxy, limited to the hosts it needs. Older versions of mpv
    do not verify certificates by default, so the encrypted connection ends
    in kappastream, which does. mpv is also configured to have no other way
    out: whatever address a manipulated playlist may name, it can only
    ask this server for it, which refuses. (On Windows, hosts in a
    `NO_PROXY` variable of the user's own are the exception.)
  - `update_check` and `update_install` — one GET of the project's
    `latest.json` on GitHub and, after a click, the download, whose
    minisign signature is verified before anything is installed. The
    flatpak only says that a newer release exists; AUR builds request
    nothing.
- **Stream resolution** (`resolve_stream`, `resolve_vod`, `resolve_clip`)
  and **mpv handoff** (`launch_player`) — shell out to the local
  `streamlink` binary (and `mpv`). Channel names, VOD IDs, and clip slugs
  are validated against strict patterns before any subprocess runs;
  stream qualities are validated structurally (lowercase alphanumeric
  tokens, length-bounded — Twitch's transcode ladder is dynamic, so a
  fixed allowlist would reject real variants), and the token reaches
  streamlink as a direct argv element, never through a shell. Every URL
  streamlink returns is itself re-validated (https-only, no userinfo,
  default port, allowlisted Twitch and Kick media hosts) before the
  frontend ever sees it. Newer versions of streamlink start a local
  Chromium when Twitch or Kick refuse them; the app switches that off. The
  same validation gates the probe commands
  `stream_qualities` / `vod_qualities` (streamlink `--json` quality
  listings for an already-named channel or VOD) and `streamlink_status`
  (a read-only binary-presence probe); `external_player_supported` is a
  flatpak-sandbox check only, and the handoff itself (`launch_player`)
  refuses to spawn until an `mpv` binary answers `--version`. That player
  runs on after kappastream is closed, so it is the one case where video
  does not pass through the network module. It is given the same proxy.
- **Embedded mpv engine** (`mpv_*`, when the `mpv-embed` Cargo feature is
  compiled in, the default on Linux and Windows; macOS builds contain no
  mpv code) — libmpv renders video into a native surface. The URL handed
  to `mpv_load` is validated the
  same way resolver output is (https, no userinfo, default port, and the
  host family matching the media kind — live vs VOD/clip), so mpv can
  never be pointed at `file://`, `edl://`, `smb://` or any off-site host
  by the page. Engine ids are bounded to 0..=4 (single view + multi-view
  tiles); no command can mint extra mpv cores. The engine loads no
  scripts at all (`load-scripts`, `osc`, `ytdl` and
  `input-default-bindings` are all off, and the builtin console/stats
  scripts are disabled), so no Lua runs, yt-dlp is never invoked, and
  no page pixels are handed to mpv. On macOS the `mpv_available` /
  `mpv_supported` probes resolve false and the remaining `mpv_*` commands
  are not registered at all. `mpv_set_rect` only positions the native
  surface inside the window (a rectangle, nothing else), and
  `mpris_set_authority` only names which engine answers the MPRIS
  service below.
- **MPRIS D-Bus service** (Linux) — the
  `org.mpris.MediaPlayer2.kappastream` name exposes Play, Pause and
  Stop against the native engine, nothing more. It names the channel and
  shows its picture only while the setting for that is on
  (`mpris_set_named`, off by default). Its cover art comes
  from `mpris_set_art`, which downloads a channel's avatar from Twitch's
  or Kick's image host, under the rules above, into the app cache. The
  app deletes it when it ends.
  Flatpak builds additionally take webview-player reports via
  `mpris_note_page` (a playing/paused/stopped token, a length-capped
  title, and an avatar URL under the same rules; keyed to the calling
  window, recorded only inside the sandbox, where the webview's own
  media-session bridge never registers) and answer desktop play/pause
  with a plain play-or-pause request event to exactly that window —
  every other build records nothing and sends nothing.
- **URL opening** (`open_url_robust`) — opens `twitch.tv` and `kick.com` HTTPS
  URLs through the system browser/opener; URLs are validated before launch.
  `open_release_page` opens one fixed GitHub releases URL through the
  same validated spawn path.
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
  event APIs its code calls) and the notification plugin.

No command accepts arbitrary URLs, hosts, file paths, or shell arguments
from the page unvalidated.

## Supported versions

Only the latest release is supported. See the
[releases page](../../releases/latest).
