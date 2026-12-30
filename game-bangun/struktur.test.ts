import { describe, expect, it } from 'vitest';
import { atap, BUKAAN, lebarSegmen, PAGAR, segmen, susunanKosong, petakMaksimal, pisahRumah, sayapAtap, tangga, tinggiPijakan, UKURAN_TANGGA, type BentukTangga, type Susunan } from './struktur';

const kotak = (x0: number, z0: number, x1: number, z1: number) => {
  const s: string[] = [];
  for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) s.push(`${x},${z}`);
  return s;
};
const L = new Set([...kotak(3, 4, 14, 14), ...kotak(14, 8, 17, 14)]);
const T = new Set([...kotak(0, 0, 12, 5), ...kotak(4, 5, 8, 11)]);
const batas = (G: Susunan, i: number) => {
  const v = G.P.filter((_, k) => k % 3 === i);
  return [Math.min(...v), Math.max(...v)] as const;
};
const sah = (G: Susunan) => {
  const n = G.P.length / 3;
  expect(G.N.length).toBe(n * 3);
  expect(G.C.length).toBe(n * 3);
  expect(G.U.length).toBe(n * 3);
  expect(G.K.length).toBe(G.I.length / 3);
  expect(Math.max(...G.I)).toBeLessThan(n);
  expect([...G.P, ...G.N, ...G.C, ...G.U].every(Number.isFinite)).toBe(true);
};

describe('footprints', () => {
  it('splits separate houses and finds the wings of an L and a T', () => {
    expect(pisahRumah([...kotak(0, 0, 3, 3), ...kotak(5, 0, 8, 3)])).toHaveLength(2);
    expect(petakMaksimal(L)).toHaveLength(2);
    expect(sayapAtap(T)).toEqual([
      { x0: 0, z0: 0, x1: 12, z1: 5 },
      { x0: 4, z0: 0, x1: 8, z1: 11 },
    ]);
  });
});

describe('roofs', () => {
  for (const gaya of ['pelana', 'limas', 'datar'] as const) {
    for (const [nama, sel] of [['rectangle', new Set(kotak(0, 0, 6, 9))], ['L', L], ['T', T]] as const) {
      it(`${gaya} covers a ${nama} out to its eaves, above the walls`, () => {
        const G = atap({ sel, gaya, dasar: 5, lantai: 2, x0: -40, z0: 8 });
        sah(G);
        const xs = [...sel].map((k) => Number(k.split(',')[0]));
        const zs = [...sel].map((k) => Number(k.split(',')[1]));
        const [ax, bx] = batas(G, 0);
        const [az, bz] = batas(G, 2);
        expect(Math.abs(ax - (-40 + Math.min(...xs) - 0.35))).toBeLessThan(0.15);
        expect(Math.abs(bx - (-40 + Math.max(...xs) + 1.35))).toBeLessThan(0.15);
        expect(Math.abs(az - (8 + Math.min(...zs) - 0.35))).toBeLessThan(0.15);
        expect(Math.abs(bz - (8 + Math.max(...zs) + 1.35))).toBeLessThan(0.15);
        const [ay, by] = batas(G, 1);
        expect(ay).toBeGreaterThan(4.85);
        expect(by).toBeGreaterThan(gaya === 'datar' ? 5.15 : 6);
        expect(by).toBeLessThan(7.6);
      });
    }
  }

  it('paints gable ends with the outside wall finish of their side', () => {
    const dinding = Object.fromEntries(
      kotak(0, 0, 1, 6).flatMap((k) => {
        const z = k.split(',')[1];
        return [
          [`v,0,${z}`, { a: ['polos', '#ffffff'], b: ['bata', '#ff0000'] }],
          [`v,10,${z}`, { a: ['papan_d', '#00ff00'], b: ['polos', '#ffffff'] }],
        ];
      })
    ) as never;
    const G = atap({ sel: kotak(0, 0, 10, 6), gaya: 'pelana', dinding, kodePola: (p) => (p === 'bata' ? 14 : p === 'papan_d' ? 15 : 10) });
    const pola = (x: number) => new Set(G.U.filter((_, i) => i % 3 === 2 && Math.abs(G.P[i - 2]! - x) < 1e-6 && Math.abs(G.N[i - 2]!) > 0.9));
    expect(pola(0)).toContain(14);
    expect(pola(10)).toContain(15);
  });

  it('adds dormers to a gable', () => {
    const o = { sel: kotak(0, 0, 10, 8), gaya: 'pelana' } as const;
    expect(atap({ ...o, jendela: [{ sisi: 'selatan' }] }).I.length).toBeGreaterThan(atap(o).I.length);
  });
});

