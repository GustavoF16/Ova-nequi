import { isValidEmail } from './email';

describe('isValidEmail', () => {
  it('acepta un correo válido', () => {
    expect(isValidEmail('ana@example.com')).toBe(true);
    expect(isValidEmail('ana.perez@sub.example.co')).toBe(true);
  });

  it.each([
    '',
    'ana',
    'ana@',
    '@example.com',
    'ana@example',
    'ana @example.com',
    'ana@.com',
    'ana@example.'
  ])('rechaza "%s"', value => {
    expect(isValidEmail(value)).toBe(false);
  });
});
