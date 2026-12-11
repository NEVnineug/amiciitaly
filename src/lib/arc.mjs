// Brand "stripe dome" derived from the Amici Italy logo: vertical stripes cut by a circle,
// colour sequence ink → olive → lime → chestnut → ink, as in the logo.
export const ARC_COLORS = { ink: '#353332', olive: '#7C7C01', lime: '#C5C92D', brown: '#76421D' };
export function arcSVG({ size = 600, stripes = 21, ink = ARC_COLORS.ink, cls = '', fill = 0.46, bottom = 1, title = '' } = {}) {
  const seq = [];
  for (let i = 0; i < stripes; i++) {
    const t = i / (stripes - 1);
    seq.push(t < 0.43 ? ink : t < 0.55 ? ARC_COLORS.olive : t < 0.68 ? ARC_COLORS.lime : t < 0.81 ? ARC_COLORS.brown : ink);
  }
  const r = size / 2, cx = r, cy = r, gap = size / stripes, w = gap * fill;
  let out = '';
  seq.forEach((c, i) => {
    const x = gap * i + gap / 2; const dx = x - cx; const h = Math.sqrt(Math.max(r * r - dx * dx, 0));
    const y0 = cy - h; const y1 = cy * bottom + (1 - bottom) * (cy - h * 0.2);
    if (y1 - y0 < w) return;
    out += `<rect x="${(x - w / 2).toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${(y1 - y0).toFixed(1)}" rx="${(w / 2).toFixed(1)}" fill="${c}"/>`;
  });
  return `<svg class="${cls}" viewBox="0 0 ${size} ${size / 2}" preserveAspectRatio="xMidYMax meet" ${title ? `role="img" aria-label="${title}"` : 'aria-hidden="true" focusable="false"'}>${out}</svg>`;
}
