import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { parseMrz, checkDigit } from '../src/services/mrz.js';
import { setClientIa, versDonnees } from '../src/services/documentIa.js';
import { processDocument, parseDocumentText } from '../src/services/documentOcr.js';

test('chiffre de contrôle OACI', () => {
  assert.equal(checkDigit('651206'), '8');
  assert.equal(checkDigit('050693202043'), '8');
});

test('MRZ ancienne CNI : nom, prénom, date vérifiée', () => {
  const m = parseMrz('IDFRADOUEL<<<<<<<<<<<<<<<<<<<<932013\n0506932020438CORINNE<<<<<<<6512068F4');
  assert.equal(m.format, 'cni-ancienne');
  assert.equal(m.nom, 'DOUEL');
  assert.deepEqual(m.prenoms, ['CORINNE']);
  assert.equal(m.dateNaissance, '1965-12-06');
  assert.equal(m.dateNaissanceValide, true);
});

test('MRZ ancienne CNI : corrige les confusions O/0 et I/1 de l’OCR', () => {
  const m = parseMrz('IDFRA D0UEL «««««««««««««««« 932013\n05O6932O2O438CORINNE<<<<<<<65I2O68F4');
  assert.equal(m.dateNaissance, '1965-12-06');
  assert.equal(m.dateNaissanceValide, true);
});

test('MRZ nouvelle CNI (3 lignes)', () => {
  const m = parseMrz(
    'IDFRAX4RTBPFW46<<<<<<<<<<<<<<<\n9007138F3002119FRA<<<<<<<<<<<6\nMARTIN<<MAELYS<GAELLE<MARIE<<<'
  );
  assert.equal(m.format, 'cni-nouvelle');
  assert.equal(m.nom, 'MARTIN');
  assert.equal(m.prenoms[0], 'MAELYS');
  assert.equal(m.dateNaissance, '1990-07-13');
  assert.equal(m.dateNaissanceValide, true);
});

test('MRZ : une date au chiffre de contrôle faux n’est pas validée', () => {
  const m = parseMrz('IDFRADOUEL<<<<<<<<<<<<<<<<<<<<932013\n0506932020438CORINNE<<<<<<<6512078F4');
  assert.equal(m.dateNaissanceValide, false);
});

test('CNI Tesseract : la date vient de la MRZ, plus du n° de carte', () => {
  const texte = [
    'CARTE NATIONALE D’IDENTITÉ',
    'Nom : DOUEL',
    'Prénom(s) : Corinne',
    'IDFRADOUEL<<<<<<<<<<<<<<<<<<<<932013',
    '0506932020438CORINNE<<<<<<<6512068F4'
  ].join('\n');
  const { client, confidence } = parseDocumentText('cni', texte);
  assert.equal(client.dateNaissance, '1965-12-06');
  assert.equal(confidence.mrz, true);
});

test('IA : normalise plaque, VIN et dates de la carte grise', () => {
  const { vehicule } = versDonnees('carte-grise', {
    immatriculation: 'ab 123 cd',
    datePremiereImmat: '2019-03-14',
    titulaire: 'Dupont Jean',
    marque: 'peugeot',
    typeVarianteVersion: 'M1ABC',
    denominationCommerciale: '208',
    vin: 'VF3 CCHMZ6HW O12345',
    genreNational: 'vp',
    energie: 'es',
    puissanceFiscale: '5 CV',
    couleur: ''
  });
  assert.equal(vehicule.immatriculation, 'AB-123-CD');
  assert.equal(vehicule.vin, 'VF3CCHMZ6HW012345');
  assert.equal(vehicule.marque, 'PEUGEOT');
  assert.equal(vehicule.modele, '208');
  assert.equal(vehicule.puissanceFiscale, '5');
});

test('IA : la date MRZ vérifiée l’emporte sur une date visuelle mal lue', () => {
  const { client, confidence } = versDonnees('cni', {
    nom: 'Douël',
    prenom: 'Corinne Marie',
    dateNaissance: '1965-12-08',
    lieuNaissance: 'Paris',
    adresse: '',
    codePostal: '',
    ville: '',
    mrz: 'IDFRADOUEL<<<<<<<<<<<<<<<<<<<<932013\n0506932020438CORINNE<<<<<<<6512068F4'
  });
  assert.equal(client.nom, 'DOUËL');
  assert.equal(client.prenom, 'Corinne');
  assert.equal(client.dateNaissance, '1965-12-06');
  assert.equal(confidence.mrz, true);
});

