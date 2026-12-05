import type { PresetCardStyleId } from '../types';

export interface SplitPresetQrBox {
  qrX: number;
  qrY: number;
  qrSizePx: number;
}

export interface SplitPresetTextOptions {
  businessName?: string;
  headline?: string;
  subheadline?: string;
  cardHeaderText?: string;
  cardSubtext?: string;
  showBusinessName?: boolean;
  showHeadline?: boolean;
  showSubheadline?: boolean;
}

interface PaletteSpec {
  ink: string;
  inkSecondary: string;
  useMetallicGradient?: 'gold' | 'copper' | 'gunmetal';
  iconMode: 'color' | 'outline' | 'metallic-filled';
  cutoutColor: string;
  attributionColor: string;
}

function getPalette(styleId: PresetCardStyleId): PaletteSpec {
  switch (styleId) {
    case 'basic-white-pvc':
      return {
        ink: '#18181B',
        inkSecondary: '#27272A',
        iconMode: 'color',
        cutoutColor: '#FFFFFF',
        attributionColor: '#27272A',
      };
    case 'basic-black-pvc':
      return {
        ink: '#F4F4F5',
        inkSecondary: '#FFFFFF',
        iconMode: 'outline',
        cutoutColor: '#18181B',
        attributionColor: '#E4E4E7',
      };
    case 'basic-kraft':
      return {
        ink: '#2D251E',
        inkSecondary: '#231C16',
        iconMode: 'outline',
        cutoutColor: '#C6A47A',
        attributionColor: '#231C16',
      };
    case 'premium-24k-gold-blue':
      return {
        ink: '#ECCB6E',
        inkSecondary: '#F6DF98',
        useMetallicGradient: 'gold',
        iconMode: 'metallic-filled',
        cutoutColor: '#0C1B36',
        attributionColor: '#F6DF98',
      };
    case 'premium-chameleon-metal':
      return {
        ink: '#E4B497',
        inkSecondary: '#F0C7AE',
        useMetallicGradient: 'copper',
        iconMode: 'metallic-filled',
        cutoutColor: '#292E4A',
        attributionColor: '#F3C9B0',
      };
    case 'premium-platinum-map':
      return {
        ink: '#2F3540',
        inkSecondary: '#1F242D',
        useMetallicGradient: 'gunmetal',
        iconMode: 'metallic-filled',
        cutoutColor: '#E5E8EE',
        attributionColor: '#1F242D',
      };
  }
}

function createMetallicFill(
  ctx: CanvasRenderingContext2D,
  kind: 'gold' | 'copper' | 'gunmetal' | undefined,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fallback: string
): string | CanvasGradient {
  if (!kind) return fallback;
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  if (kind === 'gold') {
    g.addColorStop(0, '#FCE38A');
    g.addColorStop(0.45, '#D4AF37');
    g.addColorStop(0.75, '#F5D67B');
    g.addColorStop(1, '#9E781E');
    return g;
  }
  if (kind === 'copper') {
    g.addColorStop(0, '#F3C9B0');
    g.addColorStop(0.5, '#D19377');
    g.addColorStop(0.8, '#E7B599');
    g.addColorStop(1, '#9E624C');
    return g;
  }
  g.addColorStop(0, '#2B303A');
  g.addColorStop(0.5, '#464D5B');
  g.addColorStop(1, '#1E232B');
  return g;
}

