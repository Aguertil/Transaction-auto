import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND_NAME } from '../brand';
import { dossiersApi, STATUTS, statutLabel, statutTone, formatDate } from '../dossiers/api';
import './Dashboard.css';
import '../dossiers/Dossiers.css';
import OffreBanner from '../dossiers/OffreBanner';

const FILTRES = [
  { id: '', label: 'Tous' },
  { id: 'a-completer', label: 'À compléter' },
  { id: 'pret', label: 'Prêts' },
  { id: 'genere', label: 'Générés' },
  { id: 'termine', label: 'Terminés' },
  { id: 'archive', label: 'Archivés' }
];

export default function Dashboard() {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [filtre, setFiltre] = useState('');
  const [dossiers, setDossiers] = useState([]);
  const [compteurs, setCompteurs] = useState({});
  const [parcoursLabels, setParcoursLabels] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (statut) => {
    setLoading(true);
    setError(null);
    try {
      const data = await dossiersApi.list(statut);
      setDossiers(data.dossiers);
      setCompteurs(data.compteurs || {});
    } catch {
      setError('Impossible de charger vos dossiers. Le serveur se réveille peut-être : réessayez dans quelques secondes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(filtre); }, [filtre, load]);
  useEffect(() => {
    dossiersApi.parcours()
      .then((d) => setParcoursLabels(Object.fromEntries(d.parcours.map((p) => [p.id, p.label]))))
      .catch(() => {});
  }, []);

  const supprimer = async (d) => {
    const titre = [d.titre?.acheteur, d.titre?.vehicule].filter(Boolean).join(' · ') || 'ce dossier';
    if (!window.confirm(`Supprimer définitivement le dossier « ${titre} » ?\n\nCette action est irréversible.`)) return;
    try {
      await dossiersApi.remove(d.id);
      load(filtre);
    } catch {
      setError('Suppression impossible. Réessayez dans un instant.');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const enCours = (compteurs['a-completer'] || 0) + (compteurs.pret || 0) + (compteurs.genere || 0);

  return (
    <div className="dashboard-container">
      <header className="dashboard-header">
        <div className="header-inner">
          <h1>{BRAND_NAME}</h1>
          <div className="header-actions">
            <Link to="/" className="btn-link">Accueil</Link>
            {isAdmin() && <Link to="/admin" className="btn-link">Administration</Link>}
            <button onClick={handleLogout} className="btn-logout">Déconnexion</button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        <div className="dossiers-head">
          <div>
            <p className="dossiers-hello">
              Bonjour {user?.accountType === 'pro' && user?.societe?.raisonSociale ? user.societe.raisonSociale : (user?.prenom || '')}
            </p>
            <h2>Mes dossiers de vente</h2>
          </div>
          <Link to="/generate" className="btn-generate-docs">+ Nouveau dossier</Link>
        </div>

        <OffreBanner />

        <div className="dossiers-counters">
          <div><strong>{enCours}</strong><span>en cours</span></div>
          <div><strong>{compteurs['a-completer'] || 0}</strong><span>à compléter</span></div>
          <div><strong>{compteurs.genere || 0}</strong><span>documents générés</span></div>
          <div><strong>{compteurs.termine || 0}</strong><span>ventes terminées</span></div>
        </div>

        <div className="dossiers-filters" role="tablist" aria-label="Filtrer par statut">
          {FILTRES.map((f) => (
            <button
              key={f.id || 'tous'}
              type="button"
              role="tab"
              aria-selected={filtre === f.id}
              className={filtre === f.id ? 'active' : ''}
              onClick={() => setFiltre(f.id)}
            >
              {f.label}
              {f.id && compteurs[f.id] ? <span className="count">{compteurs[f.id]}</span> : null}
            </button>
          ))}
        </div>

        {error && <p className="dossier-error">{error} <button type="button" className="link-button" onClick={() => load(filtre)}>Réessayer</button></p>}

        {loading ? (
          <p className="dossier-loading">Chargement…</p>
        ) : dossiers.length === 0 ? (
          <div className="dossiers-empty">
            <p>{filtre ? `Aucun dossier « ${statutLabel(filtre)} ».` : 'Aucun dossier pour l’instant.'}</p>
            <Link to="/generate" className="btn-generate-docs">Préparer une première vente</Link>
          </div>
        ) : (
          <ul className="dossiers-list">
            {dossiers.map((d) => (
              <li key={d.id} className="dossier-item">
                <Link to={`/generate?dossier=${d.id}`} className="dossier-row">
                  <span className="dossier-main">
                    <strong>{d.titre.acheteur}</strong>
                    <span>{parcoursLabels[d.parcours] || 'Dossier'} · {d.titre.vehicule}</span>
                  </span>
                  {d.titre.immatriculation ? <span className="plaque">{d.titre.immatriculation}</span> : <span />}
                  <span className="dossier-date">{formatDate(d.updatedAt)}</span>
                  <span className={`statut-badge statut-${statutTone(d.statut)}`}>{statutLabel(d.statut)}</span>
                </Link>
                <button
                  type="button"
                  className="dossier-supprimer"
                  onClick={() => supprimer(d)}
                  aria-label={`Supprimer le dossier ${d.titre?.acheteur || ''}`}
                  title="Supprimer le dossier"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="dossiers-legend">
          {STATUTS.slice(0, 4).map((s) => s.label).join(' → ')}
        </p>
      </main>
    </div>
  );
}
