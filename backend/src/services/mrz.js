/**
 * Lecture de la bande MRZ (zone en bas des CNI / passeports) avec
 * vérification des chiffres de contrôle (norme OACI 9303).
 *
 * Formats gérés :
 *  - CNI française « ancienne » (avant 2021) : 2 lignes de 36 caractères
 *  - CNI française « nouvelle » (2021+, format carte bancaire) : 3 lignes de 30
 *  - Passeport : 2 lignes de 44
 *
 * Un champ n'est renvoyé comme « vérifié » que si son chiffre de contrôle
 * concorde : c'est ce qui rend la MRZ plus fiable que la zone visuelle.
 */

const WEIGHTS = [7, 3, 1];

function charValue(c) {
  if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48;
  if (c >= 'A' && c <= 'Z') return c.charCodeAt(0) - 55;
  return 0; // '<'
}

export function checkDigit(value) {
  let sum = 0;
  for (let i = 0; i < value.length; i += 1) {
    sum += charValue(value[i]) * WEIGHTS[i % 3];
  }
  return String(sum % 10);
}

/** Confusions OCR habituelles dans une zone qui ne doit contenir que des chiffres. */
function toDigits(s) {
  return s
    .replace(/[OQDU]/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/Z/g, '2')
    .replace(/S/g, '5')
    .replace(/G/g, '6')
    .replace(/T/g, '7')
    .replace(/B/g, '8');
}

/** Confusions OCR habituelles dans une zone qui ne doit contenir que des lettres. */
function toLetters(s) {
  return s
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .replace(/2/g, 'Z')
    .replace(/5/g, 'S')
    .replace(/6/g, 'G')
    .replace(/8/g, 'B');
}

/** Nettoie une ligne lue par l'OCR pour n'en garder que l'alphabet MRZ. */
export function cleanMrzLine(line) {
  return String(line || '')
    .toUpperCase()
    .replace(/[«‹(\[{]/g, '<')
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9<]/g, '')
    // « KKK » ou « <K< » en fin de ligne : des chevrons mal lus
    .replace(/(<)K(?=<)/g, '$1<')
    .replace(/K{3,}$/g, (m) => '<'.repeat(m.length));
}

function fitLength(line, len) {
  if (line.length === len) return line;
  if (line.length > len) return line.slice(0, len);
  return line + '<'.repeat(len - line.length);
}

/** AAMMJJ + chiffre de contrôle → { date: 'AAAA-MM-JJ', valide } */
function readDate(raw, check, { naissance = true } = {}) {
  const digits = toDigits(raw);
  const ctrl = toDigits(check);
  if (!/^\d{6}$/.test(digits)) return { date: '', valide: false };
  const yy = parseInt(digits.slice(0, 2), 10);
  const mm = parseInt(digits.slice(2, 4), 10);
  const dd = parseInt(digits.slice(4, 6), 10);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return { date: '', valide: false };
  const currentYY = new Date().getFullYear() % 100;
  // Une date de naissance n'est jamais dans le futur ; une expiration, si.
  const century = naissance ? (yy > currentYY ? 1900 : 2000) : 2000;
  const date = `${century + yy}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`;
  return { date, valide: checkDigit(digits) === ctrl };
}

function readNames(zone) {
  const cleaned = toLetters(zone).replace(/<+$/, '');
  const [nomPart = '', prenomPart = ''] = cleaned.split('<<');
  const nom = nomPart.replace(/</g, ' ').trim();
  const prenoms = prenomPart
    .split(/<+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return { nom, prenoms };
}

function capitalize(s) {
  return s
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_, sep, c) => sep + c.toUpperCase());
}

function parseOldCni(l1, l2) {
  // Ligne 1 : ID FRA NOM(25) BUREAU(6)
  // Ligne 2 : N°(12) C PRENOMS(14) NAISSANCE(6) C SEXE C
  const a = fitLength(l1, 36);
  const b = fitLength(l2, 36);
  const nom = toLetters(a.slice(5, 30)).replace(/<+$/, '').replace(/</g, ' ').trim();
  const prenoms = toLetters(b.slice(13, 27))
    .replace(/<+$/, '')
    .split('<<')
    .map((p) => p.replace(/</g, ' ').trim())
    .filter(Boolean);
  const naissance = readDate(b.slice(27, 33), b[33]);
  const numero = toDigits(b.slice(0, 12));
  const sexe = /[MF]/.test(b[34]) ? b[34] : '';
  return {
    format: 'cni-ancienne',
    nom,
    prenoms,
    dateNaissance: naissance.date,
    dateNaissanceValide: naissance.valide,
    numeroDocument: numero,
    numeroValide: checkDigit(numero) === toDigits(b[12]),
    sexe
  };
}

