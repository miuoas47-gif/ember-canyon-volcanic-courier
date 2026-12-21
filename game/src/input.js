// Keyboard + mouse input. Keys are tracked as a set; one-shot actions queue up
// for the main loop so a tap between frames is never lost.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.queue = [];
    this.mouse = { x: 0.5, y: 0.5, down: false, steer: false };
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) this.queue.push(k);
      this.keys.add(k);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) / r.width;
      this.mouse.y = (e.clientY - r.top) / r.height;
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.mouse.down = true;
      const r = canvas.getBoundingClientRect();
      this.queue.push({ click: [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] });
    });
    addEventListener('pointerup', () => { this.mouse.down = false; });
  }
  drain() { const q = this.queue; this.queue = []; return q; }
  axes() {
    const k = this.keys;
    let pitch = (k.has('arrowup') ? 1 : 0) - (k.has('arrowdown') ? 1 : 0);
    let roll = (k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0);
    // Hold the mouse button and move: the pointer becomes a stick.
    if (this.mouse.down && this.mouse.steer) {
      roll += (this.mouse.x - 0.5) * 2.4;
      pitch += (0.5 - this.mouse.y) * 2.0;
    }
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      yaw: (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0),
      throttle: (k.has('w') || k.has('shift') ? 1 : 0) - (k.has('s') || k.has('control') ? 1 : 0),
    };
  }
}
