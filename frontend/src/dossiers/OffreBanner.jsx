import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { billingApi, formatLongDate } from './api';
import './Dossiers.css';

/** Bandeau de l'offre dans le tableau de bord (rien tant que le paiement n'est pas ouvert). */
export default function OffreBanner() {
  const [o, setO] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const checkout = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('checkout') : null;

  useEffect(() => { billingApi.offre().then(setO).catch(() => {}); }, []);

  const go = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      window.location.href = await fn();
    } catch (e) {
      setError(e.response?.data?.message || e.response?.data?.error || 'Paiement indisponible pour le moment.');
      setBusy(false);
    }
  };

  if (!o || !o.paiementActif) return null;

  if (o.pro) {
    return (
      <div className="offre-banner offre-pro">
        <span>
          <strong>Offre Pro</strong> : dossiers illimités
          {o.expireLe ? ` · renouvellement le ${formatLongDate(o.expireLe)}` : ''}
          {checkout === 'success' ? ' · merci pour votre abonnement !' : ''}
        </span>
        {o.portail && (
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => go(billingApi.portal)}>
            Factures et abonnement
          </button>
        )}
      </div>
    );
  }

  const restants = Math.max(0, o.dossiersGratuitsParMois - o.utilisesCeMois);
  return (
    <div className={`offre-banner ${restants === 0 ? 'offre-epuise' : ''}`}>
      <span>
        <strong>{restants} dossier(s) gratuit(s)</strong> restant(s) ce mois-ci sur {o.dossiersGratuitsParMois}.{' '}
        Offre Pro : dossiers illimités pour {o.prixProHT} € HT/mois. <Link to="/offre-pro">Détails</Link>
      </span>
      <button type="button" className="btn-generate-docs" disabled={busy} onClick={() => go(billingApi.checkout)}>
        {busy ? 'Ouverture…' : 'Passer Pro'}
      </button>
      {error && <p className="dossier-error">{error}</p>}
    </div>
  );
}
