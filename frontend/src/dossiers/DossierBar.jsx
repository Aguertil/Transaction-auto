import React from 'react';
import { statutLabel, statutTone, formatDate } from './api';
import './Dossiers.css';

/**
 * Bandeau du dossier ouvert : étapes, informations manquantes et actions.
 */
export default function DossierBar({ dossier, parcoursLabel, saveState, onStatut, onDuplicate, onDelete, onFocusField }) {
  if (!dossier) return null;
  const manquants = dossier.manquants || [];
  const nbGen = (dossier.generations || []).length;
  const derniere = nbGen ? dossier.generations[nbGen - 1].at : null;
  const statut = dossier.statut;

  const steps = [
    { id: 'donnees', label: 'Informations', done: manquants.length === 0, detail: manquants.length ? `${manquants.length} à compléter` : 'complètes' },
    { id: 'documents', label: 'Documents', done: nbGen > 0, detail: nbGen ? `générés le ${formatDate(derniere)}` : 'pas encore générés' },
    { id: 'termine', label: 'Vente terminée', done: statut === 'termine', detail: statut === 'termine' ? 'clôturée' : 'à clôturer' }
  ];

  return (
    <section className="dossier-bar" aria-label="Suivi du dossier">
      <div className="dossier-bar-head">
        <div>
          <span className="dossier-bar-kicker">{parcoursLabel || 'Dossier'}</span>
          <h2>
            {dossier.titre?.acheteur} · {dossier.titre?.vehicule}
            {dossier.titre?.immatriculation && <span className="plaque">{dossier.titre.immatriculation}</span>}
          </h2>
        </div>
        <span className={`statut-badge statut-${statutTone(statut)}`}>{statutLabel(statut)}</span>
      </div>

      <ol className="dossier-steps">
        {steps.map((s) => (
          <li key={s.id} className={s.done ? 'done' : ''}>
            <span className="step-dot" aria-hidden="true">{s.done ? '✓' : ''}</span>
            <span className="step-label">{s.label}</span>
            <span className="step-detail">{s.detail}</span>
          </li>
        ))}
      </ol>

      {manquants.length > 0 && (
        <div className="dossier-manquants">
          <strong>À compléter :</strong>{' '}
          {manquants.map((m, i) => (
            <React.Fragment key={`${m.section}.${m.field}`}>
              {i > 0 && ', '}
              <button type="button" className="link-button" onClick={() => onFocusField?.(m.section, m.field)}>
                {m.label}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}

      <div className="dossier-actions">
        <span className="save-state" aria-live="polite">{saveState}</span>
        {statut !== 'termine' && nbGen > 0 && (
          <button type="button" className="btn-secondary" onClick={() => onStatut('termine')}>Marquer la vente terminée</button>
        )}
        {(statut === 'termine' || statut === 'archive') && (
          <button type="button" className="btn-secondary" onClick={() => onStatut(null)}>Rouvrir</button>
        )}
        {statut !== 'archive' && (
          <button type="button" className="btn-secondary" onClick={() => onStatut('archive')}>Archiver</button>
        )}
        <button type="button" className="btn-secondary" onClick={onDuplicate} title="Nouveau dossier avec le même vendeur">
          Dupliquer
        </button>
        {onDelete && (
          <button type="button" className="btn-secondary btn-danger" onClick={onDelete}>
            Supprimer
          </button>
        )}
      </div>
    </section>
  );
}
