/**
 * Roofs, stairs, doors, windows and fences of the house builder for the game "Pulau Senja".
 *
 * The game draws its house as one vertex-coloured mesh per layer, so every
 * function here returns plain arrays in the game's own format (`Susunan`)
 * instead of meshes: positions, normals, linear colours and
 * `U = [u, v, pattern code]` for the game's wall and roof shader.
 * Cells are the game's 1 m lot cells, keyed 'x,z'.
 */
import * as THREE from 'three';
import { DOOR_LEAF_NAME, DOOR_LEAF_PARTS } from '../components/room-organizer/lib/door-swing';
import { stairSteps, stairwellParts, type StairStep } from '../components/room-organizer/lib/stairs';
import { buildDoor, buildStairs, buildWindow } from '../components/room-organizer/three/builders/builders-structure';
import { WALL_FACE_PARTS } from '../components/room-organizer/three/reveals';
import { buildRoof } from '../components/room-organizer/three/roof';
import type { DormerSpec, FurnitureItem, OpeningStyle, RoofSpec, StairsShape, WallId } from '../components/room-organizer/lib/types';

export interface Susunan {
  P: number[];
  N: number[];
  C: number[];
  U: number[];
  I: number[];
  K: string[];
}

export type GayaAtap = 'pelana' | 'limas' | 'datar';
export type Sisi = 'utara' | 'selatan' | 'timur' | 'barat';
export type BentukTangga = 'lurus' | 'putar' | 'L' | 'U';

export interface JendelaAtap {
  /** Lereng tempatnya berdiri; harus lereng, bukan ujung segitiga. */
  sisi: Sisi;
  lebar?: number;
  /** Geser dari tengah sayap utama (meter). */
  geser?: number;
  tinggi?: number;
  mundur?: number;
  /** Warna dinding jendela atap. */
  warna?: string;
}

/** Dinding game: `a` menghadap +z / +x, `b` menghadap -z / -x; masing-masing [pola, warna]. */
export type DindingGame = Record<string, { a: [string, string]; b: [string, string] }>;

export interface OpsiAtap {
  /** Sel yang diatapi, kunci 'x,z' (this.dalam di rumah.js). */
  sel: Iterable<string>;
  gaya?: GayaAtap;
  warna?: string;
  /** 0.5 landai sampai 1.6 curam; 1 bawaan. */
  kemiringan?: number;
  /** Arah bubungan atap pelana; tanpa ini mengikuti sisi terpanjang. */
  arah?: 'x' | 'z';
  /** Hanya untuk atap pelana. */
  jendela?: JendelaAtap[];
  /** Dinding game, supaya ujung segitiga pelana memakai cat dinding luarnya. */
  dinding?: DindingGame;
  /** Nama pola ke kode shader (kodePola di rumah.js). */
  kodePola?: (pola: string) => number;
  /** Sudut kavling dan tinggi puncak dinding di dunia. */
  x0?: number;
  z0?: number;
  dasar?: number;
  /** Tinggi lantai: awal pola dinding. */
  lantai?: number;
  /** Isi ke susunan yang sudah ada. */
  ke?: Susunan;
}

