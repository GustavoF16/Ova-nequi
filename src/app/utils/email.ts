/**
 * Valida un correo de forma lineal, sin expresiones regulares con cuantificadores
 * solapados (evitan el retroceso superlineal que señalaba el análisis).
 */
export function isValidEmail(email: string): boolean {
  if (!email || /\s/.test(email)) {
    return false;
  }

  const parts = email.split('@');
  if (parts.length !== 2) {
    return false;
  }

  const [local, domain] = parts;
  if (!local || !domain || domain.startsWith('.') || domain.endsWith('.')) {
    return false;
  }

  return domain.includes('.') && domain.split('.').every(label => label.length > 0);
}