function seededRand(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function drawBackground(ctx: CanvasRenderingContext2D, styleId: PresetCardStyleId, w: number, h: number) {
  if (styleId === 'basic-white-pvc') {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#FFFFFF');
    bg.addColorStop(1, '#F6F6F8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = Math.max(1.5, w * 0.0025);
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
    return;
  }

  if (styleId === 'basic-black-pvc') {
    const bg = ctx.createRadialGradient(w * 0.35, h * 0.25, w * 0.08, w * 0.5, h * 0.5, w * 0.85);
    bg.addColorStop(0, '#232327');
    bg.addColorStop(1, '#141416');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (styleId === 'basic-kraft') {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#CEAD83');
    bg.addColorStop(0.5, '#C4A176');
    bg.addColorStop(1, '#B89367');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Deterministic organic kraft paper fibers & flecks
    const rand = seededRand(47203);
    const specks = Math.round((w * h) / 700);
    for (let i = 0; i < specks; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = Math.max(0.6, rand() * (w * 0.0018));
      ctx.fillStyle = rand() > 0.45 ? 'rgba(65, 44, 24, 0.14)' : 'rgba(246, 232, 210, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (styleId === 'premium-24k-gold-blue') {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#091427');
    bg.addColorStop(0.55, '#102446');
    bg.addColorStop(1, '#081224');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle embossed navy wave ribbons across background
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const yBase = h * (0.12 + i * 0.16);
      ctx.beginPath();
      ctx.moveTo(-w * 0.1, yBase);
      ctx.bezierCurveTo(w * 0.28, yBase - h * 0.11, w * 0.65, yBase + h * 0.12, w * 1.1, yBase - h * 0.03);
      ctx.lineTo(w * 1.1, h * 1.1);
      ctx.lineTo(-w * 0.1, h * 1.1);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(23, 52, 98, 0.24)' : 'rgba(6, 13, 28, 0.28)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(-w * 0.1, yBase);
      ctx.bezierCurveTo(w * 0.28, yBase - h * 0.11, w * 0.65, yBase + h * 0.12, w * 1.1, yBase - h * 0.03);
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.12)';
      ctx.lineWidth = Math.max(1, w * 0.0018);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (styleId === 'premium-chameleon-metal') {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#184244');
    bg.addColorStop(0.42, '#27314F');
    bg.addColorStop(0.75, '#3E2B48');
    bg.addColorStop(1, '#4C2D3D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle PCB micro-etching circuit traces from corners
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 198, 198, 0.22)';
    ctx.fillStyle = 'rgba(228, 180, 151, 0.24)';
    ctx.lineWidth = Math.max(1, w * 0.0016);
    const traces: Array<Array<[number, number]>> = [
      [[0.02, 0.14], [0.18, 0.14], [0.24, 0.08], [0.34, 0.08]],
      [[0.02, 0.21], [0.14, 0.21], [0.19, 0.26], [0.28, 0.26]],
      [[0.02, 0.34], [0.1, 0.34], [0.15, 0.4]],
      [[0.98, 0.12], [0.84, 0.12], [0.78, 0.18], [0.69, 0.18]],
      [[0.98, 0.22], [0.86, 0.22], [0.8, 0.28]],
      [[0.98, 0.36], [0.9, 0.36], [0.85, 0.42]],
      [[0.04, 0.96], [0.12, 0.88], [0.22, 0.88]],
      [[0.96, 0.94], [0.88, 0.94], [0.82, 0.88]],
    ];
    for (const pts of traces) {
      ctx.beginPath();
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px * w, py * h);
        else ctx.lineTo(px * w, py * h);
      });
      ctx.stroke();
      const [ex, ey] = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(ex * w, ey * h, Math.max(2, w * 0.0038), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // premium-platinum-map
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#D4D9E0');
  bg.addColorStop(0.45, '#EFF2F6');
  bg.addColorStop(0.75, '#CFD5DE');
  bg.addColorStop(1, '#B4BCC7');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Laser-engraved topographic contour rings
  ctx.save();
  ctx.strokeStyle = 'rgba(47, 53, 64, 0.22)';
  ctx.lineWidth = Math.max(1, w * 0.0018);
  const centers: Array<[number, number, number]> = [
    [w * 0.1, h * 0.2, 6],
    [w * 0.88, h * 0.14, 5],
    [w * 0.16, h * 0.84, 6],
    [w * 0.92, h * 0.86, 5],
  ];
  for (const [cx, cy, rings] of centers) {
    for (let rIdx = 1; rIdx <= rings; rIdx++) {
      const rx = w * (0.06 + rIdx * 0.055);
      const ry = h * (0.045 + rIdx * 0.048);
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.15; a += 0.15) {
        const wobble = 1 + 0.12 * Math.sin(a * 3 + rIdx) + 0.06 * Math.cos(a * 5 - rIdx);
        const px = cx + Math.cos(a) * rx * wobble;
        const py = cy + Math.sin(a) * ry * wobble;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, innerR: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawGoogleGPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  // Textbook Google "G" silhouette: clockwise arc from 3 o'clock (-0.02) around 6->9->12 to ~1:35 (1.76*PI),
  // leaving the signature upper-right open wedge between 1:35 and 3:00, plus a horizontal crossbar at y=cy.
  const gr = r * 0.56;
  const strokeW = r * 0.23;

  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineWidth = strokeW;

  ctx.beginPath();
  ctx.arc(cx, cy, gr, -0.02, Math.PI * 1.76, false);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - r * 0.02, cy);
  ctx.lineTo(cx + gr + strokeW * 0.48, cy);
  ctx.stroke();
  ctx.restore();
}

function drawColorGoogleIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  // White center disc + crisp dark charcoal outer ring matching Standard White PVC card
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#3F3F46';
  ctx.lineWidth = r * 0.16;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.91, 0, Math.PI * 2);
  ctx.stroke();

  const gr = r * 0.52;
  const gw = r * 0.22;
  ctx.save();
  ctx.lineWidth = gw;
  ctx.lineCap = 'butt';

  // Red top arc (clockwise from ~10 o'clock to ~1:35 o'clock)
  ctx.strokeStyle = '#EA4335';
  ctx.beginPath();
  ctx.arc(cx, cy, gr, Math.PI * 1.12, Math.PI * 1.77, false);
  ctx.stroke();

  // Yellow left arc
  ctx.strokeStyle = '#FBBC05';
  ctx.beginPath();
  ctx.arc(cx, cy, gr, Math.PI * 0.72, Math.PI * 1.14, false);
  ctx.stroke();

  // Green bottom arc
  ctx.strokeStyle = '#34A853';
  ctx.beginPath();
  ctx.arc(cx, cy, gr, Math.PI * 0.17, Math.PI * 0.74, false);
  ctx.stroke();

  // Blue right-bottom arc + horizontal bar at 3 o'clock
  ctx.strokeStyle = '#4285F4';
  ctx.beginPath();
  ctx.arc(cx, cy, gr, -0.02, Math.PI * 0.19, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.02, cy);
  ctx.lineTo(cx + gr + gw * 0.48, cy);
  ctx.stroke();
  ctx.restore();
}

function drawInstagramGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  lineW: number
) {
  const half = size * 0.46;
  const rad = size * 0.22;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineW;
  ctx.beginPath();
  ctx.roundRect(cx - half, cy - half, half * 2, half * 2, rad);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.21, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx + size * 0.26, cy - size * 0.26, Math.max(1.5, size * 0.055), 0, Math.PI * 2);
  ctx.fill();
}

function drawWhatsAppGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  lineW: number
) {
  // 1. Speech bubble ring with pointed bottom-left tail
  const bcy = cy - size * 0.03;
  const br = size * 0.43;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineW;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(cx, bcy, br, Math.PI * 0.78, Math.PI * 0.56, false);
  ctx.lineTo(cx - size * 0.40, cy + size * 0.40);
  ctx.closePath();
  ctx.stroke();

  // 2. Classic solid WhatsApp diagonal telephone handset silhouette inside bubble
  ctx.translate(cx, bcy);
  ctx.scale(size * 0.96, size * 0.96);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-0.18, -0.22);
  ctx.quadraticCurveTo(-0.13, -0.24, -0.09, -0.21);
  ctx.lineTo(-0.04, -0.11);
  ctx.quadraticCurveTo(-0.03, -0.08, -0.07, -0.05);
  ctx.lineTo(-0.09, -0.03);
  ctx.quadraticCurveTo(-0.05, 0.04, 0.03, 0.09);
  ctx.lineTo(0.06, 0.06);
  ctx.quadraticCurveTo(0.09, 0.03, 0.13, 0.05);
  ctx.lineTo(0.22, 0.10);
  ctx.quadraticCurveTo(0.25, 0.13, 0.22, 0.19);
  ctx.quadraticCurveTo(0.16, 0.26, 0.07, 0.24);
  ctx.bezierCurveTo(-0.10, 0.21, -0.22, 0.08, -0.25, -0.09);
  ctx.quadraticCurveTo(-0.26, -0.18, -0.18, -0.22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSocialRow(ctx: CanvasRenderingContext2D, w: number, h: number, palette: PaletteSpec) {
  const cy = h * 0.455;
  const radius = w * 0.106;
  const xs = [w * 0.24, w * 0.5, w * 0.76];

  const metalFill = createMetallicFill(
    ctx,
    palette.useMetallicGradient,
    w * 0.15,
    cy - radius,
    w * 0.85,
    cy + radius,
    palette.ink
  );

  // 1. Instagram
  if (palette.iconMode === 'color') {
    const igGrad = ctx.createLinearGradient(xs[0] - radius, cy + radius, xs[0] + radius, cy - radius);
    igGrad.addColorStop(0, '#FEDA75');
    igGrad.addColorStop(0.28, '#FA7E1E');
    igGrad.addColorStop(0.58, '#D62976');
    igGrad.addColorStop(0.82, '#962FBF');
    igGrad.addColorStop(1, '#4F5BD5');
    ctx.fillStyle = igGrad;
    ctx.beginPath();
    ctx.arc(xs[0], cy, radius, 0, Math.PI * 2);
    ctx.fill();
    drawInstagramGlyph(ctx, xs[0], cy, radius * 1.15, '#FFFFFF', Math.max(2, radius * 0.13));
  } else if (palette.iconMode === 'outline') {
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = Math.max(2, radius * 0.14);
    ctx.beginPath();
    ctx.arc(xs[0], cy, radius * 0.93, 0, Math.PI * 2);
    ctx.stroke();
    drawInstagramGlyph(ctx, xs[0], cy, radius * 1.12, palette.ink, Math.max(2, radius * 0.12));
  } else {
    ctx.fillStyle = metalFill;
    ctx.beginPath();
    ctx.arc(xs[0], cy, radius, 0, Math.PI * 2);
    ctx.fill();
    drawInstagramGlyph(ctx, xs[0], cy, radius * 1.12, palette.cutoutColor, Math.max(2, radius * 0.14));
  }

  // 2. Google G
  if (palette.iconMode === 'color') {
    drawColorGoogleIcon(ctx, xs[1], cy, radius);
  } else {
    ctx.strokeStyle = metalFill;
    ctx.lineWidth = Math.max(2, radius * (palette.iconMode === 'metallic-filled' ? 0.19 : 0.15));
    ctx.beginPath();
    ctx.arc(xs[1], cy, radius * 0.91, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = metalFill;
    drawGoogleGPath(ctx, xs[1], cy, radius * 0.85);
  }

  // 3. WhatsApp
  if (palette.iconMode === 'color') {
    ctx.fillStyle = '#25D366';
    ctx.beginPath();
    ctx.arc(xs[2], cy, radius, 0, Math.PI * 2);
    ctx.fill();
    drawWhatsAppGlyph(ctx, xs[2], cy, radius * 1.14, '#FFFFFF', Math.max(2, radius * 0.13));
  } else if (palette.iconMode === 'outline') {
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = Math.max(2, radius * 0.14);
    ctx.beginPath();
    ctx.arc(xs[2], cy, radius * 0.93, 0, Math.PI * 2);
    ctx.stroke();
    drawWhatsAppGlyph(ctx, xs[2], cy, radius * 1.12, palette.ink, Math.max(2, radius * 0.12));
  } else {
    ctx.fillStyle = metalFill;
    ctx.beginPath();
    ctx.arc(xs[2], cy, radius, 0, Math.PI * 2);
    ctx.fill();
    drawWhatsAppGlyph(ctx, xs[2], cy, radius * 1.12, palette.cutoutColor, Math.max(2, radius * 0.13));
  }
}

function drawArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  fill: string | CanvasGradient,
  fontPx: number
) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.font = `700 ${fontPx}px "DM Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = text.split('');
  const step = chars.length > 1 ? (endAngle - startAngle) / (chars.length - 1) : 0;
  chars.forEach((ch, idx) => {
    const angle = startAngle + idx * step;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

function drawNfcTapBadge(ctx: CanvasRenderingContext2D, w: number, h: number, palette: PaletteSpec) {
  const cx = w * 0.27;
  const cy = h * 0.745;
  const r = w * 0.088;
  const strokeFill = createMetallicFill(
    ctx,
    palette.useMetallicGradient,
    cx - r,
    cy - r,
    cx + r,
    cy + r,
    palette.ink
  );

  // Curved "TAP OR PHONE" arc above icon
  drawArcText(
    ctx,
    'TAP OR PHONE',
    cx,
    cy + r * 0.12,
    r * 1.38,
    -Math.PI * 0.84,
    -Math.PI * 0.16,
    strokeFill,
    Math.max(10, Math.round(w * 0.024))
  );

  // Outer NFC signal circle on left
  const nfcCx = cx - r * 0.35;
  const nfcCy = cy + r * 0.15;
  const ringR = r * 0.68;

  ctx.save();
  ctx.strokeStyle = strokeFill;
  ctx.lineWidth = Math.max(2, w * 0.0048);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(nfcCx, nfcCy, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // 3 NFC wave arcs inside circle
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(nfcCx - ringR * 0.28, nfcCy, ringR * (0.24 * i), -0.75, 0.75);
    ctx.stroke();
  }

  // Phone + hand outline overlapping right side
  const phX = cx + r * 0.18;
  const phY = nfcCy - ringR * 0.72;
  const phW = ringR * 1.05;
  const phH = ringR * 1.65;

  ctx.fillStyle = palette.cutoutColor;
  ctx.beginPath();
  ctx.roundRect(phX, phY, phW, phH, ringR * 0.18);
  ctx.fill();
  ctx.stroke();

  // Top speaker bar
  ctx.beginPath();
  ctx.moveTo(phX + phW * 0.32, phY + phH * 0.1);
  ctx.lineTo(phX + phW * 0.68, phY + phH * 0.1);
  ctx.stroke();

  // Hand holding phone bottom grip lines
  ctx.beginPath();
  ctx.roundRect(phX - phW * 0.18, phY + phH * 0.44, phW * 0.38, phH * 0.48, ringR * 0.12);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawQrCornerBrackets(
  ctx: CanvasRenderingContext2D,
  qrBox: SplitPresetQrBox,
  w: number,
  palette: PaletteSpec
) {
  const { qrX, qrY, qrSizePx } = qrBox;
  const pad = Math.max(4, Math.round(qrSizePx * 0.042));
  const arm = Math.max(10, Math.round(qrSizePx * 0.22));
  const x0 = qrX - pad;
  const y0 = qrY - pad;
  const x1 = qrX + qrSizePx + pad;
  const y1 = qrY + qrSizePx + pad;

  const strokeFill = createMetallicFill(ctx, palette.useMetallicGradient, x0, y0, x1, y1, palette.ink);

  ctx.save();
  ctx.strokeStyle = strokeFill;
  ctx.lineWidth = Math.max(2, Math.round(w * 0.0062));
  ctx.lineCap = 'square';

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x0, y0 + arm);
  ctx.lineTo(x0, y0);
  ctx.lineTo(x0 + arm, y0);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(x1 - arm, y0);
  ctx.lineTo(x1, y0);
  ctx.lineTo(x1, y0 + arm);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x0, y1 - arm);
  ctx.lineTo(x0, y1);
  ctx.lineTo(x0 + arm, y1);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x1 - arm, y1);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1, y1 - arm);
  ctx.stroke();

  ctx.restore();
}

function drawCenteredWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2
) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, last.length - 1)}…` : last;
  }

  lines.forEach((ln, idx) => {
    ctx.fillText(ln, cx, startY + idx * lineHeight);
  });
}

