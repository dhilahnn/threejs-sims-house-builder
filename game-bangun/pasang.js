// Memasang atap, pintu, jendela, dan pagar dari struktur.js ke kelas Rumah.
// Cukup `import './bangun/pasang.js';` di utama.js. Data lama tetap jalan:
// 'tembok', 'jendela', 'pintu', 'lengkung' di d.dinding dan { ada, warna } di d.atap.
//
// Data baru:
//   d.atap = { ada, warna, gaya: 'limas' | 'pelana' | 'datar', kemiringan: .5-1.6, arah: 'x' | 'z', jendela: [{ sisi, geser, lebar }] }
//   d.atap.dormer = { n: 0-4, sisi: 'dua' | 'depan' | 'belakang' }: jendela atap yang menyesuaikan diri saat rumah berubah (tanpa d.atap.jendela)
//   d.dinding[k].t = salah satu kunci BUKAAN atau PAGAR
//   jenis selebar 2 m memakai sel k, dan sel berikutnya (x + 1 untuk 'h', z + 1 untuk 'v') diberi t: 'sambung'
import * as THREE from 'three';
import { KAV } from '../dunia.js';
import { Rumah, TL, TD, TEB, POLA_DINDING } from '../rumah.js';
import { atap, segmen, lebarSegmen, sayapAtap, pisahRumah, BUKAAN, PAGAR } from './struktur.js';

export const LAMA = { jendela: 'jendela_silang', pintu: 'pintu_kayu', lengkung: 'lengkung_kecil' };
const jenis = t => LAMA[t] ?? t;
const kode = p => (POLA_DINDING[p] || [10])[0];
const urai = k => { const [t, x, z] = k.split(','); return [t, +x, +z]; };
export const berikut = k => { const [t, x, z] = urai(k); return t === 'h' ? `h,${x + 1},${z}` : `v,${x},${z + 1}`; };
export const lebarJenis = t => lebarSegmen(jenis(t));
export const iniPagar = t => t in PAGAR;
export const sebelum = k => { const [t, x, z] = urai(k); return t === 'h' ? `h,${x - 1},${z}` : `v,${x},${z - 1}`; };
/** Jenis yang benar-benar digambar: pasangan 2 m yang tinggal separuh menjadi tembok biasa. */
export function jenisDi(D, k) { const t = jenis(D[k].t); if (t === 'sambung') return D[sebelum(k)] && lebarJenis(D[sebelum(k)].t) === 2 ? t : 'tembok'; return lebarSegmen(t) === 2 && D[berikut(k)]?.t !== 'sambung' ? 'tembok' : t; }

/** Pasang jenis t di dinding k; mengembalikan false bila yang selebar 2 m tidak muat. */
export function pasangJenis(dinding, k, t) {
  const lama = dinding[k]; if (!lama) return false;
  if (jenisDi(dinding, k) === 'sambung') k = sebelum(k);
  const n = berikut(k);
  if (lebarJenis(t) === 2 && (!dinding[n] || iniPagar(dinding[n].t) || lebarJenis(dinding[n].t) === 2 || BUKAAN[jenis(dinding[n].t)]?.pintu || (dinding[n].t === 'sambung' && lebarJenis(dinding[k].t) !== 2))) return false;
  if (dinding[n]?.t === 'sambung' && lebarJenis(dinding[k].t) === 2) dinding[n].t = 'tembok';
  dinding[k].t = t; if (lebarJenis(t) === 2) dinding[n].t = 'sambung';
  return true;
}

/** Jendela atap merata di lereng sayap terbesar. 'depan' = selatan atau timur. */
export function dormerRata(sel, { arah, dormer }) {
  if (!dormer?.n || !sel.size) return undefined;
  const r = pisahRumah(sel).map(g => sayapAtap(g)[0]).sort((p, q) => (q.x1 - q.x0) * (q.z1 - q.z0) - (p.x1 - p.x0) * (p.z1 - p.z0))[0], w = r.x1 - r.x0, d = r.z1 - r.z0;
  const datar = (arah ?? (w >= d ? 'x' : 'z')) === 'x', L = datar ? w : d, n = Math.min(dormer.n, Math.floor(L / 2.2)), [depan, belakang] = datar ? ['selatan', 'utara'] : ['timur', 'barat'];
  const sisi = dormer.sisi === 'depan' ? [depan] : dormer.sisi === 'belakang' ? [belakang] : [depan, belakang];
  return sisi.flatMap(s => Array.from({ length: n }, (_, i) => ({ sisi: s, geser: (i + .5) / n * L - L / 2 })));
}