async function petiteImage() {
  return sharp({ create: { width: 40, height: 30, channels: 3, background: '#fff' } }).png().toBuffer();
}

test('processDocument utilise l’IA quand elle est configurée', async () => {
  let requete = null;
  setClientIa({
    messages: {
      create: async (params) => {
        requete = params;
        return {
          stop_reason: 'end_turn',
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                raisonSociale: 'GARAGE TEST SAS',
                siret: '732 829 320 00074',
                adresse: '1 rue de la Paix',
                codePostal: '75002',
                ville: 'Paris'
              })
            }
          ]
        };
      }
    }
  });
  try {
    const r = await processDocument(await petiteImage(), 'image/png', 'kbis');
    assert.equal(r.method, 'ia');
    assert.equal(r.data.societe.siret, '73282932000074');
    assert.equal(requete.model, 'claude-haiku-5-5');
    assert.equal(requete.output_config.format.type, 'json_schema');
    assert.equal(requete.messages[0].content[0].type, 'image');
    assert.equal(requete.messages[0].content[0].source.media_type, 'image/jpeg');
  } finally {
    setClientIa(null);
  }
});

test('processDocument bascule sur la lecture classique si l’IA échoue', async () => {
  setClientIa({
    messages: {
      create: async () => {
        throw new Error('panne simulée');
      }
    }
  });
  const pdf = Buffer.from('%PDF-1.4 pas un vrai pdf');
  try {
    // Le PDF est invalide : l'important est que l'erreur ne vienne pas de l'IA.
    await processDocument(pdf, 'application/pdf', 'kbis').catch((e) => {
      assert.doesNotMatch(String(e.message), /panne simulée/);
    });
  } finally {
    setClientIa(null);
  }
});

test('reconnaissance sans IA : d’après le texte, puis le nom du fichier', async () => {
  const { classerTexte } = await import('../src/services/documentOcr.js');
  assert.equal(classerTexte("CERTIFICAT D'IMMATRICULATION\nA AB-123-CD"), 'carte-grise');
  assert.equal(classerTexte('IDFRADOUEL<<<<<<<<<<'), 'cni');
  assert.equal(classerTexte('Extrait Kbis\nRegistre du commerce'), 'kbis');
  assert.equal(classerTexte('Certificat de situation administrative détaillé'), 'non-gage');
  assert.equal(classerTexte('PROCÈS-VERBAL DE CONTRÔLE TECHNIQUE'), 'controle-technique');
  assert.equal(classerTexte('Votre facture d’électricité EDF'), 'domicile');
  assert.equal(classerTexte('', 'permis_jean.jpg'), 'permis');
  assert.equal(classerTexte('', 'IMG_2031.jpg'), 'autre');
});

test('dépôt en vrac avec IA : la pièce est reconnue puis lue', async () => {
  const { analyserFichier } = await import('../src/services/documentOcr.js');
  const appels = [];
  setClientIa({
    messages: {
      create: async (params) => {
        appels.push(params);
        const reponse = appels.length === 1
          ? { type: 'carte-grise' }
          : {
              immatriculation: 'AB123CD', datePremiereImmat: '2019-03-14', titulaire: 'DURAND PAUL',
              marque: 'RENAULT', typeVarianteVersion: '', denominationCommerciale: 'CLIO', vin: '',
              genreNational: 'VP', energie: 'ES', puissanceFiscale: '5', couleur: ''
            };
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reponse) }] };
      }
    }
  });
  try {
    const r = await analyserFichier(await petiteImage(), 'image/png', 'scan.png');
    assert.equal(r.documentType, 'carte-grise');
    assert.equal(r.data.vehicule.immatriculation, 'AB-123-CD');
    assert.equal(appels.length, 2);
    assert.ok(appels[0].output_config.format.schema.properties.type.enum.includes('non-gage'));
  } finally {
    setClientIa(null);
  }
});

test('dépôt en vrac avec IA : une pièce non lisible (permis) est seulement reconnue', async () => {
  const { analyserFichier } = await import('../src/services/documentOcr.js');
  let n = 0;
  setClientIa({
    messages: {
      create: async () => {
        n += 1;
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"type":"permis"}' }] };
      }
    }
  });
  try {
    const r = await analyserFichier(await petiteImage(), 'image/png', 'x.png');
    assert.equal(r.documentType, 'permis');
    assert.equal(n, 1);
  } finally {
    setClientIa(null);
  }
});

