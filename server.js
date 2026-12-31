const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = __dirname;
const port = Number(process.env.PORT || 8080);
const mime = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
  '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};
// Sólo para la suite de demostración: con LIVRE_DEMO_API el panel habla con el servidor de la demo
// y muestra un cartel de datos ficticios. En producción la variable no existe y no cambia nada.
const PRODUCTION_API = 'https://livre-cloud-production.up.railway.app';
const demoApi = (process.env.LIVRE_DEMO_API || '').replace(/\/$/, '');
const demoBadge = '<div style="position:fixed;z-index:99999;left:50%;top:2px;transform:translateX(-50%);padding:1px 10px;border-radius:99px;background:#f2b705;color:#111;font:700 11px/16px system-ui,sans-serif;pointer-events:none;white-space:nowrap">DEMO · datos ficticios</div></body>';
const forDemo = text => text.replaceAll(PRODUCTION_API, demoApi).replaceAll('5492915650870', '5492910000099');
const productionCsp = "default-src 'self'; script-src 'self' https://unpkg.com https://esm.sh blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://unpkg.com https://livre-cloud-production.up.railway.app https://livre-cloud-staging-staging.up.railway.app https://nominatim.openstreetmap.org https://router.project-osrm.org https://esm.sh https://api.elevenlabs.io wss://api.elevenlabs.io; worker-src 'self' blob:; img-src 'self' data: https:; frame-ancestors 'none';";
const csp = demoApi ? forDemo(productionCsp) : productionCsp;

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) return null;
  return isPublic(path.relative(root, file).split(path.sep)) ? file : null;
}

// Sólo se publica lo que usa el panel: ni documentos internos, ni pruebas, ni capturas.
const PUBLIC_DIRS = new Set(['css', 'images', 'js', 'sounds']);
const PUBLIC_FILES = new Set(['index.html', 'preview.html', 'manifest.webmanifest', 'sw.js']);
function isPublic(parts) {
  return parts.length === 1 ? PUBLIC_FILES.has(parts[0]) : PUBLIC_DIRS.has(parts[0]);
}

const server = http.createServer((req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }

  let file;
  try {
    file = safePath(new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad request');
  }
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }

  fs.stat(file, (statError, stats) => {
    if (statError || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const ext = path.extname(file).toLowerCase();
    const headers = {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    };
  if (ext === '.js' || ext === '.css' || ext === '.html' || ext === '.webmanifest' || ext === '.json') {
      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
      headers['Pragma'] = 'no-cache';
      headers['Expires'] = '0';
    }
    // Librería y videos 3D: la carpeta lleva la versión, quedan guardados en el navegador.
    if (path.relative(root, file).startsWith(path.join('js', 'vendor') + path.sep)) {
      headers['Cache-Control'] = 'public, max-age=31536000, immutable';
      delete headers.Pragma;
      delete headers.Expires;
      if ((ext === '.js' || ext === '.bin') && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(file).pipe(zlib.createGzip()).pipe(res);
      }
      // Safari pide los videos por partes.
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (range && Number(range[1]) < stats.size) {
        const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : stats.size - 1, stats.size - 1);
        res.writeHead(206, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${stats.size}`, 'Content-Length': Math.max(0, end - start + 1) });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(file, { start, end }).pipe(res);
      }
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    if (demoApi && (ext === '.js' || ext === '.html')) {
      return fs.readFile(file, 'utf8', (readError, text) => res.end(readError ? '' : forDemo(text).replace('</body>', demoBadge)));
    }
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Livre CRM listening on ${port}`);
});
