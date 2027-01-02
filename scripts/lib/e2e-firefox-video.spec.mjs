import { describe, expect, it } from 'vitest';
import { clasificarCancelacionesVideo } from './e2e-firefox-video.mjs';

const url = 'http://localhost:8122/assets/video/video-educativo.mp4';
const request = { index: 0, method: 'GET', url, error: 'NS_ERROR_PARSED_DATA_CACHED', at: 1000 };
const consoleEvent = { index: 0, at: 1001, text: `Failed to load ‘${url}’. A ServiceWorker intercepted the request and encountered an unexpected error.` };

describe('cancelación multimedia de Firefox', () => {
  it('correlaciona la cancelación con la consola solo si se verificó la reproducción', () => {
    expect(clasificarCancelacionesVideo({
      navegador: 'firefox', reproducido: true, url, requests: [request], consoles: [consoleEvent]
    })).toEqual({ requests: [0], consoles: [0] });
  });

  it('no oculta fallos de reproducción, otros recursos, códigos ni errores SW no correlacionados', () => {
    const input = {
      navegador: 'firefox', reproducido: true, url,
      requests: [
        request,
        { ...request, index: 1, url: `${url}.otro` },
        { ...request, index: 2, error: 'NS_ERROR_FAILURE' }
      ],
      consoles: [
        consoleEvent,
        { ...consoleEvent, index: 1 },
        { ...consoleEvent, index: 2, at: 4000 },
        { ...consoleEvent, index: 3, text: 'otro error del Service Worker' }
      ]
    };
    expect(clasificarCancelacionesVideo(input)).toEqual({ requests: [0], consoles: [0] });
    expect(clasificarCancelacionesVideo({ ...input, reproducido: false })).toEqual({ requests: [], consoles: [] });
    expect(clasificarCancelacionesVideo({ ...input, navegador: 'chrome' })).toEqual({ requests: [], consoles: [] });
  });
});
