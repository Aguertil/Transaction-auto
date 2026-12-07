import React from 'react';
import { Link } from 'react-router-dom';
import SiteHeader, { SiteFooter } from '../components/SiteChrome';
import { FaqList, faqJsonLd, breadcrumbJsonLd, JsonLd } from '../components/ContentBlocks';
import { usePageMeta } from '../seo/usePageMeta';
import { SITE_URL, BRAND_NAME } from '../brand';
import { OFFRE } from '../content/offre';
import '../components/SiteChrome.css';
import './OffrePro.css';

const PATH = '/offre-pro';

const COMMUN = [
  'Dossiers de vente avec suivi (à compléter, prêt, généré, terminé)',
  'Parcours prêts à l’emploi : vente à un particulier, entre pros, reprise, import UE, export',
  'Documents : certificat de cession, mandat 13757, demande 13750, facture, contrat, garantie, PV de livraison, quitus',
  'Liste des pièces à réunir et lien à envoyer à l’acheteur (QR code, SMS)',
  'Lecture automatique de la carte grise et des pièces d’identité',
  'Contrôles avant signature : VIN, plaque, titulaire de la carte grise, SIRET',
  'Estimation du prix de la carte grise pour l’acheteur'
];

const FAQ_PAYANT = [
  {
    q: 'Qu’est-ce qu’un dossier ?',
    a: 'Une vente : un véhicule, un vendeur et un acheteur. Vous pouvez régénérer les documents d’un même dossier autant de fois que nécessaire, cela ne compte qu’une fois.'
  },
  {
    q: 'Y a-t-il un engagement ?',
    a: 'Non. L’abonnement est mensuel et se résilie en un clic depuis votre espace ; il reste actif jusqu’à la fin du mois payé.'
  },
  {
    q: 'ActeDeVente.fr fait-il la carte grise de mes clients ?',
    a: 'Non. Nous préparons les documents de la vente et le dossier d’immatriculation (mandat, demande, pièces). La saisie dans le SIV se fait avec votre habilitation ou votre prestataire habilité.'
  },
  {
    q: 'Recevrai-je une facture ?',
    a: 'Oui, une facture à votre société (avec votre n° de TVA si vous le renseignez au paiement) est disponible chaque mois dans votre espace.'
  },
  {
    q: 'Et pour un particulier qui vend sa voiture ?',
    a: `Le certificat de cession reste gratuit et sans inscription. Avec un compte, ${OFFRE.dossiersGratuitsParMois} dossiers complets par mois sont offerts.`
  }
];

const FAQ_GRATUIT = [
  {
    q: 'L’espace pro est-il vraiment gratuit ?',
    a: 'Oui : dossiers illimités, sans carte bancaire. Si une offre payante est proposée un jour, vous serez prévenu à l’avance et vos dossiers resteront accessibles.'
  },
  FAQ_PAYANT[0],
  FAQ_PAYANT[2],
  {
    q: 'Et pour un particulier qui vend sa voiture ?',
    a: 'Le certificat de cession reste gratuit et sans inscription. Un compte gratuit donne aussi accès aux dossiers et à tous les documents.'
  }
];

const FAQ = OFFRE.payant ? FAQ_PAYANT : FAQ_GRATUIT;

export default function OffreProPage() {
  usePageMeta(OFFRE.payant ? {
    title: `Offre Pro garages : documents de vente VO illimités pour ${OFFRE.prixProHT} € HT/mois`,
    description: `Logiciel en ligne pour garages et marchands VO : dossiers de vente, CERFA préremplis, facture, contrat, garantie, lien client. ${OFFRE.dossiersGratuitsParMois} dossiers gratuits par mois, puis ${OFFRE.prixProHT} € HT/mois sans engagement.`,
    path: PATH
  } : {
    title: 'Espace pro gratuit pour garages : documents de vente VO en ligne',
    description: 'Logiciel en ligne gratuit pour garages et marchands VO : dossiers de vente, CERFA préremplis, facture, contrat, garantie, lien client, contrôles avant signature. Dossiers illimités.',
    path: PATH
  });

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `${BRAND_NAME} Pro`,
    description: 'Documents de vente de véhicules d’occasion pour les professionnels de l’automobile.',
    brand: { '@type': 'Brand', name: BRAND_NAME },
    offers: OFFRE.payant ? {
      '@type': 'Offer',
      price: String(OFFRE.prixProHT),
      priceCurrency: 'EUR',
      url: `${SITE_URL}${PATH}`,
      priceSpecification: { '@type': 'UnitPriceSpecification', price: String(OFFRE.prixProHT), priceCurrency: 'EUR', unitText: 'MONTH', valueAddedTaxIncluded: false }
    } : { '@type': 'Offer', price: '0', priceCurrency: 'EUR', url: `${SITE_URL}${PATH}` }
  };

  return (
    <div className="seo-page">
      <SiteHeader />
      <main className="seo-main seo-main-wide">
        <JsonLd data={ld} />
        <JsonLd data={faqJsonLd(FAQ)} />
        <JsonLd data={breadcrumbJsonLd(SITE_URL, [{ name: 'Accueil', path: '/' }, { name: 'Offre Pro', path: PATH }])} />

        <h1>Les papiers de vos ventes de VO, prêts en quelques minutes</h1>
        <p className="seo-lead">
          Un espace pour suivre chaque vente, des documents préremplis et des contrôles avant signature.
          Sans engagement, sans installation.
        </p>

        {OFFRE.payant ? (
        <div className="offre-grid">
            <section className="offre-card">
              <h2>Gratuit</h2>
              <p className="offre-prix">0 €</p>
              <p className="offre-sous">{OFFRE.dossiersGratuitsParMois} dossiers par mois</p>
              <ul>{COMMUN.map((f) => <li key={f}>{f}</li>)}</ul>
              <Link to="/register" className="ac-btn">Créer un compte</Link>
            </section>
            <section className="offre-card offre-card-pro">
              <h2>Pro</h2>
              <p className="offre-prix">{OFFRE.prixProHT} € <span>HT / mois</span></p>
              <p className="offre-sous">Dossiers illimités · sans engagement</p>
              <ul>
                {COMMUN.map((f) => <li key={f}>{f}</li>)}
                <li><strong>Factures mensuelles</strong> et gestion de l’abonnement en ligne</li>
              </ul>
              <Link to="/register" className="ac-btn ac-btn-accent">Commencer gratuitement</Link>
            </section>
          </div>
        ) : (
          <div className="offre-grid">
            <section className="offre-card offre-card-pro">
              <h2>Espace pro</h2>
              <p className="offre-prix">Gratuit</p>
              <p className="offre-sous">Dossiers illimités · sans carte bancaire</p>
              <ul>{COMMUN.map((f) => <li key={f}>{f}</li>)}</ul>
              <Link to="/register" className="ac-btn ac-btn-accent">Créer mon espace</Link>
            </section>
          </div>
        )}

        <p className="simu-note">
          {OFFRE.payant ? <>Déjà inscrit ? Passez Pro depuis <Link to="/dashboard">votre espace</Link>. </> : null}Vous vendez une seule voiture ? Le certificat de cession est
          gratuit et sans inscription : <Link to="/cerfa-15776">CERFA 15776</Link>. Calculez aussi le{' '}
          <Link to="/simulateur-prix-carte-grise">prix de la carte grise</Link> de vos clients.
        </p>

        <h2>Questions fréquentes</h2>
        <FaqList faq={FAQ} />
      </main>
      <SiteFooter />
    </div>
  );
}
