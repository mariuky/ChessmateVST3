// Tiny zero-dependency static server for the production build.
// Binds to 127.0.0.1 by default (this machine only); set HOST to listen elsewhere.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname (fileURLToPath (import.meta.url));
const distDir = path.join (__dirname, 'dist');
const host = process.env.HOST || '127.0.0.1';
const port = Number (process.env.PORT || 5173);

const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.wasm': 'application/wasm',
    '.mid': 'audio/midi',
};

const server = http.createServer ((req, res) =>
{
    try
    {
        const requestPath = decodeURIComponent (new URL (req.url || '/', 'http://localhost').pathname);
        let filePath = path.normalize (path.join (distDir, requestPath));
        if (!(filePath === distDir || filePath.startsWith (distDir + path.sep)))
        {
            res.writeHead (403);
            res.end ('Forbidden');
            return;
        }

        if (!fs.existsSync (filePath) || fs.statSync (filePath).isDirectory ())
        {
            const index = path.join (filePath, 'index.html');
            if (fs.existsSync (index) && fs.statSync (index).isFile())
                filePath = index;
            else
                filePath = path.join (distDir, 'index.html');
        }

        const stat = fs.statSync (filePath);
        res.writeHead (200, {
            'Content-Type': mimeTypes[path.extname (filePath).toLowerCase ()] || 'application/octet-stream',
            'Content-Length': stat.size,
            'Cache-Control': path.extname (filePath) === '.html' ? 'no-cache' : 'public, max-age=3600',
        });
        fs.createReadStream (filePath).pipe (res);
    }
    catch (error)
    {
        console.error (error);
        res.writeHead (500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end ('Server error');
    }
});

server.listen (port, host, () =>
{
    console.log (`Chessmate web running at http://localhost:${port}/ (listening on ${host}:${port})`);
});
