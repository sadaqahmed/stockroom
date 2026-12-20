/**
 * Tiny SVG chart toolkit — no chart library, no network requests.
 * Every function returns an SVG string, so the caller can drop it into
 * innerHTML and let CSS handle the look.
 */

export const PALETTE = ['#2ce8c0', '#7aa2ff', '#ffb84d', '#ff5c7a', '#a78bfa', '#4dd4ac', '#f472b6'];

const W = 720;
const H = 260;
const PAD = { top: 18, right: 16, bottom: 30, left: 54 };

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function niceMax(value) {
  if (!isFinite(value) || value <= 0) return 10;
  const exp = Math.floor(Math.log10(value));
  const base = Math.pow(10, exp);
  const step = [1, 2, 2.5, 5, 10].find((m) => value <= m * base) || 10;
  return step * base;
}

export function shortDate(iso) {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * Line + area chart.
 * points: [{ date, revenue }]
 */
export function lineChart(points, options = {}) {
  const valueOf = options.value || ((p) => p.revenue);
  const labelOf = options.label || ((p) => shortDate(p.date));
  const format = options.format || ((n) => String(Math.round(n)));

  const values = points.map(valueOf);
  const max = niceMax(Math.max(...values, 0));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;

  const x = (i) => PAD.left + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v) => PAD.top + innerH - (v / max) * innerH;

  const line = points.map((p, i) => (i === 0 ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(valueOf(p)).toFixed(1)).join(' ');
  const area = line + ' L' + x(points.length - 1).toFixed(1) + ' ' + (PAD.top + innerH) + ' L' + x(0).toFixed(1) + ' ' + (PAD.top + innerH) + ' Z';

  let grid = '';
  for (let i = 0; i <= 4; i += 1) {
    const gy = PAD.top + (innerH / 4) * i;
    const value = max - (max / 4) * i;
    grid +=
      '<line class="grid-line" x1="' + PAD.left + '" y1="' + gy.toFixed(1) + '" x2="' + (W - PAD.right) + '" y2="' + gy.toFixed(1) + '"/>' +
      '<text class="axis-label" x="' + (PAD.left - 10) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end">' + esc(format(value)) + '</text>';
  }

  const tickCount = points.length > 60 ? 5 : points.length > 20 ? 5 : points.length;
  let ticks = '';
  if (tickCount > 0) {
    for (let i = 0; i < tickCount; i += 1) {
      const index = Math.round((i / Math.max(1, tickCount - 1)) * (points.length - 1));
      const point = points[index];
      if (!point) continue;
      const anchor = i === 0 ? 'start' : i === tickCount - 1 ? 'end' : 'middle';
      ticks += '<text class="axis-label" x="' + x(index).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + anchor + '">' + esc(labelOf(point)) + '</text>';
    }
  }

  const showDots = points.length <= 32;
  const dots = showDots
    ? points
        .map((p, i) => '<circle class="line-dot" cx="' + x(i).toFixed(1) + '" cy="' + y(valueOf(p)).toFixed(1) + '" r="3"><title>' + esc(labelOf(p) + ' — ' + format(valueOf(p))) + '</title></circle>')
        .join('')
    : '';

  return (
    '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(options.title || 'Trend chart') + '">' +
    '<defs><linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0%" stop-color="#2ce8c0" stop-opacity="0.35"/>' +
    '<stop offset="100%" stop-color="#2ce8c0" stop-opacity="0"/>' +
    '</linearGradient></defs>' +
    grid +
    '<path class="chart-area" d="' + area + '" fill="url(#areaFill)"/>' +
    '<path class="chart-line" d="' + line + '"/>' +
    dots +
    ticks +
    '</svg>'
  );
}

/**
 * Donut chart. segments: [{ label, value }]
 */
export function donut(segments, options = {}) {
  const format = options.format || ((n) => String(Math.round(n)));
  const total = segments.reduce((sum, s) => sum + s.value, 0) || 1;
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const arcs = segments
    .map((segment, i) => {
      const fraction = segment.value / total;
      const dash = fraction * circumference;
      const gap = circumference - dash;
      const color = PALETTE[i % PALETTE.length];
      const circle =
        '<circle class="donut-arc" cx="100" cy="100" r="' + radius + '" fill="none" stroke="' + color + '" stroke-width="22" ' +
        'stroke-dasharray="' + dash.toFixed(2) + ' ' + gap.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" ' +
        'stroke-linecap="butt"><title>' + esc(segment.label + ' — ' + format(segment.value) + ' (' + Math.round(fraction * 100) + '%)') + '</title></circle>';
      offset += dash;
      return circle;
    })
    .join('');

  return (
    '<svg class="donut-svg" viewBox="0 0 200 200" role="img" aria-label="Category share">' +
    '<circle cx="100" cy="100" r="' + radius + '" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="22"/>' +
    '<g transform="rotate(-90 100 100)">' + arcs + '</g>' +
    '<text class="donut-total" x="100" y="96" text-anchor="middle">' + esc(options.centerLabel || '') + '</text>' +
    '<text class="donut-sub" x="100" y="118" text-anchor="middle">' + esc(options.centerSub || '') + '</text>' +
    '</svg>'
  );
}

/**
 * Pareto chart: revenue bars plus a cumulative-share line.
 * rows: [{ name, revenue, cumulativeShare, grade }]
 */
export function pareto(rows, options = {}) {
  const format = options.format || ((n) => String(Math.round(n)));
  const data = rows.slice(0, 14);
  const max = niceMax(Math.max(...data.map((r) => r.revenue), 0));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / Math.max(1, data.length);
  const barW = Math.max(4, Math.min(34, slot * 0.6));

  const gradeColor = { A: '#2ce8c0', B: '#7aa2ff', C: '#ffb84d' };

  let bars = '';
  data.forEach((row, i) => {
    const h = (row.revenue / max) * innerH;
    const x = PAD.left + slot * i + (slot - barW) / 2;
    const y = PAD.top + innerH - h;
    bars +=
      '<rect class="pareto-bar" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(0, h).toFixed(1) + '" rx="3" fill="' + (gradeColor[row.grade] || '#7aa2ff') + '">' +
      '<title>' + esc(row.name + ' — ' + format(row.revenue)) + '</title></rect>';
  });

  let labels = '';
  data.forEach((row, i) => {
    if (data.length > 9 && i % 2 === 1) return;
    const x = PAD.left + slot * i + slot / 2;
    labels += '<text class="axis-label" x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(row.name.length > 12 ? row.name.slice(0, 11) + '…' : row.name) + '</text>';
  });

  let grid = '';
  for (let i = 0; i <= 4; i += 1) {
    const gy = PAD.top + (innerH / 4) * i;
    grid += '<line class="grid-line" x1="' + PAD.left + '" y1="' + gy.toFixed(1) + '" x2="' + (W - PAD.right) + '" y2="' + gy.toFixed(1) + '"/>';
  }

  const cumulative = data
    .map((row, i) => {
      const x = PAD.left + slot * i + slot / 2;
      const y = PAD.top + innerH - (row.cumulativeShare / 100) * innerH;
      return (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
    })
    .join(' ');

  const markers = data
    .map((row, i) => {
      const x = PAD.left + slot * i + slot / 2;
      const y = PAD.top + innerH - (row.cumulativeShare / 100) * innerH;
      return '<circle class="pareto-dot" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2.6"><title>' + esc(row.name + ' — cumulative ' + row.cumulativeShare + '%') + '</title></circle>';
    })
    .join('');

  const eighty = PAD.top + innerH - 0.8 * innerH;

  return (
    '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Pareto chart of revenue concentration">' +
    grid +
    '<line class="threshold-line" x1="' + PAD.left + '" y1="' + eighty.toFixed(1) + '" x2="' + (W - PAD.right) + '" y2="' + eighty.toFixed(1) + '"/>' +
    '<text class="threshold-label" x="' + (W - PAD.right) + '" y="' + (eighty - 6).toFixed(1) + '" text-anchor="end">80% of revenue</text>' +
    bars +
    '<path class="pareto-line" d="' + cumulative + '"/>' +
    markers +
    labels +
    '</svg>'
  );
}
