/**
 * Documents rédigés par le site (et non des formulaires CERFA) :
 * contrat de vente, contrat de garantie commerciale, notice des garanties
 * légales et procès-verbal de livraison.
 *
 * Textes légaux vérifiés le 07/12/2026 :
 *  - garantie légale de conformité : 2 ans à compter de la délivrance
 *    (C. consom. L. 217-3) ; présomption d'antériorité ramenée à 12 mois
 *    pour un bien d'occasion (L. 217-7) ;
 *  - garantie des vices cachés : C. civ. 1641 à 1649, action dans les 2 ans
 *    de la découverte (1648) ;
 *  - contrat de garantie commerciale : L. 217-21, L. 217-22, D. 217-2 et
 *    encadré prévu à l'annexe de l'article D. 211-2.
 */
import {
  nouveauDocument,
  entete,
  section,
  paragraphe,
  puces,
  tableau,
  parties,
  signatures,
  caseACocher,
  terminer,
  formatKm,
  formatDate,
  isPro,
  isParticulier,
  partyDisplayName
} from './pdfMiseEnPage.js';

/** Encadré réglementaire sur la garantie légale de conformité (annexe à l'article D. 211-2). */
export const ENCADRE_GARANTIE_LEGALE = [
  "Le consommateur dispose d'un délai de deux ans à compter de la délivrance du bien pour obtenir la mise en œuvre de la garantie légale de conformité en cas d'apparition d'un défaut de conformité. Durant ce délai, le consommateur n'est tenu d'établir que l'existence du défaut de conformité et non la date d'apparition de celui-ci.",
  "Lorsque le contrat de vente du bien prévoit la fourniture d'un contenu numérique ou d'un service numérique de manière continue pendant une durée supérieure à deux ans, la garantie légale est applicable à ce contenu numérique ou ce service numérique tout au long de la période de fourniture prévue. Durant ce délai, le consommateur n'est tenu d'établir que l'existence du défaut de conformité affectant le contenu numérique ou le service numérique et non la date d'apparition de celui-ci.",
  "La garantie légale de conformité emporte obligation pour le professionnel, le cas échéant, de fournir toutes les mises à jour nécessaires au maintien de la conformité du bien.",
  'La garantie légale de conformité donne au consommateur droit à la réparation ou au remplacement du bien dans un délai de trente jours suivant sa demande, sans frais et sans inconvénient majeur pour lui.',
  "Si le bien est réparé dans le cadre de la garantie légale de conformité, le consommateur bénéficie d'une extension de six mois de la garantie initiale.",
  'Si le consommateur demande la réparation du bien, mais que le vendeur impose le remplacement, la garantie légale de conformité est renouvelée pour une période de deux ans à compter de la date de remplacement du bien.',
  "Le consommateur peut obtenir une réduction du prix d'achat en conservant le bien ou mettre fin au contrat en se faisant rembourser intégralement contre restitution du bien, si : 1° Le professionnel refuse de réparer ou de remplacer le bien ; 2° La réparation ou le remplacement du bien intervient après un délai de trente jours ; 3° La réparation ou le remplacement du bien occasionne un inconvénient majeur pour le consommateur, notamment lorsque le consommateur supporte définitivement les frais de reprise ou d'enlèvement du bien non conforme, ou s'il supporte les frais d'installation du bien réparé ou de remplacement ; 4° La non-conformité du bien persiste en dépit de la tentative de mise en conformité du vendeur restée infructueuse.",
  "Le consommateur a également droit à une réduction du prix du bien ou à la résolution du contrat lorsque le défaut de conformité est si grave qu'il justifie que la réduction du prix ou la résolution du contrat soit immédiate. Le consommateur n'est alors pas tenu de demander la réparation ou le remplacement du bien au préalable.",
  "Le consommateur n'a pas droit à la résolution de la vente si le défaut de conformité est mineur.",
  "Toute période d'immobilisation du bien en vue de sa réparation ou de son remplacement suspend la garantie qui restait à courir jusqu'à la délivrance du bien remis en état.",
  'Les droits mentionnés ci-dessus résultent de l’application des articles L. 217-1 à L. 217-32 du code de la consommation.',
  "Le vendeur qui fait obstacle de mauvaise foi à la mise en œuvre de la garantie légale de conformité encourt une amende civile d'un montant maximal de 300 000 euros, qui peut être porté jusqu'à 10 % du chiffre d'affaires moyen annuel (article L. 241-5 du code de la consommation).",
  'Le consommateur bénéficie également de la garantie légale des vices cachés en application des articles 1641 à 1649 du code civil, pour une durée de deux ans à compter de la découverte du défaut. Cette garantie donne droit à une réduction de prix si le bien est conservé ou à un remboursement intégral contre restitution du bien.'
];

