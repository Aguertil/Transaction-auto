import React, { useRef, useState } from 'react';
import axios from 'axios';
import { API_URL } from './api';
import { TYPES_LABELS, TYPE_DE_PIECE, sectionPour } from './pieces';

const ACCEPT = 'image/*,.pdf,application/pdf';
const MAX_FICHIERS = 12;

/**
 * Dépôt de plusieurs pièces d'un coup : chaque fichier est reconnu, lu,
 * rangé dans la bonne pièce du dossier, qui est cochée.
 *
 * onLu(documentsLus) : range les documents, les applique au formulaire et
 *   au dossier, et renvoie les documents rangés (pièce et section).
 * onReclasse(doc, ancienPieceId) : un fichier a été rangé ailleurs à la main.
 */
export default function DepotPieces({ pieces = [], piecesCatalogue = {}, onLu, onReclasse }) {
  const [items, setItems] = useState([]); // { id, file, etat, doc }
  const [survol, setSurvol] = useState(false);
  const [erreur, setErreur] = useState(null);
  const inputRef = useRef(null);
  const photoRef = useRef(null);
  const enCours = items.some((i) => i.etat === 'lecture');

  const majItem = (id, patch) =>
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const ajouter = async (fileList) => {
    const files = [...(fileList || [])].slice(0, MAX_FICHIERS);
    if (!files.length) return;
    setErreur(null);
    const nouveaux = files.map((file, n) => ({ id: `${Date.now()}-${n}`, file, etat: 'lecture', doc: null }));
    setItems((prev) => [...prev, ...nouveaux]);

    const form = new FormData();
    files.forEach((f) => form.append('pieces', f));
    try {
      const { data } = await axios.post(`${API_URL}/api/ocr/auto`, form, { timeout: 180000 });
      const docs = data.documents || [];
      const lus = docs.filter((d) => !d.erreur);
      const ranges = (await onLu?.(lus)) || lus;
      let k = 0;
      nouveaux.forEach((item, n) => {
        const doc = docs[n]?.erreur ? docs[n] : ranges[k++];
        majItem(item.id, { etat: docs[n]?.erreur || !doc ? 'erreur' : 'ok', doc });
      });
    } catch (err) {
      nouveaux.forEach((item) => majItem(item.id, { etat: 'erreur' }));
      setErreur(
        err.response?.status === 429
          ? 'Trop de lectures en peu de temps. Réessayez dans quelques minutes.'
          : 'Lecture impossible pour le moment. Vous pouvez cocher les pièces et remplir les champs à la main.'
      );
    }
  };

  /** Le garage corrige la pièce : on relit le fichier avec le bon type si besoin. */
  const reclasser = async (item, pieceId) => {
    const ancien = item.doc?.pieceId || null;
    const typeLecture = TYPE_DE_PIECE[pieceId];
    let doc = { ...(item.doc || {}), pieceId: pieceId || null };
    if (typeLecture) {
      majItem(item.id, { etat: 'lecture' });
      try {
        const form = new FormData();
        form.append(typeLecture, item.file);
        const { data } = await axios.post(`${API_URL}/api/ocr/extract`, form, { timeout: 180000 });
        const lu = data.documents?.[0] || {};
        doc = { ...doc, type: typeLecture, champs: lu.champs || {}, method: lu.method };
      } catch {
        majItem(item.id, { etat: 'erreur' });
        return;
      }
    } else if (pieceId) {
      doc.type = Object.keys(TYPES_LABELS).find((t) => pieceId.startsWith(t)) || doc.type;
    }
    doc.section = typeLecture ? sectionPour(typeLecture, pieceId) : null;
    majItem(item.id, { etat: 'ok', doc });
    onReclasse?.(doc, ancien);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setSurvol(false);
    ajouter(e.dataTransfer.files);
  };

  return (
    <section className="form-section ocr-section depot-pieces">
      <h3>Déposez les pièces du dossier</h3>
      <p className="ocr-hint">
        Carte grise, pièces d’identité, Kbis, justificatif de domicile, contrôle technique, non-gage… Déposez-les
        toutes d’un coup : chaque pièce est reconnue, cochée dans la liste et les champs sont préremplis. Vérifiez-les
        avant de générer.
      </p>

      <div
        className={`depot-zone${survol ? ' depot-zone--survol' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
        onDragLeave={() => setSurvol(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click(); } }}
      >
        <strong>Glissez vos fichiers ici</strong>
        <span>ou cliquez pour les choisir (photos ou PDF, {MAX_FICHIERS} au plus)</span>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => { ajouter(e.target.files); e.target.value = ''; }}
        />
      </div>
      <button type="button" className="btn-depot-photo" onClick={() => photoRef.current?.click()}>
        Prendre une photo
      </button>
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => { ajouter(e.target.files); e.target.value = ''; }}
      />

      {erreur && <p className="depot-erreur">{erreur}</p>}

      {items.length > 0 && (
        <ul className="depot-liste">
          {items.map((item) => {
            const doc = item.doc;
            return (
              <li key={item.id} className={`depot-item depot-item--${item.etat}${item.etat === 'ok' && !doc?.pieceId ? ' depot-item--libre' : ''}`}>
                <span className="depot-item-nom" title={item.file.name}>{item.file.name}</span>
                <span className="depot-item-etat">
                  {item.etat === 'lecture' && 'Lecture…'}
                  {item.etat === 'erreur' && 'Illisible'}
                  {item.etat === 'ok' && (
                    doc?.pieceId
                      ? `✓ ${TYPES_LABELS[doc.type] || doc.type}`
                      : doc?.type && doc.type !== 'autre'
                        ? `${TYPES_LABELS[doc.type]} (pas demandé ici)`
                        : 'Non reconnu'
                  )}
                </span>
                <select
                  aria-label={`Pièce correspondant à ${item.file.name}`}
                  value={doc?.pieceId || ''}
                  disabled={item.etat === 'lecture'}
                  onChange={(e) => reclasser(item, e.target.value)}
                >
                  <option value="">— Ne pas ranger —</option>
                  {pieces.map((id) => (
                    <option key={id} value={id}>{piecesCatalogue[id]?.label || id}</option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      )}
      {enCours && <p className="ocr-hint">Lecture en cours, cela prend quelques secondes par pièce…</p>}
    </section>
  );
}
