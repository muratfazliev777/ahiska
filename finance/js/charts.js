// Лёгкие SVG-графики без зависимостей.

let gid = 0;

export function donut(segments, { size = 200, thickness = 22, center = '' } = {}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const gap = segments.length > 1 ? Math.min(6, c * 0.01) : 0;
  const arcs = total
    ? segments
        .filter((s) => s.value > 0)
        .map((s, i) => {
          const len = (s.value / total) * c;
          const dash = Math.max(0.01, len - gap);
          const el = `<circle class="donut-seg" style="--d:${i * 60}ms" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${s.color}" stroke-width="${thickness}" stroke-linecap="round" stroke-dasharray="${dash} ${c - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${s.label}</title></circle>`;
          offset += len;
          return el;
        })
        .join('')
    : `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="${thickness}"/>`;
  return `<div class="donut" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${thickness}"/>
      ${arcs}
    </svg><div class="donut-center">${center}</div></div>`;
}

/** Сгруппированные столбцы: groups=[{label, values:[{v,color,title}]}] */
export function bars(groups, { height = 170, fmt = (v) => v } = {}) {
  const W = 340;
  const H = height;
  const pad = { t: 14, b: 22, l: 4, r: 4 };
  const max = Math.max(1, ...groups.flatMap((g) => g.values.map((x) => x.v)));
  const gw = (W - pad.l - pad.r) / Math.max(1, groups.length);
  const n = Math.max(1, ...groups.map((g) => g.values.length));
  const bw = Math.min(16, (gw * 0.7) / n);
  const id = `bg${++gid}`;
  const grid = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = pad.t + (H - pad.t - pad.b) * (1 - f);
      return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" class="grid"/>`;
    })
    .join('');
  const body = groups
    .map((g, gi) => {
      const cx = pad.l + gw * gi + gw / 2;
      const start = cx - (bw * g.values.length + 3 * (g.values.length - 1)) / 2;
      const rects = g.values
        .map((x, i) => {
          const h = ((H - pad.t - pad.b) * x.v) / max;
          const xx = start + i * (bw + 3);
          const y = H - pad.b - h;
          return `<rect class="bar" style="--d:${gi * 40}ms" x="${xx}" y="${y}" width="${bw}" height="${Math.max(0, h)}" rx="${Math.min(5, bw / 2)}" fill="${x.color}"><title>${x.title || fmt(x.v)}</title></rect>`;
        })
        .join('');
      return `${rects}<text x="${cx}" y="${H - 6}" class="axis" text-anchor="middle">${g.label}</text>`;
    })
    .join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px"><defs><linearGradient id="${id}"/></defs>${grid}${body}</svg>`;
}

function smooth(pts) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1] || pts[i];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[i + 2] || pts[i + 1];
    const t = 0.18;
    d += ` C${x1 + (x2 - x0) * t},${y1 + (y2 - y0) * t} ${x2 - (x3 - x1) * t},${y2 - (y3 - y1) * t} ${x2},${y2}`;
  }
  return d;
}

/** Линии: series=[{points:[num|null], color, dashed, area}] labels=[] */
export function line(series, { height = 160, labels = [], min: forcedMin } = {}) {
  const W = 340;
  const H = height;
  const pad = { t: 12, b: labels.length ? 22 : 8, l: 4, r: 4 };
  const all = series.flatMap((s) => s.points.filter((v) => v != null));
  const max = Math.max(1, ...all);
  const min = forcedMin ?? Math.min(0, ...all);
  const len = Math.max(2, ...series.map((s) => s.points.length));
  const X = (i) => pad.l + ((W - pad.l - pad.r) * i) / (len - 1);
  const Y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - min) / (max - min || 1));
  const paths = series
    .map((s) => {
      const pts = s.points.map((v, i) => (v == null ? null : [X(i), Y(v)])).filter(Boolean);
      if (!pts.length) return '';
      const d = smooth(pts);
      const id = `lg${++gid}`;
      const area = s.area
        ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".35"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${pts[pts.length - 1][0]},${H - pad.b} L${pts[0][0]},${H - pad.b} Z" fill="url(#${id})"/>`
        : '';
      const last = pts[pts.length - 1];
      return `${area}<path class="ln" d="${d}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linecap="round" ${s.dashed ? 'stroke-dasharray="4 5" opacity=".6"' : ''}/>${s.dashed ? '' : `<circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${s.color}" class="dot"/>`}`;
    })
    .join('');
  const step = Math.ceil(labels.length / 7);
  const lab = labels.map((l, i) => (i % step === 0 || i === labels.length - 1 ? `<text x="${X(i)}" y="${H - 6}" class="axis" text-anchor="middle">${l}</text>` : '')).join('');
  const grid = [0.5, 1].map((f) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${pad.t + (H - pad.t - pad.b) * (1 - f)}" y2="${pad.t + (H - pad.t - pad.b) * (1 - f)}" class="grid"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px">${grid}${paths}${lab}</svg>`;
}

export function ring(pct, { size = 58, thickness = 7, color = 'var(--accent)' } = {}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ring"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${thickness}"/><circle class="ring-v" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${thickness}" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
