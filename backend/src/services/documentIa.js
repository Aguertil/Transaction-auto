/**
 * Lecture des documents par IA (Claude, via l'API Anthropic).
 *
 * Utilisée en priorité quand ANTHROPIC_API_KEY est défini ; sinon, ou en cas
 * d'erreur, la lecture Tesseract classique prend le relais (documentOcr.js).
 *
 * Rien n'est conservé côté Anthropic au-delà du traitement de la requête
 * (pas de Files API) ; l'image est réduite avant envoi.
 */
import Anthropic from '@anthropic-ai/sdk';
import sharp from 'sharp';
import { parseMrz, prenomLisible } from './mrz.js';

const MODELE = process.env.OCR_IA_MODELE || 'claude-haiku-5-5';
const MAX_PAR_JOUR = parseInt(process.env.OCR_IA_MAX_PAR_JOUR || '500', 10);

let client = null;
let compteur = { jour: '', n: 0 };

/** Pour les tests : injecter un faux client. */
export function setClientIa(fake) {
  client = fake;
}

export function iaDisponible() {
  if (process.env.OCR_IA === 'false') return false;
  return Boolean(client || process.env.ANTHROPIC_API_KEY);
}

function getClient() {
  if (!client) {
    client = new Anthropic({ timeout: 45_000, maxRetries: 1 });
  }
  return client;
}

/** Plafond quotidien pour borner la facture même en cas d'abus. */
function reserverAppel() {
  const jour = new Date().toISOString().slice(0, 10);
  if (compteur.jour !== jour) compteur = { jour, n: 0 };
  if (compteur.n >= MAX_PAR_JOUR) return false;
  compteur.n += 1;
  return true;
}

const str = (description) => ({ type: 'string', description });

function objet(properties) {
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false
  };
}

const VIDE = 'Chaîne vide si absent ou illisible.';

