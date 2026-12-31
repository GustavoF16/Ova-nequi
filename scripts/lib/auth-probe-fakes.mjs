// Doble sintético de Supabase Auth para la simulación local de C1 (sin red).
//
// Reproduce la forma de las respuestas de supabase-js v2:
//   { data: { user, session }, error: { code, status, message } }
// y los estados de la cuenta E2E:
//   - nueva-con-sesion            : no existe, confirmación OFF → 200 con session
//   - nueva-pendiente             : no existe, confirmación ON  → 200 sin session
//   - existente-confirmada        : existe y confirmada (contraseña inicial)
//   - existente-pendiente         : existe sin confirmar (usuario ofuscado)
//   - existente-password-cambiada : existe (contraseña cambiada) → user_already_exists 422
//   - existente-pendiente-429     : existe sin confirmar (usuario ofuscado) + rate limit 429
//   - existente-confirmada-429    : existe confirmada + rate limit 429 en el 4.º signIn
//
// NUNCA hace red: no importa supabase-js ni llama a fetch.

import { CONTRASENAS_SINTETICAS } from './auth-probe-flow.mjs';

/** UUID sintético del usuario de prueba. */
export const UUID_SIMULADO = '00000000-0000-4000-8000-000000000001';

function errorAuth(code, status, message) {
  return { code, status, message };
}

/**
 * Crea el estado en memoria de un proyecto Supabase sintético.
 */
export function crearEstadoSimulado({ email, tipo }) {
  const estado = {
    email,
    cuentas: new Map(),
    confirmacionRequerida: false,
    rateLimitDesdeSignIn: null,
    signInCount: 0,
    sesiones: new Map(),
    id: UUID_SIMULADO
  };

  if (tipo === 'nueva-pendiente') {
    estado.confirmacionRequerida = true;
  } else if (tipo === 'existente-confirmada') {
    estado.cuentas.set(email, {
      id: UUID_SIMULADO,
      password: CONTRASENAS_SINTETICAS.actual,
      confirmado: true
    });
  } else if (tipo === 'existente-pendiente') {
    estado.cuentas.set(email, {
      id: UUID_SIMULADO,
      password: CONTRASENAS_SINTETICAS.actual,
      confirmado: false
    });
    estado.confirmacionRequerida = true;
  } else if (tipo === 'existente-password-cambiada') {
    estado.cuentas.set(email, {
      id: UUID_SIMULADO,
      password: CONTRASENAS_SINTETICAS.nueva,
      confirmado: true
    });
  } else if (tipo === 'existente-pendiente-429') {
    estado.cuentas.set(email, {
      id: UUID_SIMULADO,
      password: CONTRASENAS_SINTETICAS.actual,
      confirmado: false
    });
    estado.confirmacionRequerida = true;
    estado.rateLimitDesdeSignIn = 4; // 4.º signIn → 429
  } else if (tipo === 'existente-confirmada-429') {
    estado.cuentas.set(email, {
      id: UUID_SIMULADO,
      password: CONTRASENAS_SINTETICAS.actual,
      confirmado: true
    });
    estado.rateLimitDesdeSignIn = 4; // 4.º signIn (rate-limit-1) → 429
  }

  return estado;
}

/**
 * Cliente Auth sintético con la interfaz de `client.auth` de supabase-js
 * usada por el flujo C1: signUp, signInWithPassword, setSession, updateUser.
 */
export class FakeSupabaseAuth {
  constructor(estado, llamadas = []) {
    this.estado = estado;
    this.llamadas = llamadas;
    this.token = null;
  }

  _crearSesion(email, cuenta) {
    const n = this.estado.sesiones.size + 1;
    const access_token = `token-sintetico-${n}`;
    const refresh_token = `refresh-sintetico-${n}`;
    this.estado.sesiones.set(access_token, { email, id: cuenta.id });
    return { access_token, refresh_token, user: { id: cuenta.id, email } };
  }

  async signUp({ email, password }) {
    this.llamadas.push({ metodo: 'signUp', email });

    const cuenta = this.estado.cuentas.get(email);
    if (cuenta) {
      if (this.estado.confirmacionRequerida) {
        // Supabase no revela si el email existe: usuario ofuscado con identities vacío
        return {
          data: { user: { id: 'uuid-ofuscado', identities: [], email_confirmed_at: null }, session: null },
          error: null
        };
      }
      return {
        data: { user: null, session: null },
        error: errorAuth('user_already_exists', 422, 'User already registered')
      };
    }

    const nueva = {
      id: this.estado.id,
      password,
      confirmado: !this.estado.confirmacionRequerida
    };
    this.estado.cuentas.set(email, nueva);

    if (this.estado.confirmacionRequerida) {
      return {
        data: {
          user: { id: nueva.id, identities: [{ provider: 'email' }], email_confirmed_at: null },
          session: null
        },
        error: null
      };
    }

    return {
      data: {
        user: {
          id: nueva.id,
          identities: [{ provider: 'email' }],
          email_confirmed_at: '2026-12-28T12:00:00.000Z'
        },
        session: this._crearSesion(email, nueva)
      },
      error: null
    };
  }

  async signInWithPassword({ email, password }) {
    this.llamadas.push({ metodo: 'signInWithPassword', email });
    this.estado.signInCount += 1;

    if (this.estado.rateLimitDesdeSignIn && this.estado.signInCount >= this.estado.rateLimitDesdeSignIn) {
      return {
        data: { user: null, session: null },
        error: errorAuth('over_request_rate_limit', 429, 'Request rate limit reached')
      };
    }

    const cuenta = this.estado.cuentas.get(email);
    if (!cuenta || cuenta.password !== password) {
      return {
        data: { user: null, session: null },
        error: errorAuth('invalid_credentials', 400, 'Invalid login credentials')
      };
    }

    if (!cuenta.confirmado) {
      return {
        data: { user: null, session: null },
        error: errorAuth('email_not_confirmed', 400, 'Email not confirmed')
      };
    }

    const sesion = this._crearSesion(email, cuenta);
    // Como supabase-js real: el signIn deja la sesión guardada en el cliente,
    // por eso `auth.updateUser` funciona después de un signin (lo necesita la
    // auto-recuperación de la contraseña temporal en la etapa B).
    this.token = sesion.access_token;
    return {
      data: { user: { id: cuenta.id, email }, session: sesion },
      error: null
    };
  }

  async setSession({ access_token }) {
    this.llamadas.push({ metodo: 'setSession' });
    this.token = access_token;
    return { data: { user: null, session: { access_token } }, error: null };
  }

  async updateUser({ password }) {
    this.llamadas.push({ metodo: 'updateUser' });

    if (!this.token) {
      return {
        data: { user: null },
        error: errorAuth(null, 400, 'Auth session missing!')
      };
    }

    const sesion = this.estado.sesiones.get(this.token);
    if (!sesion) {
      return {
        data: { user: null },
        error: errorAuth(null, 400, 'Auth session missing!')
      };
    }

    const cuenta = this.estado.cuentas.get(sesion.email);
    if (cuenta) {
      cuenta.password = password;
    }

    return { data: { user: { id: sesion.id, email: sesion.email } }, error: null };
  }
}
