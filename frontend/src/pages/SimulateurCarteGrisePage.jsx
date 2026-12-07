import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import SiteHeader, { SiteFooter } from '../components/SiteChrome';
import { FaqList, faqJsonLd, breadcrumbJsonLd, JsonLd } from '../components/ContentBlocks';
import { usePageMeta } from '../seo/usePageMeta';
import { SITE_URL, BRAND_NAME } from '../brand';
import {
  REGIONS, TAXE_FIXE, REDEVANCE_ACHEMINEMENT, TARIFS_VERIFIES_LE,
  calculerPrixCarteGrise, regionDuCodePostal, euros
} from '../content/tarifsCarteGrise';
import '../components/SiteChrome.css';
import './SimulateurCarteGrise.css';

const PATH = '/simulateur-prix-carte-grise';
const dateFr = new Date(TARIFS_VERIFIES_LE).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

const FAQ = [
  {
    q: 'Comment est calculé le prix d’une carte grise d’occasion ?',
    a: `Prix = puissance fiscale (case P.6) × prix du cheval fiscal de votre région + taxe fixe de ${TAXE_FIXE} € + redevance d’acheminement de ${String(REDEVANCE_ACHEMINEMENT).replace('.', ',')} €. Un éventuel malus ne concerne que les véhicules importés immatriculés pour la première fois en France.`
  },
  {
    q: 'Quelle région compte : celle du vendeur ou de l’acheteur ?',
    a: 'Celle de l’acheteur, c’est-à-dire de la personne dont l’adresse figurera sur la nouvelle carte grise.'
  },
  {
    q: 'La carte grise est-elle moins chère pour une voiture de plus de 10 ans ?',
    a: 'Oui : la taxe régionale est réduite de moitié dès que la date de 1re immatriculation (case B) a plus de 10 ans. Les motos paient aussi moitié prix.'
  },
  {
    q: 'Les voitures électriques sont-elles encore exonérées ?',
    a: 'Plus en 2026, sauf en Hauts-de-France où la taxe régionale est réduite de 50 % depuis le 1er avril 2026. Ailleurs, une électrique paie le même prix par cheval fiscal qu’une thermique.'
  },
  {
    q: 'Où trouver la puissance fiscale ?',
    a: 'Case P.6 de la carte grise actuelle (en chevaux fiscaux, « CV »).'
  }
];

