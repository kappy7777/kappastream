<div align="center">

<img src="docs/kappastream-wordmark.svg" alt="kappastream" width="520">

### A lightweight, anonymous Twitch viewer for Linux, macOS, and Windows

**No account. No tracking. No recommendations.**  
Just the stream and the chat.

[Download](../../releases/latest) ·
[Changelog](CHANGELOG.md) ·
[Report a bug](../../issues/new?template=bug_report.yml) ·
[Request a feature](../../issues/new?template=feature_request.yml)

[![CI](https://github.com/kappy7777/kappastream/actions/workflows/ci.yml/badge.svg)](https://github.com/kappy7777/kappastream/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/kappy7777/kappastream?label=release)](../../releases/latest)
[![License](https://img.shields.io/github/license/kappy7777/kappastream)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Linux%2C%20macOS%20%26%20Windows-1793d1)

</div>

## ℹ️ About

kappastream is a desktop app for watching Twitch without an account. Open a channel and you get the stream and its real chat, with no sign-in, feed, or recommendations in between. Kick channels can be switched on as a beta.

Streams are resolved on your own machine with [streamlink](https://streamlink.github.io/) and play through `hls.js`, or on Linux and Windows through an experimental embedded mpv engine. Chat is read anonymously over Twitch IRC. You can watch up to four streams at once and merge their chats into one, keep favorites with live status and go-live alerts, and choose from 99 themes, 36 of them animated.

There is no kappastream server, account system, or telemetry. Favorites, settings and themes are stored on your device.

<p align="center">
  <img src="docs/screenshots/nebula.png" alt="kappastream with a live channel and chat, Nebula theme" width="100%">
</p>

<details>
  <summary><strong>More screenshots</strong></summary>
  <br>
  <p align="center">
    <img src="docs/screenshots/animated-bloodmoon-eclipse-multiview.png" alt="Four streams in multi-view, Bloodmoon Eclipse theme" width="49%">
    <img src="docs/screenshots/animated-bloodmoon-eclipse.png" alt="A live channel, Bloodmoon Eclipse theme" width="49%">
  </p>
  <p align="center">
    <img src="docs/screenshots/animated-aurora-curtains.png" alt="Aurora Curtains theme" width="49%">
    <img src="docs/screenshots/animated-christmas.png" alt="Christmas theme" width="49%">
  </p>
  <p align="center">
    <img src="docs/screenshots/animated-monsoon-rain.png" alt="Monsoon Rain theme" width="49%">
    <img src="docs/screenshots/animated-synthwave-grid.png" alt="Synthwave Grid theme" width="49%">
  </p>
  <p align="center">
    <img src="docs/screenshots/animated-sakura.png" alt="Sakura theme" width="49%">
  </p>
</details>

## ✨ Features

| | |
|---|---|
| 📺 **Live playback** | HLS playback with quality selection, fullscreen, theater mode, per-channel quality preferences, an optional low-latency mode, player keyboard shortcuts, and a sleep timer. |
| 🎞️ **Native video engine** | Experimental, Linux and Windows: play video through an embedded mpv instead of hls.js — opt in under Settings → Playback. Works in the single view and multi-view tiles, with the same HTML controls as hls.js. |
| 🗂️ **Multi-stream view** | Watch up to four live streams at once in a draggable, resizable tile grid. Each tile has its own chat tab, quality, and volume, and any subset of the chats can be merged into one interleaved stream. |
| 🎬 **VODs and clips** | Browse a channel's past broadcasts, highlights, recent and popular clips, and play them in the main player — with mpv handoff and Picture-in-Picture support. A Back-to-live control returns to the stream. Past broadcasts resume from where you left off, with a one-click restart, and the scrub bar shows chapters, muted segments, and storyboard seek previews. |
| 💬 **Anonymous chat** | Read-only Twitch IRC chat with native Twitch emotes, 7TV, BTTV and FFZ emotes, badges, colored usernames, timestamps, mention highlighting, and a client-side mute list. Twitch links in chat are clickable, and clip links play in-app. |
| 🎛️ **Chat-event filters** | Individually toggle sub, gift, raid, announcement and watch-streak notices, the chat-mode indicator, moderation actions, and bits. All are on by default. |
| 📍 **Pinned chat messages** | Show the channel's pinned message above chat. Off by default; while off, no pinned-message request is made. |
| ⭐ **Favorites** | Save channels locally, drag to reorder them, and see live status, viewer count, game, and stream title at a glance. |
| 👥 **Stream Together** | Channels in a Stream Together session show stacked co-streamer avatars, a member count, and combined viewership in the sidebar; one click opens the whole session in the multi-stream grid. |
| 🟢 **Kick (beta)** | Switch it on under Settings → General to follow, browse, search and watch Kick channels next to Twitch, with chat, past broadcasts, clips and mixed multi-view. Off by default; while off, nothing is sent to Kick. Needs streamlink 7.2 or newer. Highlights, chapters and seek previews are not available for Kick. |
| 🔍 **Channel discovery** | Search for live channels and browse top streams and categories, all anonymously. Selecting a result joins the channel. |
| 🔔 **Notifications** | Opt in per channel for go-live notifications and receive desktop alerts for chat mentions. |
| 🖼️ **Picture-in-Picture** | A borderless floating player that maintains a 16:9 aspect ratio and remembers its position. |
| 📽️ **mpv handoff** | Open the current stream in a standalone `mpv` player through streamlink. |
| 📌 **System tray** | Show, hide, or quit from the tray, with optional close-to-tray behavior. |
| 🎨 **Customization** | 99 themes (solid, gradient and animated) with a custom theme editor: duplicate a built-in, adjust its colors with a live preview, and import or export themes as JSON. Animated themes draw into every bar and can frame the video. Plus interface scaling from 0.5× to 4×. |
| 💾 **Import and export** | Back up and restore favorites and custom themes as local JSON files. |
| 🌍 **Languages** | Interface in English, German, Spanish, French, or Portuguese. |
| 🔄 **Resilient status checks** | When a status request fails, each channel keeps its last-known status and the request is retried with backoff, so a temporary Twitch outage doesn't clear your favorites or disrupt playback or chat. |

## 📥 Installation

### 🐧 Arch Linux

Install the prebuilt package from the AUR:

```bash
yay -S kappastream-bin
```

To build the latest development version from source instead:

```bash
yay -S kappastream-git
```

`kappastream-git` builds whatever is on `main` at build time. AUR helpers only rebuild it when new commits land if devel mode is on. With yay:

```bash
yay -Y --gendb          # once, after installing
yay -Y --devel --save   # from now on, yay -Syu rebuilds when main moves
```

Every rebuild compiles the whole app from source. If you only want updates, use `kappastream-bin`.

Other AUR helpers can be used in place of `yay`.

### 📦 AppImage

1. Install `streamlink` using your distribution's package manager.
2. Download the AppImage and `SHA256SUMS` from the [latest release](../../releases/latest).
3. Make the AppImage executable and launch it:

```bash
chmod +x kappastream*.AppImage
./kappastream*.AppImage
```

The AppImage is built on Ubuntu 24.04 and needs **glibc 2.39 or newer** — it will not start on older distributions such as Debian 12 or Ubuntu 22.04. Use the matching native package below for those instead.

### 🐧 Debian and Ubuntu

Download the `.deb` package from the [latest release](../../releases/latest), then install it with:

```bash
sudo apt install ./kappastream_*_amd64.deb
```

The package declares `streamlink`, `libmpv` and the GStreamer libav codecs as dependencies. It is built on Debian 12 and needs **glibc 2.36 or newer** (Debian 12+, Ubuntu 24.04+). Ubuntu 22.04's glibc 2.35 is below both the `.deb` floor and the AppImage floor (2.39) — use the Flatpak bundle there, which brings its own runtime.

### 🐧 Fedora

Twitch streams use H.264 video. Fedora's default `ffmpeg-free` packages do not include the required H.264 decoder, so the **RPM Fusion Free** repository must be enabled, and Fedora's codec-stripped ffmpeg replaced with the full one.

Enable RPM Fusion Free once:

```bash
sudo dnf install https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm
```

Swap in the full codecs (the kappastream package does not do this for you):

```bash
sudo dnf swap ffmpeg-free ffmpeg --allowerasing
```

Then download the `.rpm` package from the [latest release](../../releases/latest) and install it with:

```bash
sudo dnf install ./kappastream-*.x86_64.rpm
```

The swap replaces Fedora's `ffmpeg-free` libraries with RPM Fusion's, which provide the H.264 decoder Twitch streams need. Without it, streams may play audio over a black video surface.

The package also declares `streamlink` and `libmpv` as dependencies.

### 📦 Flatpak (any distro)

Download the `.flatpak` bundle from the [latest release](../../releases/latest), then install it with:

```bash
flatpak install --user kappastream-*-x86_64.flatpak
```

Streamlink, the mpv engine and the codecs all run from inside the sandbox — nothing to install or configure on the host, and any distro with Flatpak works.

**Updates:** the Flatpak checks for new releases at startup (Settings → 'Check for updates' can turn it off) and shows a banner that opens the release page — it never downloads or installs anything; install a newer bundle to update. Audio plays through PulseAudio by default; for native PipeWire output from the embedded mpv engine: `flatpak override --user --filesystem=xdg-run/pipewire-0 io.github.kappy7777.kappastream` (undo with `--nofilesystem=xdg-run/pipewire-0`).

### 🖥️ Windows

Download the `*-setup.exe` installer from the [latest release](../../releases/latest) and run it. It installs per-user (no administrator prompt) and provides an NSIS uninstaller.

Because the installer isn't code-signed, Windows SmartScreen may show a "Windows protected your PC" warning on first launch — click **More info**, then **Run anyway**. The exact prompts may change across Windows releases.

The [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) is required (preinstalled on Windows 11 and recent Windows 10); the installer will prompt you to install it if it is missing.

The installer **bundles [streamlink](https://streamlink.github.io/)** — it ships as `streamlink\` inside the install directory and kappastream prefers that copy, so stream resolution works out of the box and nothing extra is needed on `PATH`.

To make kappastream use a different streamlink, point `STREAMLINK_BIN` at it before launching:

```powershell
$env:STREAMLINK_BIN = "C:\path\to\streamlink.exe"
```

### 🍎 macOS

kappastream for macOS targets Apple Silicon (arm64) and requires macOS 14 (Sonoma) or later. Download the `.dmg` from the [latest release](../../releases/latest), drag `kappastream.app` to Applications, and launch it.

Because the app is ad-hoc signed and not notarized, Gatekeeper blocks the first launch of a browser-downloaded copy. After the blocked launch, open **System Settings → Privacy & Security** and click **Open Anyway** (or right-click the app and choose **Open** the first time). This flow may change across macOS versions.

Install [streamlink](https://streamlink.github.io/install.html) separately — kappastream needs it to resolve streams:

```bash
brew install streamlink
```

An optional [mpv](https://mpv.io/installation/) install enables the external-player feature:

```bash
brew install mpv
```

## 🔌 streamlink

kappastream uses [streamlink](https://streamlink.github.io/) as a local helper to resolve streams.

**streamlink 6.0.0 or newer is required, and 7.2.0 or newer for Kick.** Older installs fail to resolve today's streams; when a resolve fails and the installed streamlink is older, kappastream appends an update hint to the error message. Debian 12 ships 5.2 (its backports have 7.3) and Ubuntu 24.04 ships 6.6; the Flatpak brings its own.

The `.deb` and `.rpm` packages install it as a dependency, and the Windows installer bundles a portable copy. AppImage and macOS users must install it separately:

```bash
sudo pacman -S streamlink       # Arch Linux
sudo apt install streamlink     # Debian / Ubuntu
sudo dnf install streamlink     # Fedora
brew install streamlink         # macOS
pipx install streamlink         # Python fallback (installs to ~/.local/bin)
```

If `streamlink` is installed outside your normal `PATH`, set its location before starting kappastream:

```bash
STREAMLINK_BIN=/opt/bin/streamlink ./kappastream.AppImage
```

kappastream reports a clear error when the binary cannot be found.

streamlink reads its own configuration file, just as it does on the command line. If you have put a Twitch token there, streamlink sends it to Twitch when it resolves a stream or hands one to mpv. kappastream itself neither reads nor sets a token, and the Flatpak's streamlink only sees the configuration inside its sandbox.

## 🔒 Privacy

kappastream has no server, account system, analytics, telemetry, advertising SDK, cloud sync, or crash-reporting service.

Your favorites, settings, notification preferences, and other application state are stored locally. Nothing is uploaded to a kappastream service because no such service exists.

### Network access

The application contacts only the services required for playback, chat, metadata, and emotes:

| Component or service | Purpose |
|---|---|
| **Twitch IRC** — `irc-ws.chat.twitch.tv` | Read anonymous chat messages |
| **streamlink** — local process | Resolve the selected stream |
| **Twitch video infrastructure** — `twitch.tv`, `ttvnw.net`, `ttv-clips.net`, `*.cloudfront.net` | Deliver live video, and VOD/clip media (CloudFront) |
| **Twitch static CDN** — `static-cdn.jtvnw.net` | Load avatars, previews, native emotes and chat badges |
| **Twitch GQL** — `gql.twitch.tv` | Source for favorites live status, viewer count, title, game, avatar, and Twitch user-ID lookup |
| **7TV, BTTV and FFZ** | Load third-party emotes |
| **Kick** — `kick.com` and its subdomains, `*.live-video.net` | Everything on the Kick side: status, search, chat, pictures and video. Contacted only while Kick is switched on |
| **GitHub Releases** — `github.com/kappy7777/kappastream/releases` | On startup, check whether a newer kappastream release is available and, if so, offer to download, verify (minisign signature), and install it (AppImage / .deb / .rpm / Windows / macOS). The Flatpak makes the same check, notify-only; AUR installs never make this request. |

These third-party services can see normal request info like your IP address — never your Twitch account, an OAuth token, or your profile.

The update check is a single anonymous HTTPS GET to the project's own GitHub Releases (your IP is visible to GitHub as with any release download; no account or token is sent). It runs once on startup and can be turned off in **Settings → "Check for updates"**. AUR packages are built without the updater, so the check never runs there regardless of that setting.

**Data sources.** Favorites load through one batched, anonymous Twitch request per refresh. If that request fails, the app holds each channel's last known status and retries with backoff — there is no second data source. Kick offers no such request, so each Kick favorite is looked up once and then followed through Kick's live events.

**Network rules.** Every request goes through one Rust module. It connects only to a fixed list of hosts, over HTTPS with verified certificates, and sends no cookies and no referrer; the page itself cannot reach the network. The embedded mpv engine gets its video from a small server on `127.0.0.1` that answers nobody but kappastream, and streamlink reaches only the hosts it needs. A proxy set in the environment (`HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY`) applies to all of it, on Windows and macOS also the one from the system settings. Two things are outside of this: the standalone mpv player, which keeps running after kappastream is closed, and links opened in your browser. [SECURITY.md](SECURITY.md) has the details.

kappastream does not use Twitch Helix or Kraken and cannot authenticate as you.

## ✅ Verifying releases

Release packages are built by GitHub Actions from the repository source. The [release workflow](.github/workflows/release.yml) and its [public build logs](../../actions) can be inspected directly.

Each release includes a `SHA256SUMS` file covering every published artifact: the AppImage, Debian package, RPM package, Flatpak bundle, Windows installer, macOS disk image and app bundle, and the prebuilt Linux tarball (the payload the AUR `kappastream-bin` package installs).

Download the artifacts into the same directory and verify them with:

```bash
sha256sum -c --ignore-missing SHA256SUMS
```

`--ignore-missing` skips the artifacts you didn't download; without it, `sha256sum -c` reports every absent file as a failure. A successful result confirms that the downloaded file matches the checksum published with the release. Checksums detect corruption or replacement after publication; they are not a substitute for reviewing the source and build workflow.


## ⚠️ Known limitations

- **streamlink is required.** Playback cannot be resolved without the local helper binary.
- **Read-only by design.** Sending chat messages, following, subscribing, redeeming channel points, and other authenticated Twitch features are intentionally outside the project's scope.
- **Kick support is a beta.** It uses the interfaces of Kick's own website, which are undocumented and can change at any time.

## 🔨 Build from source

### Requirements

- Node.js 22 or a compatible current release
- Rust stable
- `streamlink`

#### Linux

- The [Tauri 2 Linux prerequisites](https://v2.tauri.app/start/prerequisites/)
- WebKitGTK 4.1, GTK 3, Soup 3, librsvg, Ayatana AppIndicator, and libmpv development packages (the embedded mpv playback engine is a default Cargo feature on Linux)

On Debian or Ubuntu, the build dependencies used by CI are:

```bash
sudo apt update
sudo apt install \
  libwebkit2gtk-4.1-dev \
  libsoup-3.0-dev \
  librsvg2-dev \
  libgtk-3-dev \
  libayatana-appindicator3-dev \
  libmpv-dev \
  patchelf
```

#### Windows

- Windows 10 or 11
- [Microsoft Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
- [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)

`tauri.windows.conf.json` maps the gitignored `streamlink-bundle/` directory into
the installer as a build resource, so tauri-build fails on a fresh clone without
it. CI stages the real streamlink portable tree there for releases; for a local
build a placeholder is enough (the app still finds a `streamlink` on PATH at
runtime when the bundle is absent):

```bash
mkdir -p streamlink-bundle
echo placeholder > streamlink-bundle/README-placeholder
```

#### macOS

- macOS 14 (Sonoma) or later, on Apple Silicon
- [Xcode Command Line Tools](https://developer.apple.com/xcode/resources/) (provides the system WebKit/Cocoa frameworks Tauri links)

### Build

```bash
git clone https://github.com/kappy7777/kappastream.git
cd kappastream

npm ci
npm run check
npm run build
scripts/stage-appimage-libs.sh                        # Linux only: stage libs the AppImage bundles
npm run tauri -- build --bundles appimage --no-sign   # Linux (use --bundles nsis on Windows, --bundles app,dmg on macOS)
```

`--no-sign` skips signing the in-app updater artifacts. The repo commits an
updater public key (`bundle.createUpdaterArtifacts` + `plugins.updater.pubkey`
in `src-tauri/tauri.conf.json`), so without the flag, and without
`TAURI_SIGNING_PRIVATE_KEY` set, the bundler writes every artifact and then
exits with "A public key has been found, but no private key". Release builds
sign with the CI-held key.

On Linux, `scripts/stage-appimage-libs.sh` must run before the AppImage
build: it copies the build host's own `libpipewire-0.3.so.0` and
`libjack.so.0` (resolved through its system `libmpv.so.2`) into the
gitignored `src-tauri/appimage-staging/`, which `bundle.linux.appimage.files`
ships into the AppImage. The pinned linuxdeploy build excludes both from
automatic bundling while the bundled mpv engine needs them at load time, so
without the staging step the bundler fails on the missing files. The other
bundle formats don't need this step.

The bundles are written to:

```text
src-tauri/target/release/bundle/appimage/   # Linux AppImage (--bundles appimage)
src-tauri/target/release/bundle/deb/        # Linux .deb (--bundles deb)
src-tauri/target/release/bundle/rpm/        # Linux .rpm (--bundles rpm)
src-tauri/target/release/bundle/nsis/       # Windows installer (--bundles nsis)
src-tauri/target/release/bundle/macos/      # macOS .app (--bundles app)
src-tauri/target/release/bundle/dmg/        # macOS disk image (--bundles dmg)
```

The first Rust build can take considerably longer than subsequent builds.

## 🛠️ Technology

- **Tauri 2 and Rust** — native shell, window management, subprocess handling, notifications, tray integration, and native packaging
- **Svelte 5 and TypeScript** — user interface and local application state
- **Vite** — frontend compilation
- **hls.js** — HLS playback in the webview (the default engine)
- **libmpv** — optional native video engine on Linux and Windows (opt in under Settings → Playback)
- **Twitch IRC over WebSocket** — anonymous, read-only chat
- **streamlink** — local stream resolution
- **System webview** — WebKitGTK on Linux, WKWebView on macOS, and WebView2 on Windows, avoiding a bundled Chromium runtime

## 📁 Repository structure

```text
.
├── src/                    # Svelte application
│   ├── App.svelte          # Top-level application orchestration
│   ├── PipWindow.svelte    # Floating Picture-in-Picture webview (second window)
│   └── lib/                # UI components, state, IRC and emote logic
├── src-tauri/
│   └── src/                # Rust commands and native integrations
├── packaging/              # AUR, Debian and Fedora packaging
├── scripts/                # Version checks, badge baseline, build measurement
├── public/                 # Static assets served as-is
├── assets-raw/             # Unprocessed source art, not part of the build
├── docs/screenshots/       # README screenshots
├── .github/workflows/      # CI and release automation
├── CHANGELOG.md
├── CONTRIBUTING.md
└── SECURITY.md
```

## 🤝 Contributing

Bug reports and focused pull requests are welcome.

Before contributing, read [CONTRIBUTING.md](CONTRIBUTING.md). When reporting a bug, include:

- your operating system and version (Linux distribution, macOS version, or Windows release);
- on Linux, your desktop environment or compositor, and whether you are using X11 or Wayland;
- the kappastream version;
- your `streamlink --version` output;
- clear reproduction steps.

Please report security-sensitive issues privately according to [SECURITY.md](SECURITY.md), rather than opening a public issue.

## 📜 License

kappastream is licensed under the [GNU General Public License v3.0 only](LICENSE).

Anyone distributing a modified version must provide the corresponding source under the same license. Private modifications do not need to be published.

## 📣 Disclaimer

kappastream is not affiliated with, endorsed by, or connected to Twitch Interactive, Inc. or Kick.

“Twitch”, “Kick” and related names and marks are the property of their respective owners. This project does not authenticate with Twitch or Kick, use Twitch Helix or Kraken, or contain Twitch credentials.
