import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { BRAND_NAME } from '../brand';
import PartyTypeToggle from '../components/PartyTypeToggle';
import ParcoursPicker from '../dossiers/ParcoursPicker';
import DossierBar from '../dossiers/DossierBar';
import DossierPieces from '../dossiers/DossierPieces';
import { dossiersApi, downloadBlob, blobErrorMessage } from '../dossiers/api';
import { CHAMPS_CARTE_GRISE, etatChamp, controlerDossier } from '../dossiers/checks';
import ControlesDossier from '../dossiers/ControlesDossier';
import { calculerPrixCarteGrise, regionDuCodePostal, euros } from '../content/tarifsCarteGrise';

/** Coût estimé de la carte grise pour l'acheteur (si CP et puissance fiscale connus). */
function estimationCarteGrise(fd) {
  const region = regionDuCodePostal(fd.client?.codePostal);
  const r = region && calculerPrixCarteGrise({
    regionId: region.id,
    puissanceFiscale: fd.vehicule?.puissanceFiscale,
    electrique: /^(EL|H2|HE)$/i.test(String(fd.vehicule?.energie || '').trim()),
    datePremiereImmat: fd.vehicule?.datePremiereImmat
  });
  if (!r) return [];
  return [{
    niveau: 'ok',
    message: `Carte grise estimée pour l’acheteur : ${euros(r.total)} (${r.region.nom}, ${r.cv} CV${r.reductions.length ? ', réduction appliquée' : ''}).`
  }];
}
import './GenerateDocuments.css';

const DOSSIER_SECTIONS = ['societe', 'client', 'vehicule', 'vente', 'vendeurUE'];

// Documents de garantie : réservés aux vendeurs professionnels
const PRO_ONLY_DOCS = ['garantie', 'notice'];
// Quitus 1993-PART-D : formulaire réservé à un acheteur particulier
const PARTICULIER_BUYER_ONLY_DOCS = ['quitus-fiscal'];
const isBlockedDoc = (type, societeType, clientType) =>
  (societeType !== 'pro' && PRO_ONLY_DOCS.includes(type)) ||
  (clientType === 'pro' && PARTICULIER_BUYER_ONLY_DOCS.includes(type));

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

function todayLocalISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function GenerateDocuments() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const dossierId = searchParams.get('dossier');
  const [dossier, setDossier] = useState(null);
  const [dossierError, setDossierError] = useState(null);
  const [parcoursList, setParcoursList] = useState([]);
  const [piecesCatalogue, setPiecesCatalogue] = useState(null);
  const [saveState, setSaveState] = useState('');
  const dossierLoadedRef = useRef(false);
  // Dernier état enregistré, section par section (JSON)
  const lastSavedRef = useRef({});
  const formDataRef = useRef(null);
  const [availableDocs, setAvailableDocs] = useState({ free: [], premium: [] });
  const [formData, setFormData] = useState({
    societe: {
      type: 'pro',
      raisonSociale: '',
      siret: '',
      numeroTVA: '',
      nom: '',
      prenom: '',
      adresse: '',
      codePostal: '',
      ville: '',
      telephone: '',
      email: '',
      dateNaissance: '',
      lieuNaissance: ''
    },
    client: {
      type: 'particulier',
      nom: '',
      prenom: '',
      raisonSociale: '',
      siret: '',
      adresse: '',
      codePostal: '',
      ville: '',
      telephone: '',
      email: '',
      dateNaissance: '',
      lieuNaissance: ''
    },
    vehicule: {
      marque: '',
      modele: '',
      immatriculation: '',
      vin: '',
      datePremiereImmat: '',
      kilometrage: '',
      couleur: '',
      denominationCommerciale: '',
      typeVarianteVersion: '',
      genreNational: '',
      dateCertificat: '',
      energie: '',
      puissanceFiscale: '',
      numeroFormule: ''
    },
    vente: {
      dateVente: todayLocalISO(),
      dateSignature: todayLocalISO(),
      lieuSignature: '',
      prixTTC: '',
      modePaiement: 'Espèces',
      numeroFacture: '',
      heure: ''
    },
    vendeurUE: {
      raisonSociale: '',
      numeroTVA: '',
      adresse: '',
      codePostal: '',
      ville: '',
      pays: '',
      telephone: '',
      email: ''
    },
    options: {
      selectedDocuments: [],
      editable: false
    }
  });
  formDataRef.current = formData;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrWarnings, setOcrWarnings] = useState([]);
  const [ocrPreviews, setOcrPreviews] = useState([]);
  const [ocrFields, setOcrFields] = useState([]);
  const [geoStatus, setGeoStatus] = useState('idle'); // idle | loading | ok | denied | error
  const [uploads, setUploads] = useState({
    'carte-grise': null,
    kbis: null,
    cni: null,
    domicile: null
  });

  useEffect(() => {
    fetchAvailableDocs();
    // Les données du vendeur viennent désormais du dossier (rempli à la création)
    const saved = dossierId ? null : localStorage.getItem('societeData');
    if (saved) {
      try {
        const societe = JSON.parse(saved);
        setFormData(prev => ({
          ...prev,
          societe: { ...prev.societe, ...societe, type: societe.type || prev.societe.type }
        }));
      } catch {
        /* ignore */
      }
    }
    requestGeolocation();
  }, []);

  useEffect(() => {
    if (!user || dossierId) return;
    setFormData(prev => {
      const isProAccount = user.accountType === 'pro';
      const nextSociete = { ...prev.societe };
      if (isProAccount) {
        nextSociete.type = 'pro';
        if (user.societe?.raisonSociale) nextSociete.raisonSociale = user.societe.raisonSociale;
        if (user.societe?.siret) nextSociete.siret = user.societe.siret;
        if (user.societe?.numeroTVA) nextSociete.numeroTVA = user.societe.numeroTVA;
        if (user.societe?.adresse) nextSociete.adresse = user.societe.adresse;
        if (user.societe?.codePostal) nextSociete.codePostal = user.societe.codePostal;
        if (user.societe?.ville) nextSociete.ville = user.societe.ville;
        if (user.societe?.telephone) nextSociete.telephone = user.societe.telephone;
        if (user.email) nextSociete.email = user.email;
      } else {
        nextSociete.type = 'particulier';
        if (user.prenom) nextSociete.prenom = user.prenom;
        if (user.nom) nextSociete.nom = user.nom;
        if (user.email) nextSociete.email = user.email;
      }
      return { ...prev, societe: nextSociete };
    });
  }, [user]);

  // Chargement du dossier ouvert (?dossier=ID)
  useEffect(() => {
    dossierLoadedRef.current = false;
    setDossier(null);
    setDossierError(null);
    if (!dossierId) return;
    let cancelled = false;
    dossiersApi.get(dossierId)
      .then((d) => {
        if (cancelled) return;
        setDossier(d);
        setFormData(prev => {
          const next = { ...prev };
          for (const sec of DOSSIER_SECTIONS) {
            const fromDossier = Object.fromEntries(
              Object.entries(d[sec] || {}).filter(([, v]) => v != null && v !== '')
            );
            next[sec] = { ...prev[sec], ...fromDossier };
          }
          if (d.selectedDocuments?.length) {
            next.options = { ...prev.options, selectedDocuments: d.selectedDocuments };
          }
          return next;
        });
        dossierLoadedRef.current = true;
      })
      .catch(() => !cancelled && setDossierError('Dossier introuvable ou serveur indisponible.'));
    return () => { cancelled = true; };
  }, [dossierId]);

  useEffect(() => {
    dossiersApi.parcours().then((d) => { setParcoursList(d.parcours); setPiecesCatalogue(d.pieces); }).catch(() => {});
  }, []);

  const dossierPayload = useCallback((fd) => ({
    ...Object.fromEntries(DOSSIER_SECTIONS.map((sec) => [sec, fd[sec]])),
    selectedDocuments: fd.options.selectedDocuments
  }), []);

  // Enregistrement automatique, 1,5 s après la dernière saisie. Seules les
  // sections modifiées sont envoyées : ce que le client a saisi depuis son
  // lien n'est pas écrasé quand le garage complète le véhicule.
  const changedSections = useCallback((fd) => {
    const body = dossierPayload(fd);
    const changed = {};
    for (const [k, v] of Object.entries(body)) {
      if (JSON.stringify(v) !== lastSavedRef.current[k]) changed[k] = v;
    }
    return changed;
  }, [dossierPayload]);

  const markSaved = useCallback((fd) => {
    const body = dossierPayload(fd);
    lastSavedRef.current = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, JSON.stringify(v)]));
  }, [dossierPayload]);

  useEffect(() => {
    if (!dossierId || !dossierLoadedRef.current) return;
    const changed = changedSections(formData);
    if (!Object.keys(changed).length) return;
    setSaveState('Modifications non enregistrées…');
    const t = setTimeout(async () => {
      try {
        const saved = await dossiersApi.save(dossierId, changed);
        for (const [k, v] of Object.entries(changed)) lastSavedRef.current[k] = JSON.stringify(v);
        setDossier(saved);
        setSaveState(`Enregistré à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`);
      } catch {
        setSaveState('Échec de l’enregistrement, nouvel essai à la prochaine saisie');
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [formData, dossierId, changedSections]);

  useEffect(() => { lastSavedRef.current = {}; }, [dossierId]);

  // Lien client actif : on récupère régulièrement ce que l'acheteur a saisi
  const lienActif = !!dossier?.lienClient?.actif;
  useEffect(() => {
    if (!dossierId || !lienActif) return;
    const refresh = async () => {
      try {
        const d = await dossiersApi.get(dossierId);
        setDossier(d);
        // Pas de modification locale en attente sur l'acheteur : on reprend le serveur
        const current = formDataRef.current.client;
        if (JSON.stringify(current) !== lastSavedRef.current.client) return;
        const client = { ...current, ...Object.fromEntries(Object.entries(d.client || {}).filter(([, v]) => v != null && v !== '')) };
        lastSavedRef.current.client = JSON.stringify(client);
        setFormData(prev => ({ ...prev, client }));
      } catch { /* nouvel essai au prochain passage */ }
    };
    const timer = setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [dossierId, lienActif]);

  const handleStatut = async (statut) => {
    try {
      setDossier(await dossiersApi.setStatut(dossierId, statut));
    } catch {
      setError('Changement de statut impossible.');
    }
  };

  const handleDuplicate = async () => {
    try {
      const copy = await dossiersApi.duplicate(dossierId);
      navigate(`/generate?dossier=${copy.id}`);
    } catch {
      setError('Duplication impossible.');
    }
  };

  const focusField = (section, field) => {
    const el = document.querySelector(`[data-field="${section}.${field}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
    el.classList.add('field-highlight');
    setTimeout(() => el.classList.remove('field-highlight'), 2000);
  };

  const requestGeolocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus('error');
      return;
    }
    setGeoStatus('loading');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          // Nominatim (OpenStreetMap) — reverse geocoding gratuit
          const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`;
          const res = await fetch(url, {
            headers: { Accept: 'application/json' }
          });
          if (!res.ok) throw new Error('reverse geocode failed');
          const json = await res.json();
          const addr = json.address || {};
          const ville =
            addr.city ||
            addr.town ||
            addr.village ||
            addr.municipality ||
            addr.county ||
            '';
          if (ville) {
            setFormData(prev => ({
              ...prev,
              vente: { ...prev.vente, lieuSignature: String(ville).toUpperCase() }
            }));
            setGeoStatus('ok');
          } else {
            setGeoStatus('error');
          }
        } catch {
          setGeoStatus('error');
        }
      },
      (err) => {
        setGeoStatus(err.code === 1 ? 'denied' : 'error');
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 }
    );
  };

  const fetchAvailableDocs = async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const response = await axios.get(`${API_URL}/api/documents/available`, { headers });
      setAvailableDocs(response.data);
      
      // Tout compte connecté : tous les documents disponibles
      const defaultDocs = [...response.data.free, ...response.data.premium]
        .filter(doc => doc.available)
        .map(doc => doc.type);

      setFormData(prev => (
        prev.options.selectedDocuments.length
          ? prev
          : { ...prev, options: { ...prev.options, selectedDocuments: defaultDocs } }
      ));
    } catch (error) {
      console.error('Erreur récupération documents:', error);
    }
  };

  const handleChange = (section, field, value) => {
    setFormData(prev => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: value
      }
    }));
  };

  const handleFileSelect = (docType, file) => {
    setUploads(prev => ({ ...prev, [docType]: file || null }));
    setOcrWarnings([]);
  };

  const applyExtractedData = (data) => {
    setFormData(prev => ({
      ...prev,
      societe: { ...prev.societe, ...filterEmpty(data.societe) },
      client: { ...prev.client, ...filterEmpty(data.client) },
      vehicule: { ...prev.vehicule, ...filterEmpty(data.vehicule) }
    }));
  };

  const filterEmpty = (obj = {}) =>
    Object.fromEntries(Object.entries(obj).filter(([, v]) => v != null && v !== ''));

  const handleOcrExtract = async () => {
    const filesToSend = Object.entries(uploads).filter(([, file]) => file);
    if (!filesToSend.length) {
      setError('Ajoutez au moins un document à lire.');
      return;
    }

    setOcrLoading(true);
    setError(null);
    setOcrWarnings([]);
    setOcrPreviews([]);
    setOcrFields([]);

    try {
      const form = new FormData();
      filesToSend.forEach(([docType, file]) => {
        form.append(docType, file);
      });

      const response = await axios.post(`${API_URL}/api/ocr/extract`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 180000
      });

      applyExtractedData(response.data.data);
      if (dossierId) {
        // Valeurs lues par document : servent aux contrôles de concordance
        const lectures = {};
        for (const d of response.data.documents || []) if (d.champs) lectures[d.type] = d.champs;
        if (Object.keys(lectures).length) {
          try { setDossier(await dossiersApi.save(dossierId, { lectures })); } catch { /* sans gravité */ }
        }
        // Pièces lues : cochées dans le dossier
        const parcoursCourant = parcoursList.find((pc) => pc.id === dossier?.parcours);
        const wanted = parcoursCourant ? [...parcoursCourant.pieces, ...(parcoursCourant.piecesOptionnelles || [])] : [];
        const map = { 'carte-grise': ['carte-grise'], cni: ['cni-acheteur'], domicile: ['domicile-acheteur'], kbis: ['kbis-vendeur', 'kbis-acheteur'] };
        let last = null;
        for (const [docType] of filesToSend) {
          for (const pieceId of (map[docType] || []).filter((id) => wanted.includes(id))) {
            try { last = await dossiersApi.setPiece(dossierId, pieceId, true, 'lecture'); } catch { /* sans gravité */ }
          }
        }
        if (last) setDossier(last);
      }
      setOcrWarnings(response.data.warnings || []);
      setOcrFields(response.data.extractedFields || []);
      setOcrPreviews(
        (response.data.documents || []).map((d) => ({
          type: d.type,
          method: d.method,
          confidence: d.ocrConfidence,
          preview: d.textPreview
        }))
      );
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Erreur lors de la lecture OCR');
    } finally {
      setOcrLoading(false);
    }
  };

  const toggleDocument = (docType) => {
    setFormData(prev => {
      const selected = prev.options.selectedDocuments;
      const newSelected = selected.includes(docType)
        ? selected.filter(t => t !== docType)
        : [...selected, docType];
      return {
        ...prev,
        options: { ...prev.options, selectedDocuments: newSelected }
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      localStorage.setItem('societeData', JSON.stringify(formData.societe));

      const payload = {
        ...formData,
        options: {
          ...formData.options,
          selectedDocuments: formData.options.selectedDocuments.filter(
            (t) => !isBlockedDoc(t, formData.societe.type, formData.client.type)
          )
        }
      };

      const response = await dossiersApi.generate(dossierId, {
        ...dossierPayload(payload),
        editable: payload.options.editable
      });
      const immat = (formData.vehicule.immatriculation || '').replace(/[^A-Za-z0-9-]/g, '');
      downloadBlob(response.data, `documents${immat ? `-${immat}` : ''}.zip`);
      markSaved(formData);
      setDossier(await dossiersApi.get(dossierId));
      setSaveState('Documents générés et dossier enregistré');
    } catch (err) {
      const { message, code } = await blobErrorMessage(err, 'Erreur lors de la génération');
      setError(code === 'QUOTA' ? <>{message} <a href="/dashboard">Passer Pro depuis mon espace</a></> : message);
    } finally {
      setLoading(false);
    }
  };

  const allDocuments = [...availableDocs.free, ...availableDocs.premium];
  const effectiveDocCount = formData.options.selectedDocuments.filter(
    (t) => !isBlockedDoc(t, formData.societe.type, formData.client.type)
  ).length;

  const header = (
    <header className="generate-header">
      <h1>{dossierId ? 'Dossier de vente' : 'Nouveau dossier'} — {BRAND_NAME}</h1>
      <button onClick={() => navigate('/dashboard')} className="btn-back">
        ← Mes dossiers
      </button>
    </header>
  );

  if (!dossierId) {
    return (
      <div className="generate-container">
        {header}
        <main className="generate-main">
          <ParcoursPicker onCreated={(d) => navigate(`/generate?dossier=${d.id}`)} />
        </main>
      </div>
    );
  }

  if (dossierError) {
    return (
      <div className="generate-container">
        {header}
        <main className="generate-main">
          <p className="dossier-error">{dossierError}</p>
        </main>
      </div>
    );
  }

  const parcoursLabel = parcoursList.find((p) => p.id === dossier?.parcours)?.label;

  return (
    <div className="generate-container">
      {header}

      <main className="generate-main">
        {!dossier && <p className="dossier-loading">Chargement du dossier…</p>}
        <DossierBar
          dossier={dossier}
          parcoursLabel={parcoursLabel}
          saveState={saveState}
          onStatut={handleStatut}
          onDuplicate={handleDuplicate}
          onFocusField={focusField}
        />
        <DossierPieces
          dossier={dossier}
          parcours={parcoursList.find((pc) => pc.id === dossier?.parcours)}
          piecesCatalogue={piecesCatalogue}
          onChange={setDossier}
        />
        <form onSubmit={handleSubmit} className="generate-form">
          <section className="form-section ocr-section">
            <h3>Lecture automatique des pièces (gratuit)</h3>
            <p className="ocr-hint">
              Uploadez la <strong>carte grise</strong> pour le véhicule, ou le trio{' '}
              <strong>KBIS + carte d&apos;identité + justificatif de domicile</strong> pour l&apos;acheteur
              et la société. Les champs seront pré-remplis — vérifiez-les avant génération.
            </p>
            <div className="ocr-upload-grid">
              {[
                { key: 'carte-grise', label: 'Carte grise', hint: 'Véhicule' },
                { key: 'kbis', label: 'KBIS', hint: 'Société vendeur' },
                { key: 'cni', label: "Carte d'identité", hint: 'Acheteur' },
                { key: 'domicile', label: 'Justificatif de domicile', hint: 'Adresse acheteur' }
              ].map(({ key, label, hint }) => (
                <label key={key} className="ocr-upload-card">
                  <span className="ocr-upload-title">{label}</span>
                  <span className="ocr-upload-sub">{hint}</span>
                  <input
                    type="file"
                    accept="image/*,.pdf,application/pdf"
                    onChange={(e) => handleFileSelect(key, e.target.files?.[0] || null)}
                  />
                  <span className="ocr-file-name">
                    {uploads[key] ? uploads[key].name : 'JPG, PNG ou PDF'}
                  </span>
                </label>
              ))}
            </div>
            <button
              type="button"
              className="btn-ocr"
              onClick={handleOcrExtract}
              disabled={ocrLoading}
            >
              {ocrLoading ? 'Lecture en cours (peut prendre 30–90 s)...' : 'Lire les documents'}
            </button>
            {ocrFields.length > 0 && (
              <p className="ocr-success">
                {ocrFields.length} champ(s) prérempli(s). Vérifiez le formulaire ci-dessous.
              </p>
            )}
            {ocrWarnings.length > 0 && (
              <ul className="ocr-warnings">
                {ocrWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            {ocrPreviews.some((p) => p.preview) && (
              <details className="ocr-preview-box">
                <summary>Texte lu par l’OCR (aperçu)</summary>
                {ocrPreviews.filter((p) => p.preview).map((p) => (
                  <div key={p.type} className="ocr-preview-item">
                    <strong>
                      {p.type}
                      {p.method ? ` · ${p.method}` : ''}
                      {p.confidence != null ? ` · ${p.confidence}%` : ''}
                    </strong>
                    <pre>{p.preview || '(vide)'}</pre>
                  </div>
                ))}
              </details>
            )}
          </section>

          <section className="form-section">
            <h3>Documents à générer</h3>
            <div className="documents-selector">
              {allDocuments.map(doc => {
                const proOnlyBlocked = isBlockedDoc(doc.type, formData.societe.type, formData.client.type);
                const blockedReason = PRO_ONLY_DOCS.includes(doc.type)
                  ? 'vendeur professionnel uniquement'
                  : 'acheteur particulier uniquement';
                const disabled = !doc.available || proOnlyBlocked;
                return (
                  <label
                    key={doc.type}
                    className={`doc-checkbox ${disabled ? 'disabled' : ''}`}
                    title={proOnlyBlocked ? `Réservé : ${blockedReason}` : undefined}
                  >
                    <input
                      type="checkbox"
                      checked={!proOnlyBlocked && formData.options.selectedDocuments.includes(doc.type)}
                      onChange={() => toggleDocument(doc.type)}
                      disabled={disabled}
                    />
                    <span>{doc.label}</span>
                    {proOnlyBlocked && <span className="doc-pro-only"> — {blockedReason}</span>}
                    {!doc.available && <span className="lock-icon">🔒</span>}
                  </label>
                );
              })}
            </div>
            <div className="form-option">
              <label>
                <input
                  type="checkbox"
                  checked={formData.options.editable}
                  onChange={(e) => setFormData(prev => ({
                    ...prev,
                    options: { ...prev.options, editable: e.target.checked }
                  }))}
                />
                Mode Éditable (PDFs modifiables)
              </label>
            </div>
          </section>

          <section className="form-section">
            <h3>Vendeur</h3>
            <PartyTypeToggle
              id="gen-vendeur-type"
              label="Statut du vendeur"
              value={formData.societe.type}
              onChange={(type) => handleChange('societe', 'type', type)}
            />
            <div className="form-grid">
              {formData.societe.type === 'pro' ? (
                <>
                  <input
                    type="text"
                    placeholder="Raison sociale"
                    value={formData.societe.raisonSociale}
                    data-field="societe.raisonSociale"
                    onChange={(e) => handleChange('societe', 'raisonSociale', e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="SIRET"
                    value={formData.societe.siret}
                    data-field="societe.siret"
                    onChange={(e) => handleChange('societe', 'siret', e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="N° TVA intracommunautaire (ex. FR12345678901)"
                    title="Mention obligatoire sur la facture"
                    value={formData.societe.numeroTVA || ''}
                    data-field="societe.numeroTVA"
                    onChange={(e) => handleChange('societe', 'numeroTVA', e.target.value.toUpperCase().replace(/\s/g, ''))}
                  />
                </>
              ) : (
                <>
                  <input
                    type="text"
                    placeholder="Prénom"
                    value={formData.societe.prenom}
                    data-field="societe.prenom"
                    onChange={(e) => handleChange('societe', 'prenom', e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Nom"
                    value={formData.societe.nom}
                    data-field="societe.nom"
                    onChange={(e) => handleChange('societe', 'nom', e.target.value)}
                    required
                  />
                  <input
                    type="date"
                    title="Date de naissance"
                    value={formData.societe.dateNaissance || ''}
                    data-field="societe.dateNaissance"
                    onChange={(e) => handleChange('societe', 'dateNaissance', e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="Lieu de naissance"
                    value={formData.societe.lieuNaissance || ''}
                    data-field="societe.lieuNaissance"
                    onChange={(e) => handleChange('societe', 'lieuNaissance', e.target.value)}
                  />
                </>
              )}
              <input
                type="text"
                placeholder="Adresse"
                value={formData.societe.adresse}
                data-field="societe.adresse"
                onChange={(e) => handleChange('societe', 'adresse', e.target.value)}
                className="span-2"
              />
              <input
                type="text"
                placeholder="Code postal"
                value={formData.societe.codePostal}
                data-field="societe.codePostal"
                onChange={(e) => handleChange('societe', 'codePostal', e.target.value)}
              />
              <input
                type="text"
                placeholder="Ville"
                value={formData.societe.ville}
                data-field="societe.ville"
                onChange={(e) => handleChange('societe', 'ville', e.target.value)}
              />
              <input
                type="tel"
                placeholder="Téléphone"
                value={formData.societe.telephone}
                data-field="societe.telephone"
                onChange={(e) => handleChange('societe', 'telephone', e.target.value)}
              />
              <input
                type="email"
                placeholder="Email"
                value={formData.societe.email}
                data-field="societe.email"
                onChange={(e) => handleChange('societe', 'email', e.target.value)}
              />
            </div>
          </section>

          <section className="form-section">
            <h3>Acheteur</h3>
            <PartyTypeToggle
              id="gen-acheteur-type"
              label="Statut de l’acheteur"
              value={formData.client.type}
              onChange={(type) => handleChange('client', 'type', type)}
            />
            <div className="form-grid">
              {formData.client.type === 'pro' ? (
                <>
                  <input
                    type="text"
                    placeholder="Raison sociale"
                    value={formData.client.raisonSociale || ''}
                    data-field="client.raisonSociale"
                    onChange={(e) => handleChange('client', 'raisonSociale', e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="SIRET"
                    value={formData.client.siret || ''}
                    data-field="client.siret"
                    onChange={(e) => handleChange('client', 'siret', e.target.value)}
                  />
                </>
              ) : (
                <>
                  <input
                    type="text"
                    placeholder="Prénom"
                    value={formData.client.prenom}
                    data-field="client.prenom"
                    onChange={(e) => handleChange('client', 'prenom', e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Nom"
                    value={formData.client.nom}
                    data-field="client.nom"
                    onChange={(e) => handleChange('client', 'nom', e.target.value)}
                    required
                  />
                  <input
                    type="date"
                    title="Date de naissance"
                    value={formData.client.dateNaissance}
                    data-field="client.dateNaissance"
                    onChange={(e) => handleChange('client', 'dateNaissance', e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="Lieu de naissance"
                    value={formData.client.lieuNaissance}
                    data-field="client.lieuNaissance"
                    onChange={(e) => handleChange('client', 'lieuNaissance', e.target.value)}
                  />
                </>
              )}
              <input
                type="text"
                placeholder="Adresse"
                value={formData.client.adresse}
                data-field="client.adresse"
                onChange={(e) => handleChange('client', 'adresse', e.target.value)}
                className="span-2"
                required
              />
              <input
                type="text"
                placeholder="Code postal"
                value={formData.client.codePostal}
                data-field="client.codePostal"
                onChange={(e) => handleChange('client', 'codePostal', e.target.value)}
                required
              />
              <input
                type="text"
                placeholder="Ville"
                value={formData.client.ville}
                data-field="client.ville"
                onChange={(e) => handleChange('client', 'ville', e.target.value)}
                required
              />
              <input
                type="tel"
                placeholder="Téléphone"
                value={formData.client.telephone}
                data-field="client.telephone"
                onChange={(e) => handleChange('client', 'telephone', e.target.value)}
              />
              <input
                type="email"
                placeholder="Email"
                value={formData.client.email}
                data-field="client.email"
                onChange={(e) => handleChange('client', 'email', e.target.value)}
              />
            </div>
          </section>

          <section className="form-section">
            <h3>Véhicule <span className="cg-hint">codes de la carte grise</span></h3>
            <div className="form-grid cg-grid">
              {CHAMPS_CARTE_GRISE.map((champ) => {
                const etat = etatChamp(champ.key, formData.vehicule, dossier?.lectures);
                return (
                  <label key={champ.key} className={`cg-field ${etat ? `cg-${etat}` : ''}`}>
                    <span className="cg-label">
                      {champ.code && <span className="cg-code">{champ.code}</span>}
                      {champ.label}
                      {etat === 'ok' && <span className="cg-etat" title="Identique à la carte grise lue">✓ carte grise</span>}
                      {etat === 'diff' && (
                        <span className="cg-etat" title="Différent de la carte grise lue">
                          ≠ carte grise : {dossier.lectures['carte-grise'].vehicule[champ.key]}
                        </span>
                      )}
                    </span>
                    <input
                      type={champ.type || 'text'}
                      value={formData.vehicule[champ.key] ?? ''}
                      data-field={`vehicule.${champ.key}`}
                      onChange={(e) => handleChange('vehicule', champ.key, e.target.value)}
                      required={champ.required}
                    />
                  </label>
                );
              })}
            </div>
          </section>

          <section className="form-section">
            <h3>Vente &amp; signature</h3>
            <div className="form-grid">
              <input
                type="date"
                title="Date de vente"
                value={formData.vente.dateVente}
                data-field="vente.dateVente"
                onChange={(e) => handleChange('vente', 'dateVente', e.target.value)}
                required
              />
              <input
                type="number"
                placeholder="Prix TTC (€)"
                value={formData.vente.prixTTC}
                data-field="vente.prixTTC"
                onChange={(e) => handleChange('vente', 'prixTTC', e.target.value)}
                step="0.01"
                required
              />
              <input
                type="date"
                title="Date de signature"
                value={formData.vente.dateSignature}
                data-field="vente.dateSignature"
                onChange={(e) => handleChange('vente', 'dateSignature', e.target.value)}
                required
              />
              <div className="lieu-signature-field">
                <input
                  type="text"
                  placeholder="Lieu de signature (ville)"
                  value={formData.vente.lieuSignature}
                  data-field="vente.lieuSignature"
                  onChange={(e) => handleChange('vente', 'lieuSignature', e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn-geo"
                  onClick={requestGeolocation}
                  disabled={geoStatus === 'loading'}
                  title="Utiliser la position de cet appareil"
                >
                  {geoStatus === 'loading' ? '…' : '📍'}
                </button>
              </div>
              {geoStatus === 'ok' && (
                <p className="geo-hint span-2">Position détectée — lieu prérempli (modifiable).</p>
              )}
              {geoStatus === 'denied' && (
                <p className="geo-hint warn span-2">
                  Localisation refusée. Autorisez l&apos;accès dans le navigateur ou saisissez la ville.
                </p>
              )}
              {geoStatus === 'error' && (
                <p className="geo-hint warn span-2">
                  Impossible de détecter la position. Saisissez le lieu manuellement.
                </p>
              )}
              <select
                value={formData.vente.modePaiement}
                data-field="vente.modePaiement"
                onChange={(e) => handleChange('vente', 'modePaiement', e.target.value)}
                className="span-2"
              >
                <option>Espèces</option>
                <option>Chèque</option>
                <option>Virement</option>
                <option>Carte bancaire</option>
              </select>
              <input
                type="text"
                placeholder="Numéro de facture (optionnel)"
                value={formData.vente.numeroFacture}
                data-field="vente.numeroFacture"
                onChange={(e) => handleChange('vente', 'numeroFacture', e.target.value)}
                className="span-2"
              />
            </div>
          </section>

          {formData.options.selectedDocuments.includes('quitus-fiscal') && formData.client.type !== 'pro' && (
            <section className="form-section">
              <h3>Vendeur UE (quitus fiscal)</h3>
              <p className="ocr-hint">
                Vendeur domicilié dans un autre État membre de l&apos;UE — requis pour le formulaire 1993-PART-D.
              </p>
              <div className="form-grid">
                <input
                  type="text"
                  placeholder="Nom / raison sociale"
                  value={formData.vendeurUE.raisonSociale}
                  data-field="vendeurUE.raisonSociale"
                  onChange={(e) => handleChange('vendeurUE', 'raisonSociale', e.target.value)}
                />
                <input
                  type="text"
                  placeholder="N° TVA intracommunautaire"
                  value={formData.vendeurUE.numeroTVA}
                  data-field="vendeurUE.numeroTVA"
                  onChange={(e) => handleChange('vendeurUE', 'numeroTVA', e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Adresse"
                  value={formData.vendeurUE.adresse}
                  data-field="vendeurUE.adresse"
                  onChange={(e) => handleChange('vendeurUE', 'adresse', e.target.value)}
                  className="span-2"
                />
                <input
                  type="text"
                  placeholder="Code postal"
                  value={formData.vendeurUE.codePostal}
                  data-field="vendeurUE.codePostal"
                  onChange={(e) => handleChange('vendeurUE', 'codePostal', e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Ville"
                  value={formData.vendeurUE.ville}
                  data-field="vendeurUE.ville"
                  onChange={(e) => handleChange('vendeurUE', 'ville', e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Pays"
                  value={formData.vendeurUE.pays}
                  data-field="vendeurUE.pays"
                  onChange={(e) => handleChange('vendeurUE', 'pays', e.target.value)}
                />
                <input
                  type="tel"
                  placeholder="Téléphone"
                  value={formData.vendeurUE.telephone}
                  data-field="vendeurUE.telephone"
                  onChange={(e) => handleChange('vendeurUE', 'telephone', e.target.value)}
                />
              </div>
            </section>
          )}

          <ControlesDossier
            controles={[...controlerDossier(formData, dossier?.lectures || {}), ...estimationCarteGrise(formData)]}
            onFocusField={focusField}
          />

          {error && <div className="error-message">{error}</div>}

          <button type="submit" disabled={loading || effectiveDocCount === 0} className="btn-generate">
            {loading ? 'Génération...' : `Générer ${effectiveDocCount} document(s)`}
          </button>
        </form>
      </main>
    </div>
  );
}

