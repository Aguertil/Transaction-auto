/** Script principal référencé par une page HTML du site (null s'il n'y en a pas). */
export function scriptPrincipal(html) {
  return (String(html).match(/\/assets\/index-[\w-]+\.js/) || [])[0] || null;
}
