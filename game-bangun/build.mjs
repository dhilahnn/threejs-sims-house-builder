// Bundles struktur.ts into one ES module for the game; `three` stays an import.
// node game-bangun/build.mjs [output file]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'rolldown';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const license = readFileSync(here('../LICENSE'), 'utf8').trim();
// The app's UI text and its indoor-lamp shader patch have no use in the game.
const STUB = `
export const t = (k) => k;
export const ENGLISH = {};
export const getLanguage = () => 'en';
export const OUTSIDE_FACE_ATTRIBUTE = 'outsideFace';
export const maskedLightsChunk = (c) => c;
export const shutOutIndoorLamps = () => {};
export const shutOutIndoorLampsOutside = () => {};
export const shutOutIndoorLampsUnder = () => {};
`;
await build({
  input: here('struktur.ts'),
  external: ['three'],
  treeshake: { moduleSideEffects: false },
  plugins: [
    {
      name: 'stubs',
      resolveId: (id) => (/(^|\/)(i18n|outdoor-lamps)$/.test(id) ? '\0stub' : null),
      load: (id) => (id === '\0stub' ? STUB : null),
    },
  ],
  output: {
    file: process.argv[2] ?? here('dist/struktur.js'),
    format: 'esm',
    minify: { compress: true, mangle: false, codegen: false },
    banner: `/*!\nAtap, dinding, pintu, jendela, dan tangga dari Three.js House Builder\nhttps://github.com/ch-bas/threejs-sims-house-builder\n\n${license}\n*/`,
  },
});