export default function SimulateurCarteGrisePage() {
  usePageMeta({
    title: 'Simulateur prix carte grise 2026 : calcul par région et cheval fiscal',
    description:
      'Calculez gratuitement le prix de la carte grise d’un véhicule d’occasion : prix du cheval fiscal par région, réduction plus de 10 ans, électriques, taxe fixe. Tarifs à jour décembre 2026.',
    path: PATH
  });

  const [cp, setCp] = useState('');
  const [regionId, setRegionId] = useState('');
  const [cv, setCv] = useState('');
  const [date, setDate] = useState('');
  const [type, setType] = useState('voiture');
  const [electrique, setElectrique] = useState(false);

  const regionCp = regionDuCodePostal(cp);
  const regionEffective = regionCp?.id || regionId;
  const resultat = useMemo(
    () => calculerPrixCarteGrise({ regionId: regionEffective, puissanceFiscale: cv, type, electrique, datePremiereImmat: date }),
    [regionEffective, cv, type, electrique, date]
  );

  const appLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: `Simulateur du prix de la carte grise — ${BRAND_NAME}`,
    url: `${SITE_URL}${PATH}`,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Web',
    inLanguage: 'fr-FR',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' }
  };

  return (
    <div className="seo-page">
      <SiteHeader />
      <main className="seo-main">
        <JsonLd data={appLd} />
        <JsonLd data={faqJsonLd(FAQ)} />
        <JsonLd data={breadcrumbJsonLd(SITE_URL, [{ name: 'Accueil', path: '/' }, { name: 'Simulateur prix carte grise', path: PATH }])} />

        <h1>Simulateur du prix de la carte grise 2026</h1>
        <p className="seo-lead">
          Calculez le coût de la carte grise d’un <strong>véhicule d’occasion</strong> (changement de titulaire) selon la
          région de l’acheteur, la puissance fiscale et l’âge du véhicule. Tarifs en vigueur au {dateFr}.
        </p>

        <section className="simu" aria-label="Simulateur">
          <div className="simu-form">
            <label>
              <span>Code postal de l’acheteur</span>
              <input inputMode="numeric" maxLength={5} value={cp} onChange={(e) => setCp(e.target.value.replace(/\D/g, ''))} placeholder="ex. 57100" />
              {regionCp && <small>{regionCp.nom}</small>}
            </label>
            {!regionCp && (
              <label>
                <span>… ou région</span>
                <select value={regionId} onChange={(e) => setRegionId(e.target.value)}>
                  <option value="">Choisir</option>
                  {REGIONS.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}
                </select>
              </label>
            )}
            <label>
              <span>Puissance fiscale (case P.6)</span>
              <input type="number" min="1" max="200" inputMode="numeric" value={cv} onChange={(e) => setCv(e.target.value)} placeholder="ex. 5" />
            </label>
            <label>
              <span>Date de 1re immatriculation (case B)</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <fieldset>
              <legend>Véhicule</legend>
              <label className="simu-radio"><input type="radio" checked={type === 'voiture'} onChange={() => setType('voiture')} /> Voiture</label>
              <label className="simu-radio"><input type="radio" checked={type === 'moto'} onChange={() => setType('moto')} /> Moto</label>
              <label className="simu-radio"><input type="checkbox" checked={electrique} onChange={(e) => setElectrique(e.target.checked)} /> Électrique ou hydrogène</label>
            </fieldset>
          </div>

          <div className="simu-result" aria-live="polite">
            {resultat ? (
              <>
                <p className="simu-total-label">Prix estimé de la carte grise</p>
                <p className="simu-total">{euros(resultat.total)}</p>
                <table>
                  <tbody>
                    <tr><td>Taxe régionale ({resultat.cv} CV × {euros(resultat.prixCv)})</td><td>{euros(resultat.taxeRegionale)}</td></tr>
                    <tr><td>Taxe fixe</td><td>{euros(resultat.taxeFixe)}</td></tr>
                    <tr><td>Redevance d’acheminement</td><td>{euros(resultat.redevance)}</td></tr>
                  </tbody>
                </table>
                {resultat.reductions.map((r) => <p key={r} className="simu-reduc">✓ {r}</p>)}
                <p className="simu-note">
                  Hors frais d’un éventuel prestataire. Véhicule importé, utilitaire ou camping-car : d’autres taxes peuvent s’ajouter.
                </p>
              </>
            ) : (
              <p className="simu-empty">Indiquez la région (ou le code postal) et la puissance fiscale.</p>
            )}
          </div>
        </section>

        <h2>Prix du cheval fiscal par région</h2>
        <table className="simu-table">
          <thead><tr><th>Région</th><th>Prix du CV</th><th>Plus de 10 ans</th></tr></thead>
          <tbody>
            {REGIONS.map((r) => (
              <tr key={r.id}>
                <td>{r.nom}{r.reductionElectrique ? ' (électrique : −50 %)' : ''}</td>
                <td>{euros(r.cv)}</td>
                <td>{euros(Math.round(r.cv * 50) / 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="simu-note">
          Tarifs vérifiés le {dateFr}. Ils changent souvent au 1er janvier : en cas de doute, le simulateur officiel de
          service-public.gouv.fr fait foi.
        </p>

        <h2>Vous vendez le véhicule ?</h2>
        <p>
          Préparez gratuitement le <Link to="/cerfa-15776">certificat de cession (CERFA 15776)</Link>. Les professionnels
          disposent d’un espace pour gérer leurs dossiers de vente : facture, contrat, mandat d’immatriculation et liste
          des pièces à réunir.
        </p>
        <div className="seo-cta-row">
          <Link to="/#cerfa" className="ac-btn ac-btn-accent">Générer le certificat de cession</Link>
          <Link to="/register" style={{ alignSelf: 'center', color: 'var(--accent-deep)' }}>Créer un espace professionnel</Link>
        </div>

        <h2>Questions fréquentes</h2>
        <FaqList faq={FAQ} />
      </main>
      <SiteFooter />
    </div>
  );
}
