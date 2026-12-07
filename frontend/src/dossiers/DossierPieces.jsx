import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { dossiersApi, formatDate } from './api';
import './Dossiers.css';

const SOURCE = { client: 'envoyée par le client', lecture: 'lue automatiquement', garage: 'cochée' };

/**
 * Pièces à réunir pour le parcours + lien à envoyer au client.
 */
export default function DossierPieces({ dossier, parcours, piecesCatalogue, onChange }) {
  const [link, setLink] = useState(null);
  const [qr, setQr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!link) { setQr(null); return; }
    QRCode.toDataURL(link, { margin: 1, width: 220 }).then(setQr).catch(() => setQr(null));
  }, [link]);

  if (!dossier || !parcours || !piecesCatalogue) return null;
  const ids = [...parcours.pieces, ...(parcours.piecesOptionnelles || [])];
  const pieces = dossier.pieces || {};
  const recues = parcours.pieces.filter((id) => pieces[id]?.recu).length;

  const toggle = async (id) => {
    try {
      onChange(await dossiersApi.setPiece(dossier.id, id, !pieces[id]?.recu));
    } catch {
      setError('Mise à jour impossible.');
    }
  };

  const createLink = async () => {
    setBusy(true);
    setError(null);
    try {
      const { token, dossier: d } = await dossiersApi.createLink(dossier.id);
      setLink(`${window.location.origin}/depot/${token}`);
      onChange(d);
    } catch {
      setError('Création du lien impossible.');
    } finally {
      setBusy(false);
    }
  };

  const removeLink = async () => {
    setBusy(true);
    try {
      onChange(await dossiersApi.removeLink(dossier.id));
      setLink(null);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* le lien reste sélectionnable */ }
  };

  const vendeur = dossier.societe?.raisonSociale || 'votre vendeur';
  const message = `Bonjour, pour préparer les papiers de votre véhicule, merci de compléter vos informations ici (lien valable 7 jours) : ${link}`;
  const actif = dossier.lienClient?.actif;

  return (
    <section className="form-section dossier-pieces" aria-label="Pièces du dossier">
      <h3>Pièces à réunir <span className="pieces-count">{recues} / {parcours.pieces.length}</span></h3>
      <p className="pieces-hint">
        Cochez les pièces au fur et à mesure. Celles lues automatiquement ou envoyées par le client se cochent seules.
        Les fichiers ne sont pas conservés : ils servent seulement à préremplir le dossier.
      </p>
      <ul className="pieces-list">
        {ids.map((id) => {
          const p = pieces[id];
          const optional = !parcours.pieces.includes(id);
          return (
            <li key={id} className={p?.recu ? 'recu' : ''}>
              <label>
                <input type="checkbox" checked={!!p?.recu} onChange={() => toggle(id)} />
                <span>
                  {piecesCatalogue[id]?.label || id}
                  {optional && <em> (selon le cas)</em>}
                </span>
              </label>
              {p?.recu && <span className="piece-source">{SOURCE[p.source] || 'reçue'} · {formatDate(p.at)}</span>}
            </li>
          );
        })}
      </ul>

      <div className="lien-client">
        <div>
          <strong>Faire remplir l&apos;acheteur depuis son téléphone</strong>
          <p>
            Il saisit son identité et son adresse, et peut photographier sa pièce d&apos;identité et son
            justificatif de domicile pour remplir le formulaire automatiquement.
          </p>
          {actif && !link && (
            <p className="lien-etat">
              Lien actif jusqu&apos;au {formatDate(dossier.lienClient.expiresAt)}
              {dossier.lienClient.lastUseAt ? ` · utilisé le ${formatDate(dossier.lienClient.lastUseAt)}` : ' · pas encore ouvert'}.
              Pour le revoir, créez-en un nouveau (l&apos;ancien ne marchera plus).
            </p>
          )}
          {error && <p className="dossier-error">{error}</p>}
          <div className="lien-actions">
            <button type="button" className="btn-secondary" onClick={createLink} disabled={busy}>
              {actif ? 'Nouveau lien client' : 'Créer le lien client'}
            </button>
            {actif && (
              <button type="button" className="btn-secondary" onClick={removeLink} disabled={busy}>Désactiver</button>
            )}
          </div>
        </div>
        {link && (
          <div className="lien-share">
            {qr && <img src={qr} alt="QR code du lien client" width="160" height="160" />}
            <input type="text" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Lien client" />
            <div className="lien-actions">
              <button type="button" className="btn-secondary" onClick={copy}>{copied ? 'Copié ✓' : 'Copier'}</button>
              <a className="btn-secondary" href={`sms:?&body=${encodeURIComponent(message)}`}>SMS</a>
              <a className="btn-secondary" href={`mailto:${dossier.client?.email || ''}?subject=${encodeURIComponent(`Vos papiers de vente avec ${vendeur}`)}&body=${encodeURIComponent(message)}`}>E-mail</a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