const SCHEMAS = {
  'carte-grise': objet({
    immatriculation: str(`Champ A. Format AA-123-AA (ou ancien format). ${VIDE}`),
    datePremiereImmat: str(`Champ B, au format AAAA-MM-JJ. ${VIDE}`),
    titulaire: str(`Champ C.1 : nom (et prénom) ou raison sociale du titulaire. ${VIDE}`),
    marque: str(`Champ D.1, en majuscules. ${VIDE}`),
    typeVarianteVersion: str(`Champ D.2. ${VIDE}`),
    denominationCommerciale: str(`Champ D.3. ${VIDE}`),
    vin: str(`Champ E : numéro VIN de 17 caractères, sans espaces. ${VIDE}`),
    genreNational: str(`Champ J.1 (ex. VP, CTTE). ${VIDE}`),
    energie: str(`Champ P.3 (ex. GO, ES, EL, EH). ${VIDE}`),
    puissanceFiscale: str(`Champ P.6 : nombre de CV. ${VIDE}`),
    couleur: str(`Couleur si indiquée. ${VIDE}`),
    numeroFormule: str(`Numéro de formule (en haut du certificat, ex. 2021AB12345), sans espaces. ${VIDE}`),
    dateCertificat: str(`Champ I : date du certificat, au format AAAA-MM-JJ. ${VIDE}`),
    titulaireNom: str(`Champ C.1.1 : nom de naissance du titulaire, ou raison sociale si c'est une société. ${VIDE}`),
    titulairePrenom: str(`Champ C.1.2 : prénom(s) du titulaire (vide pour une société). ${VIDE}`),
    titulaireAdresse: str(`Champ C.3 : numéro et rue du titulaire. ${VIDE}`),
    titulaireCodePostal: str(`Champ C.3 : code postal du titulaire. ${VIDE}`),
    titulaireVille: str(`Champ C.3 : commune du titulaire. ${VIDE}`)
  }),
  'cg-etrangere': objet({
    pays: str(`Pays qui a délivré le certificat, code international (D pour l'Allemagne, B, NL, I, E, L, F…). ${VIDE}`),
    immatriculation: str(`Champ A : plaque telle qu'écrite sur le certificat (ex. M-AB 1234). ${VIDE}`),
    datePremiereImmat: str(`Champ B : date de première immatriculation, au format AAAA-MM-JJ. ${VIDE}`),
    titulaire: str(`Champ C.1 (ou C.1.1 + C.1.2) : nom et prénom, ou raison sociale, du titulaire. ${VIDE}`),
    marque: str(`Champ D.1 (Marke), en majuscules. ${VIDE}`),
    typeVarianteVersion: str(`Champ D.2 (Typ / Variante / Version). ${VIDE}`),
    denominationCommerciale: str(`Champ D.3 (Handelsbezeichnung) : dénomination commerciale. ${VIDE}`),
    vin: str(`Champ E (Fahrzeug-Identifizierungsnummer) : VIN de 17 caractères, sans espaces. ${VIDE}`),
    categorieUe: str(`Champ J (catégorie européenne, ex. M1, N1). ${VIDE}`),
    energie: str(`Champ P.3 (Kraftstoffart), tel qu'écrit (ex. Benzin, Diesel, Elektro, Hybr…). ${VIDE}`),
    puissanceKw: str(`Champ P.2 : puissance nette maximale en kW (le nombre avant le « / » s'il y en a un). ${VIDE}`),
    co2: str(`Champ V.7 : émissions de CO2 en g/km (nombre seul). ${VIDE}`),
    couleur: str(`Champ R (Farbe) : couleur, traduite en français. ${VIDE}`),
    dateCertificat: str(`Champ I : date de cette immatriculation, au format AAAA-MM-JJ. ${VIDE}`),
    titulaireNom: str(`Champ C.1.1 : nom du titulaire, ou raison sociale. ${VIDE}`),
    titulairePrenom: str(`Champ C.1.2 : prénom(s) du titulaire. ${VIDE}`),
    titulaireAdresse: str(`Champ C.1.3 : rue et numéro du titulaire. ${VIDE}`),
    titulaireCodePostal: str(`Champ C.1.3 : code postal du titulaire. ${VIDE}`),
    titulaireVille: str(`Champ C.1.3 : ville du titulaire. ${VIDE}`)
  }),
  cni: objet({
    nom: str(`Nom de famille, en majuscules, avec accents. ${VIDE}`),
    prenom: str(`Premier prénom seulement, avec accents. ${VIDE}`),
    dateNaissance: str(`Date de naissance au format AAAA-MM-JJ. ${VIDE}`),
    lieuNaissance: str(`Ville de naissance. ${VIDE}`),
    adresse: str(`Numéro et rue (au dos des anciennes CNI). ${VIDE}`),
    codePostal: str(`Code postal à 5 chiffres. ${VIDE}`),
    ville: str(`Ville de l'adresse. ${VIDE}`),
    mrz: str(
      `Transcription exacte de la bande MRZ (lignes en bas, avec des <), une ligne par ligne séparées par \\n. ${VIDE}`
    )
  }),
  kbis: objet({
    raisonSociale: str(`Dénomination ou raison sociale. ${VIDE}`),
    siret: str(`SIRET du siège à 14 chiffres sans espaces (SIREN + NIC). ${VIDE}`),
    adresse: str(`Numéro et rue du siège. ${VIDE}`),
    codePostal: str(`Code postal du siège. ${VIDE}`),
    ville: str(`Ville du siège. ${VIDE}`),
    representantNom: str(`Nom du représentant légal (gérant, président). ${VIDE}`),
    representantPrenom: str(`Prénom du représentant légal. ${VIDE}`)
  }),
  'controle-technique': objet({
    kilometrage: str(`Kilométrage relevé au compteur, chiffres seuls. ${VIDE}`),
    dateControle: str(`Date du contrôle, au format AAAA-MM-JJ. ${VIDE}`),
    immatriculation: str(`Immatriculation du véhicule contrôlé. ${VIDE}`),
    resultat: str(`Résultat : favorable, défavorable ou contre-visite. ${VIDE}`)
  }),
  domicile: objet({
    nom: str(`Nom de famille du destinataire / titulaire, en majuscules. ${VIDE}`),
    prenom: str(`Prénom du destinataire / titulaire. ${VIDE}`),
    adresse: str(`Numéro et rue du domicile (pas l'adresse de l'émetteur). ${VIDE}`),
    codePostal: str(`Code postal du domicile. ${VIDE}`),
    ville: str(`Ville du domicile. ${VIDE}`)
  })
};