export interface Petak {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const OVERHANG = 0.35;
const KODE_GENTENG = 20;
const KREM = '#fbf3e4';
/** Stand-in colours the builders are given, to tell their parts apart afterwards. */
const TANDA = { genteng: '#808080', north: '#010101', south: '#020202', east: '#030303', west: '#040404' } as const;
const SISI: Record<Sisi, WallId> = { utara: 'north', selatan: 'south', timur: 'east', barat: 'west' };

export const susunanKosong = (): Susunan => ({ P: [], N: [], C: [], U: [], I: [], K: [] });

const luas = (r: Petak) => (r.x1 - r.x0) * (r.z1 - r.z0);

/** Groups of cells that touch by a side: each gets its own roof. */
export function pisahRumah(sel: Iterable<string>): Array<Set<string>> {
  const sisa = new Set(sel);
  const hasil: Array<Set<string>> = [];
  for (const awal of sisa) {
    const grup = new Set([awal]);
    const antre = [awal];
    sisa.delete(awal);
    for (let k = antre.pop(); k !== undefined; k = antre.pop()) {
      const [x = 0, z = 0] = k.split(',').map(Number);
      for (const t of [`${x + 1},${z}`, `${x - 1},${z}`, `${x},${z + 1}`, `${x},${z - 1}`]) {
        if (!sisa.delete(t)) continue;
        grup.add(t);
        antre.push(t);
      }
    }
    hasil.push(grup);
  }
  return hasil;
}

/** Every maximal rectangle of a cell set, the largest first. */
export function petakMaksimal(sel: ReadonlySet<string>): Petak[] {
  const xs = [...sel].map((k) => Number(k.split(',')[0]));
  const zs = [...sel].map((k) => Number(k.split(',')[1]));
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const calon: Petak[] = [];
  // For each band of rows, the maximal runs of columns filled in all of them.
  for (let a = minZ; a <= maxZ; a++) {
    const penuh = new Set<number>();
    for (let x = minX; x <= maxX; x++) penuh.add(x);
    for (let b = a; b <= maxZ && penuh.size; b++) {
      for (const x of penuh) if (!sel.has(`${x},${b}`)) penuh.delete(x);
      for (let x = minX; x <= maxX; x++) {
        if (!penuh.has(x) || penuh.has(x - 1)) continue;
        let e = x;
        while (penuh.has(e + 1)) e++;
        calon.push({ x0: x, z0: a, x1: e + 1, z1: b + 1 });
      }
    }
  }
  const memuat = (p: Petak, q: Petak) => p !== q && p.x0 <= q.x0 && p.z0 <= q.z0 && p.x1 >= q.x1 && p.z1 >= q.z1;
  return calon.filter((q) => !calon.some((p) => memuat(p, q))).sort((p, q) => luas(q) - luas(p) || p.z0 - q.z0 || p.x0 - q.x0);
}

/** The fewest maximal rectangles, picked greedily, that cover the cells. */
export function sayapAtap(sel: ReadonlySet<string>): Petak[] {
  const semua = petakMaksimal(sel);
  const sisa = new Set(sel);
  const hasil: Petak[] = [];
  while (sisa.size) {
    let pilih: Petak | undefined;
    let terbanyak = 0;
    for (const r of semua) {
      let n = 0;
      for (let x = r.x0; x < r.x1; x++) for (let z = r.z0; z < r.z1; z++) if (sisa.has(`${x},${z}`)) n++;
      if (n > terbanyak) [pilih, terbanyak] = [r, n];
    }
    if (!pilih) break;
    for (let x = pilih.x0; x < pilih.x1; x++) for (let z = pilih.z0; z < pilih.z1; z++) sisa.delete(`${x},${z}`);
    hasil.push(pilih);
  }
  return hasil;
}

/** The corner missing from an exact L, or undefined. */
function sudutL(sel: ReadonlySet<string>, kotak: Petak): { corner: 'nw' | 'ne' | 'sw' | 'se'; width: number; depth: number } | undefined {
  const hilang: Array<[number, number]> = [];
  for (let x = kotak.x0; x < kotak.x1; x++) for (let z = kotak.z0; z < kotak.z1; z++) if (!sel.has(`${x},${z}`)) hilang.push([x, z]);
  if (!hilang.length) return undefined;
  const xs = hilang.map(([x]) => x);
  const zs = hilang.map(([, z]) => z);
  const h = { x0: Math.min(...xs), x1: Math.max(...xs) + 1, z0: Math.min(...zs), z1: Math.max(...zs) + 1 };
  if (luas(h) !== hilang.length) return undefined;
  const utara = h.z0 === kotak.z0;
  const selatan = h.z1 === kotak.z1;
  const barat = h.x0 === kotak.x0;
  const timur = h.x1 === kotak.x1;
  if (utara === selatan || barat === timur) return undefined;
  return { corner: `${utara ? 'n' : 's'}${barat ? 'w' : 'e'}`, width: h.x1 - h.x0, depth: h.z1 - h.z0 };
}

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const nm = new THREE.Matrix3();

type Cat = (warna: string, normal: THREE.Vector3, mesh: THREE.Mesh) => [THREE.Color, number] | null;

/** Bake a built group into the arrays; `cat` gives each triangle its colour and pattern, or null to leave it out. */
function panggang(G: Susunan, akar: THREE.Object3D, kunci: string, lantai: number, cat: Cat): void {
  akar.updateMatrixWorld(true);
  akar.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mesh = o as THREE.Mesh;
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const urut = g.index;
    const jumlah = urut ? urut.count : pos.count;
    const bahan = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const grup = Array.isArray(mesh.material) && g.groups.length ? g.groups : [{ start: 0, count: jumlah, materialIndex: 0 }];
    const cermin = mesh.matrixWorld.determinant() < 0;
    nm.getNormalMatrix(mesh.matrixWorld);
    for (const { start, count, materialIndex = 0 } of grup) {
      const m = bahan[materialIndex] as THREE.MeshStandardMaterial;
      const warna = `#${m.color.getHexString()}`;
      const akhir = Math.min(jumlah, start + count);
      for (let i = start; i + 2 < akhir; i += 3) {
        const o0 = G.P.length / 3;
        const titik: Array<[THREE.Vector3, THREE.Vector3]> = [];
        for (let k = 0; k < 3; k++) {
          const q = urut ? urut.getX(i + k) : i + k;
          titik.push([
            v.fromBufferAttribute(pos, q).applyMatrix4(mesh.matrixWorld).clone(),
            n.fromBufferAttribute(nor, q).applyMatrix3(nm).normalize().clone(),
          ]);
        }
        const muka = titik[0]![1].clone().add(titik[1]![1]).add(titik[2]![1]).normalize();
        const hasil = cat(warna, muka, mesh);
        if (!hasil) continue;
        const [c, pola] = hasil;
        for (const [p, q] of titik) {
          G.P.push(p.x, p.y, p.z);
          G.N.push(q.x, q.y, q.z);
          G.C.push(c.r, c.g, c.b);
          G.U.push(...uv(p, muka, lantai, pola), pola);
        }
        G.I.push(o0, o0 + (cermin ? 2 : 1), o0 + (cermin ? 1 : 2));
        G.K.push(kunci);
      }
    }
  });
}

