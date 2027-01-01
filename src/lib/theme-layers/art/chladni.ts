import type { ArtOut, ArtTheme, Edge } from './types'
import { rng, vid, rowsOf, f1, raised } from './kit'
import type { Box } from '../layout'
// The figures go on where they were when the art is drawn anew.
let elapsed = 0

const seam = raised((_, q) => 3 * q.k)

export const theme: ArtTheme = {
  seam,
  keep: false,
  css: '',
  draw(L) {
    const o: ArtOut = {},
      live = L.play === 'live',
      run = live ? 'running' : 'paused',
      A = '#f0cf8a',
      v = vid(L)
    const figure = (q: Edge) => {
      const g = ['', '']
      ;[5, 4].forEach((n, k) => {
        for (let x = -q.m; x <= q.m; x += 1.15) {
          const a = Math.abs(Math.sin((x / q.m + 1) * 0.5 * n * 3.1416)) * 2.7 * q.k
          for (const s of [-1, 1])
            if (q.R() < 0.72)
              g[k] +=
                `<rect x="${f1(q.cx + x)}" y="${f1(q.y - 3 * q.k + s * a + (q.R() - 0.5) * 1.1)}" width="1" height="1" fill="${q.R() < 0.3 ? '#fff6dc' : A}" opacity="${q.o(0.45 + q.R() * 0.5)}"/>`
        }
      })
      return ['', g[0], g[1]]
    }
    o.back = ''
    // one plate: the window, with the video as its middle. A figure is where it stands still; between two notes the vibration itself is blended, so its lines bend, join and part but never break up, and they run on from bar to bar
    const W = L.W,
      H = L.H,
      C = Math.cos,
      PI = Math.PI,
      st = 5,
      nx = Math.ceil(W / st) + 1,
      ny = Math.ceil(H / st) + 1,
      cx = v.x + v.w / 2,
      cy = v.y + v.h / 2,
      U = Math.max(cx, W - cx),
      V = Math.max(cy, H - cy)
    const MODES = [
      [
        [6, 2, 1],
        [3, 5, 1],
      ],
      [
        [8, 3, 1],
        [2, 6, -1],
      ],
      [
        [5, 6, 1],
        [9, 2, 1],
      ],
      [
        [10, 4, 1],
        [4, 7, -1],
      ],
      [
        [7, 5, 1],
        [3, 8, 0.9],
      ],
      [
        [11, 2, 1],
        [6, 6, 1],
      ],
    ]
    const F = MODES.map((m) => {
      const f = new Float32Array(nx * ny)
      for (const [p, q, c] of m) {
        const X = new Float32Array(nx),
          Y = new Float32Array(ny)
        for (let i = 0; i < nx; i++) X[i] = C((p * PI * (i * st - cx)) / U)
        for (let j = 0; j < ny; j++) Y[j] = C((q * PI * (j * st - cy)) / V) * c
        for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) f[k] += X[i] * Y[j]
      }
      return f
    })
    const sk = new Uint8Array(nx * ny),
      zone = new Uint8Array(nx * ny),
      ins = (b: Box | null, x: number, y: number) =>
        b !== null && x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h
    for (let j = 0, k = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, k++) {
        const x = i * st + st / 2,
          y = j * st + st / 2
        sk[k] = x > v.x + 3 && x < v.x + v.w - 3 && y > v.y + 3 && y < v.y + v.h - 3 ? 1 : 0
        const free =
            L.status !== null && ins(L.status, x, y) && x > L.status.x + L.status.free && y > L.status.y + L.status.low,
          tail = L.side !== null && ins(L.side, x, y) && (L.side.icons || y > L.side.y + L.side.head + L.side.end)
        zone[k] = ins(L.chat, x, y) ? 2 : (ins(L.side, x, y) && !tail) || (ins(L.status, x, y) && !free) ? 1 : 0
      }
    const jobs = [{ id: 'w', w: W, h: H, st, nx, ny, F, sk, zone, seed: 7, f: new Float32Array(nx * ny) }]
    o.back = '' + `<canvas data-ch="w" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px"></canvas>`
    if (L.side) o.rows = rowsOf(L, { line: A, wash: 'rgb(240 207 138/.12)', run, seam, live: figure, T: [15, 15] })
    // one clock for all bars: eight seconds at rest, six on the way; nothing is drawn while at rest
    o.after = (root) => {
      const K = 1.5,
        cs = jobs
          .map((j) => {
            const all = [...root.querySelectorAll<HTMLCanvasElement>(`canvas[data-ch="${j.id}"]`)],
              c = all[0],
              more = all.slice(1)
            const x = c?.getContext('2d')
            if (!c || !x) return null
            for (const m of more) {
              m.width = Math.round(j.w * K)
              m.height = Math.round(j.h * K)
            }
            c.width = Math.round(j.w * K)
            c.height = Math.round(j.h * K)
            return { ...j, c, x, more: more.map((m) => m.getContext('2d')).filter((m) => m !== null) }
          })
          .filter((j) => j !== null)
      const REST = 8,
        MOVE = 6,
        T = REST + MOVE
      let raf = 0,
        last = '',
        acc = elapsed,
        prev = performance.now()
      const OP = [1, 0.58, 0.46]
      const paint = (a: number, b: number, u: number, grain: number) => {
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2
        for (const j of cs) {
          const { x, f } = j,
            A0 = j.F[a],
            B0 = j.F[b]
          for (let k = 0; k < f.length; k++) f[k] = A0[k] + (B0[k] - A0[k]) * e
          const segs: number[][] = [[], [], []]
          for (let r = 0; r < ny - 1; r++)
            for (let i = 0; i < nx - 1; i++) {
              const k = r * nx + i
              if (sk[k]) continue
              const p = f[k],
                q = f[k + 1],
                s = f[k + nx + 1],
                t = f[k + nx],
                m = (p > 0 ? 1 : 0) | (q > 0 ? 2 : 0) | (s > 0 ? 4 : 0) | (t > 0 ? 8 : 0)
              if (m === 0 || m === 15) continue
              const seg = segs[zone[k]],
                X = i * st,
                Y = r * st,
                tp = [X + (st * p) / (p - q), Y],
                rt = [X + st, Y + (st * q) / (q - s)],
                bt = [X + (st * t) / (t - s), Y + st],
                lf = [X, Y + (st * p) / (p - t)]
              const ad = (u1: number[], u2: number[]) => seg.push(u1[0], u1[1], u2[0], u2[1])
              switch (m) {
                case 1:
                case 14:
                  ad(lf, tp)
                  break
                case 2:
                case 13:
                  ad(tp, rt)
                  break
                case 3:
                case 12:
                  ad(lf, rt)
                  break
                case 4:
                case 11:
                  ad(rt, bt)
                  break
                case 6:
                case 9:
                  ad(tp, bt)
                  break
                case 7:
                case 8:
                  ad(lf, bt)
                  break
                case 5:
                  ad(lf, tp)
                  ad(rt, bt)
                  break
                case 10:
                  ad(tp, rt)
                  ad(lf, bt)
              }
            }
          x.setTransform(K, 0, 0, K, 0, 0)
          x.clearRect(0, 0, j.w, j.h)
          x.lineCap = 'round'
          segs.forEach((seg, zi) => {
            const op = OP[zi]
            x.beginPath()
            for (let k = 0; k < seg.length; k += 4) {
              x.moveTo(seg[k], seg[k + 1])
              x.lineTo(seg[k + 2], seg[k + 3])
            }
            x.strokeStyle = A
            x.globalAlpha = op * 0.16
            x.lineWidth = 6
            x.stroke()
            x.globalAlpha = op * (0.72 - 0.34 * grain)
            x.lineWidth = 1.5
            x.stroke()
            if (grain > 0) {
              const rr = rng(j.seed + zi)
              for (let k = 0; k < seg.length; k += 4)
                for (let g = 0; g < 4; g++) {
                  const t = rr(),
                    X = seg[k] + (seg[k + 2] - seg[k]) * t + (rr() + rr() - 1) * 3,
                    Y = seg[k + 1] + (seg[k + 3] - seg[k + 1]) * t + (rr() + rr() - 1) * 3
                  x.globalAlpha = grain * op * (0.35 + 0.65 * rr())
                  x.fillStyle = rr() > 0.8 ? '#fff0cc' : A
                  const z = 0.6 + rr() * 0.9
                  x.fillRect(X, Y, z, z)
                }
            }
          })
          for (const m of j.more) {
            m.clearRect(0, 0, j.c.width, j.c.height)
            m.drawImage(j.c, 0, 0)
          }
        }
      }
      const step = (now: number) => {
        raf = requestAnimationFrame(step)
        if (live && !document.documentElement.hasAttribute('data-layers-paused')) acc += Math.max(0, now - prev) / 1000
        prev = now
        elapsed = acc
        const s = Math.floor(acc / T),
          a = s % 6,
          b = (s + 1) % 6,
          q = acc - s * T,
          u = Math.max(0, (q - REST) / MOVE),
          gr = Math.max(0, Math.min(1, q / 1.2, (REST - q) / 1.2))
        const key = u > 0 ? '' : s + '|' + gr.toFixed(2)
        if (key && key === last) return
        last = key
        paint(a, b, Math.min(1, u), gr)
      }
      raf = requestAnimationFrame(step)
      return () => cancelAnimationFrame(raf)
    }
    return o
  },
}