const CONSIGNES = {
  'carte-grise':
    "Ce document est un certificat d'immatriculation français (carte grise). Lis chaque champ d'après son code (A, B, C.1, D.1…).",
  'cg-etrangere':
    "Ce document est un certificat d'immatriculation délivré par un autre pays de l'UE (par exemple une Zulassungsbescheinigung Teil I ou Teil II allemande). Les codes des champs (A, B, C.1, D.1, E, J, P.2, P.3, R, V.7…) sont harmonisés dans l'UE : lis chaque champ d'après son code. Ne transforme pas la plaque au format français.",
  cni: "Ce document est une pièce d'identité (carte nationale d'identité française, ancienne ou nouvelle, ou passeport). Il peut y avoir le recto et le verso.",
  kbis: "Ce document est un extrait Kbis (ou avis de situation SIRENE) d'une société française.",
  'controle-technique': 'Ce document est un procès-verbal de contrôle technique d’un véhicule.',
  domicile:
    "Ce document est un justificatif de domicile (facture d'énergie, internet, avis d'imposition, quittance…). On cherche l'adresse du client destinataire, pas celle de l'émetteur."
};

const SYSTEM =
  "Tu lis des documents administratifs français pour pré-remplir un dossier de vente de véhicule. " +
  'Recopie les valeurs telles qu’elles figurent sur le document, sans rien inventer ni deviner : ' +
  "si une valeur est absente, coupée ou illisible, renvoie une chaîne vide. Les dates vont au format AAAA-MM-JJ.";

const IMAGE_OK = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/** Réduit l'image (coût et latence) en gardant une résolution lisible. */
async function preparerImage(buffer, mimetype) {
  try {
    const data = await sharp(buffer, { failOn: 'none' })
      .rotate()
      .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toBuffer();
    return { media_type: 'image/jpeg', data: data.toString('base64') };
  } catch {
    if (!IMAGE_OK.has(mimetype)) throw new Error('Image illisible');
    return { media_type: mimetype, data: buffer.toString('base64') };
  }
}

async function blocDocument(buffer, mimetype) {
  if (mimetype === 'application/pdf') {
    return {
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: buffer.toString('base64') }
    };
  }
  const source = await preparerImage(buffer, mimetype);
  return { type: 'image', source: { type: 'base64', ...source } };
}

const DATE_ISO = /^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const propre = (v) => String(v || '').replace(/\s+/g, ' ').trim();
const dateIso = (v) => (DATE_ISO.test(propre(v)) ? propre(v) : '');