/** World-aligned metres, so overlapping coplanar slopes carry the same tiles; v runs up a roof's slope. */
function uv(p: THREE.Vector3, muka: THREE.Vector3, lantai: number, pola: number): [number, number] {
  const mendatar = Math.abs(muka.x) > Math.abs(muka.z) ? p.z : p.x;
  if (Math.abs(muka.y) > 0.99) return [p.x, p.z];
  const lereng = pola === KODE_GENTENG ? Math.sqrt(Math.max(1e-4, 1 - muka.y * muka.y)) : 1;
  return [mendatar, (p.y - lantai) / lereng];
}

/** Free what the builders made; nothing of theirs was ever drawn. */
function buang(akar: THREE.Object3D): void {
  akar.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
  });
}

/** The commonest outside finish along one side of a wing, as [pattern, colour]. */
function catSisi(dinding: DindingGame | undefined, r: Petak, sisi: WallId): [string, string] | undefined {
  if (!dinding) return undefined;
  const hitung = new Map<string, { n: number; cat: [string, string] }>();
  const mendatar = sisi === 'north' || sisi === 'south';
  const garis = sisi === 'north' ? r.z0 : sisi === 'south' ? r.z1 : sisi === 'west' ? r.x0 : r.x1;
  for (let i = mendatar ? r.x0 : r.z0; i < (mendatar ? r.x1 : r.z1); i++) {
    const w = dinding[mendatar ? `h,${i},${garis}` : `v,${garis},${i}`];
    if (!w) continue;
    const cat = sisi === 'south' || sisi === 'east' ? w.a : w.b;
    const lama = hitung.get(cat.join());
    if (lama) lama.n++;
    else hitung.set(cat.join(), { n: 1, cat });
  }
  return [...hitung.values()].sort((a, b) => b.n - a.n)[0]?.cat;
}

/** A side wing's far end stops under the main ridge, so it doesn't show a second gable on the opposite wall. */
function potongDiBubungan(r: Petak, utama: Petak, sumbu: 'x' | 'z', sumbuUtama: 'x' | 'z'): Petak {
  if (sumbu === sumbuUtama) return r;
  const hasil = { ...r };
  if (sumbu === 'z') {
    const tengah = (utama.z0 + utama.z1) / 2;
    if (r.z0 === utama.z0 && r.z1 > utama.z1) hasil.z0 = tengah + OVERHANG;
    if (r.z1 === utama.z1 && r.z0 < utama.z0) hasil.z1 = tengah - OVERHANG;
  } else {
    const tengah = (utama.x0 + utama.x1) / 2;
    if (r.x0 === utama.x0 && r.x1 > utama.x1) hasil.x0 = tengah + OVERHANG;
    if (r.x1 === utama.x1 && r.x0 < utama.x0) hasil.x1 = tengah - OVERHANG;
  }
  return hasil;
}

/** A hip roof with a ridge over one rectangle, all slopes alike: the union over an L or T is its hip roof. */
function limas(r: Petak, dasar: number, lereng: number): THREE.Group {
  const [x0, x1, z0, z1] = [r.x0 - OVERHANG, r.x1 + OVERHANG, r.z0 - OVERHANG, r.z1 + OVERHANG];
  const h = Math.min(x1 - x0, z1 - z0) / 2;
  const y = dasar + h * lereng;
  const A = [x0, dasar, z0], B = [x1, dasar, z0], C = [x1, dasar, z1], D = [x0, dasar, z1];
  const E = [x0 + h, y, z0 + h], F = [x1 - h, y, z1 - h];
  const datarX = x1 - x0 >= z1 - z0;
  // North, east, south, west, then the soffit.
  const segitiga = datarX
    ? [A, E, F, A, F, B, B, F, C, C, F, E, C, E, D, D, E, A]
    : [A, E, B, B, E, F, B, F, C, C, F, D, D, F, E, D, E, A];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...segitiga, A, B, C, A, C, D].flat(), 3));
  g.computeVertexNormals();
  const grup = new THREE.Group();
  const atap = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: TANDA.genteng }));
  atap.name = 'Roof';
  grup.add(atap);
  // Fascia boards; the pair along x runs over the corners.
  const lis = new THREE.MeshStandardMaterial({ color: KREM });
  for (const [cx, cz, w, d] of [
    [(x0 + x1) / 2, z0, x1 - x0 + 0.1, 0.1],
    [(x0 + x1) / 2, z1, x1 - x0 + 0.1, 0.1],
    [x0, (z0 + z1) / 2, 0.1, z1 - z0 - 0.1],
    [x1, (z0 + z1) / 2, 0.1, z1 - z0 - 0.1],
  ] as const) {
    const papan = new THREE.Mesh(new THREE.BoxGeometry(w, 0.13, d), lis);
    papan.name = 'Fascia';
    papan.position.set(cx, dasar - 0.01, cz);
    grup.add(papan);
  }
  return grup;
}