export function drawProviderAttribution(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  dpi: number,
  fill: string | CanvasGradient
) {
  const minSide = Math.min(canvasWidth, canvasHeight);
  const fontPx = Math.max(10, Math.round(minSide * 0.025));
  const y = canvasHeight - Math.max(Math.round(dpi * 0.085), Math.round(canvasHeight * 0.032));

  ctx.save();
  ctx.fillStyle = fill;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.font = `600 ${fontPx}px "DM Sans", system-ui, sans-serif`;
  ctx.fillText('provided by OneTapFlow', canvasWidth / 2, y);
  ctx.restore();
}

export function drawSplitPresetCardArtwork(
  ctx: CanvasRenderingContext2D,
  styleId: PresetCardStyleId,
  canvasWidth: number,
  canvasHeight: number,
  qrBox: SplitPresetQrBox,
  textOptions?: SplitPresetTextOptions,
  dpi = 300
) {
  const palette = getPalette(styleId);
  drawBackground(ctx, styleId, canvasWidth, canvasHeight);

  const showBiz = Boolean(textOptions?.showBusinessName && textOptions?.businessName?.trim());
  const customHeadlineRaw = (textOptions?.cardHeaderText || textOptions?.headline || '').trim();
  const useCustomHeadline = Boolean(textOptions?.showHeadline && customHeadlineRaw);
  const subtextRaw = (textOptions?.cardSubtext || textOptions?.subheadline || '').trim();
  const showSubtext = Boolean(textOptions?.showSubheadline && subtextRaw);

  // Optional top Business Name on card
  if (showBiz && textOptions?.businessName) {
    const bizName = textOptions.businessName.trim();
    let bizFontPx = Math.max(12, Math.round(canvasWidth * 0.037));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = createMetallicFill(
      ctx,
      palette.useMetallicGradient,
      canvasWidth * 0.12,
      canvasHeight * 0.03,
      canvasWidth * 0.88,
      canvasHeight * 0.09,
      palette.inkSecondary
    );
    while (bizFontPx > Math.max(10, Math.round(canvasWidth * 0.024))) {
      ctx.font = `700 ${bizFontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
      if (ctx.measureText(bizName).width <= canvasWidth * 0.86) break;
      bizFontPx -= 1;
    }
    ctx.font = `700 ${bizFontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(bizName, canvasWidth / 2, canvasHeight * 0.042);
    ctx.restore();
  }

  // Top 5 Stars
  const starY = showBiz ? canvasHeight * 0.122 : canvasHeight * 0.115;
  const starOuterR = canvasWidth * 0.025;
  const starInnerR = starOuterR * 0.44;
  const starSpacing = canvasWidth * 0.068;
  const starStartX = canvasWidth / 2 - starSpacing * 2;

  ctx.save();
  ctx.fillStyle = createMetallicFill(
    ctx,
    palette.useMetallicGradient,
    starStartX - starOuterR,
    starY - starOuterR,
    starStartX + starSpacing * 4 + starOuterR,
    starY + starOuterR,
    palette.ink
  );
  for (let i = 0; i < 5; i++) {
    drawStar(ctx, starStartX + i * starSpacing, starY, starOuterR, starInnerR);
  }
  ctx.restore();

  // Review Headline or Custom Card Headline Text
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = createMetallicFill(
    ctx,
    palette.useMetallicGradient,
    canvasWidth * 0.15,
    canvasHeight * 0.16,
    canvasWidth * 0.85,
    canvasHeight * 0.29,
    palette.ink
  );
  const headlinePx = Math.max(12, Math.round(canvasWidth * 0.043));
  ctx.font = `700 ${headlinePx}px "Plus Jakarta Sans", system-ui, sans-serif`;
  if (useCustomHeadline) {
    drawCenteredWrappedLines(
      ctx,
      customHeadlineRaw.toUpperCase(),
      canvasWidth / 2,
      showBiz ? canvasHeight * 0.172 : canvasHeight * 0.168,
      canvasWidth * 0.86,
      headlinePx * 1.22,
      2
    );
  } else {
    ctx.fillText('WE WOULD APPRECIATE', canvasWidth / 2, showBiz ? canvasHeight * 0.172 : canvasHeight * 0.168);
    ctx.fillText('YOUR REVIEW!', canvasWidth / 2, showBiz ? canvasHeight * 0.224 : canvasHeight * 0.222);
  }
  ctx.restore();

  // Optional Subheadline / Extra Text Line above social icons
  if (showSubtext) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.inkSecondary;
    const subPx = Math.max(10, Math.round(canvasWidth * 0.025));
    ctx.font = `500 ${subPx}px "DM Sans", system-ui, sans-serif`;
    drawCenteredWrappedLines(
      ctx,
      subtextRaw,
      canvasWidth / 2,
      canvasHeight * 0.288,
      canvasWidth * 0.84,
      subPx * 1.25,
      1
    );
    ctx.restore();
  }

  // Middle row of 3 circular icons (Instagram, Google G, WhatsApp)
  drawSocialRow(ctx, canvasWidth, canvasHeight, palette);

  // Bottom-left TAP OR PHONE + NFC phone/waves icon
  drawNfcTapBadge(ctx, canvasWidth, canvasHeight, palette);

  // Bottom-right corner brackets around the exact QR square
  drawQrCornerBrackets(ctx, qrBox, canvasWidth, palette);

  // Bottom middle centre attribution ("provided by OneTapFlow")
  drawProviderAttribution(ctx, canvasWidth, canvasHeight, dpi, palette.attributionColor);
}
