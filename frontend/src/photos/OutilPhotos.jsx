import { useCallback, useEffect, useRef, useState } from 'react';
import { dessiner } from './rendu.js';

const COTE_MAX = 2400;
const MAX_PHOTOS = 20;
const PLAQUES = [['flouter', 'Flouter'], ['masquer', 'Cacher'], ['laisser', 'Laisser']];
const FONDS = [['aucun', 'D’origine'], ['studio', 'Studio'], ['blanc', 'Blanc'], ['sombre', 'Sombre']];
let compteur = 0;

async function ouvrir(fichier) {
  const brut = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
  const k = Math.min(1, COTE_MAX / Math.max(brut.width, brut.height));
  if (k === 1) return brut;
  const petit = await createImageBitmap(brut, { resizeWidth: Math.round(brut.width * k), resizeHeight: Math.round(brut.height * k), resizeQuality: 'high' });
  brut.close();
  return petit;
}

/** Une file unique vers le worker ; celui-ci n'est créé qu'à la première photo. */
function useMoteur() {
  const ref = useRef(null);
  useEffect(() => () => ref.current?.worker.terminate(), []);
  return useCallback(async (action, image) => {
    if (!ref.current) {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      const attentes = new Map();
      worker.onmessage = ({ data }) => {
        const a = attentes.get(data.id);
        attentes.delete(data.id);
        if (data.erreur) a?.rejeter(new Error(data.erreur)); else a?.resoudre(data);
      };
      worker.onerror = () => { for (const a of attentes.values()) a.rejeter(new Error('Moteur indisponible')); attentes.clear(); worker.terminate(); ref.current = null; };
      ref.current = { worker, attentes };
    }
    const copie = await createImageBitmap(image);
    const { worker, attentes } = ref.current;
    compteur += 1;
    const id = compteur;
    return new Promise((resoudre, rejeter) => {
      attentes.set(id, { resoudre, rejeter });
      worker.postMessage({ id, action, image: copie }, [copie]);
    });
  }, []);
}

