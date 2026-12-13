# kappastream-git — AUR submission staging

The staged snapshot of the `kappastream-git` AUR package (the build-from-source
variant). This package is **published** at
https://aur.archlinux.org/packages/kappastream-git — the next update push sends
the files staged here.

Contents:
- `PKGBUILD` — byte-identical copy of `../../PKGBUILD` (`packaging/aur/PKGBUILD`,
  the source of truth for `-git`). Edit that file, then re-copy it here;
  `scripts/check-versions.sh` fails CI while the two differ.
- `.SRCINFO` — **regenerate before pushing** (see below).
- `.gitignore` — keeps makepkg output out of the AUR repo.
- `README.md` — these maintainer notes. They stay in this repo and are never
  pushed to the AUR.

This is a VCS package: `source=()` is
`kappastream::git+https://github.com/kappy7777/kappastream`,
`sha256sums=('SKIP')` (integrity comes from the git transport), and `pkgver()`
derives the version from `git describe` at build time, so the committed `pkgver`
here is only a snapshot.

## Before pushing to the AUR

1. **Regenerate `.SRCINFO`** (re-run makepkg on an Arch host to be safe):
   ```
   makepkg --printsrcinfo > .SRCINFO
   ```

## Update

```
git clone ssh://aur@aur.archlinux.org/kappastream-git.git
cd kappastream-git
cp /path/to/here/{PKGBUILD,.SRCINFO,.gitignore} .
git add PKGBUILD .SRCINFO .gitignore
git commit -m "Update to <version>"
git push
```

One time only: earlier pushes added `README.md` to the AUR repo. If
`git ls-files` still lists it, remove it with `git rm README.md` before
committing.

The package already exists on the AUR; pushes update it in place.

## Notes / things to consider

- **`options=('!lto')`** — makepkg's default `-flto=auto` turns the C objects
  aws-lc-sys builds into GCC LTO objects. rustc links through its bundled lld,
  which cannot read them, so every `aws_lc_*` symbol ends up undefined. Turning
  off LTO alone fixes that; makepkg's other flags stay set (the CFLAGS
  hardening for the C code the `-sys` crates build, and the RUSTFLAGS frame
  pointers).
- **Downloads happen in `prepare()`** (`cargo fetch --locked`, `npm ci`);
  `build()` runs `npm run build` and `cargo build --frozen`, which never touch
  the network.
- **The license installs to `/usr/share/licenses/kappastream-git/`**
  (`${pkgname}`, the same convention as `-bin`).
- **`pkgrel` only changes the version AUR helpers compare.** The committed
  `pkgver` is a snapshot: makepkg rewrites it from `pkgver()` at build time and
  resets `pkgrel` to 1, so a built package always ends in `-1`, and a `pkgrel`
  bump only reaches installs whose version sorts below the published one.
- **`gst-libav` is in `depends=`** for parity with `kappastream-bin` and the
  deb/rpm bundles: `avdec_h264` (Twitch is H.264) isn't pulled in by
  `webkit2gtk-4.1`, so without `gst-libav` streams play audio + black video.
- `pkgver()` derives the version from the latest `v<version>` tag reachable
  from `HEAD` (run `git tag` in the source repo to see the current set). Without
  one it falls back to `r<count>.<hash>`, which sorts below tagged versions.
