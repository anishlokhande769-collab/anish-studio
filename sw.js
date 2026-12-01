'use strict';

const CACHE_NAME = 'studio-daw-v3';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './reverb-ir.js',
  './wav-exporter.js',
  './tanpura-tabla-engine.js',
  './audio-engine.js',
  './manifest.json',
  './icon.svg',
  './samples/tanpura/a-tanpura-thick.mp3',
  './samples/tanpura/bb-tanpura-thick.mp3',
  './samples/tanpura/b-tanpura-thick.mp3',
  './samples/tanpura/c-tanpura-thick.mp3',
  './samples/tanpura/db-tanpura-thick.mp3',
  './samples/tanpura/d-tanpura-thick.mp3',
  './samples/tanpura/eb-tanpura-thick.mp3',
  './samples/tanpura/e-tanpura-thick.mp3',
  './samples/tanpura/f-tanpura-thick.mp3',
  './samples/tanpura/gb-tanpura-thick.mp3',
  './samples/tanpura/g-tanpura-thick.mp3',
  './samples/tanpura/ab-tanpura-thick.mp3',
  './samples/tabla/dha.wav',
  './samples/tabla/dhin.wav',
  './samples/tabla/na.wav',
  './samples/tabla/tin.wav',
  './samples/tabla/ta.wav',
  './samples/tabla/ge.wav',
  './samples/tabla/ke.wav',
  './samples/tabla/kat.wav',
  './samples/tabla/ti.wav',
  './samples/tabla/ra.wav',
  './samples/tabla-loops/manifest.json',
  './samples/tabla-loops/teentaal.mp3',
  './samples/tabla-loops/keherwa.mp3',
  './samples/tabla-loops/dadra.mp3',
  './samples/tabla-loops/rupak.mp3',
  './samples/tabla-loops/jhaptaal.mp3',
  './samples/tabla-loops/ektaal.mp3',
  './samples/tabla-loops/bhajani.mp3',
  './samples/tabla-loops/deepchandi.mp3',
  './samples/tabla-loops/addha_teentaal.mp3',
  './samples/tabla-loops/tilwada.mp3',
  './samples/tabla-loops/jhumra.mp3',
  './samples/tabla-loops/dhamar.mp3',
  './samples/tabla-loops/chautaal.mp3',
  './samples/tabla-loops/ada_chautaal.mp3',
  './samples/tabla-loops/sultaal.mp3',
  './samples/tabla-loops/tevra.mp3',
  './samples/tabla-loops/pashto.mp3',
  './samples/tabla-loops/muglai.mp3',
  './samples/tabla-loops/matta_taal.mp3',
  './samples/tabla-loops/rudra_taal.mp3',
  './samples/tabla-loops/ashtamangal.mp3',
  './samples/tabla-loops/pancham_sawari.mp3',
  './samples/tabla-loops/gajjhampa.mp3',
  './samples/tabla-loops/shikhar_taal.mp3',
  './samples/tabla-loops/lakshmi_taal.mp3'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (!resp || resp.status !== 200 || resp.type !== 'basic') return resp;
        const copy = resp.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        return resp;
      });
    })
  );
});
