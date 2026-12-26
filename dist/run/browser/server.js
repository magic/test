import fs from 'node:fs';
import http from 'node:http';
import { transpileWithTypescript } from '../../bin/lib/tsTranspile.js';
const RUNNER_HTML = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <script type="importmap">{ "imports": {} }</script>
  </head>
  <body>
    <script type="module">
      import { runPage } from '/m/runtime.js'
      import testCollection from '/m/test.js'
      import { browserOnly } from '/m/filter.js'
      runPage(browserOnly(testCollection))
    </script>
  </body>
</html>
`;
/** Start the thin-slice module server (fixed pre-transpiled sources). */
export const startModuleServer = (modules) => {
    const byPath = new Map(modules.map(m => [m.path, m]));
    const server = http.createServer((req, res) => {
        const [url = '/'] = (req.url || '/').split('?');
        if (url === '/' || url === '/__runner.html') {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(RUNNER_HTML);
            return;
        }
        const mod = byPath.get(url);
        if (mod) {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.end(mod.source);
            return;
        }
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('not found');
    });
    return listen(server);
};
const TS_RE = /\.(ts|tsx|mts|cts)$/;
const fileRunnerHtml = (o) => `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <script type="importmap">${JSON.stringify({ imports: o.importMap })}</script>
  </head>
  <body>
    <script type="module">
      import { runPage } from '${o.runtimeUrl}'
      import testCollection from '${o.entryUrl}'
      import { browserOnly } from '${o.filterUrl}'
      runPage(browserOnly(testCollection))
    </script>
  </body>
</html>
`;
/**
 * Start the real-module file server.
 *
 * Serves the runner page at `/` and any `/@fs<abs>` path by reading the file
 * from disk, transpiling TypeScript to ESM on the fly, and serving it as a
 * JavaScript module.
 */
export const startFileServer = (options) => {
    const server = http.createServer((req, res) => {
        const [url = '/'] = (req.url || '/').split('?');
        if (url === '/' || url === '/__runner.html') {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(fileRunnerHtml(options));
            return;
        }
        if (url.startsWith('/@fs/')) {
            const absPath = decodeURIComponent(url.slice('/@fs'.length));
            try {
                let code = fs.readFileSync(absPath, 'utf8');
                if (TS_RE.test(absPath)) {
                    code = transpileWithTypescript(code);
                }
                res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
                res.end(code);
            }
            catch {
                res.statusCode = 404;
                res.setHeader('Content-Type', 'text/plain; charset=utf-8');
                res.end('not found');
            }
            return;
        }
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('not found');
    });
    return listen(server);
};
const listen = (server) => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        resolve({
            url: `http://127.0.0.1:${address.port}/`,
            close: () => new Promise(done => {
                server.close(() => done());
            }),
        });
    });
});
//# sourceMappingURL=server.js.map