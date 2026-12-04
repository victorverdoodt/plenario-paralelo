// Domínios de e-mail descartável mais comuns (ADR-8). Lista pública e curta de propósito: pega o grosso do abuso
// barato sem bloquear provedores de verdade. Para sugerir um domínio, abra um pull request.
export const DESCARTAVEIS = new Set([
  "10minutemail.com", "10minutemail.net", "20minutemail.com", "33mail.com", "discard.email", "dispostable.com",
  "emailondeck.com", "fakeinbox.com", "getairmail.com", "getnada.com", "guerrillamail.com", "guerrillamail.net",
  "guerrillamail.org", "guerrillamailblock.com", "inboxkitten.com", "mailcatch.com", "maildrop.cc", "mailinator.com",
  "mailinator.net", "mailnesia.com", "mailpoof.com", "mintemail.com", "mohmal.com", "moakt.com", "mytemp.email",
  "nada.email", "sharklasers.com", "spam4.me", "spamgourmet.com", "temp-mail.io", "temp-mail.org", "tempail.com",
  "tempmail.dev", "tempmail.net", "tempmailo.com", "tempr.email", "throwawaymail.com", "trashmail.com", "trashmail.de",
  "yopmail.com", "yopmail.fr", "yopmail.net", "emailfake.com", "burnermail.io", "linshiyouxiang.net",
]);

export function descartavel(email: string): boolean {
  const dominio = email.split("@")[1]?.toLowerCase() ?? "";
  return DESCARTAVEIS.has(dominio) || [...DESCARTAVEIS].some((d) => dominio.endsWith("." + d));
}
