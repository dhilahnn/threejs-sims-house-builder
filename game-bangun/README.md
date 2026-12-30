# Struktur rumah untuk Pulau Senja

Modul ini memakai kode atap, pintu, jendela, dan tangga dari repo ini untuk game Pulau Senja (Three.js polos, tanpa React).

- `struktur.ts`: fungsi `atap()`, `segmen()` (dinding, bukaan, pagar), dan `tangga()`. Hasilnya larik posisi, normal, warna, dan `[u, v, pola]`, jadi satu mesh per lapisan.
- `pasang.js`: menyambungkannya ke kelas `Rumah` di game. Cukup `import './bangun/pasang.js'`.
- `node game-bangun/build.mjs keluaran.js`: menggabungkan `struktur.ts` menjadi satu modul ES. `three` tetap impor luar, dan lisensi MIT ikut di awal file.
- Tes: `npx vitest run game-bangun`.