test('IA carte grise : formule, date du certificat et titulaire structuré', () => {
  const r = versDonnees('carte-grise', {
    immatriculation: 'AB123CD', datePremiereImmat: '2018-05-02', titulaire: 'DURAND PAUL', marque: 'RENAULT',
    typeVarianteVersion: '', denominationCommerciale: 'CLIO', vin: '', genreNational: 'VP', energie: 'ES',
    puissanceFiscale: '5', couleur: '', numeroFormule: '2021 AB 12345', dateCertificat: '2021-03-10',
    titulaireNom: 'Durand', titulairePrenom: 'Paul', titulaireAdresse: '3 rue du Pont', titulaireCodePostal: '57000', titulaireVille: 'Metz'
  });
  assert.equal(r.vehicule.numeroFormule, '2021AB12345');
  assert.equal(r.vehicule.dateCertificat, '2021-03-10');
  assert.deepEqual(r.titulaire, { nom: 'DURAND', prenom: 'Paul', adresse: '3 rue du Pont', codePostal: '57000', ville: 'Metz' });
});

test('IA Kbis : TVA intracommunautaire calculée et représentant légal', () => {
  const r = versDonnees('kbis', { raisonSociale: 'GARAGE', siret: '732 829 320 00074', adresse: '', codePostal: '', ville: '', representantNom: 'Lefèvre', representantPrenom: 'Mathieu' });
  assert.equal(r.societe.numeroTVA, 'FR44732829320');
  assert.equal(r.societe.nom, 'LEFÈVRE');
});

test('contrôle technique : kilométrage lu', () => {
  assert.equal(versDonnees('controle-technique', { kilometrage: '84 500 km', dateControle: '2026-11-02', immatriculation: '', resultat: 'Favorable' }).vehicule.kilometrage, '84500');
  assert.equal(parseDocumentText('controle-technique', 'Kilométrage relevé : 84 500 km').vehicule.kilometrage, '84500');
});

test('carte grise allemande : tous les champs du véhicule et le vendeur UE sont remplis', async () => {
  const { analyserFichier, estPlaqueFrancaise } = await import('../src/services/documentOcr.js');
  assert.ok(estPlaqueFrancaise('AB-123-CD'));
  assert.ok(estPlaqueFrancaise('1234 AB 57'));
  assert.ok(!estPlaqueFrancaise('M-AB 1234'));
  const lire = (pays) => {
    const schemas = [];
    setClientIa({
      messages: {
        create: async (params) => {
          const props = params.output_config.format.schema.properties;
          schemas.push(Object.keys(props));
          const reponse = props.type
            ? { type: 'cg-etrangere' }
            : props.pays
              ? { pays, immatriculation: 'M-AB 1234', datePremiereImmat: '2019-03-14', titulaire: 'MÜLLER HANS', marque: 'volkswagen',
                  typeVarianteVersion: 'AU', denominationCommerciale: 'Golf', vin: 'WVWZZZAUZKW123456', categorieUe: 'M1',
                  energie: 'Diesel', puissanceKw: '110/3500', co2: '119', couleur: 'Gris', dateCertificat: '2021-06-01',
                  titulaireNom: 'Müller', titulairePrenom: 'Hans', titulaireAdresse: 'Hauptstraße 5', titulaireCodePostal: '80331', titulaireVille: 'München' }
              : { immatriculation: 'GH123JK', marque: 'PEUGEOT', denominationCommerciale: '308' };
          return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reponse) }] };
        }
      }
    });
    return analyserFichier(Buffer.from('%PDF-1.4'), 'application/pdf', 'cg.pdf');
  };
  try {
    const de = await lire('D');
    assert.equal(de.documentType, 'cg-etrangere');
    const v = de.data.vehicule;
    assert.equal(v.immatriculationEtrangere, 'M-AB 1234');
    assert.equal(v.marque, 'VOLKSWAGEN');
    assert.equal(v.modele, 'Golf');
    assert.equal(v.vin, 'WVWZZZAUZKW123456');
    assert.equal(v.datePremiereImmat, '2019-03-14');
    assert.equal(v.genreNational, 'VP');
    assert.equal(v.energie, 'GO');
    assert.equal(v.puissanceFiscale, '8'); // 119/45 + (110/40)^1,6 = 2,64 + 5,04
    assert.equal(de.data.titulaire.pays, 'Allemagne');
    assert.equal(de.data.titulaire.ville, 'München');

    const fr = await lire('F');
    assert.equal(fr.documentType, 'carte-grise');
    assert.equal(fr.data.vehicule.immatriculation, 'GH-123-JK');
  } finally {
    setClientIa(null);
  }
});