function normaliserPlaque(v) {
  const s = propre(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = s.match(/^([A-Z]{2})(\d{3})([A-Z]{2})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : propre(v).toUpperCase();
}

function normaliserVin(v) {
  return propre(v)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/[OQ]/g, '0')
    .replace(/I/g, '1');
}

/** N° de TVA intracommunautaire français déduit du SIREN (clé = (12 + 3 × (SIREN mod 97)) mod 97). */
export function tvaDepuisSiren(siretOuSiren) {
  const siren = String(siretOuSiren || '').replace(/\D/g, '').slice(0, 9);
  if (siren.length !== 9) return '';
  const cle = (12 + 3 * (Number(siren) % 97)) % 97;
  return `FR${String(cle).padStart(2, '0')}${siren}`;
}

/** Met la réponse de l'IA dans la même forme que les lecteurs Tesseract. */
/** Énergie au code français (P.3) depuis le libellé d'un certificat étranger. */
function energieFrancaise(v) {
  const t = propre(v).toUpperCase();
  if (!t) return '';
  if (/PLUG|EXTERN|RECHARGE/.test(t) && /DIESEL/.test(t)) return 'GL';
  if (/PLUG|EXTERN|RECHARGE/.test(t)) return 'EE';
  if (/HYBR/.test(t) && /DIESEL/.test(t)) return 'GH';
  if (/HYBR/.test(t)) return 'EH';
  if (/ELEK|ELECT/.test(t)) return 'EL';
  if (/DIESEL|GAZOLE|GASOLIO|GASOLEO/.test(t)) return 'GO';
  if (/BENZIN|PETROL|ESSENCE|BENZINA|GASOLINA|SUPER/.test(t)) return 'ES';
  if (/LPG|GPL|AUTOGAS|FLÜSSIGGAS|FLUSSIGGAS/.test(t)) return 'EG';
  if (/CNG|ERDGAS|GNV/.test(t)) return 'EN';
  return t;
}

/**
 * Puissance administrative française d'un véhicule importé :
 * PA = CO2 / 45 + (P / 40)^1,6, P en kW, arrondie à l'entier le plus proche.
 */
export function puissanceFiscaleImport(kw, co2) {
  const p = Number(String(kw || '').replace(',', '.').match(/[\d.]+/)?.[0]);
  const c = Number(String(co2 || '').replace(',', '.').match(/[\d.]+/)?.[0]);
  if (!p) return '';
  return String(Math.max(1, Math.round((c || 0) / 45 + (p / 40) ** 1.6)));
}

const PAYS_PAR_CODE = {
  D: 'Allemagne', DE: 'Allemagne', B: 'Belgique', BE: 'Belgique', NL: 'Pays-Bas', L: 'Luxembourg', LU: 'Luxembourg',
  I: 'Italie', IT: 'Italie', E: 'Espagne', ES: 'Espagne', P: 'Portugal', PT: 'Portugal', A: 'Autriche', AT: 'Autriche',
  CH: 'Suisse', PL: 'Pologne', CZ: 'Tchéquie', DK: 'Danemark', DK2: 'Danemark', S: 'Suède', SE: 'Suède', IRL: 'Irlande'
};

const GENRE_PAR_CATEGORIE = { M1: 'VP', N1: 'CTTE', L3: 'MTL', L1: 'CL' };

export function versDonnees(documentType, brut) {
  if (documentType === 'cg-etrangere') {
    const immatriculation = propre(brut.immatriculation).toUpperCase();
    const denominationCommerciale = propre(brut.denominationCommerciale);
    const typeVarianteVersion = propre(brut.typeVarianteVersion);
    const categorie = propre(brut.categorieUe).toUpperCase().replace(/\s/g, '').slice(0, 2);
    return {
      pays: propre(brut.pays).toUpperCase(),
      vehicule: {
        immatriculation,
        immatriculationEtrangere: immatriculation,
        vin: normaliserVin(brut.vin),
        marque: propre(brut.marque).toUpperCase(),
        modele: denominationCommerciale || typeVarianteVersion,
        denominationCommerciale,
        typeVarianteVersion,
        datePremiereImmat: dateIso(brut.datePremiereImmat),
        genreNational: GENRE_PAR_CATEGORIE[categorie] || '',
        couleur: propre(brut.couleur),
        titulaire: propre(brut.titulaire).toUpperCase(),
        puissanceFiscale: puissanceFiscaleImport(brut.puissanceKw, brut.co2),
        puissanceKw: propre(brut.puissanceKw).match(/\d+/)?.[0] || '',
        energie: energieFrancaise(brut.energie),
        dateCertificat: dateIso(brut.dateCertificat)
      },
      titulaire: {
        nom: propre(brut.titulaireNom).toUpperCase(),
        prenom: propre(brut.titulairePrenom),
        adresse: propre(brut.titulaireAdresse),
        codePostal: propre(brut.titulaireCodePostal),
        ville: propre(brut.titulaireVille),
        pays: PAYS_PAR_CODE[propre(brut.pays).toUpperCase()] || propre(brut.pays)
      }
    };
  }
  if (documentType === 'carte-grise') {
    const immatriculation = normaliserPlaque(brut.immatriculation);
    const vin = normaliserVin(brut.vin);
    const denominationCommerciale = propre(brut.denominationCommerciale);
    const typeVarianteVersion = propre(brut.typeVarianteVersion);
    const marque = propre(brut.marque).toUpperCase();
    return {
      vehicule: {
        immatriculation,
        vin,
        marque,
        modele: denominationCommerciale || typeVarianteVersion,
        denominationCommerciale,
        typeVarianteVersion,
        datePremiereImmat: dateIso(brut.datePremiereImmat),
        genreNational: propre(brut.genreNational).toUpperCase(),
        couleur: propre(brut.couleur),
        titulaire: propre(brut.titulaire).toUpperCase(),
        puissanceFiscale: propre(brut.puissanceFiscale).replace(/\D/g, ''),
        energie: propre(brut.energie).toUpperCase(),
        numeroFormule: propre(brut.numeroFormule).toUpperCase().replace(/[^A-Z0-9]/g, ''),
        dateCertificat: dateIso(brut.dateCertificat)
      },
      titulaire: {
        nom: propre(brut.titulaireNom).toUpperCase(),
        prenom: propre(brut.titulairePrenom),
        adresse: propre(brut.titulaireAdresse),
        codePostal: propre(brut.titulaireCodePostal).replace(/\D/g, ''),
        ville: propre(brut.titulaireVille)
      },
      confidence: {
        immatriculation: immatriculation.length >= 5,
        vin: vin.length === 17,
        marque: !!marque
      }
    };
  }

  if (documentType === 'cni') {
    let nom = propre(brut.nom).toUpperCase();
    let prenom = propre(brut.prenom).split(/[\s,]+/)[0] || '';
    let dateNaissance = dateIso(brut.dateNaissance);

    // La date de la MRZ a un chiffre de contrôle : si elle est cohérente, elle
    // fait foi. Les noms MRZ n'en ont pas (et sont sans accents, parfois
    // tronqués) : ils ne servent que si la zone visuelle n'a rien donné.
    const mrz = parseMrz(brut.mrz);
    if (mrz) {
      if (!nom && mrz.nom) nom = mrz.nom;
      if (!prenom && mrz.prenoms?.length) prenom = prenomLisible(mrz.prenoms);
      if (mrz.dateNaissanceValide) dateNaissance = mrz.dateNaissance;
    }

    const codePostal = propre(brut.codePostal).replace(/\D/g, '');
    return {
      client: {
        nom,
        prenom,
        adresse: propre(brut.adresse),
        codePostal: codePostal.length === 5 ? codePostal : '',
        ville: propre(brut.ville),
        dateNaissance,
        lieuNaissance: propre(brut.lieuNaissance)
      },
      confidence: {
        nom: nom.length > 1,
        prenom: prenom.length > 1,
        adresse: !!(brut.adresse || codePostal),
        mrz: !!mrz?.dateNaissanceValide
      }
    };
  }

  if (documentType === 'controle-technique') {
    return {
      vehicule: {
        kilometrage: propre(brut.kilometrage).replace(/\D/g, ''),
        dateControleTechnique: dateIso(brut.dateControle),
        resultatControleTechnique: propre(brut.resultat).toLowerCase()
      },
      confidence: { kilometrage: !!propre(brut.kilometrage) }
    };
  }

  if (documentType === 'kbis') {
    const siret = propre(brut.siret).replace(/\D/g, '');
    const raisonSociale = propre(brut.raisonSociale);
    return {
      societe: {
        raisonSociale,
        siret,
        numeroTVA: tvaDepuisSiren(siret),
        nom: propre(brut.representantNom).toUpperCase(),
        prenom: propre(brut.representantPrenom),
        adresse: propre(brut.adresse),
        codePostal: propre(brut.codePostal).replace(/\D/g, ''),
        ville: propre(brut.ville)
      },
      confidence: { raisonSociale: !!raisonSociale, siret: siret.length === 14 }
    };
  }

  // domicile
  const adresse = propre(brut.adresse);
  const codePostal = propre(brut.codePostal).replace(/\D/g, '');
  return {
    client: {
      adresse,
      codePostal,
      ville: propre(brut.ville),
      nom: propre(brut.nom).toUpperCase(),
      prenom: propre(brut.prenom)
    },
    confidence: { adresse: !!(adresse || codePostal) }
  };
}

/**
 * Lit un document avec Claude. Lève une erreur si la lecture IA n'est pas
 * possible : l'appelant bascule alors sur Tesseract.
 */
export async function lireDocumentIa(buffer, mimetype, documentType) {
  const schema = SCHEMAS[documentType];
  if (!schema) throw new Error(`Type de document inconnu: ${documentType}`);
  if (!reserverAppel()) throw new Error('Plafond quotidien de lecture IA atteint');

  const response = await getClient().messages.create({
    model: MODELE,
    max_tokens: 2000,
    thinking: { type: 'disabled' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          await blocDocument(buffer, mimetype),
          { type: 'text', text: `${CONSIGNES[documentType]} Extrais les champs demandés.` }
        ]
      }
    ]
  });

  if (response.stop_reason !== 'end_turn') {
    throw new Error(`Lecture IA interrompue (${response.stop_reason})`);
  }
  const texte = response.content.find((b) => b.type === 'text')?.text;
  if (!texte) throw new Error('Réponse IA vide');
  return versDonnees(documentType, JSON.parse(texte));
}