/** The roof over the inside cells, ready for `jadi(G, 'atapM')`. */
export function atap(opsi: OpsiAtap): Susunan {
  const { gaya = 'pelana', warna = '#b5533c', kemiringan = 1, dinding, x0 = 0, z0 = 0, dasar = 0, lantai = 0 } = opsi;
  const kode = opsi.kodePola ?? (() => 0);
  const G = opsi.ke ?? susunanKosong();
  const genteng = new THREE.Color(warna);
  const krem = new THREE.Color(KREM);
  const pitch = Math.min(1.6, Math.max(0.5, Number.isFinite(kemiringan) ? kemiringan : 1));

  const catAtap =
    (ujung: (sisi: WallId) => [string, string] | undefined): Cat =>
    (asal, muka, mesh) => {
      const milikJendela = mesh.parent?.userData.dormerId !== undefined || mesh.userData.dormerId !== undefined;
      if (milikJendela) return asal === tandaAtapJendela ? [genteng, muka.y > 0.05 && muka.y < 0.99 ? KODE_GENTENG : 0] : [new THREE.Color(asal), 0];
      if (mesh.name !== 'Roof') return [krem, 0];
      if (muka.y > 0.05) return [genteng, gaya === 'datar' ? 0 : KODE_GENTENG];
      if (muka.y > -0.05) {
        const sisi = (['north', 'south', 'east', 'west'] as const).find((s) => TANDA[s] === asal);
        const cat = sisi && ujung(sisi);
        if (cat) return [new THREE.Color(cat[1]), kode(cat[0])];
      }
      return [krem, 0];
    };

  for (const rumah of pisahRumah(opsi.sel)) {
    if (gaya === 'limas') {
      const semua = petakMaksimal(rumah);
      const setengah = Math.max(...semua.map((r) => Math.min(r.x1 - r.x0, r.z1 - r.z0) / 2 + OVERHANG));
      const lereng = Math.min(0.9, 2.2 / setengah) * pitch;
      for (const r of semua) {
        const grup = limas(r, dasar, lereng);
        grup.position.set(x0, 0, z0);
        panggang(G, grup, 'atap', lantai, catAtap(() => undefined));
        buang(grup);
      }
      continue;
    }

    const sayap = sayapAtap(rumah);
    const utama = sayap[0];
    if (!utama) continue;
    const kotak = {
      x0: Math.min(...sayap.map((r) => r.x0)),
      x1: Math.max(...sayap.map((r) => r.x1)),
      z0: Math.min(...sayap.map((r) => r.z0)),
      z1: Math.max(...sayap.map((r) => r.z1)),
    };
    const l = opsi.jendela?.length ? undefined : sudutL(rumah, kotak);
    const bagian = l ? [kotak] : sayap;
    const sumbuUtama = opsi.arah ?? (utama.x1 - utama.x0 >= utama.z1 - utama.z0 ? 'x' : 'z');
    const setengah = (r: Petak, s: 'x' | 'z') => (s === 'x' ? r.z1 - r.z0 : r.x1 - r.x0) / 2 + OVERHANG;
    const lerengUtama = Math.min(1, 2.5 / setengah(utama, sumbuUtama)) * pitch;

    bagian.forEach((asli, i) => {
      const sumbu = i === 0 ? sumbuUtama : asli.x1 - asli.x0 >= asli.z1 - asli.z0 ? 'x' : 'z';
      const r = i === 0 || gaya === 'datar' ? asli : potongDiBubungan(asli, utama, sumbu, sumbuUtama);
      const sp = setengah(r, sumbu);
      const spec: RoofSpec = {
        style: gaya === 'datar' ? 'flat' : 'gable',
        color: TANDA.genteng,
        // One slope for every wing, as the main one's.
        pitch: i === 0 ? pitch : (lerengUtama * sp) / Math.min(2.5, sp),
        ridge: sumbu,
      };
      if (l && !opsi.arah) delete spec.ridge;
      if (i === 0 && gaya === 'pelana' && opsi.jendela?.length) {
        spec.dormers = opsi.jendela.map((j, nomor): DormerSpec => ({
          id: `atap${nomor}`,
          side: SISI[j.sisi],
          width: j.lebar ?? 1.6,
          offset: j.geser ?? 0,
          window: true,
          color: j.warna ?? KREM,
          ...(j.tinggi !== undefined ? { height: j.tinggi } : {}),
          ...(j.mundur !== undefined ? { setback: j.mundur } : {}),
        }));
      }
      const grup = new THREE.Group();
      buildRoof(THREE as never, {
        scene: grup as unknown as THREE.Scene,
        width: r.x1 - r.x0,
        depth: r.z1 - r.z0,
        baseY: dasar,
        spec,
        cutout: l,
        gableWalls: { colors: TANDA },
      });
      grup.position.set(x0 + (r.x0 + r.x1) / 2, 0, z0 + (r.z0 + r.z1) / 2);
      panggang(G, grup, 'atap', lantai, catAtap((sisi) => (l ? sayap.map((s) => catSisi(dinding, s, sisi)).find(Boolean) : catSisi(dinding, asli, sisi))));
      buang(grup);
    });
  }
  return G;
}

