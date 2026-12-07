import React from 'react';
import './Dossiers.css';

const ICON = { ok: '✓', alerte: '!', erreur: '✕' };

/** Résultat des contrôles (formats et concordance avec les pièces lues). */
export default function ControlesDossier({ controles, onFocusField }) {
  if (!controles?.length) return null;
  const nbProblemes = controles.filter((c) => c.niveau !== 'ok').length;
  return (
    <section className="form-section controles" aria-label="Contrôles du dossier">
      <h3>
        Contrôles avant génération{' '}
        <span className={nbProblemes ? 'controles-count warn' : 'controles-count'}>
          {nbProblemes ? `${nbProblemes} point(s) à vérifier` : 'tout est cohérent'}
        </span>
      </h3>
      <ul>
        {controles.map((c, i) => (
          <li key={i} className={`controle-${c.niveau}`}>
            <span className="controle-icon" aria-hidden="true">{ICON[c.niveau]}</span>
            <span>
              {c.message}
              {c.field && (
                <>
                  {' '}
                  <button type="button" className="link-button" onClick={() => onFocusField(...c.field.split('.'))}>
                    Voir le champ
                  </button>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      {nbProblemes > 0 && <p className="controles-note">Ces points n’empêchent pas la génération : vérifiez-les avant de faire signer.</p>}
    </section>
  );
}