const OCCASION_12_MOIS =
  "Véhicule d'occasion : pendant les douze premiers mois suivant la délivrance, le défaut de conformité est présumé exister au moment de la délivrance ; au-delà et jusqu'à la fin des deux ans, il appartient à l'acheteur de prouver que le défaut existait lors de la délivrance (article L. 217-7 du code de la consommation).";

/** Vente d'un professionnel à un consommateur : garanties du code de la consommation. */
const venteAuConsommateur = (data) => isPro(data.societe) && isParticulier(data.client);

/** La garantie commerciale fait-elle partie du lot de documents ? */
function avecGarantieCommerciale(data) {
  const choisis = data.options?.selectedDocuments || [];
  return isPro(data.societe) && (choisis.length === 0 || choisis.includes('garantie'));
}

function encadre(doc, paragraphes, { titre } = {}) {
  const x = doc.page.margins.left;
  const largeur = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  if (titre) paragraphe(doc, titre, { gras: true, taille: 9.5, espace: 0.2 });
  for (const p of paragraphes) {
    const hauteur = doc.font('Helvetica').fontSize(8.5).heightOfString(p, { width: largeur - 20, lineGap: 1 });
    if (doc.y + hauteur + 10 > doc.page.height - doc.page.margins.bottom) doc.addPage();
    const y = doc.y;
    doc.rect(x, y - 3, largeur, hauteur + 8).fillColor('#f1f5f9').fill();
    doc.rect(x, y - 3, 2.5, hauteur + 8).fillColor('#1a365d').fill();
    doc.fillColor('#000000').font('Helvetica').fontSize(8.5)
      .text(p, x + 12, y + 1, { width: largeur - 20, align: 'justify', lineGap: 1 });
    doc.y = y + hauteur + 8;
  }
  doc.x = x;
  doc.moveDown(0.4);
}

function lignesVehicule(v = {}) {
  return [
    ['Marque', v.marque],
    ['Modèle', v.denominationCommerciale || v.modele],
    ['Immatriculation', v.immatriculation],
    ['N° d’identification (VIN)', v.vin],
    ['1re immatriculation', formatDate(v.datePremiereImmat)],
    ['Kilométrage au compteur', formatKm(v.kilometrage)],
    ['Énergie', v.energie],
    ['Couleur', v.couleur]
  ];
}

function finGarantie(dateDebut, mois) {
  if (!dateDebut) return '';
  const d = new Date(dateDebut);
  if (Number.isNaN(d.getTime())) return '';
  const fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + mois, d.getUTCDate() - 1));
  return formatDate(fin);
}

// ——————————————————————————————————————————————————————————————
// Contrat de vente
// ——————————————————————————————————————————————————————————————