/** `darkenHex(TANDA.genteng, 0.15)` as a material's colour: the dormers' own little roofs. */
const tandaAtapJendela = `#${new THREE.Color('rgb(109, 109, 109)').getHexString()}`;

export interface OpsiTangga {
  bentuk?: BentukTangga;
  /** Ukuran jejak (meter); tanpa ini memakai ukuran bawaan bentuknya. */
  lebar?: number;
  panjang?: number;
  /** Tinggi yang dinaiki: tinggi dinding plus tebal lantai atas. */
  naik: number;
  /** Berbelok ke arah sebaliknya. */
  cermin?: boolean;
  warna?: string;
  ke?: Susunan;
}

const BENTUK: Record<BentukTangga, { stairsShape: StairsShape; width: number; depth: number }> = {
  lurus: { stairsShape: 'straight', width: 1, depth: 3.6 },
  putar: { stairsShape: 'winder', width: 2, depth: 2.4 },
  L: { stairsShape: 'l-landing', width: 3, depth: 3 },
  U: { stairsShape: 'u-landing', width: 2, depth: 3 },
};
export const UKURAN_TANGGA: Readonly<Record<BentukTangga, { lebar: number; panjang: number }>> = Object.fromEntries(
  Object.entries(BENTUK).map(([k, b]) => [k, { lebar: b.width, panjang: b.depth }])
) as Record<BentukTangga, { lebar: number; panjang: number }>;

export interface Tangga {
  /** Geometri di kerangka tangga: tengah di (0,0), kaki di sisi -z, mulai dari y = 0. */
  susunan: Susunan;
  /** Tiap anak tangga dari bawah: garis tepi [x, z] dan tinggi permukaannya. */
  pijakan: StairStep[];
  /** Lubang lantai atas, satu atau dua kotak di kerangka yang sama. */
  lubang: Petak[];
}

function itemTangga(o: OpsiTangga): FurnitureItem {
  const b = BENTUK[o.bentuk ?? 'lurus'];
  return { id: 'tangga', type: 'stairs', name: 'tangga', width: o.lebar ?? b.width, depth: o.panjang ?? b.depth, height: o.naik, stairsShape: b.stairsShape } as unknown as FurnitureItem;
}

export function tangga(o: OpsiTangga): Tangga {
  const item = itemTangga(o);
  const grup = buildStairs({ THREE: THREE as never, item, hasCollision: false, baseColor: o.warna ?? '#c98d5a', opacity: 1 });
  if (o.cermin) grup.scale.x = -1;
  const susunan = o.ke ?? susunanKosong();
  panggang(susunan, grup, 'tangga', 0, (warna) => [new THREE.Color(warna), 0]);
  buang(grup);
  const s = o.cermin ? -1 : 1;
  return {
    susunan,
    pijakan: stairSteps(item, o.naik).map((p) => ({ top: p.top, outline: p.outline.map(([x, z]): [number, number] => [x * s, z]) })),
    lubang: stairwellParts(item, o.naik).map((p) => ({
      x0: p.centerX * s - p.width / 2,
      x1: p.centerX * s + p.width / 2,
      z0: p.centerZ - p.depth / 2,
      z1: p.centerZ + p.depth / 2,
    })),
  };
}

/** Height of the tread under a point of the stair's frame, or null beside the stair. */
export function tinggiPijakan(t: Pick<Tangga, 'pijakan'>, x: number, z: number): number | null {
  let hasil: number | null = null;
  for (const { outline, top } of t.pijakan) {
    let tanda = 0;
    let dalam = true;
    for (let i = 0; i < outline.length && dalam; i++) {
      const [ax, az] = outline[i]!;
      const [bx, bz] = outline[(i + 1) % outline.length]!;
      const c = (bx - ax) * (z - az) - (bz - az) * (x - ax);
      if (Math.abs(c) < 1e-9) continue;
      if (tanda && Math.sign(c) !== tanda) dalam = false;
      tanda = Math.sign(c);
    }
    if (dalam && (hasil === null || top > hasil)) hasil = top;
  }
  return hasil;
}

// ---------------------------------------------------------------------------
// Walls with doors and windows, half walls and fences
// ---------------------------------------------------------------------------

interface Bukaan {
  nama: string;
  pintu: boolean;
  gaya: OpeningStyle;
  /** Lebar dinding yang dipakai (sel). */
  lebar: 1 | 2;
  /** Lebar, tinggi, dan tinggi ambang lubangnya (meter). */
  l: number;
  t: number;
  y: number;
}

