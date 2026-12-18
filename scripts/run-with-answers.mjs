// Ejecuta un comando interactivo y responde sus prompts automáticamente.
//
// Uso:
//   node scripts/run-with-answers.mjs "<comando>" <respuesta> [<respuesta> ...]
//
// Cada respuesta puede ser:
//   texto@ms          → escribe "texto" tras esperar "ms" milisegundos.
//   /regex/=texto     → espera a que la salida coincida con "regex" y escribe "texto".
//   /regex/=texto@ms  → igual, pero si la regex no aparece en "ms", responde igual
//                       (útil con programas que almacenan la salida en búfer).
//
// Ejemplos:
//   node scripts/run-with-answers.mjs "npx cap migrate" "/Are you sure you want to migrate/=y" "/Run Dependency Install/=y"
//   node scripts/run-with-answers.mjs "npx cap migrate" "y@8000" "y@20000"
//
// Variable opcional: ANSWERS_TIMEOUT_MS (máximo total, por defecto 30 minutos).

import { spawn } from 'node:child_process';

const [command, ...answers] = process.argv.slice(2);

if (!command || answers.length === 0) {
  console.error('Uso: node scripts/run-with-answers.mjs "<comando>" <respuesta> [<respuesta> ...]');
  console.error('  respuesta: texto@ms  |  /regex/=texto  |  /regex/=texto@ms');
  process.exit(2);
}

const plan = answers.map(raw => {
  const match = /^\/(.*)\/=(.*?)(?:@(\d+))?$/.exec(raw);
  if (match) {
    return {
      kind: 'regex',
      regex: new RegExp(match[1]),
      text: match[2],
      fallbackMs: match[3] ? Number(match[3]) : null
    };
  }
  const at = raw.lastIndexOf('@');
  if (at > 0) {
    return { kind: 'timer', delayMs: Number(raw.slice(at + 1)) || 0, text: raw.slice(0, at) };
  }
  return { kind: 'timer', delayMs: 3000, text: raw };
});

const child = spawn(command, { shell: true, stdio: ['pipe', 'pipe', 'pipe'] });

let pending = [...plan];
let buffer = '';
let fallbackTimer = null;

const send = text => child.stdin.write(text + '\n');

const pump = () => {
  if (pending.length === 0) {
    return;
  }
  const step = pending[0];

  if (step.kind === 'timer') {
    pending.shift();
    setTimeout(() => {
      send(step.text);
      pump();
    }, step.delayMs);
    return;
  }

  if (step.regex.test(buffer)) {
    pending.shift();
    clearTimeout(fallbackTimer);
    fallbackTimer = null;
    send(step.text);
    pump();
    return;
  }

  if (step.fallbackMs && !fallbackTimer) {
    fallbackTimer = setTimeout(() => {
      fallbackTimer = null;
      if (pending[0] === step) {
        pending.shift();
        send(step.text);
        pump();
      }
    }, step.fallbackMs);
  }
};

const onData = chunk => {
  const text = chunk.toString();
  process.stdout.write(text);
  buffer = (buffer + text).slice(-4000);
  pump();
};

child.stdout.on('data', onData);
child.stderr.on('data', onData);

pump();

const timeoutMs = Number(process.env.ANSWERS_TIMEOUT_MS || 30 * 60 * 1000);
const killer = setTimeout(() => {
  console.error(`\n[run-with-answers] tiempo máximo (${timeoutMs} ms) agotado; se termina el comando.`);
  child.kill();
}, timeoutMs);

child.on('exit', code => {
  clearTimeout(killer);
  if (pending.length > 0) {
    console.error(`\n[run-with-answers] aviso: quedaron ${pending.length} respuesta(s) sin enviar.`);
  }
  process.exit(code ?? 1);
});