export function genererContratVente(data, { lieu, date, prix }) {
  const { doc, fini } = nouveauDocument();
  const v = data.vehicule || {};
  const vente = data.vente || {};
  const pro = isPro(data.societe);

  entete(doc, {
    titre: "Contrat de vente d'un véhicule d'occasion",
    reference: vente.numeroFacture ? `Réf. ${vente.numeroFacture}` : '',
    date
  });
  parties(doc, data.societe, data.client);

  section(doc, 'Article 1 — Véhicule vendu');
  tableau(doc, lignesVehicule(v));

  section(doc, 'Article 2 — Prix et paiement');
  paragraphe(
    doc,
    `Le prix de vente est fixé à ${prix} €${pro ? ' TTC' : ''}, payé par ${String(vente.modePaiement || 'le mode convenu entre les parties').toLowerCase()}.` +
      (pro ? " Vente soumise au régime de la TVA sur la marge (article 297 A du code général des impôts) : la TVA n'est pas mentionnée et n'est pas récupérable par l'acheteur." : '')
  );

  section(doc, 'Article 3 — État du véhicule');
  paragraphe(
    doc,
    "L'acheteur reconnaît avoir pu examiner et essayer le véhicule avant la vente. Les usures normales liées à l'âge et au kilométrage du véhicule ne constituent pas un défaut. " +
      'Le vendeur déclare avoir informé l’acheteur de tous les défauts dont il a connaissance et que le kilométrage indiqué est, à sa connaissance, celui réellement parcouru.'
  );

  section(doc, 'Article 4 — Garanties');
  if (venteAuConsommateur(data)) {
    paragraphe(
      doc,
      "Le vendeur, professionnel, est tenu de la garantie légale de conformité (articles L. 217-3 et suivants du code de la consommation) pendant deux ans à compter de la délivrance du véhicule, et de la garantie des vices cachés (articles 1641 à 1649 du code civil), que l'acheteur peut mettre en œuvre dans les deux ans suivant la découverte du vice."
    );
    paragraphe(doc, OCCASION_12_MOIS, { taille: 9.5 });
    paragraphe(
      doc,
      (avecGarantieCommerciale(data)
        ? 'En complément, et sans préjudice de ces garanties légales, le vendeur accorde une garantie commerciale de trois mois décrite dans un contrat séparé. '
        : '') + "Le détail des garanties légales figure dans la notice d'information remise à l'acheteur."
    );
  } else if (pro) {
    paragraphe(
      doc,
      "La vente étant conclue entre professionnels, les garanties du code de la consommation ne s'appliquent pas. Le vendeur reste tenu de la garantie des vices cachés (articles 1641 à 1649 du code civil)."
    );
  } else {
    paragraphe(
      doc,
      "Le vendeur, particulier, ne consent aucune garantie commerciale et n'est pas tenu de la garantie légale de conformité, réservée aux vendeurs professionnels. Il reste tenu de la garantie des vices cachés (articles 1641 à 1649 du code civil), que l'acheteur peut mettre en œuvre dans les deux ans suivant la découverte du vice."
    );
  }

  section(doc, 'Article 5 — Documents remis');
  puces(doc, [
    'le certificat d’immatriculation barré, portant la mention « Vendu le … à … h » et la signature du titulaire ;',
    'un exemplaire du certificat de cession (cerfa 15776) signé par les deux parties ;',
    'le certificat de situation administrative (non-gage) de moins de quinze jours ;',
    'le procès-verbal de contrôle technique de moins de six mois si le véhicule a plus de quatre ans ;',
    'les clés et documents de bord (carnet d’entretien, factures) dont dispose le vendeur.'
  ]);

  section(doc, 'Article 6 — Livraison, propriété et formalités');
  paragraphe(
    doc,
    `Le véhicule est remis à l'acheteur le ${formatDate(vente.dateVente) || date}${vente.heure ? ` à ${vente.heure.replace(':', ' h ')}` : ''}. ` +
      "La propriété est transférée à l'acheteur au paiement complet du prix ; les risques lui sont transférés à la remise du véhicule. " +
      "Le vendeur déclare la cession au ministère de l'Intérieur dans les quinze jours. L'acheteur fait établir le certificat d'immatriculation à son nom dans le délai d'un mois (article R. 322-5 du code de la route) et s'assure dès la remise du véhicule."
  );

  signatures(doc, {
    lieu,
    date,
    exemplaires: 'deux',
    gauche: { titre: 'Le vendeur', nom: partyDisplayName(data.societe) },
    droite: { titre: "L'acheteur", mention: 'précédé de la mention « lu et approuvé »', nom: partyDisplayName(data.client) }
  });
  terminer(doc, data.societe);
  return fini;
}

// ——————————————————————————————————————————————————————————————
// Contrat de garantie commerciale (vendeur professionnel)
// ——————————————————————————————————————————————————————————————

