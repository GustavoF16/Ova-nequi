import { describe, it, expect } from 'vitest';
import {
  CUENTAS_E2E,
  PROYECTO_CAPTURA,
  PROYECTO_REF_AUTORIZADO,
  PROYECTOS_CAPTURA,
  ETAPAS_CAPTURA,
  ESTADO_CUENTA,
  resolverProyectoCaptura,
  resolverEtapaCaptura,
  validarProyectoRef,
  resolverEmailCaptura,
  validarEmailCaptura,
  registrarCuentaPendienteLimpieza,
  actualizarCuentaPendienteLimpieza,
  extraerObservadoSignUp,
  extraerObservadoOperacion,
  evaluarRegistroAuth,
  debeEjecutarSignUpsRepetidos,
  esLimiteDeSolicitudes
} from './auth-probe-guards.mjs';
import { sanitizarObjeto, TIPO_SECRETO } from './auth-sanitize.mjs';

// C1: cuenta Gmail de Integration, ejecución exclusiva en veuiarvqulhtufdedbay y registro de limpieza.

describe('Identidades E2E por ambiente y proyecto de destino', () => {
  it('define una cuenta Gmail E2E independiente por ambiente', () => {
    expect(CUENTAS_E2E).toEqual({
      Integration: 'ovanequi.integration.e2e@gmail.com',
      Laboratory: 'ovanequi.laboratory.e2e@gmail.com',
      main: 'ovanequi.main.production.e2e@gmail.com'
    });
  });

  it('restringe la ejecución exclusivamente a Integration (veuiarvqulhtufdedbay)', () => {
    expect(PROYECTO_CAPTURA).toBe('Integration');
    expect(PROYECTO_REF_AUTORIZADO).toBe('veuiarvqulhtufdedbay');
    expect(PROYECTOS_CAPTURA).toEqual(['Integration']);
  });

  it('exige --project Integration: sin parámetro falla (no hay valor por defecto)', () => {
    expect(() => resolverProyectoCaptura([])).toThrow(/--project/);
    expect(() => resolverProyectoCaptura(['--run'])).toThrow(/--project/);
    expect(() => resolverProyectoCaptura(['--project'])).toThrow(/--project/);
    expect(() => resolverProyectoCaptura(['--project', ''])).toThrow(/--project/);
  });

  it('acepta --project Integration y rechaza Laboratory, main y desconocidos', () => {
    expect(resolverProyectoCaptura(['--project', 'Integration'])).toBe('Integration');
    expect(() => resolverProyectoCaptura(['--project', 'Laboratory']))
      .toThrow(/solo está autorizada para Integration \(veuiarvqulhtufdedbay\)/);
    expect(() => resolverProyectoCaptura(['--project', 'main']))
      .toThrow(/solo está autorizada para Integration \(veuiarvqulhtufdedbay\)/);
    expect(() => resolverProyectoCaptura(['--project', 'laboratory'])).toThrow(/Integration/);
    expect(() => resolverProyectoCaptura(['--project', 'otro'])).toThrow(/Integration/);
  });

  it('validarProyectoRef exige la URL exacta de veuiarvqulhtufdedbay', () => {
    expect(validarProyectoRef('Integration', 'https://veuiarvqulhtufdedbay.supabase.co'))
      .toBe('https://veuiarvqulhtufdedbay.supabase.co');
    expect(() => validarProyectoRef('Integration', 'https://otroproyecto.supabase.co'))
      .toThrow(/veuiarvqulhtufdedbay/);
    expect(() => validarProyectoRef('Integration', 'https://veuiarvqulhtufdedbay.evil.com'))
      .toThrow(/veuiarvqulhtufdedbay/);
    expect(() => validarProyectoRef('Integration', 'no-es-url')).toThrow(/veuiarvqulhtufdedbay/);
    expect(() => validarProyectoRef('Laboratory', 'https://vcphtirpfcpsxxrftzbw.supabase.co'))
      .toThrow(/no autorizado/);
  });

  it('resuelve la cuenta E2E de Integration', () => {
    expect(resolverEmailCaptura('Integration')).toBe('ovanequi.integration.e2e@gmail.com');
  });

  it('rechaza cuentas de otros ambientes (Laboratory/main)', () => {
    expect(() => resolverEmailCaptura('Laboratory')).toThrow(/no autorizado/);
    expect(() => resolverEmailCaptura('main')).toThrow(/no autorizado/);
  });

  it('--email solo se acepta si coincide EXACTAMENTE con la cuenta de Integration', () => {
    expect(resolverEmailCaptura('Integration', 'ovanequi.integration.e2e@gmail.com'))
      .toBe('ovanequi.integration.e2e@gmail.com');
    expect(() => resolverEmailCaptura('Integration', 'ovanequi.laboratory.e2e@gmail.com'))
      .toThrow(/debe ser ovanequi\.integration\.e2e@gmail\.com/);
    expect(() => resolverEmailCaptura('Integration', 'ovanequi.main.production.e2e@gmail.com'))
      .toThrow(/debe ser ovanequi\.integration\.e2e@gmail\.com/);
  });

  it('valida el formato general del email', () => {
    expect(validarEmailCaptura('ovanequi.integration.e2e@gmail.com')).toBe('ovanequi.integration.e2e@gmail.com');
    expect(() => validarEmailCaptura('sin-arroba')).toThrow();
    expect(() => validarEmailCaptura('')).toThrow();
    expect(() => validarEmailCaptura(null)).toThrow();
  });

  it('exige --etapa A o B (sin valor por defecto)', () => {
    expect(ETAPAS_CAPTURA).toEqual(['A', 'B']);
    expect(resolverEtapaCaptura(['--etapa', 'A'])).toBe('A');
    expect(resolverEtapaCaptura(['--etapa', 'B', '--run'])).toBe('B');
    expect(() => resolverEtapaCaptura([])).toThrow(/--etapa/);
    expect(() => resolverEtapaCaptura(['--etapa'])).toThrow(/--etapa/);
    expect(() => resolverEtapaCaptura(['--etapa', 'C'])).toThrow(/--etapa/);
    expect(() => resolverEtapaCaptura(['--etapa', 'a'])).toThrow(/--etapa/);
  });

  it('extraerObservadoOperacion conserva el status HTTP del error (p. ej. 429) y respaldo 400', () => {
    expect(extraerObservadoOperacion({
      data: { user: null, session: null },
      error: { code: 'over_request_rate_limit', status: 429, message: 'Request rate limit reached' }
    })).toEqual({
      status: 429,
      error_code: 'over_request_rate_limit',
      message: 'Request rate limit reached',
      user_id: null,
      category: 'error'
    });
    expect(extraerObservadoOperacion({
      data: { user: { id: 'u' }, session: {} },
      error: null
    })).toEqual({
      status: 200, error_code: null, message: null, user_id: 'u', category: 'ok'
    });
    expect(extraerObservadoOperacion({
      data: null,
      error: { code: 'invalid_credentials', message: 'Invalid login credentials' }
    }).status).toBe(400);
  });
});

