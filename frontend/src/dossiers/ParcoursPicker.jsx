import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { dossiersApi, API_URL } from './api';
import './Dossiers.css';

const PARTY = { pro: 'Professionnel', particulier: 'Particulier' };

/**
 * Choix du parcours à la création d'un dossier : une tuile par type de vente,
 * avec le lot de documents et les pièces à réunir.
 */
export default function ParcoursPicker({ onCreated }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(null);
  const [docLabels, setDocLabels] = useState({});

  useEffect(() => {
    dossiersApi.parcours().then(setData).catch(() => setError('Impossible de charger les parcours. Réessayez dans un instant.'));
    axios.get(`${API_URL}/api/documents/available`)
      .then((r) => {
        const all = [...(r.data.free || []), ...(r.data.premium || [])];
        setDocLabels(Object.fromEntries(all.map((d) => [d.type, d.label])));
      })
      .catch(() => {});
  }, []);

  const start = async (parcoursId) => {
    setCreating(parcoursId);
    setError(null);
    try {
      const dossier = await dossiersApi.create({ parcours: parcoursId });
      onCreated(dossier);
    } catch (e) {
      setError(e.response?.data?.error || 'Création du dossier impossible.');
      setCreating(null);
    }
  };

  if (error && !data) return <p className="dossier-error">{error}</p>;
  if (!data) return <p className="dossier-loading">Chargement des parcours…</p>;

  return (
    <div className="parcours-picker">
      <h2>Quelle vente préparez-vous ?</h2>
      <p className="parcours-intro">
        Choisissez le parcours : les bons documents sont cochés d&apos;office et la liste des pièces
        à réunir s&apos;affiche dans le dossier. Tout reste modifiable ensuite.
      </p>
      {error && <p className="dossier-error">{error}</p>}
      <div className="parcours-grid">
        {data.parcours.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`parcours-tile ${p.id === 'libre' ? 'parcours-tile-libre' : ''}`}
            onClick={() => start(p.id)}
            disabled={!!creating}
          >
            <span className="parcours-label">{p.label}</span>
            <span className="parcours-desc">{p.description}</span>
            {p.vendeur && (
              <span className="parcours-parties">
                Vendeur {PARTY[p.vendeur].toLowerCase()} · acheteur {PARTY[p.acheteur].toLowerCase()}
              </span>
            )}
            {p.documents.length > 0 && (
              <span className="parcours-docs">
                {p.documents.length} documents
                {Object.keys(docLabels).length > 0 && (
                  <span className="parcours-docs-list">
                    {p.documents.map((d) => docLabels[d] || d).join(' · ')}
                  </span>
                )}
              </span>
            )}
            <span className="parcours-cta">{creating === p.id ? 'Création…' : 'Commencer →'}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
