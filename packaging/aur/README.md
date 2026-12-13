# AUR packaging for kappastream

Files for publishing kappastream to the [Arch User Repository](https://aur.archlinux.org).
Both packages are **published** (maintainer `kappy`) and track the latest release:

- `kappastream-git` → https://aur.archlinux.org/packages/kappastream-git
- `kappastream-bin` → https://aur.archlinux.org/packages/kappastream-bin

The recipes live in this directory:

- **`kappastream-git`** (`PKGBUILD`) — builds natively from the git tip (rust +
  cargo + node toolchain). Idiomatic on Arch; uses system webkit2gtk/gstreamer.
- **`kappastream-bin`** (`PKGBUILD-bin`) — repackages the upstream prebuilt
  native binary. No compilation; fast install from the release artifact.

## Contents

| File | Purpose |
| --- | --- |
| `PKGBUILD` | `kappastream-git` makepkg recipe (builds frontend + `cargo build --release`). |
| `PKGBUILD-bin` | `kappastream-bin` makepkg recipe (downloads the prebuilt release tarball, no toolchain). |
| `build-release-tarball.sh` | Builds the self-contained release tarball `PKGBUILD-bin` downloads (binary + shared assets + icons). |
| `.gitignore` | Excludes makepkg output, local clones, and `dist/`. |
| `README.md` | This file. |

The recipes in this directory (`PKGBUILD`, `PKGBUILD-bin`) are the **editable templates**. `submit/kappastream-{git,bin}/` holds the **published AUR snapshot** (PKGBUILD + its derived `.SRCINFO`, plus a maintainer README that is never pushed to the AUR). Each template/snapshot pair must stay **byte-identical** — `scripts/check-versions.sh` fails CI when a pair differs (a difference means an edit landed on one side only) and also asserts both `-git` PKGBUILDs build with `--no-default-features` (the updater opt-out). When re-publishing a snapshot with a bumped `pkgver`, copy the file back over the template in the same commit.

Shared assets (also used by the Debian/Fedora packages, live in
`packaging/shared/`):

| File | Purpose |
| --- | --- |
| `kappastream.desktop` | Desktop entry (native, not the AppImage one). |
| `io.github.kappy7777.kappastream.metainfo.xml` | AppStream metadata for GNOME Software / KDE Discover. |
| `kappastream.sh` | Thin runtime launcher (NVIDIA EGL-Wayland explicit-sync compat is applied in the binary at startup, not here). |

## `-git` vs `-bin`

- **`kappastream-git`** — builds from source. Idiomatic on Arch, no opaque
  AppImage, uses system webkit2gtk/gstreamer. Heavier install (compiles Rust).
- **`kappastream-bin`** — repackages the prebuilt native release binary. No
  toolchain needed; fast install. Same native ELF as `-git` (NOT the AppImage),
  just precompiled by the maintainer into a release tarball. Requires a
  published release (see `build-release-tarball.sh`) for `PKGBUILD-bin`'s
  `source=()` to fetch.

Both `provides=('kappastream')` and `conflict` with each other, so only one is
installed at a time. Both are live; on a new release, update `-git` and `-bin`
together (see "Updating on a new release" below).

## Prerequisites (on an Arch host)

```bash
sudo pacman -S base-devel git
# Validation tools (recommended):
sudo pacman -S appstream-glib desktop-file-utils namcap
```

## Local build & test

From this directory:

```bash
# 1. Build and install into a clean build dir:
cd packaging/aur
makepkg -si            # builds + installs + pulls streamlink/webkit2gtk deps

# 2. Validate the metadata (do this before every upload):
desktop-file-validate kappastream.desktop
appstream-util validate-relax io.github.kappy7777.kappastream.metainfo.xml
namcap PKGBUILD
namcap kappastream-*.pkg.tar.zst

# 3. Smoke-test:
kappastream
```

If `makepkg` complains about missing deps, install them — they're the same
ones listed in the `PKGBUILD` `depends=`/`makedepends=`.

### `-bin` (prebuilt, no toolchain)

`PKGBUILD-bin` needs the release tarball to exist before `makepkg` can fetch
it. Build it from the prebuilt binary first:

```bash
# from the repo root — produces packaging/aur/dist/kappastream-<ver>-x86_64.tar.gz:
bash packaging/aur/build-release-tarball.sh

# then build the -bin package. PKGBUILD-bin's source=() fetches the tarball
# from the GitHub release (`${_repo}/releases/download/v${pkgver}/…`), so it
# must be published as a release asset first:
cd packaging/aur
makepkg -p PKGBUILD-bin -si
kappastream
```

## Publish to AUR

The AUR is a per-package git repo. You push the `PKGBUILD` (+ `.SRCINFO`), not a binary.

### `kappastream-git`

```bash
# One-time: set up an AUR account + add your SSH key at https://aur.archlinux.org
# Clone the (empty) package repo (create it first via the AUR web UI if it doesn't exist):
git clone ssh://aur@aur.archlinux.org/kappastream-git.git
cd kappastream-git

# Copy in your reviewed files. The PKGBUILD installs the desktop entry,
# metainfo and launcher wrapper from the cloned source checkout
# (packaging/shared/ inside the repo it builds), so the AUR repo itself
# carries only the recipe. The READMEs stay in this repo:
cp /path/to/packaging/aur/PKGBUILD .
cp /path/to/packaging/aur/submit/kappastream-git/.gitignore .

# Generate .SRCINFO (AUR indexes from this, not the PKGBUILD):
makepkg --printsrcinfo > .SRCINFO

git add .gitignore PKGBUILD .SRCINFO
git commit -m "Initial import: kappastream-git <version>"
git push origin master
```

Within a minute the package appears at `https://aur.archlinux.org/packages/kappastream-git`.

### `kappastream-bin`

Needs a published release tarball (attached to a GitHub release) so
`PKGBUILD-bin`'s `source=()` resolves. After attaching the tarball from
`build-release-tarball.sh` to the release:

```bash
git clone ssh://aur@aur.archlinux.org/kappastream-bin.git
cd kappastream-bin
cp /path/to/packaging/aur/PKGBUILD-bin PKGBUILD   # AUR expects the file named PKGBUILD
# bump the sha256sums entry to the published tarball's hash (makepkg -g prints it)
makepkg --printsrcinfo > .SRCINFO
git add PKGBUILD .SRCINFO
git commit -m "Initial import: kappastream-bin <version>"
git push origin master
```

## Updating on a new release

1. Tag the release in the source repo (`git tag v<version>`) — `pkgver()`
   derives from `git describe`, so the tag alone moves the -git pkgver.
2. In the AUR repo: update the `PKGBUILD` (bump `pkgrel` to 1, adjust anything that changed), regenerate `.SRCINFO`, commit, push.

## Notes

- **Runtime dep: `streamlink`** is in `depends=`, so `makepkg -si` / `yay` pulls it
  automatically. Users who installed without deps must `pacman -S streamlink` themselves.
- **App ID:** the metainfo uses `io.github.kappy7777.kappastream` (the desktop file carries no
  app ID — its name, icon and StartupWMClass stay `kappastream`). AUR does not verify domain
  ownership; the io.github form is also the one Flathub verifies through the GitHub account
  (see `packaging/flatpak/`).
- **The desktop file is native** (`Exec=kappastream`, no AppImage runtime) — it matches
  the binary the PKGBUILD installs to `/usr/bin/kappastream`.