const J = (nama: string, gaya: OpeningStyle, lebar: 1 | 2, l: number, t: number, y: number): Bukaan => ({ nama, pintu: false, gaya, lebar, l, t, y });
const P = (nama: string, gaya: OpeningStyle, lebar: 1 | 2, l: number, t = 2.15): Bukaan => ({ nama, pintu: true, gaya, lebar, l, t, y: 0 });

export const BUKAAN = {
  jendela_silang: J('Jendela silang', 'standard', 1, 0.8, 1.2, 0.95),
  jendela_tinggi: J('Jendela tinggi', 'tall', 1, 0.8, 1.95, 0.3),
  jendela_bulat: J('Jendela bulat', 'round', 1, 0.8, 0.8, 1.2),
  jendela_lengkung: J('Jendela lengkung', 'arched', 1, 0.84, 1.6, 0.6),
  jendela_geser_naik: J('Jendela geser naik', 'sash', 1, 0.84, 1.55, 0.65),
  jendela_atas: J('Jendela atas', 'strip', 2, 1.8, 0.45, 1.7),
  jendela_daun: J('Jendela daun ganda', 'casement', 2, 1.4, 1.25, 0.9),
  jendela_besar: J('Jendela besar', 'fixed', 2, 1.8, 1.7, 0.5),
  jendela_kupu: J('Jendela berdaun kayu', 'shuttered', 2, 0.9, 1.25, 0.9),
  pintu_kayu: P('Pintu kayu', 'single', 1, 0.9),
  pintu_kaca: P('Pintu kaca', 'glazed', 1, 0.9),
  pintu_ganda: P('Pintu ganda', 'double', 2, 1.6),
  pintu_prancis: P('Pintu prancis', 'french', 2, 1.6),
  pintu_geser: P('Pintu geser kaca', 'sliding', 2, 1.84),
  pintu_utama: P('Pintu utama berkaca samping', 'sidelights', 2, 1.6),
  lengkung_kecil: P('Lengkungan kecil', 'arch', 1, 0.94, 2.3),
  lengkung_besar: P('Lengkungan besar', 'arch', 2, 1.8, 2.4),
} as const satisfies Record<string, Bukaan>;
export type JenisBukaan = keyof typeof BUKAAN;

export const PAGAR = {
  setengah: { nama: 'Dinding setengah', tinggi: 1.05 },
  pagar_kayu: { nama: 'Pagar kayu', tinggi: 0.95 },
  pagar_silang: { nama: 'Pagar silang', tinggi: 1 },
  pagar_besi: { nama: 'Pagar besi', tinggi: 1.05 },
} as const;
export type JenisPagar = keyof typeof PAGAR;

export type Ujung = 'sambung' | 'tutup' | 'masuk';

export interface OpsiSegmen {
  jenis: 'tembok' | JenisBukaan | JenisPagar;
  /** 'h' sejajar x, 'v' sejajar z, seperti kunci dinding game. */
  arah: 'h' | 'v';
  /** Ujung segmen dengan koordinat terkecil, di dunia. */
  x: number;
  z: number;
  /** Tinggi lantai dan tinggi dinding. */
  lantai: number;
  tinggi: number;
  tebal?: number;
  /** Cat sisi a (+z / +x) dan b (-z / -x): [warna, kode pola]. */
  a: [string, number];
  b: [string, number];
  /** Sisi yang menghadap luar rumah; daun jendela kayu dan gagang mengikutinya. */
  luar?: 'a' | 'b';
  /**
   * Ujung awal dan akhir: 'sambung' (bawaan) bertemu segmen segaris, 'tutup'
   * maju setengah tebal dan ditutup, 'masuk' berhenti di muka dinding lain.
   */
  ujung?: [Ujung, Ujung];
  warnaPintu?: string;
  warnaKusen?: string;
  warnaKaca?: string;
  warnaPagar?: string;
  kunci: string;
}

/** Bagian pintu yang bergerak; geometri di kerangka porosnya sendiri. */
export interface DaunPintu {
  susunan: Susunan;
  posisi: [number, number, number];
  rotasiY: number;
  /** Radian ditambahkan ke rotasiY saat terbuka penuh; 0 untuk pintu geser. */
  putar: number;
  /** Pergeseran di dunia saat terbuka penuh. */
  geser: [number, number, number];
}

export const lebarSegmen = (jenis: OpsiSegmen['jenis']): 1 | 2 => (jenis in BUKAAN ? BUKAAN[jenis as JenisBukaan].lebar : 1);

/** Append `S`, moved by `m`, to `G`, with world-aligned pattern coordinates. */
function pindah(G: Susunan, S: Susunan, m: THREE.Matrix4, lantai: number): void {
  const o = G.P.length / 3;
  nm.getNormalMatrix(m);
  for (let i = 0; i < S.P.length; i += 3) {
    v.fromArray(S.P, i).applyMatrix4(m);
    n.fromArray(S.N, i).applyMatrix3(nm).normalize();
    const pola = S.U[i + 2]!;
    G.P.push(v.x, v.y, v.z);
    G.N.push(n.x, n.y, n.z);
    G.U.push(...uv(v, n, lantai, pola), pola);
  }
  for (const c of S.C) G.C.push(c);
  for (const i of S.I) G.I.push(o + i);
  for (const k of S.K) G.K.push(k);
}

