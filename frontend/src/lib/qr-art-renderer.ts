import QRCode from "qrcode";

export type QrArtStyle = "fern" | "ocean" | "sunset" | "dots" | "classic";

export interface QrArtPreset {
  id: QrArtStyle;
  label: string;
  swatch: string;
  accent: string;
}

export const QR_ART_STYLES: QrArtPreset[] = [
  { id: "fern", label: "Botanical Fern", swatch: "#1d5b24", accent: "#65a30d" },
  { id: "ocean", label: "AOTMS Blue", swatch: "#3b69c7", accent: "#fb923c" },
  { id: "sunset", label: "Soft Orange", swatch: "#1e293b", accent: "#fb923c" },
  { id: "dots", label: "Liquid Dots", swatch: "#2563eb", accent: "#60a5fa" },
  { id: "classic", label: "Classic Crisp", swatch: "#0f172a", accent: "#64748b" },
];

/** Deterministic PRNG so the same content always produces the same organic leaf arrangement. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashText(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function isFinderModule(r: number, c: number, size: number): boolean {
  const inTopLeft = r < 7 && c < 7;
  const inTopRight = r < 7 && c >= size - 7;
  const inBottomLeft = r >= size - 7 && c < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Draws a delicate layered botanical fern frond at (x, y) pointing along `angle`. */