describe('Clasificación del registro (signUp) — estados distintos', () => {
  it('error: ninguno de los estados es true', () => {
    expect(evaluarRegistroAuth({ status: 400, error_code: 'email_address_invalid' })).toEqual({
      aceptada: false, cuentaExistente: false, usuarioCreado: false,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
  });

  it('aceptada + usuario creado + correo confirmado + sesión (confirmación OFF)', () => {
    expect(evaluarRegistroAuth({
      status: 200, user_id: 'uuid', identidades: 1, correo_confirmado: true, sesion_disponible: true
    })).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: true, sesionDisponible: true, utilizable: true
    });
  });

  it('aceptada + usuario creado pero correo SIN confirmar y sin sesión → NO utilizable', () => {
    expect(evaluarRegistroAuth({
      status: 200, user_id: 'uuid', identidades: 1, correo_confirmado: false, sesion_disponible: false
    })).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
  });

  it('aceptada con usuario ofuscado (identities vacío: email ya existente) → cuentaExistente, no usuarioCreado', () => {
    expect(evaluarRegistroAuth({
      status: 200, user_id: 'uuid', identidades: 0, correo_confirmado: false, sesion_disponible: false
    })).toEqual({
      aceptada: true, cuentaExistente: true, usuarioCreado: false,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
  });

  it('error user_already_exists → cuentaExistente, no usuarioCreado', () => {
    expect(evaluarRegistroAuth({
      status: 400, error_code: 'user_already_exists'
    })).toEqual({
      aceptada: false, cuentaExistente: true, usuarioCreado: false,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
  });

  it('usuario creado + correo confirmado sin sesión → utilizable', () => {
    expect(evaluarRegistroAuth({
      status: 200, user_id: 'uuid', identidades: 1, correo_confirmado: true, sesion_disponible: false
    })).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: true, sesionDisponible: false, utilizable: true
    });
  });

  it('usuario creado + sesión disponible sin dato de identidades → utilizable', () => {
    expect(evaluarRegistroAuth({
      status: 200, user_id: 'uuid', identidades: null, correo_confirmado: false, sesion_disponible: true
    })).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: false, sesionDisponible: true, utilizable: true
    });
  });

  it('aceptada sin user_id → no es usuario creado', () => {
    expect(evaluarRegistroAuth({
      status: 200, user_id: null, identidades: 1, correo_confirmado: true, sesion_disponible: true
    })).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: false,
      correoConfirmado: true, sesionDisponible: true, utilizable: false
    });
  });

  it('tolera null/undefined', () => {
    expect(evaluarRegistroAuth(null).utilizable).toBe(false);
    expect(evaluarRegistroAuth(undefined).utilizable).toBe(false);
  });
});