type CatMuka = (muka: THREE.Vector3) => [THREE.Color, number] | null;

/** A box between two corners, painted by face. */
function balok(G: Susunan, kunci: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, cat: CatMuka, putarZ = 0): void {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.rotation.z = putarZ;
  panggang(G, m, kunci, 0, (_, muka) => cat(muka));
  buang(m);
}

function pagar(G: Susunan, jenis: JenisPagar, o: OpsiSegmen, sisi: CatMuka): void {
  const t = PAGAR[jenis].tinggi;
  const w = new THREE.Color(o.warnaPagar ?? (jenis === 'pagar_besi' ? '#3f4a4a' : '#fbf3e4'));
  const cat: CatMuka = () => [w, 0];
  const B = (x0: number, x1: number, y0: number, y1: number, d: number, putar = 0) => balok(G, o.kunci, x0, x1, y0, y1, -d / 2, d / 2, cat, putar);
  if (jenis === 'setengah') {
    const tebal = o.tebal ?? 0.13;
    const [e0, e1, tutup0, tutup1] = ujung(o);
    balok(G, o.kunci, e0, e1, -0.02, t - 0.05, -tebal / 2, tebal / 2, (m) => ((m.x < -0.5 && !tutup0) || (m.x > 0.5 && !tutup1) ? null : sisi(m)));
    balok(G, o.kunci, e0 - 0.02, e1 + 0.02, t - 0.05, t, -tebal / 2 - 0.04, tebal / 2 + 0.04, () => [new THREE.Color(o.warnaKusen ?? KREM), 0]);
    return;
  }
  const tiang = jenis === 'pagar_besi' ? 0.05 : 0.09;
  for (const x of [-0.5, 0.5]) B(x - tiang / 2, x + tiang / 2, -0.02, t + 0.05, tiang);
  if (jenis === 'pagar_kayu') {
    for (const y of [0.25, 0.68]) B(-0.5, 0.5, y, y + 0.07, 0.035);
    for (let i = 0; i < 5; i++) {
      const x = -0.4 + i * 0.2;
      B(x - 0.05, x + 0.05, 0.08, t - 0.1, 0.06);
      // The pointed tip: a small square standing on its corner.
      const r = 0.05 / Math.SQRT2;
      B(x - r, x + r, t - 0.1 - r, t - 0.1 + r, 0.058, Math.PI / 4);
    }
  } else if (jenis === 'pagar_silang') {
    B(-0.5, 0.5, t - 0.08, t, 0.08);
    B(-0.5, 0.5, 0.12, 0.18, 0.05);
    const tengah = (0.18 + t - 0.08) / 2;
    const naik = t - 0.26;
    const panjang = Math.hypot(0.91, naik);
    for (const s of [1, -1]) balok(G, o.kunci, -panjang / 2, panjang / 2, tengah - 0.025, tengah + 0.025, s > 0 ? -0.022 : -0.018, s > 0 ? 0.022 : 0.018, cat, s * Math.atan2(naik, 0.91));
  } else {
    B(-0.5, 0.5, t - 0.04, t, 0.05);
    B(-0.5, 0.5, 0.1, 0.13, 0.03);
    for (let i = 1; i < 8; i++) B(-0.5 + i / 8 - 0.009, -0.5 + i / 8 + 0.009, 0.13, t - 0.04, 0.018);
  }
}

/** The segment's local ends: how far each runs, and whether it is capped. */
function ujung(o: OpsiSegmen): [number, number, boolean, boolean] {
  const h = lebarSegmen(o.jenis) / 2;
  const e = (o.tebal ?? 0.13) / 2;
  const [awal, akhir] = o.ujung ?? ['sambung', 'sambung'];
  // A 'v' wall is a turned 'h' wall: its first end is local +x.
  const [kiri, kanan] = o.arah === 'h' ? [awal, akhir] : [akhir, awal];
  const maju = (u: Ujung) => (u === 'tutup' ? e : u === 'masuk' ? -e : 0);
  return [-h - maju(kiri), h + maju(kanan), kiri === 'tutup', kanan === 'tutup'];
}

/**
 * One wall segment at full height, added to `G`: the painted wall round the
 * opening, its frame and glass, or a half wall or fence. Returns the door
 * leaves, which move and so stay out of the merged wall.
 */
