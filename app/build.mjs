// Construit l'appli dans le dossier parent (racine du site GitHub Pages).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const out = new URL('../', import.meta.url).pathname;
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: ['es2020', 'safari15'], write: false, legalComments: 'none' });
const js = r.outputFiles[0].contents;
const ver = createHash('sha256').update(js).update(readFileSync('src/template.html')).digest('hex').slice(0, 10);
mkdirSync(out + 'assets', { recursive: true });
writeFileSync(out + 'assets/app.js', js);
const tpl = readFileSync('src/template.html', 'utf8');
const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#E9DCC3">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Fouria">
<title>Fouria</title>
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="img/icon-192.png">
<link rel="apple-touch-icon" href="img/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800&display=swap">
<style>
html,body{margin:0;background:#d8d2c6}
body{font-family:Nunito,system-ui,sans-serif;color:#2B2418;display:flex;justify-content:center;min-height:100vh;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
button{font-family:inherit;cursor:pointer;color:inherit}
a{color:#6B4F2C}
#app{width:100%}
#app>div{padding-top:env(safe-area-inset-top);padding-bottom:0}
@media (min-width:600px){body{padding:12px 0}#app>div{width:390px!important;height:min(844px, calc(100dvh - 24px))!important;border-radius:28px;box-shadow:0 8px 30px rgba(0,0,0,.25)}}
@media (max-width:599px){#app>div{max-width:none!important}}
</style>
</head>
<body>
<template id="tpl">${tpl}</template>
<div id="app"></div>
<noscript>Fouria a besoin de JavaScript.</noscript>
<script src="assets/app.js?v=${ver}"></script>
</body>
</html>
`;
writeFileSync(out + 'index.html', html);
writeFileSync(out + 'manifest.webmanifest', JSON.stringify({
  name: 'Fouria', short_name: 'Fouria', lang: 'fr', start_url: './', scope: './', display: 'standalone',
  background_color: '#F4ECDD', theme_color: '#E9DCC3',
  icons: [{ src: 'img/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'img/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'img/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
}, null, 2));
writeFileSync(out + 'sw.js', readFileSync('src/sw.js', 'utf8').replace('__VERSION__', ver));
mkdirSync(out + 'img', { recursive: true }); mkdirSync(out + 'demo', { recursive: true });
for (const f of ['fouria.jpg', 'accueil.jpg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) copyFileSync('static/' + f, out + 'img/' + f);
for (const n of [1, 2, 3, 4]) copyFileSync('static/p' + n + '.jpg', out + 'demo/p' + n + '.jpg');
if (!existsSync(out + '.nojekyll')) writeFileSync(out + '.nojekyll', '');
console.log('ok', ver, js.length);
