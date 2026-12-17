/**
 * Les modèles tournent ici, dans le navigateur du visiteur : aucune photo n'est envoyée.
 * Plaques : modèle servi par le site. Détourage : fichier de 44 Mo pris sur Hugging Face, puis gardé en cache.
 */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { cadrer, lirePlaques, nettoyerMasque } from './calcul.js';

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
ort.env.wasm.numThreads = 1;

const MODELES = {
  plaques: '/modeles/plaques-640.onnx',
  fond: 'https://huggingface.co/xrds/isnet-general-onnx-int8/resolve/71eff2372ec9c8edbc6ca637ded591423d23b65a/onnx/model_quantized.onnx'
};
const sessions = {};

async function telecharger(url) {
  const cache = await caches.open('photos-modeles-v1').catch(() => null);
  const garde = await cache?.match(url);
  if (garde) return garde.arrayBuffer();
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(`Modèle indisponible (${reponse.status})`);
  if (cache) await cache.put(url, reponse.clone()).catch(() => {});
  return reponse.arrayBuffer();
}

function session(nom) {
  sessions[nom] ??= telecharger(MODELES[nom]).then((b) => ort.InferenceSession.create(b, { executionProviders: ['wasm'] }));
  sessions[nom].catch(() => { delete sessions[nom]; }); // un échec réseau ne bloque pas l'essai suivant
  return sessions[nom];
}

/** Image → tenseur [1, 3, cote, cote], valeurs (pixel / 255 − decalage). */
function tenseur(image, cote, cadre, decalage) {
  const c = new OffscreenCanvas(cote, cote).getContext('2d', { willReadFrequently: true });
  c.fillStyle = 'rgb(114,114,114)';
  c.fillRect(0, 0, cote, cote);
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, cadre.x, cadre.y, cadre.l, cadre.h);
  const { data } = c.getImageData(0, 0, cote, cote);
  const n = cote * cote;
  const t = new Float32Array(3 * n);
  for (let i = 0; i < n; i += 1) for (let k = 0; k < 3; k += 1) t[k * n + i] = data[i * 4 + k] / 255 - decalage;
  return new ort.Tensor('float32', t, [1, 3, cote, cote]);
}

async function plaques(image) {
  const s = await session('plaques');
  const cadre = cadrer(image.width, image.height, 640);
  const r = await s.run({ [s.inputNames[0]]: tenseur(image, 640, cadre, 0) });
  return { zones: lirePlaques(r[s.outputNames[0]].data, cadre, image.width, image.height) };
}

async function fond(image) {
  const s = await session('fond');
  const cote = 1024;
  const r = await s.run({ input: tenseur(image, cote, { x: 0, y: 0, l: cote, h: cote }, 0.5) }, ['output']);
  return { cote, ...nettoyerMasque(r.output.data, cote) };
}

let file = Promise.resolve();
onmessage = ({ data: { id, action, image } }) => {
  file = file.then(async () => {
    try { postMessage({ id, ...(await { plaques, fond }[action](image)) }); }
    catch (e) { postMessage({ id, erreur: e?.message || 'Erreur' }); }
    finally { image.close(); }
  });
};