export function genererGarantieCommerciale(data, { lieu, date }) {
  const { doc, fini } = nouveauDocument();
  const s = data.societe || {};
  const v = data.vehicule || {};
  const debut = formatDate(data.vente?.dateVente) || date;
  const fin = finGarantie(data.vente?.dateVente, 3);

  entete(doc, { titre: 'Contrat de garantie commerciale', sousTitre: 'Garantie panne mécanique de 3 mois', date });
  parties(doc, s, data.client, { titres: ['Le garant (vendeur)', 'Le bénéficiaire'] });

  section(doc, '1. Véhicule garanti');
  tableau(doc, lignesVehicule(v).slice(0, 6));

  section(doc, '2. Durée, prix et territoire');
  puces(doc, [
    `Durée : trois mois, du ${debut} au ${fin || '…'} inclus, à compter de la livraison du véhicule.`,
    'Prix : garantie incluse dans le prix de vente du véhicule, sans supplément.',
    'Territoire : France métropolitaine. Le bénéficiaire y réside et le véhicule y est immatriculé.',
    'La garantie est attachée au véhicule et au bénéficiaire ; elle n’est pas cessible.'
  ]);

  section(doc, '3. Ce que couvre la garantie');
  paragraphe(
    doc,
    "La garantie prend en charge, pièces et main-d'œuvre, la réparation d'une panne mécanique d'un organe listé ci-dessous, survenue pendant la durée du contrat lors d'une utilisation normale du véhicule. Une panne mécanique est la défaillance d'une pièce garantie due à une cause interne au véhicule."
  );
  puces(doc, [
    'Moteur : vilebrequin, coussinets, bielles, pistons et axes, segments, pignons, chaîne et tendeur de distribution, arbre à cames, culbuterie et poussoirs, soupapes, pompe à huile, arbre intermédiaire.',
    'Boîte de vitesses manuelle : roulements, arbres, pignons, moyeux et synchroniseurs, axes et fourchettes de sélection.',
    "Boîte de vitesses automatique : trains épicycloïdaux, disques et pistons d'embrayage, convertisseur, pompe à huile.",
    'Pont : différentiel, pignons et roulements.',
    "Ingrédients liés à la réparation d'un organe garanti : huile moteur et de boîte, filtre à huile, liquide de refroidissement."
  ], { taille: 9.5 });

  section(doc, '4. Exclusions');
  puces(doc, [
    "l'entretien courant, les pièces d'usure et les réglages non consécutifs à une panne garantie ;",
    'les pannes dues à une cause extérieure (accident, incendie, vol, vandalisme, immersion, gel) ;',
    "les conséquences d'un usage anormal, d'une compétition, d'une modification du véhicule ou du montage d'accessoires ou d'équipements GPL non d'origine ;",
    "les pannes dues au non-respect de l'entretien préconisé par le constructeur ;",
    "les frais d'immobilisation, de location, de remorquage et de gardiennage, et les préjudices indirects ;",
    'les véhicules utilisés comme taxi, VTC, ambulance, auto-école, ou loués à des tiers.'
  ], { taille: 9.5 });

  section(doc, '5. Mise en œuvre');
  paragraphe(
    doc,
    `En cas de panne, le bénéficiaire prévient le garant avant toute réparation : ${[partyDisplayName(s), [s.adresse, [s.codePostal, s.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '), s.telephone ? `tél. ${s.telephone}` : '', s.email].filter(Boolean).join(' — ')}. ` +
      "Il présente le véhicule au garant ou au réparateur que celui-ci désigne, avec les justificatifs d'entretien. Le garant valide la prise en charge sur diagnostic et devis ; une réparation engagée sans son accord préalable n'est pas couverte, sauf urgence."
  );

  section(doc, '6. Garanties légales');
  paragraphe(
    doc,
    'La présente garantie commerciale s’applique sans préjudice de la garantie légale de conformité (articles L. 217-1 à L. 217-32 du code de la consommation) et de la garantie des vices cachés (articles 1641 à 1649 du code civil), dont le bénéficiaire conserve tous les droits. Pendant la durée de la garantie légale, elle lui permet en outre une prise en charge rapide par le garant, sans avoir à démontrer un défaut de conformité.'
  );
  encadre(doc, ENCADRE_GARANTIE_LEGALE);
  paragraphe(doc, OCCASION_12_MOIS, { taille: 9 });

  signatures(doc, {
    lieu,
    date,
    exemplaires: 'deux',
    gauche: { titre: 'Le garant', mention: 'cachet et signature', nom: partyDisplayName(s) },
    droite: { titre: 'Le bénéficiaire', nom: partyDisplayName(data.client) }
  });
  terminer(doc, s);
  return fini;
}

