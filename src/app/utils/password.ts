/**
 * Reglas de contraseña compartidas por el registro y el cambio de contraseña:
 * mínimo 8 caracteres, con mayúscula, minúscula y número.
 */
export const PASSWORD_REQUIREMENTS = 'mínimo 8 caracteres, una mayúscula, una minúscula y un número';

export function isStrongPassword(password: string): boolean {
  return password.length >= 8
    && /[A-Z]/.test(password)
    && /[a-z]/.test(password)
    && /\d/.test(password);
}
