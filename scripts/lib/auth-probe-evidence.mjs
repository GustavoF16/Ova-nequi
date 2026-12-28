// Construcción de las evidencias C1 (JSON y Markdown) a partir de las capturas.
// Funciones puras (sin I/O ni red) para poder probar:
//  - la estructura del JSON: cada caso tiene `observado` PLANO
//    ({ status, error_code, message, category }), sin `observado.observado`
//    ni objeto `campos` duplicado;
//  - la tabla Markdown: una fila por caso con status, error_code y categoría
//    REALES (no celdas vacías).
// Mantiene la sanitización P1–P8 (construirCapturaSanitizada) y P2
// (camposPermitidos: solo status/error_code/message/category).

import { camposPermitidos, construirCapturaSanitizada } from './auth-sanitize.mjs';

/**
 * Caso que no se ejecuta (p. ej. signUp repetido cuando el signUp inicial no
 * creó la cuenta, o segundo intento de rate-limit tras un 429).
 */
export function casoOmitido(caso, motivo) {
  return {
    caso,
    duracionMs: 0,
    observado: {
      status: null,
      error_code: 'omitido',
      message: motivo,
      user_id: null,
      category: 'precondicion'
    }
  };
}

/**
 * Construye el payload JSON de la evidencia C1.
 * `capturas` = [{ caso, duracionMs, observado }] con `observado` crudo o ya
 * sanitizado; aquí se sanitiza (P1–P8) y se aplica P2.
 */
export function construirEvidenciaC1({
  etapa = null,
  proyecto,
  fecha,
  emailPrueba,
  registroInicial = null,
  capturas = [],
  limpieza = null,
  secretos = []
}) {
  const casos = (capturas ?? []).map((captura) => {
    const base = construirCapturaSanitizada({
      caso: captura.caso,
      esperado: 'ver C1',
      observado: captura.observado ?? null,
      secretos
    });

    return {
      caso: base.caso,
      esperado: base.esperado,
      // P2 + estructura plana: solo campos permitidos, sin anidar otra vez.
      observado: camposPermitidos(base.observado),
      duracionMs: captura.duracionMs ?? null,
      fecha: base.fecha
    };
  });

  return {
    ...(etapa ? { etapa } : {}),
    proyecto,
    fecha,
    emailPrueba,
    ...(registroInicial ? { registroInicial } : {}),
    ...(limpieza ? { limpieza } : {}),
    casos
  };
}

/**
 * Markdown resumen: una fila por caso con los valores de `caso.observado`.
 */
export function construirMarkdownErrores(evidencia) {
  const casos = evidencia?.casos ?? [];
  const registro = evidencia?.registroInicial;
  const filas = casos.map((caso) => {
    const o = caso.observado ?? {};
    return `| ${caso.caso} | ${o.status ?? ''} | ${o.error_code ?? ''} | ${o.category ?? ''} |`;
  });

  return [
    `# Códigos de error observados — ${evidencia?.proyecto ?? ''}`,
    '',
    `Fecha: ${evidencia?.fecha ?? ''}`,
    `Email de prueba: ${evidencia?.emailPrueba ?? ''}`,
    ...(evidencia?.etapa ? [`Etapa: ${evidencia.etapa}`] : []),
    ...(registro ? [
      `Registro inicial: aceptada=${registro.aceptada} cuentaExistente=${registro.cuentaExistente} ` +
      `usuarioCreado=${registro.usuarioCreado} correoConfirmado=${registro.correoConfirmado} ` +
      `sesionDisponible=${registro.sesionDisponible} utilizable=${registro.utilizable}`
    ] : []),
    '',
    '| Caso | Status | error_code | Categoría |',
    '|---|---|---|---|',
    ...filas,
    '',
    '## Limpieza pendiente (manual)',
    '',
    `- Cuenta Auth de prueba: \`${evidencia?.emailPrueba ?? ''}\` → Supabase Dashboard → Authentication → Users → eliminar.`,
    '- Registro: `evidencias/e2e-auth-users-pending-cleanup.json`.',
    '- La captura NO escribe filas en surveys/simulations/certificates.',
    '',
    '> Evidencia sanitizada (P1–P8). La contraseña y la clave anon completa no se registran.'
  ].join('\n');
}