// ——————————————————————————————————————————————————————————————
// Notice d'information sur les garanties légales
// ——————————————————————————————————————————————————————————————

export function genererNoticeGaranties(data, { date }) {
  const { doc, fini } = nouveauDocument();
  const s = data.societe || {};

  entete(doc, { titre: "Notice d'information", sousTitre: "Garanties légales — achat d'un véhicule d'occasion auprès d'un professionnel", date });
  parties(doc, s, data.client);

  section(doc, 'Vos garanties');
  paragraphe(
    doc,
    `En achetant ce véhicule (${[data.vehicule?.marque, data.vehicule?.modele].filter(Boolean).join(' ')}${data.vehicule?.immatriculation ? `, ${data.vehicule.immatriculation}` : ''}) auprès d'un vendeur professionnel, vous bénéficiez de deux garanties légales, gratuites et impératives : la garantie légale de conformité et la garantie des vices cachés. Le texte ci-dessous est l'information prévue par le code de la consommation.`
  );
  encadre(doc, ENCADRE_GARANTIE_LEGALE);
  paragraphe(doc, OCCASION_12_MOIS, { taille: 9.5 });

  section(doc, 'Comment faire valoir vos droits');
  paragraphe(
    doc,
    `Adressez votre demande au vendeur : ${[partyDisplayName(s), [s.adresse, [s.codePostal, s.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '), s.telephone ? `tél. ${s.telephone}` : '', s.email].filter(Boolean).join(' — ')}. ` +
      'Décrivez le défaut constaté et joignez la facture d’achat. En cas de désaccord, vous pouvez recourir gratuitement au médiateur de la consommation dont relève le vendeur, puis saisir le tribunal compétent.'
  );
  paragraphe(doc, 'Médiateur de la consommation du vendeur : ............................................................................................................', { taille: 9.5 });
  if (avecGarantieCommerciale(data)) {
    paragraphe(doc, 'Le vendeur vous accorde en outre une garantie commerciale de trois mois, décrite dans un contrat séparé. Elle s’ajoute aux garanties légales et ne les remplace pas.', { taille: 9.5 });
  }

  signatures(doc, {
    lieu: null,
    date,
    gauche: null,
    droite: { titre: "L'acheteur", mention: 'reconnaît avoir reçu cette notice', nom: partyDisplayName(data.client) }
  });
  terminer(doc, s);
  return fini;
}

// ——————————————————————————————————————————————————————————————
// Procès-verbal de livraison
// ——————————————————————————————————————————————————————————————

export function genererPVLivraison(data, { lieu, date }) {
  const { doc, fini } = nouveauDocument();
  const v = data.vehicule || {};
  const vente = data.vente || {};
  const x = doc.page.margins.left;
  const largeur = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  entete(doc, {
    titre: 'Procès-verbal de livraison',
    date: formatDate(vente.dateVente) || date,
    reference: vente.heure ? `Heure : ${vente.heure.replace(':', ' h ')}` : ''
  });
  parties(doc, data.societe, data.client);

  section(doc, 'Véhicule livré');
  tableau(doc, lignesVehicule(v));

  section(doc, 'Éléments remis');
  const colonnes = (items) => {
    const y0 = doc.y;
    const col = largeur / 2;
    let yMax = y0;
    items.forEach((libelle, i) => {
      doc.y = y0 + Math.floor(i / 2) * 16;
      caseACocher(doc, libelle, { x: x + (i % 2) * col, largeur: col - 10 });
      yMax = Math.max(yMax, doc.y);
    });
    doc.x = x;
    doc.y = yMax + 4;
  };
  colonnes([
    'Certificat d’immatriculation barré et signé',
    'Certificat de cession (cerfa 15776)',
    'Certificat de situation administrative (non-gage)',
    'Procès-verbal de contrôle technique',
    'Clés : ........ jeu(x)',
    'Carnet d’entretien et factures',
    'Roue de secours / kit anti-crevaison',
    'Gilet et triangle de sécurité'
  ]);

  section(doc, 'État constaté à la livraison');
  const ligneEtat = (libelle) => {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).text(libelle, x, y, { width: 110 });
    ['Très bon', 'Bon', 'Moyen', 'À reprendre'].forEach((etat, i) => {
      doc.y = y;
      caseACocher(doc, etat, { x: x + 115 + i * 95, largeur: 95 });
    });
    doc.x = x;
    doc.y = y + 18;
  };
  ligneEtat('Carrosserie');
  ligneEtat('Intérieur');
  ligneEtat('Pneumatiques');
  doc.moveDown(0.3);
  paragraphe(doc, 'Kilométrage à la livraison : ........................ km        Niveau de carburant : ........................', { taille: 10 });
  paragraphe(doc, 'Observations et réserves éventuelles :', { gras: true, taille: 10, espace: 0.2 });
  for (let i = 0; i < 3; i += 1) {
    const y = doc.y + 14;
    doc.moveTo(x, y).lineTo(x + largeur, y).lineWidth(0.4).strokeColor('#94a3b8').stroke();
    doc.y = y + 4;
  }
  doc.moveDown(0.6);

  section(doc, 'Réception');
  paragraphe(
    doc,
    "L'acheteur reconnaît avoir reçu le véhicule décrit ci-dessus et les éléments cochés, sous réserve des observations portées sur ce procès-verbal. Cette réception ne prive pas l'acheteur des garanties légales dont il bénéficie."
  );

  signatures(doc, {
    lieu,
    date,
    exemplaires: 'deux',
    gauche: { titre: 'Le vendeur', nom: partyDisplayName(data.societe) },
    droite: { titre: "L'acheteur", nom: partyDisplayName(data.client) }
  });
  terminer(doc, data.societe);
  return fini;
}

