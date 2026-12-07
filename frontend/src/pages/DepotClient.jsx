import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { BRAND_NAME } from '../brand';
import { depotApi, formatLongDate } from '../dossiers/api';
import '../dossiers/Dossiers.css';
import './DepotClient.css';

const CHAMPS = [
  { key: 'prenom', label: 'Prénom(s)', autoComplete: 'given-name', particulier: true },
  { key: 'nom', label: 'Nom', autoComplete: 'family-name', particulier: true },
  { key: 'raisonSociale', label: 'Raison sociale', autoComplete: 'organization', pro: true },
  { key: 'siret', label: 'SIRET', pro: true, inputMode: 'numeric' },
  { key: 'dateNaissance', label: 'Date de naissance', type: 'date', autoComplete: 'bday', particulier: true },
  { key: 'lieuNaissance', label: 'Lieu de naissance (commune)', particulier: true },
  { key: 'adresse', label: 'Adresse', autoComplete: 'street-address' },
  { key: 'codePostal', label: 'Code postal', autoComplete: 'postal-code', inputMode: 'numeric' },
  { key: 'ville', label: 'Ville', autoComplete: 'address-level2' },
  { key: 'telephone', label: 'Téléphone', type: 'tel', autoComplete: 'tel' },
  { key: 'email', label: 'E-mail', type: 'email', autoComplete: 'email' }
];

/**
 * Page ouverte par l'acheteur depuis le lien envoyé par le vendeur.
 * Pas de compte : le lien secret suffit, il expire au bout de 7 jours.
 */
export default function DepotClient() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [values, setValues] = useState({});
  const [reading, setReading] = useState(false);
  const [readMsg, setReadMsg] = useState(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    document.title = `Vos informations — ${BRAND_NAME}`;
    // app.html (servie pour /depot/*) est déjà en noindex
    depotApi.info(token).then(setInfo).catch((e) => {
      setError(e.response?.status === 404
        ? 'Ce lien n’est plus valable. Demandez un nouveau lien à votre vendeur.'
        : 'Le service est momentanément indisponible. Réessayez dans une minute.');
    });
  }, [token]);

  /** Lecture dès qu'une photo est choisie : rangée par pièce, ou en vrac (« auto »). */
  const lire = async (entries) => {
    if (!entries.length) return;
    setReading(true);
    setReadMsg(null);
    try {
      const form = new FormData();
      entries.forEach(([id, f]) => form.append(id, f));
      const res = await depotApi.lecture(token, form);
      const n = Object.keys(res.champs).length;
      setValues((prev) => ({ ...res.champs, ...Object.fromEntries(Object.entries(prev).filter(([, v]) => v)) }));
      setInfo((prev) => ({ ...prev, pieces: res.pieces }));
      const nonRangees = (res.reconnues || []).filter((r) => !r.pieceId).length;
      setReadMsg([
        n
          ? `${n} information(s) lue(s). Vérifiez-les ci-dessous et corrigez si besoin.`
          : 'Rien n’a pu être lu. Saisissez vos informations à la main.',
        nonRangees ? `${nonRangees} photo(s) non reconnue(s) : réessayez avec une photo plus nette, à plat et sans reflet.` : ''
      ].filter(Boolean).join(' '));
    } catch (e) {
      setReadMsg(e.response?.data?.error || 'Lecture impossible. Saisissez vos informations à la main.');
    } finally {
      setReading(false);
    }
  };

  const envoyer = async (e) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      await depotApi.envoyer(token, values);
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Envoi impossible, réessayez.');
    } finally {
      setSending(false);
    }
  };

  if (error && !info) {
    return <main className="depot"><h1>{BRAND_NAME}</h1><p className="dossier-error">{error}</p></main>;
  }
  if (!info) return <main className="depot"><p className="dossier-loading">Chargement…</p></main>;

  if (sent) {
    return (
      <main className="depot">
        <h1>Merci, c&apos;est envoyé ✓</h1>
        <p>{info.vendeur || 'Votre vendeur'} a bien reçu vos informations pour préparer les papiers du véhicule.</p>
        <button type="button" className="btn-secondary" onClick={() => setSent(false)}>Modifier mes informations</button>
      </main>
    );
  }

  const champs = CHAMPS.filter((c) => (info.acheteurPro ? !c.particulier : !c.pro));

  return (
    <main className="depot">
      <p className="depot-kicker">{BRAND_NAME}</p>
      <h1>Vos informations pour la vente</h1>
      <p className="depot-intro">
        <strong>{info.vendeur || 'Votre vendeur'}</strong> prépare les papiers
        {info.vehicule ? <> du véhicule <strong>{info.vehicule}</strong></> : null}.
        Remplissez vos informations, comme sur votre pièce d&apos;identité. Ce lien est valable jusqu&apos;au {formatLongDate(info.expiresAt)}.
      </p>
      {info.dejaRempli && <p className="depot-note">Des informations ont déjà été envoyées : ce que vous saisissez les remplacera.</p>}

      {info.pieces.length > 0 && (
        <section className="depot-card">
          <h2>1. Prenez vos papiers en photo <span>(facultatif)</span></h2>
          <p>Le formulaire se remplit tout seul. Les photos servent uniquement à la lecture et ne sont pas conservées.</p>
          <ul className="depot-checklist">
            {info.pieces.map((p) => (
              <li key={p.id} className={p.recu ? 'depot-check depot-check--ok' : 'depot-check'}>
                <span>{p.recu ? '✓ ' : ''}{p.label}</span>
                <label className="depot-file-btn">
                  {p.recu ? 'Reprendre' : 'Photo'}
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    capture="environment"
                    hidden
                    disabled={reading}
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) lire([[p.id, f]]); }}
                  />
                </label>
              </li>
            ))}
          </ul>
          <label className={`btn-depot${reading ? ' btn-depot--busy' : ''}`}>
            {reading ? 'Lecture en cours…' : 'Ou envoyez toutes vos photos d’un coup'}
            <input
              type="file"
              accept="image/*,application/pdf"
              multiple
              hidden
              disabled={reading}
              onChange={(e) => {
                const fs = [...(e.target.files || [])].slice(0, 6);
                e.target.value = '';
                lire(fs.map((f) => ['auto', f]));
              }}
            />
          </label>
          {readMsg && <p className="depot-note" aria-live="polite">{readMsg}</p>}
        </section>
      )}

      <form className="depot-card" onSubmit={envoyer}>
        <h2>{info.pieces.length > 0 ? '2. ' : ''}Vérifiez et envoyez</h2>
        {champs.map((c) => (
          <label key={c.key} className="depot-field">
            <span>{c.label}</span>
            <input
              type={c.type || 'text'}
              value={values[c.key] || ''}
              autoComplete={c.autoComplete}
              inputMode={c.inputMode}
              onChange={(e) => setValues((prev) => ({ ...prev, [c.key]: e.target.value }))}
              required={['nom', 'prenom', 'raisonSociale', 'adresse', 'codePostal', 'ville'].includes(c.key)}
            />
          </label>
        ))}
        {error && <p className="dossier-error">{error}</p>}
        <button type="submit" className="btn-depot" disabled={sending}>{sending ? 'Envoi…' : 'Envoyer à mon vendeur'}</button>
        <p className="depot-legal">
          Vos données servent uniquement à établir les documents de cette vente.{' '}
          <a href="/confidentialite">Confidentialité</a>
        </p>
      </form>
    </main>
  );
}
