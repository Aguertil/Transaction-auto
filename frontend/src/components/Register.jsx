import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { BRAND_NAME } from '../brand';
import PartyTypeToggle from './PartyTypeToggle';
import { usePageMeta } from '../seo/usePageMeta';
import './Auth.css';

export default function Register() {
  usePageMeta({
    title: 'Inscription',
    description: `Créez votre compte ${BRAND_NAME} — documents CERFA et actes de vente inclus.`,
    path: '/register',
    noIndex: true
  });
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    nom: '',
    prenom: '',
    accountType: 'particulier',
    societe: {
      raisonSociale: '',
      siret: '',
      adresse: '',
      codePostal: '',
      ville: '',
      telephone: ''
    }
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSocieteChange = (e) => {
    setFormData({
      ...formData,
      societe: { ...formData.societe, [e.target.name]: e.target.value }
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (formData.password !== formData.confirmPassword) {
      setError('Les mots de passe ne correspondent pas');
      return;
    }

    if (formData.password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères');
      return;
    }

    if (formData.accountType === 'pro' && !formData.societe.raisonSociale.trim()) {
      setError('Indiquez la raison sociale de votre société');
      return;
    }

    setLoading(true);

    const result = await register(
      formData.email,
      formData.password,
      formData.nom,
      formData.prenom,
      {
        accountType: formData.accountType,
        societe: formData.accountType === 'pro' ? formData.societe : undefined
      }
    );
    setLoading(false);

    if (result.success) {
      navigate('/dashboard', { replace: true });
    } else {
      setError(result.error);
    }
  };

  const handleGoogleLogin = () => {
    window.location.href = `${API_URL}/api/auth/google`;
  };

  return (
    <div className="auth-container">
      <div className="auth-card auth-card-wide">
        <h2>Inscription</h2>
        <p className="auth-subtitle">Créez votre compte {BRAND_NAME} — tous les documents inclus</p>

        {error && <div className="error-message">{error}</div>}

        <form onSubmit={handleSubmit}>
          <PartyTypeToggle
            id="account-type"
            label="Type de compte"
            value={formData.accountType}
            onChange={(accountType) => setFormData({ ...formData, accountType })}
          />

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="register-prenom">Prénom</label>
              <input
                id="register-prenom"
                type="text"
                name="prenom"
                autoComplete="given-name"
                value={formData.prenom}
                onChange={handleChange}
                required
                placeholder="Jean"
              />
            </div>

            <div className="form-group">
              <label htmlFor="register-nom">Nom</label>
              <input
                id="register-nom"
                type="text"
                name="nom"
                autoComplete="family-name"
                value={formData.nom}
                onChange={handleChange}
                required
                placeholder="Dupont"
              />
            </div>
          </div>

          {formData.accountType === 'pro' && (
            <div className="pro-fields">
              <div className="form-group">
                <label htmlFor="register-raison">Raison sociale</label>
                <input
                  id="register-raison"
                  type="text"
                  name="raisonSociale"
                  value={formData.societe.raisonSociale}
                  onChange={handleSocieteChange}
                  required
                  placeholder="Garage Dupont SARL"
                />
              </div>
              <div className="form-group">
                <label htmlFor="register-siret">SIRET</label>
                <input
                  id="register-siret"
                  type="text"
                  name="siret"
                  value={formData.societe.siret}
                  onChange={handleSocieteChange}
                  placeholder="14 chiffres"
                />
              </div>
              <div className="form-group">
                <label htmlFor="register-ste-adresse">Adresse société</label>
                <input
                  id="register-ste-adresse"
                  type="text"
                  name="adresse"
                  value={formData.societe.adresse}
                  onChange={handleSocieteChange}
                  placeholder="Adresse"
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="register-ste-cp">Code postal</label>
                  <input
                    id="register-ste-cp"
                    type="text"
                    name="codePostal"
                    value={formData.societe.codePostal}
                    onChange={handleSocieteChange}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="register-ste-ville">Ville</label>
                  <input
                    id="register-ste-ville"
                    type="text"
                    name="ville"
                    value={formData.societe.ville}
                    onChange={handleSocieteChange}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="form-group">
            <label htmlFor="register-email">Email</label>
            <input
              id="register-email"
              type="email"
              name="email"
              autoComplete="email"
              value={formData.email}
              onChange={handleChange}
              required
              placeholder="votre@email.com"
            />
          </div>

          <div className="form-group">
            <label htmlFor="register-password">Mot de passe</label>
            <input
              id="register-password"
              type="password"
              name="password"
              autoComplete="new-password"
              value={formData.password}
              onChange={handleChange}
              required
              placeholder="••••••••"
              minLength="8"
            />
          </div>

          <div className="form-group">
            <label htmlFor="register-confirm-password">Confirmer le mot de passe</label>
            <input
              id="register-confirm-password"
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              value={formData.confirmPassword}
              onChange={handleChange}
              required
              placeholder="••••••••"
            />
          </div>

          <button type="submit" disabled={loading} className="btn-primary" data-umami-event="inscription-envoyee">
            {loading ? 'Inscription...' : 'S\'inscrire'}
          </button>
        </form>

        <div className="auth-divider">
          <span>ou</span>
        </div>

        <button type="button" onClick={handleGoogleLogin} className="btn-google">
          <svg width="20" height="20" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Continuer avec Google
        </button>
        <p className="auth-hint">Compte Google = particulier par défaut (modifiable plus tard).</p>

        <p className="auth-footer">
          Déjà un compte ? <Link to="/login">Se connecter</Link>
        </p>
      </div>
    </div>
  );
}