function drawFernFrond(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  angle: number,
  scale: number,
  lightGreen: string,
  deepGreen: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Soft shadow underneath frond for 3D lift
  ctx.shadowColor = "rgba(10, 35, 14, 0.28)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 1.5;
  ctx.shadowOffsetY = 2;

  // Stem
  ctx.strokeStyle = deepGreen;
  ctx.lineWidth = Math.max(1.2, length * 0.045);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(length * 0.5, -length * 0.06, length, 0);
  ctx.stroke();

  // Paired leaflets tapering toward the tip
  const pairs = Math.max(5, Math.min(9, Math.floor(length / 5.5)));
  for (let i = 1; i <= pairs; i++) {
    const t = i / (pairs + 0.6);
    const px = length * t;
    const taper = Math.sin(t * Math.PI * 0.92);
    const leafLen = length * 0.27 * (0.35 + 0.75 * taper);
    const leafW = Math.max(1.4, leafLen * 0.28);

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(px, 0);
      ctx.rotate(side * (0.85 - t * 0.35));

      const grad = ctx.createLinearGradient(0, 0, leafLen, 0);
      grad.addColorStop(0, deepGreen);
      grad.addColorStop(0.65, lightGreen);
      grad.addColorStop(1, "#84cc16");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(leafLen * 0.45, -leafW, leafLen, 0);
      ctx.quadraticCurveTo(leafLen * 0.45, leafW, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

/** Draws a tiny organic moss tuft cluster on top of a dark QR module. */
function drawMossTuft(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cell: number,
  rand: () => number,
) {
  const count = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < count; i++) {
    const ox = (rand() - 0.5) * cell * 0.68;
    const oy = (rand() - 0.5) * cell * 0.68;
    const r = cell * (0.14 + rand() * 0.16);
    ctx.fillStyle =
      rand() > 0.45
        ? "rgba(77, 138, 36, 0.78)"
        : "rgba(116, 178, 44, 0.65)";
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Renders a real, high-error-correction scannable QR code on Canvas 2D
 * with artistic styling (including Botanical Fern, AOTMS Blue, Soft Orange, etc.)
 * and returns a high-resolution PNG Data URL.
 */
export function renderArtisticQr(
  text: string,
  style: QrArtStyle = "fern",
  caption?: string,
): string {
  const payload = text.trim() || "https://aotms.in";
  const qr = QRCode.create(payload, { errorCorrectionLevel: "H" });
  const size = qr.modules.size;
  const data = qr.modules.data;

  const isDark = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < size && c < size && Boolean(data[r * size + c]);

  const canvasSize = 720;
  const canvas = document.createElement("canvas");
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const quiet = style === "fern" ? 74 : 58;
  const bottomExtra = style === "fern" ? 30 : 0;
  const drawArea = canvasSize - quiet * 2;
  const cell = drawArea / size;
  const offsetX = quiet;
  const offsetY = quiet - bottomExtra * 0.35;

  const rand = mulberry32(hashText(payload + style));

  // 1. Background
  if (style === "fern") {
    const bg = ctx.createLinearGradient(0, 0, canvasSize, canvasSize);
    bg.addColorStop(0, "#ebf6ff");
    bg.addColorStop(0.5, "#e6f3fe");
    bg.addColorStop(1, "#edf7ff");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvasSize, canvasSize);
  } else if (style === "ocean") {
    const bg = ctx.createLinearGradient(0, 0, canvasSize, canvasSize);
    bg.addColorStop(0, "#ffffff");
    bg.addColorStop(1, "#eff5ff");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvasSize, canvasSize);
  } else if (style === "sunset") {
    const bg = ctx.createLinearGradient(0, 0, canvasSize, canvasSize);
    bg.addColorStop(0, "#ffffff");
    bg.addColorStop(1, "#fff7ed");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvasSize, canvasSize);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasSize, canvasSize);
  }

  // 2. Render QR Modules by Style
  if (style === "fern") {
    // 3D drop shadow pass for raised botanical moss blocks
    ctx.save();
    ctx.shadowColor = "rgba(12, 34, 18, 0.32)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 6;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isDark(r, c)) continue;
        const x = offsetX + c * cell;
        const y = offsetY + r * cell;

        // Deep forest green base block (high contrast for instant scanning)
        const shade = 14 + Math.floor(rand() * 14);
        ctx.fillStyle = `rgb(${shade}, ${shade + 32}, ${shade - 4})`;
        ctx.fillRect(x - 0.35, y - 0.35, cell + 0.7, cell + 0.7);
      }
    }
    ctx.restore();

    // Organic moss highlight texture on dark modules
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isDark(r, c)) continue;
        const cx = offsetX + (c + 0.5) * cell;
        const cy = offsetY + (r + 0.5) * cell;
        drawMossTuft(ctx, cx, cy, cell, rand);
      }
    }

    // Sprout realistic botanical fern fronds from selected edge & finder dark modules
    // (Kept compact so white quiet spaces & module contrast stay 100% scannable)
    const frondCandidates: { r: number; c: number; angle: number; len: number }[] = [];

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isDark(r, c)) continue;
        const isBorder =
          r === 0 || c === 0 || r === size - 1 || c === size - 1;
        const isCornerEye =
          (r === 3 && c === 3) ||
          (r === 3 && c === size - 4) ||
          (r === size - 4 && c === 3);

        // Edge fronds pointing slightly outward
        if (isBorder && rand() < 0.26) {
          let angle = -Math.PI / 2;
          if (r === 0) angle = -Math.PI / 2 + (rand() - 0.5) * 0.8;
          else if (r === size - 1) angle = Math.PI / 2 + (rand() - 0.5) * 0.8;
          else if (c === 0) angle = Math.PI + (rand() - 0.5) * 0.8;
          else if (c === size - 1) angle = (rand() - 0.5) * 0.8;
          frondCandidates.push({
            r,
            c,
            angle,
            len: cell * (1.85 + rand() * 1.35),
          });
        } else if (isCornerEye) {
          // Small decorative leaf tuck inside the 3 finder centers
          frondCandidates.push({
            r,
            c,
            angle: -Math.PI / 3 + (rand() - 0.5) * 0.7,
            len: cell * 1.45,
          });
        } else if (!isFinderModule(r, c, size) && rand() < 0.075) {
          // Scattered interior fronds that hug neighboring dark clusters
          frondCandidates.push({
            r,
            c,
            angle: -Math.PI * 0.75 + rand() * Math.PI * 1.5,
            len: cell * (1.35 + rand() * 0.95),
          });
        }
      }
    }

    for (const f of frondCandidates) {
      const fx = offsetX + (f.c + 0.5) * cell;
      const fy = offsetY + (f.r + 0.5) * cell;
      drawFernFrond(
        ctx,
        fx,
        fy,
        f.len,
        f.angle,
        1,
        "#4d9a2a",
        "#1b4d1b",
      );
    }

    // Minimal editorial caption & hand-drawn arrow at bottom (like FERN / 06)
    const label = (caption || "BOTANICAL · QR").toUpperCase().slice(0, 22);
    ctx.save();
    ctx.fillStyle = "#1f3d28";
    ctx.font = '600 18px ui-monospace, "Courier New", monospace';
    ctx.textAlign = "center";
    ctx.fillText(label, canvasSize / 2, canvasSize - 32);

    // Subtle curved arrow bottom-right
    ctx.strokeStyle = "#1f3d28";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(canvasSize - 145, canvasSize - 24);
    ctx.quadraticCurveTo(
      canvasSize - 95,
      canvasSize - 24,
      canvasSize - 76,
      canvasSize - 62,
    );
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(canvasSize - 89, canvasSize - 54);
    ctx.lineTo(canvasSize - 75, canvasSize - 64);
    ctx.lineTo(canvasSize - 68, canvasSize - 47);
    ctx.stroke();
    ctx.restore();
  } else {
    // Styled Geometric / Brand Modes (Ocean, Sunset, Dots, Classic)
    const grad = ctx.createLinearGradient(
      offsetX,
      offsetY,
      offsetX + drawArea,
      offsetY + drawArea,
    );
    if (style === "ocean") {
      grad.addColorStop(0, "#244ca8");
      grad.addColorStop(0.55, "#3b69c7");
      grad.addColorStop(1, "#4a7cde");
    } else if (style === "sunset") {
      grad.addColorStop(0, "#0f172a");
      grad.addColorStop(1, "#1e3a5f");
    } else if (style === "dots") {
      grad.addColorStop(0, "#1d4ed8");
      grad.addColorStop(1, "#3b82f6");
    } else {
      grad.addColorStop(0, "#0f172a");
      grad.addColorStop(1, "#0f172a");
    }

    // Draw non-finder modules
    ctx.save();
    if (style === "ocean" || style === "sunset") {
      ctx.shadowColor =
        style === "ocean"
          ? "rgba(59, 105, 199, 0.18)"
          : "rgba(15, 23, 42, 0.14)";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
    }
    ctx.fillStyle = grad;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isDark(r, c) || isFinderModule(r, c, size)) continue;
        const x = offsetX + c * cell;
        const y = offsetY + r * cell;

        if (style === "dots") {
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, cell * 0.43, 0, Math.PI * 2);
          ctx.fill();
        } else if (style === "classic") {
          ctx.fillRect(x - 0.25, y - 0.25, cell + 0.5, cell + 0.5);
        } else {
          const pad = cell * 0.08;
          drawRoundedRect(
            ctx,
            x + pad,
            y + pad,
            cell - pad * 2,
            cell - pad * 2,
            cell * 0.34,
          );
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Draw stylized 3 Finder Patterns (crisp rounded eyes with optional orange accent)
    const finderOrigins = [
      [0, 0],
      [0, size - 7],
      [size - 7, 0],
    ];

    for (const [fr, fc] of finderOrigins) {
      const fx = offsetX + fc * cell;
      const fy = offsetY + fr * cell;
      const outer = cell * 7;
      const mid = cell * 5;
      const inner = cell * 3;
      const rad = style === "classic" ? 0 : cell * 1.45;

      // Outer ring
      ctx.fillStyle =
        style === "sunset" ? "#ea580c" : grad;
      drawRoundedRect(ctx, fx, fy, outer, outer, rad);
      ctx.fill();

      // White cutout
      ctx.fillStyle =
        style === "ocean"
          ? "#f8fbff"
          : style === "sunset"
            ? "#fffaf5"
            : "#ffffff";
      drawRoundedRect(
        ctx,
        fx + cell,
        fy + cell,
        mid,
        mid,
        Math.max(0, rad - cell * 0.45),
      );
      ctx.fill();

      // Inner eye
      ctx.fillStyle =
        style === "ocean"
          ? "#fb923c"
          : style === "sunset"
            ? "#0f172a"
            : grad;
      drawRoundedRect(
        ctx,
        fx + cell * 2,
        fy + cell * 2,
        inner,
        inner,
        style === "classic" ? 0 : cell * 0.72,
      );
      ctx.fill();
    }
  }

  return canvas.toDataURL("image/png");
}
