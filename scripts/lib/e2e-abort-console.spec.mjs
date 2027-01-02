import { describe, expect, it } from 'vitest';
import { clasificarConsolaAbortos } from './e2e-abort-console.mjs';

const url = 'https://auth.example.test/auth/v1/user';
const abort = { url, at: 1000 };

describe('consola de una petición abortada deliberadamente', () => {
  it('correlaciona los mensajes de Chrome y Firefox con su aborto, incluso si llegan después', () => {
    const chrome = { text: 'Failed to load resource: net::ERR_FAILED', url, at: 1100 };
    const firefox = { text: `Cross-Origin Request Blocked: remote resource at ${url}. (Reason: CORS request did not succeed)`, url: '', at: 2500 };
    const result = clasificarConsolaAbortos([chrome, firefox], [abort, abort]);
    expect(result.esperados).toEqual([chrome, firefox]);
    expect(result.inesperados).toEqual([]);
  });

  it('no oculta otros errores, destinos ni errores duplicados o tardíos', () => {
    const messages = [
      { text: 'Failed to load resource: net::ERR_FAILED', url, at: 1100 },
      { text: 'Failed to load resource: net::ERR_FAILED', url, at: 1200 },
      { text: 'Failed to load resource: net::ERR_FAILED', url: `${url}/otro`, at: 1300 },
      { text: `remote resource at ${url}. (Reason: CORS header missing)`, url: '', at: 1400 },
      { text: `remote resource at ${url}. (Reason: CORS request did not succeed)`, url: '', at: 6001 }
    ];
    const result = clasificarConsolaAbortos(messages, [abort]);
    expect(result.esperados).toEqual([messages[0]]);
    expect(result.inesperados).toEqual(messages.slice(1));
  });
});
