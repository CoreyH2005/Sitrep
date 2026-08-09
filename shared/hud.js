/* ================================
   SITREP — Personal Command Suite
   HUD reticle canvas

   A targeting-reticle instrument: range rings, compass ticks with
   cardinal labels, a radar sweep tied to real time, and a pulsing
   crosshair core. Reads as tactical optics, not a decorative orb.
   ================================ */

function initHUD(canvasId, opts) {
  const canvas = document.getElementById(canvasId);
  const ctx = canvas.getContext('2d');
  let w, h, cx, cy, radius;

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    w = rect.width; h = rect.height;
    cx = w / 2; cy = h / 2;
    radius = Math.min(w, h) * 0.33;
  }
  window.addEventListener('resize', resize);
  resize();

  const bright = getComputedStyle(document.documentElement).getPropertyValue('--monitor-bright').trim() || '#9aad3f';
  const amber = getComputedStyle(document.documentElement).getPropertyValue('--signal-amber').trim() || '#d6971f';
  const brightRgb = hexToRgb(bright);
  const amberRgb = hexToRgb(amber);

  function hexToRgb(hex) {
    const m = hex.replace('#', '');
    const bigint = parseInt(m, 16);
    return `${(bigint >> 16) & 255},${(bigint >> 8) & 255},${bigint & 255}`;
  }

  function ring(r, alpha, dashed) {
    ctx.beginPath();
    if (dashed) ctx.setLineDash([2, 4]);
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${brightRgb},${alpha})`;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const cardinals = ['N', 'E', 'S', 'W'];

  function draw(ts) {
    ctx.clearRect(0, 0, w, h);
    const t = ts / 1000;

    // range rings
    ring(radius * 0.5, 0.14, true);
    ring(radius * 0.75, 0.14, true);
    ring(radius * 1.0, 0.22, false);

    // compass ticks + cardinal labels
    ctx.font = '10px "IBM Plex Mono", monospace';
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180 - Math.PI / 2;
      const isCardinal = deg % 90 === 0;
      const inner = radius * 1.03;
      const outer = radius * (isCardinal ? 1.13 : 1.07);
      ctx.beginPath();
      ctx.moveTo(cx + inner * Math.cos(rad), cy + inner * Math.sin(rad));
      ctx.lineTo(cx + outer * Math.cos(rad), cy + outer * Math.sin(rad));
      ctx.strokeStyle = isCardinal ? `rgba(${amberRgb},0.7)` : `rgba(${brightRgb},0.3)`;
      ctx.lineWidth = isCardinal ? 1.5 : 1;
      ctx.stroke();

      if (isCardinal) {
        const labelR = radius * 1.22;
        const lx = cx + labelR * Math.cos(rad);
        const ly = cy + labelR * Math.sin(rad);
        ctx.fillStyle = `rgba(${amberRgb},0.85)`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cardinals[deg / 90], lx, ly);
      }
    }

    // progress arc — real data drives this
    const progress = Math.max(0, Math.min(1, opts.progress ? opts.progress() : 0));
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.86, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.strokeStyle = `rgb(${brightRgb})`;
    ctx.lineWidth = 3;
    ctx.lineCap = 'butt';
    ctx.stroke();

    // radar sweep — tied to real seconds, one rotation per minute
    const now = new Date();
    const sweepAngle = ((now.getSeconds() * 1000 + now.getMilliseconds()) / 60000) * Math.PI * 2 - Math.PI / 2;
    const grad = ctx.createLinearGradient(
      cx, cy,
      cx + radius * Math.cos(sweepAngle), cy + radius * Math.sin(sweepAngle)
    );
    grad.addColorStop(0, `rgba(${amberRgb},0)`);
    grad.addColorStop(1, `rgba(${amberRgb},0.85)`);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + radius * Math.cos(sweepAngle), cy + radius * Math.sin(sweepAngle));
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // crosshair core
    const pulse = 0.6 + Math.sin(t * 2.4) * 0.15;
    const armLen = radius * 0.1;
    ctx.strokeStyle = `rgba(${brightRgb},${pulse})`;
    ctx.lineWidth = 1.5;
    [[-1, 0, 1, 0], [0, -1, 0, 1]].forEach(([dx1, dy1, dx2, dy2]) => {
      ctx.beginPath();
      ctx.moveTo(cx + dx1 * armLen * 0.4, cy + dy1 * armLen * 0.4);
      ctx.lineTo(cx + dx1 * armLen, cy + dy1 * armLen);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + dx2 * armLen * 0.4, cy + dy2 * armLen * 0.4);
      ctx.lineTo(cx + dx2 * armLen, cy + dy2 * armLen);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${brightRgb},${pulse + 0.2})`;
    ctx.fill();

    // corner reticle brackets around the whole dial
    const bs = radius * 1.32; // bracket square half-size
    const bl = 14; // bracket arm length
    ctx.strokeStyle = `rgba(${amberRgb},0.4)`;
    ctx.lineWidth = 1.5;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
      const x = cx + sx * bs, y = cy + sy * bs;
      ctx.beginPath();
      ctx.moveTo(x, y + sy * -bl);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * -bl, y);
      ctx.stroke();
    });

    requestAnimationFrame(draw);
  }

  requestAnimationFrame(draw);
}