const asli = { cariDalam: Rumah.prototype.cariDalam, perbaruiPandang: Rumah.prototype.perbaruiPandang };
Object.assign(Rumah.prototype, {
  // pagar dan dinding setengah tidak menutup ruangan
  cariDalam() { const d = this.d; this.d = { ...d, dinding: Object.fromEntries(Object.entries(d.dinding).filter(([, w]) => !iniPagar(w.t))) }; try { asli.cariDalam.call(this); } finally { this.d = d; } },
  // alat Atap di Mode Bangun memperlihatkan atapnya
  perbaruiPandang(arah, lihatDalam) { asli.perbaruiPandang.call(this, arah, lihatDalam && !this.tampilAtap); },
  susunAtap() {
    const G = this.mulai(), a = this.d.atap;
    if (a.ada && this.dalam.size) atap({ sel: this.dalam, gaya: a.gaya ?? 'limas', warna: a.warna, kemiringan: a.kemiringan ?? 1, arah: a.arah, jendela: a.jendela ?? dormerRata(this.dalam, a), dinding: this.d.dinding, kodePola: kode, x0: KAV.x0, z0: KAV.z0, dasar: TL + TD, lantai: TL, ke: G });
    this.jadi(G, 'atapM').visible = this.nyalaAtap;
  },
  susunDinding() {
    const G = this.mulai(), D = this.d.dinding, daun = [], puncak = new THREE.Color('#8f7f72');
    for (const k in D) {
      const w = D[k], [arah, x, z] = urai(k), t = jenisDi(D, k); if (t === 'sambung' && !this.potong.has(k)) continue;
      const lebar = lebarSegmen(t), sambung = (i) => { const q = D[arah === 'h' ? `h,${x + i},${z}` : `v,${x},${z + i}`]; return q && (iniPagar(q.t) === iniPagar(t)); };
      const ada = q => D[q] && !iniPagar(D[q].t), ujung = i => { // i: 0 awal, lebar = akhir
        if (sambung(i ? lebar : -1)) return 'sambung'; if (iniPagar(t)) return 'tutup';
        const [p, q] = arah === 'h' ? [`v,${x + i},${z - 1}`, `v,${x + i},${z}`] : [`h,${x - 1},${z + i}`, `h,${x},${z + i}`]; // dinding yang melintang di ujung ini
        return (ada(p) && ada(q)) || (arah === 'v' && (ada(p) || ada(q))) ? 'masuk' : 'tutup'; };
      const X = KAV.x0 + x, Z = KAV.z0 + z, U = [ujung(0), ujung(lebar)], a = [w.a[1], kode(w.a[0])], b = [w.b[1], kode(w.b[0])];
      if (this.potong.has(k) && !iniPagar(t)) { // dinding di depan kamera: tinggal kakinya
        const B = BUKAAN[t === 'sambung' ? jenisDi(D, sebelum(k)) : t], T = TEB / 2;
        const lubang = B?.pintu ? [B.lebar / 2 - B.l / 2 - (t === 'sambung' ? 1 : 0), B.lebar / 2 + B.l / 2 - (t === 'sambung' ? 1 : 0)] : null;
        const kaki = (p, q) => { p = Math.max(p, U[0] === 'tutup' ? -T : 0); q = Math.min(q, 1 + (U[1] === 'tutup' ? T : 0)); if (q - p < .01) return; const f = n => { const s = arah === 'h' ? n[2] : n[0]; return s > 0 ? [new THREE.Color(a[0]), a[1]] : s < 0 ? [new THREE.Color(b[0]), b[1]] : [puncak, 0]; }; if (arah === 'h') this.kotak(G, X + p, TL - .02, Z - T, X + q, TL + .22, Z + T, f, k); else this.kotak(G, X - T, TL - .02, Z + p, X + T, TL + .22, Z + q, f, k); };
        if (lubang) { kaki(-1, lubang[0]); kaki(lubang[1], 2); } else kaki(-1, 2);
        continue;
      }
      const depan = `${x},${z}`, belakang = arah === 'h' ? `${x},${z - 1}` : `${x - 1},${z}`;
      for (const d of segmen(G, { jenis: t, arah, x: X, z: Z, lantai: TL, tinggi: TD, tebal: TEB, a, b, luar: this.dalam.has(belakang) && !this.dalam.has(depan) ? 'a' : 'b', ujung: U, warnaPintu: w.w, warnaPagar: w.w, kunci: k })) daun.push([d, X + (arah === 'h' ? lebar / 2 : 0), Z + (arah === 'h' ? 0 : lebar / 2)]);
    }
    this.jadi(G, 'dindingM');
    this.pintuM?.forEach(p => { p.m.geometry.dispose(); this.g.remove(p.m); });
    this.pintuM = daun.map(([d, x, z]) => { const lama = this._p; this._p = null; const m = this.jadi(d.susunan, '_p'); this._p = lama; m.position.fromArray(d.posisi); m.rotation.y = d.rotasiY; return { m, d, p0: m.position.clone(), g: new THREE.Vector3().fromArray(d.geser), c: new THREE.Vector3(x, TL, z), b: 0 }; });
  },
  kotakDinding() {
    const o = [], D = this.d.dinding;
    for (const k in D) {
      const [arah, x, z] = urai(k), t = jenisDi(D, k), B = BUKAAN[t], n = lebarSegmen(t), X = KAV.x0 + x, Z = KAV.z0 + z;
      if (t === 'sambung') continue;
      const T = (p, q) => o.push(arah === 'h' ? { x: X + (p + q) / 2, z: Z, w: q - p, d: TEB, a: 0 } : { x: X, z: Z + (p + q) / 2, w: TEB, d: q - p, a: 0 });
      if (B?.pintu) { T(-.03, n / 2 - B.l / 2 + .02); T(n / 2 + B.l / 2 - .02, n + .03); } else T(-.03, n + .03);
    }
    return o;
  },
  perbarui(dt, orang) { for (const p of this.pintuM || []) { const dk = orang.some(o => Math.hypot(o.x - p.c.x, o.z - p.c.z) < 1.35); p.b += ((dk ? 1 : 0) - p.b) * Math.min(1, dt * 7); p.m.rotation.y = p.d.rotasiY + p.b * p.d.putar; p.m.position.copy(p.p0).addScaledVector(p.g, p.b); } },
});
