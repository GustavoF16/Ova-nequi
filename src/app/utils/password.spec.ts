import { isStrongPassword } from './password';

describe('isStrongPassword', () => {
  it('acepta una contraseña con mayúscula, minúscula, número y mínimo 8 caracteres', () => {
    expect(isStrongPassword('Password1')).toBe(true);
    expect(isStrongPassword('Clave1234')).toBe(true);
  });

  it.each([
    '',
    'corta1A',
    'sinmayuscula1',
    'SINMINUSCULA1',
    'SinNumero',
    '12345678'
  ])('rechaza "%s"', value => {
    expect(isStrongPassword(value)).toBe(false);
  });
});
