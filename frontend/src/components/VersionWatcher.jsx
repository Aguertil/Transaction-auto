import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { scriptPrincipal } from './version.js';

const INTERVALLE = 60 * 1000;

/**
 * Un onglet resté ouvert garde l'ancienne version du site après une mise en
 * ligne. À chaque changement de page (au plus une fois par minute), on compare
 * le script chargé à celui du site : s'il a changé, on recharge la page, à un
 * moment où rien n'est en cours de saisie.
 */
export default function VersionWatcher() {
  const { pathname, search } = useLocation();
  const dernier = useRef(0);

  useEffect(() => {
    if (import.meta.env.DEV || typeof window === 'undefined') return;
    const maintenant = Date.now();
    if (maintenant - dernier.current < INTERVALLE) return;
    dernier.current = maintenant;
    const actuel = scriptPrincipal(
      [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).join(' ')
    );
    if (!actuel) return;
    fetch('/', { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((html) => {
        const enLigne = scriptPrincipal(html);
        if (enLigne && enLigne !== actuel) window.location.reload();
      })
      .catch(() => {});
  }, [pathname, search]);

  return null;
}
