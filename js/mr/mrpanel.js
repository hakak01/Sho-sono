// A flat in-headset panel drawn on a canvas: title, wrapped text lines and buttons. Pointed at with a controller laser.
import * as THREE from 'three';

export class CanvasPanel {
  /** w, h = canvas pixels; widthM = panel width in the room (m). */
  constructor(w, h, widthM, fonts) {
    this.W = w; this.H = h; this.fonts = fonts;
    this.canvas = document.createElement('canvas'); this.canvas.width = w; this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthM, widthM * h / w), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true }));
    this.mesh.userData.panel = this;
    this.buttons = []; this.hover = ''; this.lit = ''; this.key = '';
  }

  /** Button id under a laser hit (uv from the raycaster), or ''. */
  hit(uv) {
    const x = uv.x * this.W, y = (1 - uv.y) * this.H;
    const b = this.buttons.find(b => !b.off && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    return b ? b.id : '';
  }

  /** view = { title, lines: [{ text, color, size }], buttons: [{ id, label, x, y, w, h, on, off, tone }] }. Redraws only on change. */
  draw(view) {
    const key = JSON.stringify(view) + this.hover + '|' + this.lit;
    if (key === this.key) return;
    this.key = key; this.buttons = view.buttons;
    const c = this.ctx, F = this.fonts;
    c.clearRect(0, 0, this.W, this.H);
    c.fillStyle = 'rgba(10,18,21,0.92)'; roundRect(c, 0, 0, this.W, this.H, 22); c.fill();
    c.strokeStyle = '#2f4a52'; c.lineWidth = 3; roundRect(c, 1.5, 1.5, this.W - 3, this.H - 3, 22); c.stroke();
    c.textBaseline = 'middle'; c.textAlign = 'left';
    c.fillStyle = '#e6eef2'; c.font = `700 40px ${F.disp}`; c.fillText(view.title || '', 24, 42);
    let y = view.textTop || 160;
    const maxW = this.W - 48;
    for (const l of view.lines || []) {
      const size = l.size || 30;
      c.font = `${l.bold ? 700 : 500} ${size}px ${F.disp}`; c.fillStyle = l.color || '#cfdde2';
      for (const part of String(l.text).split('\n')) y = wrap(c, part, 24, y, maxW, size * 1.22);
      y += 4;
    }
    for (const b of view.buttons) {
      const hot = b.id === this.hover && !b.off, lit = b.id === this.lit;
      const tone = b.tone === 'danger' ? '#7a2630' : b.tone === 'go' ? '#1d5a3a' : '#16262b';
      c.fillStyle = lit ? '#ffc04d' : b.on ? '#e0a23a' : b.off ? 'rgba(22,38,43,0.45)' : tone;
      roundRect(c, b.x, b.y, b.w, b.h, 12); c.fill();
      c.strokeStyle = hot ? '#9fe0ff' : '#2f4a52'; c.lineWidth = hot ? 5 : 3; roundRect(c, b.x, b.y, b.w, b.h, 12); c.stroke();
      c.fillStyle = lit || b.on ? '#0a1012' : b.off ? '#5d6d72' : '#e6eef2';
      c.textAlign = 'center';
      const lines = String(b.label).split('\n');
      const fs = lines.length > 1 ? 24 : 28;
      c.font = `600 ${fs}px ${F.disp}`;
      lines.forEach((t, i) => c.fillText(t, b.x + b.w / 2, b.y + b.h / 2 + (i - (lines.length - 1) / 2) * fs * 1.1));
      c.textAlign = 'left';
    }
    this.tex.needsUpdate = true;
  }

  flash(id) { this.lit = id; setTimeout(() => { if (this.lit === id) this.lit = ''; }, 220); }
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

function wrap(c, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (c.measureText(test).width > maxW && line) { c.fillText(line, x, y); y += lh; line = w; } else line = test;
  }
  if (line) { c.fillText(line, x, y); y += lh; }
  return y;
}

/** Buttons in rows from the bottom of the panel: rows = [[{ id, label, ... }], ...]. */
export function layoutRows(W, H, rows, rowH = 96, gap = 12, pad = 20) {
  const out = [];
  const top = H - pad - rows.length * rowH - (rows.length - 1) * gap;
  rows.forEach((row, r) => {
    const n = row.length, w = (W - 2 * pad - (n - 1) * gap) / n;
    row.forEach((b, i) => out.push({ ...b, x: pad + i * (w + gap), y: top + r * (rowH + gap), w, h: rowH }));
  });
  return { buttons: out, top };
}
