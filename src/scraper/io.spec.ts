import { EventEmitter } from 'node:events';
import https from 'node:https';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { download } from './demre/download.js';
import { readPdfPages } from './demre/pdf-pages.js';
import { fetchHtml } from './http.js';

vi.mock('node:https', () => ({ default: { get: vi.fn() } }));
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({ getDocument: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(https.get).mockReset();
});

describe('fetchHtml', () => {
  const response = (status: number, body = '') => new Response(body, { status });

  it('devuelve el HTML, o null si la página no existe', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(200, '<p>ok</p>')).mockResolvedValueOnce(response(404)));

    expect(await fetchHtml('https://example.test/a')).toBe('<p>ok</p>');
    expect(await fetchHtml('https://example.test/b')).toBeNull();
  });

  it('reintenta hasta tres veces antes de rendirse', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(async () => response(500));
    vi.stubGlobal('fetch', fetch);

    const result = expect(fetchHtml('https://example.test/a')).rejects.toThrow('HTTP 500');
    await vi.runAllTimersAsync();

    await result;
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

/** Doble de https.get: cada llamada responde con la siguiente respuesta de la lista. */
function serve(...replies: { status: number; location?: string; body?: string }[]) {
  const requests: (EventEmitter & { setTimeout: (ms: number, onTimeout: () => void) => unknown; timeout?: () => void })[] = [];
  vi.mocked(https.get).mockImplementation(((_url: string, _options: object, onResponse: (res: unknown) => void) => {
    const reply = replies.shift();
    const request = Object.assign(new EventEmitter(), {
      setTimeout(_ms: number, onTimeout: () => void) {
        request.timeout = onTimeout.bind(request);
        return request;
      },
      destroy: (error: Error) => request.emit('error', error),
      timeout: undefined as (() => void) | undefined,
    });
    requests.push(request);
    if (reply) {
      const res = Object.assign(new EventEmitter(), {
        statusCode: reply.status,
        headers: { location: reply.location },
        resume: () => {},
      });
      queueMicrotask(() => {
        onResponse(res);
        res.emit('data', Buffer.from(reply.body ?? ''));
        res.emit('end');
      });
    }
    return request;
  }) as unknown as typeof https.get);
  return requests;
}

describe('download (cliente HTTP de DEMRE)', () => {
  it('sigue las redirecciones y entrega los bytes', async () => {
    serve({ status: 301, location: '/nuevo.pdf' }, { status: 200, body: 'PDF' });

    expect(Buffer.from(await download('https://demre.cl/viejo.pdf')).toString()).toBe('PDF');
    expect(vi.mocked(https.get).mock.calls[1]![0]).toBe('https://demre.cl/nuevo.pdf');
  });

  it('sigue la mudanza de DEMRE subiendo a https las redirecciones que llegan por http', async () => {
    serve(
      { status: 302, location: 'https://www.demre.cl/calendario' },
      { status: 302, location: 'http://portaldemre.demre.cl/calendario' },
      { status: 301, location: 'http://portaldemre.demre.cl/calendario/' },
      { status: 302, location: 'calendario-proceso-2027' },
      { status: 200, body: 'HTML' },
    );

    expect(Buffer.from(await download('https://demre.cl/calendario')).toString()).toBe('HTML');
    expect(vi.mocked(https.get).mock.calls.map(([url]) => url)).toEqual([
      'https://demre.cl/calendario',
      'https://www.demre.cl/calendario',
      'https://portaldemre.demre.cl/calendario',
      'https://portaldemre.demre.cl/calendario/',
      'https://portaldemre.demre.cl/calendario/calendario-proceso-2027',
    ]);
  });

  it('falla con un estado distinto de 200', async () => {
    serve({ status: 500 });

    await expect(download('https://demre.cl/x')).rejects.toThrow('HTTP 500');
  });

  it('falla si DEMRE no responde a tiempo', async () => {
    const requests = serve();

    const result = expect(download('https://demre.cl/x')).rejects.toThrow('Tiempo de espera agotado');
    requests[0]!.timeout!();

    await result;
  });
});

describe('readPdfPages', () => {
  it('convierte las coordenadas del PDF a origen superior y descarta los textos vacíos', async () => {
    const page = {
      view: [0, 0, 600, 800],
      getTextContent: async () => ({ items: [{ str: ' NEM ', transform: [1, 0, 0, 1, 40, 700] }, { str: '  ', transform: [] }] }),
    };
    vi.mocked(getDocument).mockReturnValue({ promise: Promise.resolve({ numPages: 1, getPage: async () => page }) } as never);

    expect(await readPdfPages(new Uint8Array())).toEqual([{ items: [{ str: 'NEM', x: 40, y: 100 }] }]);
  });
});