describe('stairs', () => {
  for (const bentuk of Object.keys(UKURAN_TANGGA) as BentukTangga[]) {
    for (const cermin of [false, true]) {
      it(`${bentuk}${cermin ? ' mirrored' : ''}: climbs one rise at a time through its hole`, () => {
        const t = tangga({ bentuk, cermin, naik: 2.9 });
        sah(t.susunan);
        expect(t.pijakan).toHaveLength(14);
        t.pijakan.forEach((p, i) => {
          expect(p.top).toBeCloseTo((2.9 / 14) * (i + 1));
          const x = p.outline.reduce((s, q) => s + q[0], 0) / p.outline.length;
          const z = p.outline.reduce((s, q) => s + q[1], 0) / p.outline.length;
          expect(tinggiPijakan(t, x, z)).toBeCloseTo(p.top);
          if (p.top > 0.95) expect(t.lubang.some((l) => x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1)).toBe(true);
        });
        expect(tinggiPijakan(t, 9, 9)).toBeNull();
        // Outward faces: a mirrored stair keeps its winding.
        const { P, N, I } = t.susunan;
        const v = (i: number) => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!] as const;
        for (let i = 0; i < I.length; i += 3) {
          const [a, b, c] = [v(I[i]!), v(I[i + 1]!), v(I[i + 2]!)];
          const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
          const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
          const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]] as const;
          const k = I[i]! * 3;
          expect(n[0] * N[k]! + n[1] * N[k + 1]! + n[2] * N[k + 2]!).toBeGreaterThan(-1e-6);
        }
      });
    }
  }
});

describe('wall segments', () => {
  const dasar = { x: 10, z: 20, lantai: 2, tinggi: 2.75, a: ['#ff0000', 14], b: ['#0000ff', 11], kunci: 'k' } as const;
  for (const jenis of ['tembok', ...Object.keys(BUKAAN), ...Object.keys(PAGAR)] as Array<Parameters<typeof segmen>[1]['jenis']>) {
    it(`${jenis}: stays on its cells in both directions, with side a facing +z or +x`, () => {
      for (const arah of ['h', 'v'] as const) {
        const G = susunanKosong();
        const daun = segmen(G, { ...dasar, a: [...dasar.a], b: [...dasar.b], jenis, arah });
        sah(G);
        const [sepanjang, awal, seberang] = arah === 'h' ? [0, 10, 2] : [2, 20, 0];
        const [p0, p1] = batas(G, sepanjang);
        expect(p0).toBeGreaterThan(awal - 0.08);
        expect(p1).toBeLessThan(awal + lebarSegmen(jenis) + 0.08);
        expect(p0).toBeLessThan(awal + 0.02);
        const [y0, y1] = batas(G, 1);
        expect(y0).toBeCloseTo(1.98);
        expect(y1).toBeCloseTo(jenis in PAGAR ? y1 : 4.75);
        for (let i = 0; i < G.U.length; i += 3) {
          if (G.U[i + 2] === 14) expect(G.N[i + seberang]).toBeCloseTo(1);
          if (G.U[i + 2] === 11) expect(G.N[i + seberang]).toBeCloseTo(-1);
        }
        for (const d of daun) sah(d.susunan);
        expect(daun.length > 0).toBe(jenis.startsWith('pintu'));
      }
    });
  }
});
