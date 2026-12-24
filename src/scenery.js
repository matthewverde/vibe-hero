// Small helpers for building the places where the band plays.
import * as THREE from '../vendor/three.module.min.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const mix = (a, b, x) => a + (b - a) * x, clamp = x => Math.max(0, Math.min(1, x)), ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const noise = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
export const plain = (col, opts) => new THREE.MeshBasicMaterial({ color: col, ...opts });

export function picture(w, h, draw, smooth = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (!smooth) t.magFilter = THREE.NearestFilter;
  return t;
}
export const softDot = () => picture(32, 32, g => { const f = g.createRadialGradient(16, 16, 0, 16, 16, 16); f.addColorStop(0, '#fff'); f.addColorStop(0.5, '#555'); f.addColorStop(1, '#000'); g.fillStyle = f; g.fillRect(0, 0, 32, 32); }, true);

export function amp(s, x, y, z, high = 2) {
  for (let i = 0; i < high; i++) s.box(x, y + 0.42 + i * 0.84, z, 1, 0.8, 0.5, 0x1b1b21).box(x, y + 0.38 + i * 0.84, z + 0.255, 0.88, 0.62, 0.01, 0x34343c).box(x, y + 0.75 + i * 0.84, z + 0.26, 0.88, 0.07, 0.01, 0xb99b4a);
}
