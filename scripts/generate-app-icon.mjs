import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const RES_DIR = path.resolve('android-app/android/app/src/main/res');

const DENSITIES = [
  { name: 'mipmap-mdpi', launcher: 48, foreground: 108 },
  { name: 'mipmap-hdpi', launcher: 72, foreground: 162 },
  { name: 'mipmap-xhdpi', launcher: 96, foreground: 216 },
  { name: 'mipmap-xxhdpi', launcher: 144, foreground: 324 },
  { name: 'mipmap-xxxhdpi', launcher: 192, foreground: 432 },
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function blendPixel(buf, idx, r, g, b, a) {
  if (a <= 0) return;
  const sa = a / 255;
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * sa + buf[idx] * da * (1 - sa)) / outA);
  buf[idx + 1] = Math.round((g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
  buf[idx + 2] = Math.round((b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function renderIcon(size, mode) {
  // mode: 'square' | 'round' | 'foreground'
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  // Adaptive icon foreground safe zone is inner 66% (radius ~0.33 * size)
  const scale = mode === 'foreground' ? size * 0.68 : size * 0.92;
  const px = 1 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x + 0.5 - cx) / (size / 2);
      const ny = (y + 0.5 - cy) / (size / 2);
      const dist = Math.hypot(nx, ny);

      // Background (#0B1020 with subtle radial studio glow)
      if (mode !== 'foreground') {
        let mask = 1;
        if (mode === 'round') {
          mask = 1 - smoothstep(0.96 - 2 * px, 0.98 + 2 * px, dist);
        } else {
          const ax = Math.max(Math.abs(nx), Math.abs(ny));
          const corner = Math.hypot(Math.max(0, Math.abs(nx) - 0.64), Math.max(0, Math.abs(ny) - 0.64));
          mask = ax > 0.64 ? 1 - smoothstep(0.32 - 2 * px, 0.34 + 2 * px, corner) : 1;
        }
        const glow = Math.max(0, 1 - dist * 1.1) * 0.16;
        const bgR = Math.round(11 + glow * 34);
        const bgG = Math.round(16 + glow * 26);
        const bgB = Math.round(32 + glow * 40);
        buf[idx] = bgR;
        buf[idx + 1] = bgG;
        buf[idx + 2] = bgB;
        buf[idx + 3] = Math.round(mask * 255);
      }

      // Normalized coordinates in motif space [-1, 1]
      const mx = (x + 0.5 - cx) / (scale / 2);
      const my = (y + 0.5 - cy) / (scale / 2);
      const mr = Math.hypot(mx, my);
      const ang = Math.atan2(my, mx);

      // Golden acoustic waveform ring
      const waveAmp = 0.045 * Math.sin(ang * 12) + 0.022 * Math.cos(ang * 6);
      const ringR = 0.72 + waveAmp;
      const ringDist = Math.abs(mr - ringR);
      const ringAlpha = 1 - smoothstep(0.028, 0.055, ringDist);
      if (ringAlpha > 0) {
        const grad = 0.5 + 0.5 * Math.sin(ang - 0.8);
        blendPixel(
          buf,
          idx,
          Math.round(235 + 20 * grad),
          Math.round(168 + 48 * grad),
          Math.round(52 + 58 * grad),
          Math.round(ringAlpha * 235),
        );
      }

      // Inner subtle resonance ring
      const innerDist = Math.abs(mr - 0.56);
      const innerAlpha = (1 - smoothstep(0.01, 0.025, innerDist)) * 0.38;
      if (innerAlpha > 0) {
        blendPixel(buf, idx, 245, 194, 86, Math.round(innerAlpha * 255));
      }

      // Stylized golden Bansuri flute rotated -34 deg
      const theta = -0.59;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const fx = mx * cosT - my * sinT;
      const fy = mx * sinT + my * cosT;

      const fluteHalfLen = 0.68;
      const fluteHalfThick = 0.068;
      if (Math.abs(fx) <= fluteHalfLen + 0.04 && Math.abs(fy) <= fluteHalfThick + 0.04) {
        const bodyDx = Math.max(0, Math.abs(fx) - fluteHalfLen);
        const bodyDy = Math.max(0, Math.abs(fy) - fluteHalfThick);
        const bodyDist = Math.hypot(bodyDx, bodyDy);
        const bodyAlpha = 1 - smoothstep(0.0, 0.022, bodyDist);
        if (bodyAlpha > 0) {
          // Cylindrical golden shading
          const shade = 1 - Math.abs(fy / fluteHalfThick) * 0.35;
          let r = Math.round(248 * shade + 12);
          let g = Math.round(196 * shade + 10);
          let b = Math.round(76 * shade + 8);

          // Decorative dark bands near ends
          if (Math.abs(Math.abs(fx) - 0.56) < 0.022 || Math.abs(fx + 0.34) < 0.016) {
            r = 148;
            g = 96;
            b = 26;
          }

          // Embouchure & 6 finger holes
          const holes = [-0.46, -0.14, -0.02, 0.10, 0.22, 0.34, 0.46];
          for (let h = 0; h < holes.length; h++) {
            const hr = h === 0 ? 0.032 : 0.025;
            const hd = Math.hypot(fx - holes[h], fy);
            if (hd < hr + 0.012) {
              const holeMix = 1 - smoothstep(hr - 0.008, hr + 0.008, hd);
              r = Math.round(r * (1 - holeMix) + 15 * holeMix);
              g = Math.round(g * (1 - holeMix) + 21 * holeMix);
              b = Math.round(b * (1 - holeMix) + 42 * holeMix);
            }
          }

          blendPixel(buf, idx, r, g, b, Math.round(bodyAlpha * 255));
        }
      }
    }
  }
  return encodePng(size, size, buf);
}

for (const d of DENSITIES) {
  const dir = path.join(RES_DIR, d.name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ic_launcher.png'), renderIcon(d.launcher, 'square'));
  fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), renderIcon(d.launcher, 'round'));
  fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), renderIcon(d.foreground, 'foreground'));
  console.log(`Generated ${d.name} (${d.launcher}px / ${d.foreground}px)`);
}