describe('Transformación de la respuesta real de signUp (supabase-js) y reutilización del correo E2E', () => {
  const SECRETOS = [
    { valor: 'Clave1234', tipo: TIPO_SECRETO.PASSWORD },
    { valor: 'ClaveIncorrecta9', tipo: TIPO_SECRETO.PASSWORD },
    { valor: 'NuevaClave9', tipo: TIPO_SECRETO.PASSWORD },
    { valor: 'sb_publishable_EN_1TFHVqjKK5WOVJFz-rA_V6ApeAB3', tipo: TIPO_SECRETO.CLAVE_SUPABASE }
  ];

  it('exporta extraerObservadoSignUp desde la respuesta cruda { data: { user, session }, error }', () => {
    expect(extraerObservadoSignUp({
      data: {
        user: {
          id: 'uuid-int',
          identities: [{ provider: 'email' }],
          email_confirmed_at: '2026-12-28T00:00:00.000Z'
        },
        session: { access_token: 'eyJfalso.falso.firma', refresh_token: 'rt-falso' }
      },
      error: null
    })).toEqual({
      status: 200,
      error_code: null,
      message: null,
      user_id: 'uuid-int',
      category: 'ok',
      identidades: 1,
      correo_confirmado: true,
      sesion_disponible: true
    });
  });

  it('conserva identidades, correo_confirmado y sesion_disponible al sanitizar (no se pierden antes de evaluar)', () => {
    const observado = extraerObservadoSignUp({
      data: {
        user: {
          id: 'uuid-int',
          identities: [{ provider: 'email' }],
          email_confirmed_at: '2026-12-28T00:00:00.000Z'
        },
        session: { access_token: 'eyJfalso.falso.firma', refresh_token: 'rt-falso' }
      },
      error: null
    });

    const sanitizado = sanitizarObjeto(observado, SECRETOS);

    expect(sanitizado.identidades).toBe(1);
    expect(sanitizado.correo_confirmado).toBe(true);
    expect(sanitizado.sesion_disponible).toBe(true);
    expect(sanitizado.user_id).toBe('uuid-int');
    expect(JSON.stringify(sanitizado)).not.toContain('eyJ');
    expect(JSON.stringify(sanitizado)).not.toContain('refresh_token');
  });

  it('escenario 1 — la cuenta NO existe y la confirmación está desactivada: registro aceptado, usuario creado, confirmado y con sesión', () => {
    const observado = extraerObservadoSignUp({
      data: {
        user: { id: 'uuid-int', identities: [{ provider: 'email' }], email_confirmed_at: '2026-12-28T00:00:00.000Z' },
        session: { access_token: 'jwt', refresh_token: 'rt' }
      },
      error: null
    });
    const registro = evaluarRegistroAuth(observado);

    expect(registro).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: true, sesionDisponible: true, utilizable: true
    });
    expect(debeEjecutarSignUpsRepetidos(registro)).toBe(true);
  });

  it('escenario 2 — la cuenta NO existe, confirmación activada: aceptada y creada, pero pendiente de confirmar y sin sesión → NO utilizable', () => {
    const observado = extraerObservadoSignUp({
      data: {
        user: { id: 'uuid-int', identities: [{ provider: 'email' }], email_confirmed_at: null, confirmed_at: null },
        session: null
      },
      error: null
    });
    const registro = evaluarRegistroAuth(observado);

    expect(observado.identidades).toBe(1);
    expect(observado.correo_confirmado).toBe(false);
    expect(observado.sesion_disponible).toBe(false);
    expect(registro).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
    // No se gastan signUps repetidos si falta confirmar el correo
    expect(debeEjecutarSignUpsRepetidos(registro)).toBe(false);
  });

  it('escenario 3 — la cuenta YA existe (confirmación activada → usuario ofuscado con identities []) → cuentaExistente y no utilizable', () => {
    const observado = extraerObservadoSignUp({
      data: {
        user: { id: 'uuid-ofuscado', identities: [], email_confirmed_at: null },
        session: null
      },
      error: null
    });
    const registro = evaluarRegistroAuth(observado);

    expect(observado.identidades).toBe(0);
    expect(registro).toEqual({
      aceptada: true, cuentaExistente: true, usuarioCreado: false,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
    expect(debeEjecutarSignUpsRepetidos(registro)).toBe(false);
  });

  it('escenario 4 — la cuenta YA existe (confirmación desactivada → error user_already_exists) → cuentaExistente y no utilizable', () => {
    const observado = extraerObservadoSignUp({
      data: { user: null, session: null },
      error: { code: 'user_already_exists', message: 'User already registered' }
    });
    const registro = evaluarRegistroAuth(observado);

    expect(observado).toEqual(expect.objectContaining({
      status: 400,
      error_code: 'user_already_exists',
      message: 'User already registered',
      user_id: null,
      category: 'error',
      identidades: null,
      correo_confirmado: false,
      sesion_disponible: false
    }));
    expect(registro).toEqual({
      aceptada: false, cuentaExistente: true, usuarioCreado: false,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
    expect(debeEjecutarSignUpsRepetidos(registro)).toBe(false);
  });

  it('escenario 5 — cuenta existente PENDIENTE de confirmación: el signUp no la distingue de otra existente; no utilizable', () => {
    // Con confirmación ON Supabase devuelve el usuario ofuscado (identities: [])
    const observado = extraerObservadoSignUp({
      data: { user: { id: 'uuid-ofuscado', identities: [], email_confirmed_at: null }, session: null },
      error: null
    });
    const registro = evaluarRegistroAuth(observado);

    expect(registro.cuentaExistente).toBe(true);
    expect(registro.correoConfirmado).toBe(false);
    expect(registro.sesionDisponible).toBe(false);
    expect(registro.utilizable).toBe(false);
    expect(debeEjecutarSignUpsRepetidos(registro)).toBe(false);
  });

  it('escenario 6 — cuenta CONFIRMADA: el signUp no revela la confirmación de cuentas existentes; la sesión la demuestra signin-correcto', () => {
    const observado = extraerObservadoSignUp({
      data: { user: { id: 'uuid-ofuscado', identities: [], email_confirmed_at: null }, session: null },
      error: null
    });
    const registro = evaluarRegistroAuth(observado);

    // La confirmación de una cuenta existente no viaja en signUp; no se marca como confirmada
    expect(registro.correoConfirmado).toBe(false);
    expect(registro.utilizable).toBe(false);
    // Si signin-correcto devuelve sesión (cuenta confirmada + contraseña conocida),
    // el script puede ejecutar updateUser-con-sesion (comportamiento ya cubierto).
  });

  it('escenario 7 — CONTRASEÑA MODIFICADA por una ejecución anterior: cuenta existente → sin signUps repetidos ni sesión automática', () => {
    // La corrida anterior hace updateUser-con-sesion con la contraseña nueva;
    // en la siguiente corrida el signUp ve la cuenta existente y no resetea nada.
    const observado = extraerObservadoSignUp({
      data: { user: null, session: null },
      error: { code: 'user_already_exists', message: 'User already registered' }
    });
    const registro = evaluarRegistroAuth(observado);

    expect(registro.cuentaExistente).toBe(true);
    expect(registro.sesionDisponible).toBe(false);
    expect(registro.utilizable).toBe(false);
    expect(debeEjecutarSignUpsRepetidos(registro)).toBe(false);
  });
});

describe('Registro de limpieza de cuentas E2E', () => {

  it('registra la cuenta Auth ANTES del signUp como verificacion-pendiente', () => {
    const primero = registrarCuentaPendienteLimpieza({ cuentas: [] }, 'e2e.1@example.com', '2026-12-27T00:00:00.000Z');

    expect(primero.cuentas).toHaveLength(1);
    expect(primero.cuentas[0]).toEqual(expect.objectContaining({
      email: 'e2e.1@example.com',
      origen: 'auth-probe-capture (C1)',
      estado: ESTADO_CUENTA.VERIFICACION_PENDIENTE,
      registrada: '2026-12-27T00:00:00.000Z',
      resultadoSignUp: null
    }));
    expect(primero.cuentas[0].comoLimpiar).toContain('Authentication');
    expect(primero.cuentas[0].comoLimpiar).toContain('Users');

    // Repetir el mismo email no duplica la entrada.
    const repetido = registrarCuentaPendienteLimpieza(primero, 'e2e.1@example.com', 'otra');
    expect(repetido.cuentas).toHaveLength(1);

    // Un email distinto se añade a la lista.
    const segundo = registrarCuentaPendienteLimpieza(repetido, 'e2e.2@example.com', 'otra');
    expect(segundo.cuentas.map((c) => c.email)).toEqual(['e2e.1@example.com', 'e2e.2@example.com']);
  });

  it('actualiza a pendiente-limpieza cuando signUp responde 200', () => {
    const inicial = registrarCuentaPendienteLimpieza({ cuentas: [] }, 'e2e.1@example.com', 't0');
    const actualizado = actualizarCuentaPendienteLimpieza(
      inicial, 'e2e.1@example.com', { status: 200, error_code: null }, 't1'
    );

    expect(actualizado.cuentas).toHaveLength(1);
    expect(actualizado.cuentas[0].estado).toBe(ESTADO_CUENTA.PENDIENTE_LIMPIEZA);
    expect(actualizado.cuentas[0].registrada).toBe('t0');
    expect(actualizado.cuentas[0].actualizada).toBe('t1');
    expect(actualizado.cuentas[0].resultadoSignUp).toEqual({ status: 200, error_code: null });
  });

  it('conserva el registro como revisar-manualmente si signUp falla o no hay respuesta', () => {
    const inicial = registrarCuentaPendienteLimpieza({ cuentas: [] }, 'e2e.1@example.com', 't0');

    const conError = actualizarCuentaPendienteLimpieza(
      inicial, 'e2e.1@example.com', { status: 400, error_code: 'user_already_exists' }, 't1'
    );
    expect(conError.cuentas).toHaveLength(1);
    expect(conError.cuentas[0].estado).toBe(ESTADO_CUENTA.REVISAR_MANUALMENTE);
    expect(conError.cuentas[0].resultadoSignUp).toEqual({ status: 400, error_code: 'user_already_exists' });

    const sinRespuesta = actualizarCuentaPendienteLimpieza(
      inicial, 'e2e.1@example.com', null, 't2'
    );
    expect(sinRespuesta.cuentas).toHaveLength(1);
    expect(sinRespuesta.cuentas[0].estado).toBe(ESTADO_CUENTA.REVISAR_MANUALMENTE);
    expect(sinRespuesta.cuentas[0].resultadoSignUp).toEqual({ status: null, error_code: null });
  });

  it('si el email no estaba registrado, lo registra y actualiza en una sola llamada', () => {
    const actualizado = actualizarCuentaPendienteLimpieza(
      {}, 'e2e.9@example.com', { status: 200, error_code: null }, 't1'
    );

    expect(actualizado.cuentas).toHaveLength(1);
    expect(actualizado.cuentas[0].email).toBe('e2e.9@example.com');
    expect(actualizado.cuentas[0].estado).toBe(ESTADO_CUENTA.PENDIENTE_LIMPIEZA);
  });

  it('no toca otras cuentas del registro', () => {
    const inicial = registrarCuentaPendienteLimpieza({ cuentas: [] }, 'e2e.1@example.com', 't0');
    const conDos = registrarCuentaPendienteLimpieza(inicial, 'e2e.2@example.com', 't0');

    const actualizado = actualizarCuentaPendienteLimpieza(
      conDos, 'e2e.1@example.com', { status: 200, error_code: null }, 't1'
    );

    expect(actualizado.cuentas.map((c) => [c.email, c.estado])).toEqual([
      ['e2e.1@example.com', ESTADO_CUENTA.PENDIENTE_LIMPIEZA],
      ['e2e.2@example.com', ESTADO_CUENTA.VERIFICACION_PENDIENTE]
    ]);
  });

  it('tolera un registro inexistente o corrupto', () => {
    expect(registrarCuentaPendienteLimpieza(null, 'e2e.1@example.com').cuentas).toHaveLength(1);
    expect(registrarCuentaPendienteLimpieza({}, 'e2e.1@example.com').cuentas).toHaveLength(1);
    expect(registrarCuentaPendienteLimpieza({ cuentas: 'no-es-array' }, 'e2e.1@example.com').cuentas).toHaveLength(1);
  });

  it('esLimiteDeSolicitudes detecta HTTP 429 y códigos *_rate_limit', () => {
    expect(esLimiteDeSolicitudes({ status: 429 })).toBe(true);
    expect(esLimiteDeSolicitudes({ status: 400, error_code: 'over_request_rate_limit' })).toBe(true);
    expect(esLimiteDeSolicitudes({ status: 400, error_code: 'over_email_send_rate_limit' })).toBe(true);
    expect(esLimiteDeSolicitudes({ status: 400, error_code: 'invalid_credentials' })).toBe(false);
    expect(esLimiteDeSolicitudes(null)).toBe(false);
  });
});