const enregistrer = (canvas, nom) => new Promise((fini) => {
  canvas.toBlob((blob) => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${nom}-annonce.jpg` });
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); fini(); }, 400);
  }, 'image/jpeg', 0.92);
});

function Photo({ photo, reglages, modifier, retirer }) {
  const canvas = useRef(null);
  const trace = useRef(null);
  const [ajout, setAjout] = useState(false);
  const [cadre, setCadre] = useState(null);
  useEffect(() => { if (canvas.current) dessiner(canvas.current, photo, reglages); }, [photo, reglages]);

  const position = (e) => {
    const r = canvas.current.getBoundingClientRect();
    const borne = (v) => Math.min(1, Math.max(0, v));
    return { x: borne((e.clientX - r.left) / r.width), y: borne((e.clientY - r.top) / r.height) };
  };
  const rect = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), l: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  const debut = (e) => { if (ajout) { e.currentTarget.setPointerCapture(e.pointerId); trace.current = position(e); } };
  const bouge = (e) => { if (trace.current) setCadre(rect(trace.current, position(e))); };
  const fin = (e) => {
    if (!trace.current) return;
    const z = rect(trace.current, position(e));
    trace.current = null; setCadre(null);
    if (z.l > 0.008 && z.h > 0.005) { modifier(photo.id, (p) => ({ zones: [...p.zones, z] })); setAjout(false); }
  };

  const n = photo.zones.length;
  const attenteFond = reglages.decor !== 'aucun' && !photo.masque && !photo.erreurFond;
  let etat = '';
  if (photo.analyse) etat = 'Recherche de la plaque…';
  else if (attenteFond) etat = 'Découpe du véhicule, jusqu’à une minute…';
  else if (photo.erreurFond) etat = 'Le fond n’a pas pu être changé. Réessayez dans un instant.';
  else if (photo.erreur) etat = 'La recherche automatique a échoué. Entourez la plaque vous-même.';
  else if (reglages.plaque !== 'laisser') etat = n === 0 ? 'Aucune plaque trouvée. S’il y en a une, entourez-la.' : n === 1 ? '1 zone cachée. Vérifiez la photo.' : `${n} zones cachées. Vérifiez la photo.`;

  return (
    <li className="photo">
      <div className={`photo-cadre${ajout ? ' photo-ajout' : ''}`}>
        <canvas ref={canvas} role="img" aria-label={`Aperçu de ${photo.nom}`} onPointerDown={debut} onPointerMove={bouge} onPointerUp={fin} onPointerCancel={() => { trace.current = null; setCadre(null); }} />
        {cadre && <span className="photo-trace" style={{ left: `${cadre.x * 100}%`, top: `${cadre.y * 100}%`, width: `${cadre.l * 100}%`, height: `${cadre.h * 100}%` }} />}
      </div>
      <p className="photo-etat" role="status">{ajout ? 'Tracez un rectangle sur la zone à cacher.' : etat}</p>
      <div className="photo-actions">
        <button type="button" className="ac-btn ac-btn-accent" disabled={photo.analyse || attenteFond} onClick={() => enregistrer(canvas.current, photo.nom)} data-umami-event="photo-telecharger">Télécharger</button>
        <button type="button" onClick={() => setAjout(!ajout)} aria-pressed={ajout} disabled={reglages.plaque === 'laisser'}>{ajout ? 'Annuler' : 'Entourer une zone'}</button>
        {n > 0 && <button type="button" onClick={() => modifier(photo.id, (p) => ({ zones: p.zones.slice(0, -1) }))}>Retirer la dernière zone</button>}
        <button type="button" onClick={() => retirer(photo.id)}>Supprimer</button>
      </div>
    </li>
  );
}

export default function OutilPhotos() {
  const [photos, setPhotos] = useState([]);
  const [reglages, setReglages] = useState({ plaque: 'flouter', decor: 'aucun' });
  const [message, setMessage] = useState('');
  const [survol, setSurvol] = useState(false);
  const lancer = useMoteur();
  const enCours = useRef(new Set());
  const modifier = useCallback((id, f) => setPhotos((l) => l.map((p) => (p.id === id ? { ...p, ...f(p) } : p))), []);

  const ajouter = async (fichiers) => {
    const choix = [...fichiers].slice(0, MAX_PHOTOS - photos.length);
    const refus = [];
    if (fichiers.length > choix.length) refus.push(`${MAX_PHOTOS} photos au maximum.`);
    for (const f of choix) {
      try {
        const image = await ouvrir(f);
        compteur += 1;
        const photo = { id: compteur, nom: f.name.replace(/\.[^.]+$/, ''), image, zones: [], masque: null, analyse: true };
        setPhotos((l) => [...l, photo]);
        lancer('plaques', image)
          .then(({ zones }) => modifier(photo.id, (p) => ({ zones: [...zones, ...p.zones], analyse: false })))
          .catch(() => modifier(photo.id, () => ({ analyse: false, erreur: true })));
      } catch { refus.push(`« ${f.name} » n’a pas pu être ouverte : utilisez une photo JPG, PNG ou WebP.`); }
    }
    setMessage(refus.join(' '));
  };

  // Le détourage ne démarre que si un décor est choisi
  useEffect(() => {
    if (reglages.decor === 'aucun') return;
    for (const p of photos) {
      if (p.masque || p.erreurFond || enCours.current.has(p.id)) continue;
      enCours.current.add(p.id);
      lancer('fond', p.image)
        .then(({ opacite, cote, part }) => modifier(p.id, () => (part > 0.02 ? { masque: { opacite, cote } } : { erreurFond: true })))
        .catch(() => modifier(p.id, () => ({ erreurFond: true })))
        .finally(() => enCours.current.delete(p.id));
    }
  }, [photos, reglages.decor, lancer, modifier]);

  const choisir = (cle, valeur) => {
    setReglages((r) => ({ ...r, [cle]: valeur }));
    if (cle === 'decor') setPhotos((l) => l.map((p) => (p.erreurFond ? { ...p, erreurFond: false } : p)));
  };
  const pret = photos.length > 1 && photos.every((p) => !p.analyse && (reglages.decor === 'aucun' || p.masque || p.erreurFond));
  const toutTelecharger = async () => {
    for (const p of photos) {
      const c = document.createElement('canvas');
      dessiner(c, p, reglages);
      await enregistrer(c, p.nom);
    }
  };

  return (
    <section className="photos" aria-label="Outil photo">
      <label
        className={`photos-depot${survol ? ' photos-depot-actif' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
        onDragLeave={() => setSurvol(false)}
        onDrop={(e) => { e.preventDefault(); setSurvol(false); ajouter(e.dataTransfer.files); }}
      >
        <input type="file" accept="image/*" multiple onChange={(e) => { ajouter(e.target.files); e.target.value = ''; }} />
        <strong>Ajouter des photos</strong>
        <span>Jusqu’à {MAX_PHOTOS} photos. Elles restent sur votre appareil.</span>
      </label>
      {message && <p className="photos-erreur" role="alert">{message}</p>}

      <div className="photos-reglages">
        {[['plaque', 'Plaque d’immatriculation', PLAQUES], ['decor', 'Fond de la photo', FONDS]].map(([cle, titre, options]) => (
          <fieldset key={cle}>
            <legend>{titre}</legend>
            {options.map(([v, t]) => (
              <label key={v} className="photos-choix"><input type="radio" name={cle} checked={reglages[cle] === v} onChange={() => choisir(cle, v)} /><span>{t}</span></label>
            ))}
          </fieldset>
        ))}
      </div>
      {reglages.decor !== 'aucun' && <p className="simu-note">La première fois, le changement de fond télécharge 44 Mo : préférez le wifi.</p>}

      {photos.length > 0 && <ul className="photos-liste">{photos.map((p) => <Photo key={p.id} photo={p} reglages={reglages} modifier={modifier} retirer={(id) => setPhotos((l) => l.filter((x) => x.id !== id))} />)}</ul>}
      {photos.length > 1 && <button type="button" className="ac-btn ac-btn-accent" disabled={!pret} onClick={toutTelecharger}>Tout télécharger</button>}
    </section>
  );
}