function parseTd1(l1, l2, l3) {
  // Ligne 1 : ID FRA N°(9) C OPTION(15)
  // Ligne 2 : NAISSANCE(6) C SEXE EXPIRATION(6) C NAT(3) OPTION(11) C
  // Ligne 3 : NOM<<PRENOMS
  const a = fitLength(l1, 30);
  const b = fitLength(l2, 30);
  const c = fitLength(l3, 30);
  const numero = a.slice(5, 14);
  const naissance = readDate(b.slice(0, 6), b[6]);
  const expiration = readDate(b.slice(8, 14), b[14], { naissance: false });
  const { nom, prenoms } = readNames(c);
  return {
    format: 'cni-nouvelle',
    nom,
    prenoms,
    dateNaissance: naissance.date,
    dateNaissanceValide: naissance.valide,
    dateExpiration: expiration.date,
    numeroDocument: numero.replace(/</g, ''),
    numeroValide: checkDigit(numero) === toDigits(a[14]),
    sexe: /[MF]/.test(b[7]) ? b[7] : ''
  };
}

function parseTd3(l1, l2) {
  // Ligne 1 : P< FRA NOM<<PRENOMS
  // Ligne 2 : N°(9) C NAT(3) NAISSANCE(6) C SEXE EXPIRATION(6) C ...
  const a = fitLength(l1, 44);
  const b = fitLength(l2, 44);
  const { nom, prenoms } = readNames(a.slice(5));
  const numero = b.slice(0, 9);
  const naissance = readDate(b.slice(13, 19), b[19]);
  const expiration = readDate(b.slice(21, 27), b[27], { naissance: false });
  return {
    format: 'passeport',
    nom,
    prenoms,
    dateNaissance: naissance.date,
    dateNaissanceValide: naissance.valide,
    dateExpiration: expiration.date,
    numeroDocument: numero.replace(/</g, ''),
    numeroValide: checkDigit(numero) === toDigits(b[9]),
    sexe: /[MF]/.test(b[20]) ? b[20] : ''
  };
}

/**
 * Cherche une MRZ dans un texte OCR et la décode.
 * Renvoie null si aucune MRZ exploitable n'est trouvée.
 */
export function parseMrz(text) {
  const lines = String(text || '')
    .split('\n')
    .map(cleanMrzLine)
    .filter((l) => l.length >= 26 && (l.match(/</g) || []).length >= 1);

  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    const next = lines[i + 1] || '';
    const next2 = lines[i + 2] || '';

    // Passeport : P<FRA… sur ~44 caractères
    if (/^P[<A-Z][A-Z]{3}/.test(l) && l.length >= 40 && next.length >= 40) {
      return parseTd3(l, next);
    }
    // CNI ancienne : IDFRA + nom, ligne de ~36
    if (/^I[D<][A-Z]{3}/.test(l) && l.length >= 33 && next.length >= 33) {
      return parseOldCni(l, next);
    }
    // CNI nouvelle : 3 lignes de ~30
    if (/^I[D<][A-Z]{3}/.test(l) && l.length <= 32 && next && next2) {
      return parseTd1(l, next, next2);
    }
  }

  // Ligne 1 illisible : on tente quand même la ligne 2 seule de l'ancienne CNI
  // (N° 12 chiffres + contrôle + prénoms + naissance) — repérée par sa structure.
  for (const l of lines) {
    if (l.length >= 33 && /^[0-9OIL]{12}[0-9OIL][A-Z<]{14}[0-9OIL]{6}/.test(l)) {
      const partial = parseOldCni('IDFRA', l);
      partial.nom = '';
      return partial;
    }
  }
  return null;
}

/** Prénom MRZ (sans accents, majuscules) mis en forme lisible. */
export function prenomLisible(prenoms) {
  return prenoms?.length ? capitalize(prenoms[0]) : '';
}

/** Compare deux noms sans tenir compte des accents ni de la casse. */
export function sansAccents(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}