// ——————————————————————————————————————————————————————————————
// Bon de commande
// ——————————————————————————————————————————————————————————————

export function genererBonCommande(data, { lieu, date, prix }) {
  const { doc, fini } = nouveauDocument();
  const v = data.vehicule || {};
  const vente = data.vente || {};
  const pro = isPro(data.societe);
  // Numéro propre au bon de commande (le numéro de facture sert de base)
  const numero =
    vente.numeroBonCommande ||
    (vente.numeroFacture ? `BC-${String(vente.numeroFacture).replace(/^F(ACT)?[-_ ]?/i, '')}` : '');

  entete(doc, { titre: 'Bon de commande', reference: numero ? `N° ${numero}` : '', date });
  parties(doc, data.societe, data.client);

  section(doc, 'Véhicule commandé');
  tableau(doc, [...lignesVehicule(v), ['Genre national', v.genreNational]]);

  section(doc, 'Prix et paiement');
  doc.font('Helvetica-Bold').fontSize(13).text(`${pro ? 'Prix TTC' : 'Prix de vente'} : ${prix} €`, doc.page.margins.left, doc.y);
  doc.font('Helvetica').fontSize(10).moveDown(0.3);
  paragraphe(
    doc,
    `Mode de paiement : ${vente.modePaiement || 'à convenir'}. ` +
      (pro
        ? "Régime particulier des biens d'occasion : TVA sur la marge (article 297 A du code général des impôts), non mentionnée et non récupérable par l'acheteur."
        : 'Vente entre particuliers, non soumise à la TVA.')
  );

  section(doc, 'Conditions');
  const garanties = venteAuConsommateur(data)
    ? "Le véhicule bénéficie de la garantie légale de conformité (articles L. 217-3 et suivants du code de la consommation ; présomption de douze mois pour un véhicule d'occasion) et de la garantie des vices cachés (articles 1641 à 1649 du code civil)."
    : 'Le vendeur reste tenu de la garantie des vices cachés (articles 1641 à 1649 du code civil).';
  puces(doc, [
    'Le présent bon de commande engage les parties dès sa signature.',
    vente.dateVente ? `Livraison prévue le ${formatDate(vente.dateVente)}.` : '',
    "L'acheteur déclare avoir pris connaissance de l'état du véhicule, compte tenu de son âge et de son kilométrage.",
    garanties,
    "La propriété est transférée à l'acheteur au paiement complet du prix."
  ]);

  signatures(doc, {
    lieu,
    date,
    gauche: { titre: 'Le vendeur', nom: partyDisplayName(data.societe) },
    droite: { titre: "L'acheteur", mention: 'bon pour commande', nom: partyDisplayName(data.client) }
  });
  terminer(doc, data.societe);
  return fini;
}
