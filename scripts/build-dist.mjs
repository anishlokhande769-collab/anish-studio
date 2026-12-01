#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');

const files = [
  'index.html',
  'styles.css',
  'reverb-ir.js',
  'wav-exporter.js',
  'tanpura-tabla-engine.js',
  'audio-engine.js',
  'manifest.json',
  'sw.js',
  'icon.svg'
];

fs.mkdirSync(dist, { recursive: true });
for (const f of files) {
  fs.copyFileSync(path.join(root, f), path.join(dist, f));
}

const srcSamples = path.join(root, 'samples');
const dstSamples = path.join(dist, 'samples');
if (fs.existsSync(dstSamples)) {
  fs.rmSync(dstSamples, { recursive: true, force: true });
}
fs.cpSync(srcSamples, dstSamples, { recursive: true });

const headers = `/samples/*
  Cache-Control: public, max-age=31536000, immutable

/sw.js
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache

/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`;
fs.writeFileSync(path.join(dist, '_headers'), headers, 'utf8');
console.log('Built dist/ cleanly with', files.length, 'root files + samples/');
