/**
 * Envoi d'e-mails d'ActeDeVente.fr par Resend (même fournisseur que ScreenAPI).
 * API REST appelée directement (pas de dépendance) : https://resend.com/docs/api-reference/emails/send-email
 *
 * Sans RESEND_API_KEY, rien n'est envoyé : l'e-mail est seulement écrit dans
 * les journaux, ce qui permet de tester en local.
 * Expéditeur : RESEND_FROM_EMAIL, sur un domaine vérifié dans Resend (actedevente.fr).
 */

export const SITE_URL = (process.env.FRONTEND_PRIMARY_URL || 'https://www.actedevente.fr').replace(/\/$/, '');
const FROM = () => process.env.RESEND_FROM_EMAIL || 'ActeDeVente.fr <bonjour@actedevente.fr>';
const REPLY_TO = () => process.env.EMAILS_REPONSE || 'mbauto057@gmail.com';

const ACCENT = '#007f72';

/** Échappe le texte fourni par l'utilisateur (prénom…) avant de l'insérer dans le HTML. */
export function esc(value = '') {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * Mise en page commune : paragraphes, liste à puces facultative, un bouton,
 * pied de page légal et lien de désabonnement.
 * Les paragraphes sont du HTML déjà échappé (texte fixe + valeurs passées par esc).
 */
export function layout({ preheader, paragraphs, liste, button, after = [], unsubscribeUrl }) {
  const p = (html) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#1a1a1a">${html}</p>`;
  const ul = liste?.length
    ? `<ul style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:1.6;color:#1a1a1a">${liste.map((li) => `<li style="margin:0 0 6px">${li}</li>`).join('')}</ul>`
    : '';
  const btn = button
    ? `<p style="margin:24px 0"><a href="${button.url}" style="display:inline-block;background:${ACCENT};color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:6px">${esc(button.label)}</a></p>`
    : '';
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ActeDeVente.fr</title></head>
<body style="margin:0;padding:0;background:#f4f6f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f5;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e2e8e6;border-radius:8px">
<tr><td style="padding:28px 32px 8px"><a href="${SITE_URL}" style="font-size:18px;font-weight:700;color:${ACCENT};text-decoration:none">ActeDeVente.fr</a></td></tr>
<tr><td style="padding:16px 32px 16px">
${paragraphs.map(p).join('\n')}
${ul}
${btn}
${after.map(p).join('\n')}
</td></tr></table>
<p style="max-width:560px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#6b7774">
ActeDeVente.fr est édité par MB Auto SASU, 80 B rue de Gandrange, 57185 Vitry-sur-Orne. RCS Thionville 940 751 118.<br>
Une question ? Répondez simplement à cet e-mail.${unsubscribeUrl ? `<br>Vous recevez ces conseils parce que vous avez un compte ActeDeVente.fr. <a href="${unsubscribeUrl}" style="color:#6b7774">Ne plus recevoir ces e-mails</a>.` : ''}</p>
</td></tr></table></body></html>`;
}

/** Version texte : mêmes phrases, sans balises. */
export function plain({ paragraphs, liste, button, after = [], unsubscribeUrl }) {
  const strip = (s) => s.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return [
    ...paragraphs.map(strip),
    ...(liste?.length ? [liste.map((li) => `- ${strip(li)}`).join('\n')] : []),
    ...(button ? [`${button.label} : ${button.url}`] : []),
    ...after.map(strip),
    `--\nActeDeVente.fr, édité par MB Auto SASU, 80 B rue de Gandrange, 57185 Vitry-sur-Orne.${unsubscribeUrl ? `\nNe plus recevoir ces e-mails : ${unsubscribeUrl}` : ''}`
  ].join('\n\n');
}

export const emailsActifs = () => Boolean(process.env.RESEND_API_KEY);

/**
 * Envoie un e-mail. Ne lève jamais d'erreur : renvoie true si Resend l'a accepté.
 * @param {{to:string, subject:string, html:string, text:string, headers?:object, tags?:object[]}} email
 */
export async function sendEmail(email, fetchImpl = fetch) {
  if (!emailsActifs()) {
    console.warn(`[email] RESEND_API_KEY absent, e-mail non envoyé à ${email.to} : « ${email.subject} »`);
    return false;
  }
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM(),
        to: [email.to],
        reply_to: REPLY_TO(),
        subject: email.subject,
        html: email.html,
        text: email.text,
        headers: email.headers,
        tags: email.tags
      })
    });
    if (!res.ok) {
      console.error(`[email] Resend a refusé l'envoi (HTTP ${res.status}) :`, (await res.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (error) {
    console.error('[email] envoi impossible :', error.message);
    return false;
  }
}
