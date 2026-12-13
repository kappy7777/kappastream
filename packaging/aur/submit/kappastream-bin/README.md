# kappastream-bin — AUR submission staging

The staged snapshot of the `kappastream-bin` AUR package (the prebuilt binary
variant). This package is **published** at
https://aur.archlinux.org/packages/kappastream-bin — the next update push sends
the files staged here.

Contents:
- `PKGBUILD` — byte-identical copy of `../../PKGBUILD-bin`
  (`packaging/aur/PKGBUILD-bin`, the source of truth for `-bin`). Edit that
  file, then re-copy it here; `scripts/check-versions.sh` fails CI while the
  two differ.
- `.SRCINFO` — **regenerate before pushing** (see below).
- `README.md` — these maintainer notes. They stay in this repo and are never
  pushed to the AUR.

## Before pushing to the AUR

1. **Regenerate `.SRCINFO`** (re-run makepkg to be safe):
   ```
   makepkg --printsrcinfo > .SRCINFO
   ```

## Update

```
git clone ssh://aur@aur.archlinux.org/kappastream-bin.git
cd kappastream-bin
cp /path/to/here/{PKGBUILD,.SRCINFO} .
git add PKGBUILD .SRCINFO
git commit -m "Update to <version>"
git push
```

If `git ls-files` in the AUR clone lists `README.md`, remove it with
`git rm README.md` before committing.

The package already exists on the AUR; pushes update it in place.

## Notes

- **`options=('!debug')`** — the release binary carries a symbol table but no
  debug info and no sources, so users with `debug` enabled in makepkg.conf no
  longer get a `kappastream-bin-debug` package. The file list and dependencies
  stay the same; the only byte difference is that the binary no longer carries
  a `.gnu_debuglink` section pointing at that debug file, so adding it needed
  no `pkgrel` bump.
