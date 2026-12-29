import { describe, it, expect } from 'vitest';
import {
  CUENTAS_E2E,
  variablePasswordPorAmbiente,
  resolverPasswordE2E,
  aliasE2E,
  aliasSegundoUsuario,
  vinculacionCompletaEnPerfil
} from './e2e-accounts.mjs';

// Identidades E2E por ambiente y suministro seguro de la contraseña.

describe('Cuentas E2E por ambiente y contraseña por variable de entorno', () => {
  it('define las tres cuentas Gmail E2E definitivas (sin contraseñas)', () => {
    expect(CUENTAS_E2E).toEqual({
      Integration: 'ovanequi.integration.e2e@gmail.com',
      Laboratory: 'ovanequi.laboratory.e2e@gmail.com',
      main: 'ovanequi.main.production.e2e@gmail.com'
    });
  });

  it('construye el nombre de la variable de entorno por ambiente', () => {
    expect(variablePasswordPorAmbiente('Integration')).toBe('OVA_E2E_PASSWORD_INTEGRATION');
    expect(variablePasswordPorAmbiente('Laboratory')).toBe('OVA_E2E_PASSWORD_LABORATORY');
    expect(variablePasswordPorAmbiente('main')).toBe('OVA_E2E_PASSWORD_MAIN');
  });

  it('lee la contraseña de la variable del ambiente indicado (sin valor por defecto)', () => {
    const env = { OVA_E2E_PASSWORD_INTEGRATION: 'Secreta-123', OVA_E2E_PASSWORD_LABORATORY: 'Otra-456' };
    expect(resolverPasswordE2E('Integration', env)).toBe('Secreta-123');
    expect(resolverPasswordE2E('Laboratory', env)).toBe('Otra-456');
  });

  it('aborta si falta la variable o está vacía (el mensaje solo nombra la variable)', () => {
    expect(() => resolverPasswordE2E('Integration', {})).toThrow(/OVA_E2E_PASSWORD_INTEGRATION/);
    expect(() => resolverPasswordE2E('Integration', { OVA_E2E_PASSWORD_INTEGRATION: '   ' }))
      .toThrow(/OVA_E2E_PASSWORD_INTEGRATION/);
    expect(() => resolverPasswordE2E('main', {})).toThrow(/OVA_E2E_PASSWORD_MAIN/);
  });

  it('no usa la variable de otro ambiente', () => {
    expect(() => resolverPasswordE2E('Integration', { OVA_E2E_PASSWORD_LABORATORY: 'Otra-456' }))
      .toThrow(/OVA_E2E_PASSWORD_INTEGRATION/);
  });

  it('deriva el alias +usuario2 de la cuenta del ambiente', () => {
    expect(aliasSegundoUsuario('ovanequi.integration.e2e@gmail.com'))
      .toBe('ovanequi.integration.e2e+usuario2@gmail.com');
    expect(aliasSegundoUsuario('ovanequi.laboratory.e2e@gmail.com'))
      .toBe('ovanequi.laboratory.e2e+usuario2@gmail.com');
    expect(aliasSegundoUsuario('ovanequi.main.production.e2e@gmail.com'))
      .toBe('ovanequi.main.production.e2e+usuario2@gmail.com');
  });

  it('rechaza emails o etiquetas de alias inválidas', () => {
    expect(() => aliasE2E('sin-arroba', 'validaciones')).toThrow();
    expect(() => aliasE2E('ovanequi.integration.e2e@gmail.com', 'con espacio')).toThrow();
    expect(() => aliasE2E('ovanequi.integration.e2e@gmail.com', 'con@arroba')).toThrow();
    expect(aliasE2E('ovanequi.integration.e2e@gmail.com', 'validaciones'))
      .toBe('ovanequi.integration.e2e+validaciones@gmail.com');
  });

  it('vinculacionCompletaEnPerfil exige VINCULADA y remoteUserId = uid de la sesión', () => {
    expect(vinculacionCompletaEnPerfil({ vinculacion: 'VINCULADA', remoteUserId: 'uid-1' }, 'uid-1')).toBe(true);
    expect(vinculacionCompletaEnPerfil({ vinculacion: 'VINCULADA', remoteUserId: 'uid-1' }, 'uid-2')).toBe(false);
    expect(vinculacionCompletaEnPerfil({ vinculacion: 'RESTRINGIDO', remoteUserId: 'uid-1' }, 'uid-1')).toBe(false);
    expect(vinculacionCompletaEnPerfil({ vinculacion: 'VINCULADA', remoteUserId: '' }, 'uid-1')).toBe(false);
    expect(vinculacionCompletaEnPerfil(null, 'uid-1')).toBe(false);
    expect(vinculacionCompletaEnPerfil({ vinculacion: 'VINCULADA', remoteUserId: 'uid-1' }, null)).toBe(false);
  });
});
