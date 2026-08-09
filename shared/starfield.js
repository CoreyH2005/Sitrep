/* ================================
   SITREP — Personal Command Suite
   Tactical grid background

   Faint olive grid with occasional amber "contact" blips that
   fade in and out — reads as a targeting/surveillance grid rather
   than a decorative starfield.
   ================================ */

function initStarfield(canvasId) {
  const canvas = document.getElementById(canvasId);
  const ctx = canvas.getContext('2d');
  let w, h, blips = [];
  const GRID_SIZE = 64;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedBlips();
  }

  function seedBlips() {
    const count = Math.max(6, Math.floor((w * h) / 140000));
    blips = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.25 + 0.08,
      r: Math.random() * 2 + 2,
    }));
  }

  window.addEventListener('resize', resize);
  resize();

  function draw(ts) {
    ctx.clearRect(0, 0, w, h);
    const t = ts / 1000;

    // faint grid
    ctx.strokeStyle = 'rgba(154,173,63,0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += GRID_SIZE) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += GRID_SIZE) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // radar contact blips — pulse in and out, occasional ring ping
    for (const b of blips) {
      const cycle = (Math.sin(t * b.speed + b.phase) + 1) / 2; // 0..1
      if (cycle < 0.55) continue; // mostly invisible, occasionally "detected"
      const alpha = (cycle - 0.55) / 0.45;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(214,151,31,${alpha * 0.7})`;
      ctx.fill();
      // ping ring
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + (1 - alpha) * 10, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(214,151,31,${alpha * 0.35})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
