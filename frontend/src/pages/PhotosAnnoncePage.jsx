import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SiteHeader, { SiteFooter } from '../components/SiteChrome';
import { FaqList, faqJsonLd, breadcrumbJsonLd, JsonLd } from '../components/ContentBlocks';
import { usePageMeta } from '../seo/usePageMeta';
import { SITE_URL, BRAND_NAME } from '../brand';
import '../components/SiteChrome.css';
import './SimulateurCarteGrise.css';
import '../photos/photos.css';

const OutilPhotos = lazy(() => import('../photos/OutilPhotos'));
const PATH = '/flouter-plaque-photo-annonce';

const FAQ = [
  { q: 'Mes photos sont-elles envoyées sur internet ?', a: 'Non. Tout se passe dans votre navigateur : vos photos ne quittent pas votre téléphone ou votre ordinateur. Seuls les programmes qui font le travail sont téléchargés.' },
  { q: 'Faut-il cacher la plaque dans une annonce ?', a: 'Aucune règle ne l’impose, mais c’est prudent : une plaque lisible peut être recopiée pour une usurpation d’immatriculation.' },
  { q: 'La plaque est-elle toujours trouvée ?', a: 'Presque toujours, mais pas à chaque fois. Regardez chaque photo avant de la publier. Si une plaque est oubliée, touchez « Entourer une zone » et tracez un rectangle dessus.' },
  { q: 'Peut-on retrouver la plaque derrière le flou ?', a: 'Non : les caractères sont effacés de l’image, pas seulement recouverts. La position GPS enregistrée dans la photo disparaît aussi.' },
  { q: 'Changer le fond, est-ce permis ?', a: 'Oui, tant que le véhicule reste montré tel qu’il est. L’outil ne retouche ni la carrosserie ni les défauts. Gardez au moins une photo avec son vrai fond, les acheteurs y sont sensibles.' }
];

export default function PhotosAnnoncePage() {
  usePageMeta({
    title: 'Flouter la plaque d’une photo de voiture, gratuit et sans envoi',
    description: 'Floutez la plaque d’immatriculation de vos photos d’annonce et remplacez le fond par un décor studio. Gratuit, automatique, jusqu’à 20 photos. Vos photos restent sur votre appareil.',
    path: PATH
  });
  const [navigateur, setNavigateur] = useState(null); // null au pré-rendu
  useEffect(() => { setNavigateur(typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined'); }, []);

  return (
    <div className="seo-page">
      <SiteHeader />
      <main className="seo-main">
        <JsonLd data={{ '@context': 'https://schema.org', '@type': 'WebApplication', name: `Flouter une plaque d’immatriculation — ${BRAND_NAME}`, url: `${SITE_URL}${PATH}`, applicationCategory: 'MultimediaApplication', operatingSystem: 'Web', inLanguage: 'fr-FR', offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' } }} />
        <JsonLd data={faqJsonLd(FAQ)} />
        <JsonLd data={breadcrumbJsonLd(SITE_URL, [{ name: 'Accueil', path: '/' }, { name: 'Photos d’annonce', path: PATH }])} />
        <h1>Flouter la plaque de vos photos d’annonce</h1>
        <p className="seo-lead">Ajoutez les photos du véhicule : la plaque est trouvée et floutée toute seule. Vous pouvez aussi remplacer le fond par un décor de studio.</p>

        {navigateur === false
          ? <p className="photos-erreur">Votre navigateur est trop ancien pour cet outil. Mettez-le à jour ou essayez avec Chrome, Edge, Firefox ou Safari récent.</p>
          : <Suspense fallback={<p className="simu-note">Chargement de l’outil…</p>}>{navigateur && <OutilPhotos />}</Suspense>}

        <h2>Avant de publier</h2>
        <p>Regardez chaque photo en grand. Vérifiez la plaque, ses reflets, et les autres voitures en arrière-plan. Le découpage du fond peut manquer un détail, comme une antenne ou un rétroviseur.</p>

        <h2>Et pour la vente ?</h2>
        <p>Quand l’acheteur est trouvé, préparez le <Link to="/cerfa-15776">certificat de cession (CERFA 15776)</Link>. Les garages peuvent gérer toute la vente depuis l’<Link to="/offre-pro">espace professionnel</Link>.</p>
        <div className="seo-cta-row"><Link to="/#cerfa" className="ac-btn ac-btn-accent">Générer le certificat de cession</Link></div>

        <h2>Questions fréquentes</h2>
        <FaqList faq={FAQ} />
      </main>
      <SiteFooter />
    </div>
  );
}
