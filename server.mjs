import { readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import worker from './worker.mjs';

const port = Number(process.argv[2] ?? 8766);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Der Port muss zwischen 1 und 65535 liegen.');
}

const origin = `http://127.0.0.1:${port}`;
const root = await realpath(fileURLToPath(new URL('./www/', import.meta.url)));
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.ico', 'image/x-icon'],
]);

const ASSETS = {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Methode nicht erlaubt.', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const notFound = () => new Response('Datei nicht gefunden.', { status: 404 });
    try {
      const { pathname } = new URL(request.url);
      const path = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
      if (!/^[\w.-]+(?:\/[\w.-]+)*$/.test(path) || path.split('/').some(part => part.startsWith('.'))) {
        return notFound();
      }

      const type = contentTypes.get(extname(path));
      if (!type) return notFound();
      const actual = await realpath(resolve(root, path));
      const fromRoot = relative(root, actual);
      if (fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) return notFound();

      const data = await readFile(actual);
      return new Response(request.method === 'HEAD' ? null : data, {
        headers: { 'Content-Type': type, 'Content-Length': String(data.length) },
      });
    } catch (error) {
      if (error instanceof URIError || ['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) return notFound();
      throw error;
    }
  },
};

createServer(async (incoming, outgoing) => {
  try {
    if (!incoming.url?.startsWith('/')) {
      outgoing.writeHead(400).end('Ungültiger Pfad.');
      return;
    }

    const request = new Request(`${origin}${incoming.url}`, {
      method: incoming.method,
      headers: incoming.headers,
    });
    const response = await worker.fetch(request, { ASSETS });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body && request.method !== 'HEAD') {
      await pipeline(Readable.fromWeb(response.body), outgoing);
    } else {
      outgoing.end();
    }
  } catch (error) {
    console.error(error);
    if (outgoing.headersSent) outgoing.destroy();
    else outgoing.writeHead(500).end('Fehler im lokalen Server.');
  }
}).listen(port, '127.0.0.1', () => console.log(`Vorschau: ${origin}`));
