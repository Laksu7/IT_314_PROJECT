'use strict';

/**
 * ELMS — static server for the built Angular app.
 * Data and authentication are handled by Supabase directly from the browser.
 */

const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
      "script-src 'self'; font-src 'self'; connect-src 'self' https://*.supabase.co wss://*.supabase.co; " +
      "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  );
  next();
});

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(
    express.static(PUBLIC_DIR, {
      index: false,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
}

app.use((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).send('Method not allowed');
  const index = path.join(PUBLIC_DIR, 'index.html');
  if (!fs.existsSync(index)) {
    return res.status(503).type('text/plain').send(
      'The Angular frontend has not been built yet.\n\n' +
        'Run:  npm run build\n' +
        'Then restart:  npm start\n',
    );
  }
  res.sendFile(index);
});

app.listen(PORT, () => {
  console.log('');
  console.log('  ELMS — Employee Leave Management System');
  console.log(`  →  http://localhost:${PORT}`);
  console.log('  →  Data and authentication: Supabase (see supabase/README.md)');
  console.log('');
});

module.exports = { app };