/** Types de pièces reconnus (les quatre premiers sont lus champ par champ). */
export const TYPES_PIECE = [
  'carte-grise',
  'cni',
  'kbis',
  'domicile',
  'cg-etrangere',
  'permis',
  'controle-technique',
  'non-gage',
  'facture-achat',
  'coc',
  'autre'
];

const SCHEMA_CLASSEMENT = objet({
  type: {
    type: 'string',
    enum: TYPES_PIECE,
    description:
      "carte-grise : certificat d'immatriculation français (« République française », plaque AB-123-CD ou 123 ABC 45, ancien ou nouveau modèle, recto ou verso) ; cni : carte d'identité ou passeport (recto ou verso) ; " +
      'kbis : extrait Kbis ou avis de situation SIRENE ; domicile : facture, avis d’impôt, quittance de loyer, attestation d’assurance habitation ; ' +
      'cg-etrangere : certificat d’immatriculation délivré par un autre pays que la France (Zulassungsbescheinigung, kentekenbewijs, permiso de circulación…) ; permis : permis de conduire ; ' +
      'controle-technique : procès-verbal de contrôle technique ; non-gage : certificat de situation administrative ; ' +
      'facture-achat : facture ou acte de vente d’un véhicule ; coc : certificat de conformité européen ; autre : tout le reste.'
  }
});

/** Reconnaît le type d'une pièce. Lève une erreur si l'IA n'est pas joignable. */
export async function classerDocumentIa(buffer, mimetype) {
  if (!reserverAppel()) throw new Error('Plafond quotidien de lecture IA atteint');
  const response = await getClient().messages.create({
    model: MODELE,
    max_tokens: 200,
    thinking: { type: 'disabled' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA_CLASSEMENT } },
    system: 'Tu classes des pièces justificatives françaises pour un dossier de vente de véhicule.',
    messages: [
      {
        role: 'user',
        content: [await blocDocument(buffer, mimetype), { type: 'text', text: 'Quel est le type de ce document ?' }]
      }
    ]
  });
  if (response.stop_reason !== 'end_turn') throw new Error(`Classement IA interrompu (${response.stop_reason})`);
  const texte = response.content.find((b) => b.type === 'text')?.text;
  const { type } = JSON.parse(texte || '{}');
  return TYPES_PIECE.includes(type) ? type : 'autre';
}