export function segmen(G: Susunan, o: OpsiSegmen): DaunPintu[] {
  const lebar = lebarSegmen(o.jenis);
  const tebal = o.tebal ?? 0.13;
  const S = susunanKosong();
  const daun: DaunPintu[] = [];
  const krem = new THREE.Color(KREM);
  const [A, B] = [new THREE.Color(o.a[0]), new THREE.Color(o.b[0])];
  // An end turns the corner in the outside finish.
  const samping: [THREE.Color, number] = o.luar === 'a' ? [A, o.a[1]] : [B, o.b[1]];
  const sisi: CatMuka = (m) => (m.z > 0.5 ? [A, o.a[1]] : m.z < -0.5 ? [B, o.b[1]] : Math.abs(m.y) > 0.5 ? [krem, 0] : samping);
  const posisi = new THREE.Vector3(o.x + (o.arah === 'h' ? lebar / 2 : 0), o.lantai, o.z + (o.arah === 'h' ? 0 : lebar / 2));
  const rotasi = o.arah === 'h' ? 0 : Math.PI / 2;
  const M = new THREE.Matrix4().makeRotationY(rotasi).setPosition(posisi);

  if (o.jenis in PAGAR) {
    pagar(S, o.jenis as JenisPagar, o, sisi);
    pindah(G, S, M, o.lantai);
    return daun;
  }

  const [e0, e1, tutup0, tutup1] = ujung(o);
  // Only a closed end shows its cap: a hidden one would glint through the seam
  // as a hairline. The pieces overlap by a millimetre for the same reason.
  const buka = (x0: number, x1: number, cat: CatMuka): CatMuka => (m) => {
    if (m.x < -0.5 && !(tutup0 && x0 === e0)) return null;
    if (m.x > 0.5 && !(tutup1 && x1 === e1)) return null;
    return cat(m);
  };
  const lebih = 0.001;
  const tembok = (x0: number, x1: number, y0: number, y1: number) =>
    balok(S, o.kunci, x0 - lebih, x1 + lebih, y0, y1, -tebal / 2, tebal / 2, buka(x0, x1, (m) => (m.y < -0.5 || (m.y > 0.5 && y1 < o.tinggi) ? null : sisi(m))));
  const lis = (x0: number, x1: number) => balok(S, o.kunci, x0 - lebih, x1 + lebih, 0, 0.09, -tebal / 2 - 0.012, tebal / 2 + 0.012, buka(x0, x1, () => [krem, 0]));
  if (o.jenis === 'tembok') {
    tembok(e0, e1, -0.02, o.tinggi);
    lis(e0, e1);
    pindah(G, S, M, o.lantai);
    return daun;
  }

  const j: Bukaan = BUKAAN[o.jenis as JenisBukaan];
  const h = j.l / 2;
  tembok(e0, -h, -0.02, o.tinggi);
  tembok(h, e1, -0.02, o.tinggi);
  tembok(-h, h, j.y + j.t, o.tinggi);
  if (j.y > 0) {
    tembok(-h, h, -0.02, j.y);
    lis(e0, e1);
  } else {
    lis(e0, -h);
    lis(h, e1);
  }

  const kaca = o.warnaKaca ?? '#bfe3e6';
  const kusen = new THREE.Color(o.warnaKusen ?? KREM);
  const item = { id: 'b', type: j.pintu ? 'door' : 'window', name: '', width: j.l, height: j.t, depth: tebal + 0.05, sillHeight: j.y, openingStyle: j.gaya } as unknown as FurnitureItem;
  const warnaPintu = j.gaya === 'arch' ? (o.warnaKusen ?? KREM) : (o.warnaPintu ?? '#a86c43');
  const isi = (j.pintu ? buildDoor : buildWindow)({ THREE: THREE as never, item, hasCollision: false, baseColor: j.pintu ? warnaPintu : kaca, opacity: 1 });
  // Shutters are built on the wall's centre plane; stand them on its face.
  for (const b of isi.children) if (WALL_FACE_PARTS.get(b) === 'shutters') b.position.z = -tebal / 2;
  // The builders face outdoors on -z.
  const balik = o.luar === 'a' ? Math.PI : 0;
  const cat: Cat = (warna) => {
    if (warna === '#f5f5f5' || warna === '#e6e6e6') return [kusen, 0];
    return [new THREE.Color(warna === '#90caf9' ? kaca : warna), 0];
  };
  const bagianDaun: THREE.Object3D[] = [];
  isi.traverse((b) => void (b.name === DOOR_LEAF_NAME && bagianDaun.push(b)));
  for (const d of bagianDaun) {
    const { sign = 1, slide = 0 } = DOOR_LEAF_PARTS.get(d) ?? {};
    const pos = d.position.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rotasi + balik).add(posisi);
    const geser = new THREE.Vector3(slide, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotasi + balik);
    d.removeFromParent();
    d.position.set(0, 0, 0);
    const susunan = susunanKosong();
    panggang(susunan, d, o.kunci, 0, cat);
    buang(d);
    // Hinged leaves open indoors, towards the builder's +z.
    daun.push({ susunan, posisi: pos.toArray(), rotasiY: rotasi + balik, putar: slide ? 0 : -sign * (Math.PI / 2), geser: geser.toArray() });
  }
  isi.rotation.y = balik;
  panggang(S, isi, o.kunci, 0, cat);
  buang(isi);
  pindah(G, S, M, o.lantai);
  return daun;
}
