import {
  state,
  load,
  seed,
  persist,
  CATEGORIES,
  CURRENCIES,
  todayISO,
  shiftDays,
  addProduct,
  updateProduct,
  deleteProduct,
  adjustStock,
  recordSale,
  deleteSale,
  salesInRange,
  summarise,
  productPerformance,
  revenueSeries,
  categoryMix,
  abcAnalysis,
  inventoryStats,
  coverAnalysis,
  toCSV,
  downloadCSV
} from './core.js';

import { lineChart, donut, pareto, PALETTE } from './charts.js';
import { getLlmConfig, setLlmConfig, clearLlmConfig, hasLlmKey, maskKey } from './llm.js';
import { askAnalyst, generateInsight } from './ai.js';

/* ------------------------------------------------------------------ *
 * formatting
 * ------------------------------------------------------------------ */

const LOCALES = { USD: 'en-US', EUR: 'de-DE', GBP: 'en-GB', CNY: 'zh-CN', KES: 'en-KE' };

function money(value, digits = 0) {
  const currency = state.settings.currency || 'USD';
  try {
    return new Intl.NumberFormat(LOCALES[currency], {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    }).format(value || 0);
  } catch (err) {
    return String(Math.round(value || 0));
  }
}

function moneyCompact(value) {
  const currency = state.settings.currency || 'USD';
  try {
    return new Intl.NumberFormat(LOCALES[currency], {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1
    }).format(value || 0);
  } catch (err) {
    return String(Math.round(value || 0));
  }
}

const num = (value, digits = 0) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value || 0);

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

/* ------------------------------------------------------------------ *
 * ui state
 * ------------------------------------------------------------------ */

const ui = {
  trendDays: 30,
  reportFrom: shiftDays(todayISO(), -89),
  reportTo: todayISO(),
  search: '',
  category: '',
  status: '',
  sort: 'name'
};

let cart = [];
let toastTimer = null;

/* ------------------------------------------------------------------ *
 * shell
 * ------------------------------------------------------------------ */

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

const ROUTES = ['dashboard', 'inventory', 'sales', 'reports'];

function currentRoute() {
  const name = location.hash.replace(/^#\/?/, '');
  return ROUTES.includes(name) ? name : 'dashboard';
}

function renderRoute() {
  const route = currentRoute();
  abortAllAi();
  renderAiLabels();
  $$('.view').forEach((view) => {
    view.hidden = view.id !== 'view-' + route;
  });
  $$('.tabs a').forEach((link) => {
    link.classList.toggle('on', link.dataset.tab === route);
  });

  if (route === 'dashboard') renderDashboard();
  if (route === 'inventory') renderInventory();
  if (route === 'sales') renderSales();
  if (route === 'reports') renderReports();
}

function renderCurrent() {
  renderRoute();
}

/* ------------------------------------------------------------------ *
 * dashboard
 * ------------------------------------------------------------------ */

function delta(current, previous) {
  if (!previous) return null;
  return ((current - previous) / previous) * 100;
}

function deltaFoot(current, previous, label) {
  const pct = delta(current, previous);
  if (pct === null) return '<span class="kpi-foot">' + esc(label) + '</span>';
  const up = pct >= 0;
  return (
    '<span class="kpi-foot"><span class="' + (up ? 'up' : 'down') + '">' + (up ? '▲' : '▼') + ' ' +
    Math.abs(pct).toFixed(1) + '%</span> ' + esc(label) + '</span>'
  );
}

function kpi(label, value, foot, color) {
  return (
    '<div class="kpi" style="--kpi-color:' + (color || 'var(--accent)') + '">' +
    '<span class="kpi-label">' + esc(label) + '</span>' +
    '<span class="kpi-value">' + value + '</span>' +
    (foot || '') +
    '</div>'
  );
}

function renderDashboard() {
  const to = todayISO();
  const from = shiftDays(to, -29);
  const prevFrom = shiftDays(from, -30);
  const prevTo = shiftDays(from, -1);

  const current = summarise(salesInRange(from, to));
  const previous = summarise(salesInRange(prevFrom, prevTo));
  const inventory = inventoryStats();

  $('#kpi-grid').innerHTML = [
    kpi('Revenue · 30 days', money(current.revenue), deltaFoot(current.revenue, previous.revenue, 'vs previous 30 days')),
    kpi('Gross profit', money(current.profit), '<span class="kpi-foot">' + current.margin + '% margin</span>', 'var(--accent-2)'),
    kpi('Orders', num(current.orders), '<span class="kpi-foot">' + money(current.aov) + ' average basket</span>', 'var(--warn)'),
    kpi('Units sold', num(current.units), deltaFoot(current.units, previous.units, 'vs previous 30 days'), 'var(--good)'),
    kpi('Stock value at cost', money(inventory.inventoryValue), '<span class="kpi-foot">' + num(inventory.unitsOnHand) + ' units · ' + inventory.skuCount + ' SKUs</span>', 'var(--accent-2)'),
    kpi('Needs attention', num(inventory.lowStock.length + inventory.outOfStock.length), '<span class="kpi-foot">' + inventory.outOfStock.length + ' out of stock</span>', 'var(--danger)')
  ].join('');

  const series = revenueSeries(state.sales, shiftDays(to, -(ui.trendDays - 1)), to);
  $('#trend-chart').innerHTML = lineChart(series, {
    title: 'Revenue trend',
    format: (value) => moneyCompact(value)
  });

  const mix = categoryMix(salesInRange(from, to));
  const mixTotal = mix.reduce((sum, item) => sum + item.value, 0);
  $('#category-chart').innerHTML = donut(mix, {
    centerLabel: moneyCompact(mixTotal),
    centerSub: '30 days',
    format: (value) => money(value)
  });
  $('#category-legend').innerHTML = mix
    .map((item, i) => {
      const share = mixTotal ? Math.round((item.value / mixTotal) * 100) : 0;
      return (
        '<li><span class="dot" style="background:' + PALETTE[i % PALETTE.length] + '"></span>' +
        esc(item.label) +
        '<span class="legend-value">' + share + '%</span></li>'
      );
    })
    .join('');

  const top = productPerformance(salesInRange(from, to)).slice(0, 6);
  $('#top-hint').textContent = top.length ? 'last 30 days, by revenue' : '';
  $('#top-products').innerHTML = top.length
    ? top
        .map((row) => {
          const width = Math.max(4, Math.round((row.revenue / top[0].revenue) * 100));
          return (
            '<div class="bar-row">' +
            '<span class="bar-name" title="' + esc(row.name) + '">' + esc(row.name) + '</span>' +
            '<span class="bar-track"><span class="bar-fill" style="width:' + width + '%"></span></span>' +
            '<span class="bar-value">' + money(row.revenue) + '</span>' +
            '</div>'
          );
        })
        .join('')
    : '<p class="hint">No sales in this period yet.</p>';

  const attention = state.products
    .filter((product) => product.stock === 0 || product.stock <= product.reorder)
    .sort((a, b) => a.stock - b.stock)
    .slice(0, 6);

  $('#low-stock').innerHTML = attention.length
    ? '<ul class="legend">' +
      attention
        .map(
          (product) =>
            '<li><span class="dot" style="background:' + (product.stock === 0 ? 'var(--danger)' : 'var(--warn)') + '"></span>' +
            esc(product.name) +
            '<span class="legend-value">' + product.stock + ' / ' + product.reorder + '</span></li>'
        )
        .join('') +
      '</ul>' +
      '<div style="margin-top:14px"><a class="btn ghost tiny" href="#/inventory">Open inventory</a></div>'
    : '<p class="hint">Everything is above its reorder level.</p>';
}

/* ------------------------------------------------------------------ *
 * inventory
 * ------------------------------------------------------------------ */

function stockStatus(product) {
  if (product.stock === 0) return { key: 'out', label: 'Out' };
  if (product.stock <= product.reorder) return { key: 'low', label: 'Low' };
  return { key: 'ok', label: 'Healthy' };
}

function visibleProducts() {
  const term = ui.search.trim().toLowerCase();

  let rows = state.products.filter((product) => {
    if (term && !(product.name.toLowerCase().includes(term) || product.sku.toLowerCase().includes(term))) return false;
    if (ui.category && product.category !== ui.category) return false;
    if (ui.status && stockStatus(product).key !== ui.status) return false;
    return true;
  });

  const margin = (product) => (product.price > 0 ? (product.price - product.cost) / product.price : 0);

  rows = rows.sort((a, b) => {
    if (ui.sort === 'stock-asc') return a.stock - b.stock;
    if (ui.sort === 'stock-desc') return b.stock - a.stock;
    if (ui.sort === 'value-desc') return b.stock * b.cost - a.stock * a.cost;
    if (ui.sort === 'margin-desc') return margin(b) - margin(a);
    return a.name.localeCompare(b.name);
  });

  return rows;
}

function renderInventory() {
  const rows = visibleProducts();
  const body = $('#inv-body');

  body.innerHTML = rows
    .map((product) => {
      const status = stockStatus(product);
      const marginPct = product.price > 0 ? Math.round(((product.price - product.cost) / product.price) * 100) : 0;
      return (
        '<tr>' +
        '<td><div class="cell-name"><strong>' + esc(product.name) + '</strong><span>' + esc(product.sku) + '</span></div></td>' +
        '<td>' + esc(product.category) + '</td>' +
        '<td class="num">' + money(product.cost, 2) + '</td>' +
        '<td class="num">' + money(product.price, 2) + '</td>' +
        '<td class="num">' + marginPct + '%</td>' +
        '<td class="num">' + num(product.stock) + '</td>' +
        '<td><span class="pill ' + status.key + '">' + status.label + '</span></td>' +
        '<td class="num">' + money(product.stock * product.cost) + '</td>' +
        '<td class="actions-col"><div class="row-actions">' +
        '<button class="btn ghost tiny" data-action="stock-dec" data-id="' + product.id + '" title="Remove one unit">−</button>' +
        '<button class="btn ghost tiny" data-action="stock-inc" data-id="' + product.id + '" title="Add one unit">+</button>' +
        '<button class="btn ghost tiny" data-action="edit-product" data-id="' + product.id + '">Edit</button>' +
        '<button class="btn ghost tiny danger-ghost" data-action="delete-product" data-id="' + product.id + '">Delete</button>' +
        '</div></td>' +
        '</tr>'
      );
    })
    .join('');

  $('#inv-empty').hidden = rows.length > 0;
    $('#inv-table').hidden = rows.length === 0;
}

function openProductModal(product) {
  const editing = Boolean(product);
  const root = $('#modal-root');

  root.innerHTML =
    '<div class="modal-backdrop" data-close="1">' +
    '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
    '<h3 id="modal-title">' + (editing ? 'Edit product' : 'New product') + '</h3>' +
    '<p class="modal-sub">' + (editing ? 'Changes apply immediately to the dashboard and reports.' : 'Add a SKU to start tracking stock and margins.') + '</p>' +
    '<form id="product-form">' +
    '<div class="modal-grid">' +
    '<label class="field full"><span>Product name</span><input class="input" name="name" required value="' + (editing ? esc(product.name) : '') + '" placeholder="e.g. Cold Brew Bottle 330ml" /></label>' +
    '<label class="field"><span>SKU</span><input class="input" name="sku" value="' + (editing ? esc(product.sku) : '') + '" placeholder="auto if empty" /></label>' +
    '<label class="field"><span>Category</span><select class="input" name="category">' +
    CATEGORIES.map((category) => '<option' + (editing && product.category === category ? ' selected' : '') + '>' + category + '</option>').join('') +
    '</select></label>' +
    '<label class="field"><span>Unit cost</span><input class="input" name="cost" type="number" min="0" step="0.01" value="' + (editing ? product.cost : '0') + '" /></label>' +
    '<label class="field"><span>Unit price</span><input class="input" name="price" type="number" min="0" step="0.01" value="' + (editing ? product.price : '0') + '" /></label>' +
    '<label class="field"><span>Stock on hand</span><input class="input" name="stock" type="number" min="0" step="1" value="' + (editing ? product.stock : '0') + '" /></label>' +
    '<label class="field"><span>Reorder level</span><input class="input" name="reorder" type="number" min="0" step="1" value="' + (editing ? product.reorder : '5') + '" /></label>' +
    '</div>' +
    '<div class="modal-actions">' +
    '<button class="btn ghost" type="button" data-close="1">Cancel</button>' +
    '<button class="btn primary" type="submit">' + (editing ? 'Save changes' : 'Add product') + '</button>' +
    '</div>' +
    '</form>' +
    '</div>' +
    '</div>';

  const form = $('#product-form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (!data.name.trim()) {
      toast('A product needs a name.');
      return;
    }
    if (!data.sku.trim()) {
      const prefix = String(data.category || 'GEN').slice(0, 3).toUpperCase();
      data.sku = prefix + '-' + String(Math.floor(1000 + Math.random() * 9000));
    }
    if (editing) {
      updateProduct(product.id, data);
      toast('Product updated.');
    } else {
      addProduct(data);
      toast('Product added.');
    }
    closeModal();
    renderCurrent();
  });

  form.querySelector('input[name="name"]').focus();
}

function closeModal() {
  $('#modal-root').innerHTML = '';
}

/* ------------------------------------------------------------------ *
 * sales
 * ------------------------------------------------------------------ */

function productOptions() {
  const options = state.products
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((product) => {
      const disabled = product.stock === 0 ? ' disabled' : '';
      const stockNote = product.stock === 0 ? ' — out of stock' : ' — ' + product.stock + ' in stock';
      return '<option value="' + product.id + '"' + disabled + '>' + esc(product.name) + stockNote + '</option>';
    });
  return options.join('');
}

function renderCart() {
  const el = $('#cart');
  if (!cart.length) {
    el.innerHTML = '<p class="cart-empty">Cart is empty. Add a product to build a sale.</p>';
  } else {
    el.innerHTML = cart
      .map(
        (line, index) =>
          '<div class="cart-line">' +
          '<span>' + esc(line.name) + '</span>' +
          '<span class="qty">× ' + line.qty + '</span>' +
          '<span class="line-total">' + money(line.qty * line.unitPrice, 2) + '</span>' +
          '<button class="btn ghost tiny" data-action="cart-remove" data-index="' + index + '">Remove</button>' +
          '</div>'
      )
      .join('');
  }

  const total = cart.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
  $('#cart-total').textContent = cart.length ? money(total, 2) : '—';
  $('#sale-record').disabled = cart.length === 0;
}

function renderSales() {
  const select = $('#sale-product');
  select.innerHTML = productOptions();

  renderCart();

  const rows = state.sales.slice(0, 25);
  $('#sales-body').innerHTML = rows
    .map((sale) => {
      const units = sale.items.reduce((sum, item) => sum + item.qty, 0);
      const first = sale.items[0] ? sale.items[0].name : '—';
      const more = sale.items.length > 1 ? ' +' + (sale.items.length - 1) + ' more' : '';
      const when = new Date(sale.ts || sale.date + 'T12:00:00');
      const stamp = when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' · ' +
        when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      return (
        '<tr>' +
        '<td>' + esc(stamp) + '</td>' +
        '<td><span title="' + esc(sale.items.map((i) => i.name + ' ×' + i.qty).join(', ')) + '">' + esc(first) + esc(more) + '</span></td>' +
        '<td class="num">' + units + '</td>' +
        '<td class="num">' + money(sale.total, 2) + '</td>' +
        '<td class="num">' + money(sale.total - sale.cost, 2) + '</td>' +
        '<td class="actions-col"><button class="btn ghost tiny danger-ghost" data-action="delete-sale" data-id="' + sale.id + '">Void</button></td>' +
        '</tr>'
      );
    })
    .join('');

  if (!rows.length) {
    $('#sales-body').innerHTML = '<tr><td colspan="6" class="hint" style="padding:22px 14px">No sales recorded yet.</td></tr>';
  }
}

function addToCart() {
  const productId = $('#sale-product').value;
  const qty = Math.max(1, Math.round(Number($('#sale-qty').value) || 1));
  const product = state.products.find((p) => p.id === productId);

  if (!product) {
    toast('Pick a product first.');
    return;
  }
  if (product.stock === 0) {
    toast(product.name + ' is out of stock.');
    return;
  }

  const existing = cart.find((line) => line.productId === productId);
  const inCart = existing ? existing.qty : 0;

  if (inCart + qty > product.stock) {
    toast('Only ' + product.stock + ' in stock.');
    return;
  }

  if (existing) {
    existing.qty += qty;
  } else {
    cart.unshift({
      productId,
      name: product.name,
      qty,
      unitPrice: product.price,
      unitCost: product.cost
    });
  }

  $('#sale-qty').value = 1;
  renderCart();
}

/* ------------------------------------------------------------------ *
 * reports
 * ------------------------------------------------------------------ */

function rangeLabel(from, to) {
  const fmt = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return fmt(from) + ' → ' + fmt(to);
}

function renderReports() {
  $('#report-from').value = ui.reportFrom;
  $('#report-to').value = ui.reportTo;

  const sales = salesInRange(ui.reportFrom, ui.reportTo);
  const summary = summarise(sales);
  const cogs = summary.cogs;

  $('#report-kpis').innerHTML = [
    kpi('Revenue', money(summary.revenue), '<span class="kpi-foot">' + rangeLabel(ui.reportFrom, ui.reportTo) + '</span>'),
    kpi('Cost of goods', money(cogs), '<span class="kpi-foot">' + (summary.revenue ? Math.round((cogs / summary.revenue) * 100) : 0) + '% of revenue</span>', 'var(--warn)'),
    kpi('Gross profit', money(summary.profit), '<span class="kpi-foot">' + summary.margin + '% margin</span>', 'var(--accent-2)'),
    kpi('Orders', num(summary.orders), '<span class="kpi-foot">' + money(summary.aov) + ' average basket</span>', 'var(--good)'),
    kpi('Units sold', num(summary.units), '<span class="kpi-foot">' + money(summary.revenue / Math.max(1, summary.units)) + ' per unit</span>', 'var(--warn)')
  ].join('');

  const performance = productPerformance(sales);
  const abc = abcAnalysis(performance);

  $('#pareto-chart').innerHTML = abc.length
    ? pareto(abc, { format: (value) => moneyCompact(value) })
    : '<p class="hint">No sales in this range.</p>';

  $('#best-body').innerHTML = abc.length
    ? abc
        .slice(0, 12)
        .map(
          (row) =>
            '<tr>' +
            '<td><div class="cell-name"><strong>' + esc(row.name) + '</strong></div></td>' +
            '<td class="num">' + num(row.units) + '</td>' +
            '<td class="num">' + money(row.revenue) + '</td>' +
            '<td class="num">' + money(row.profit) + '</td>' +
            '<td class="num">' + row.share + '%</td>' +
            '<td><span class="grade ' + row.grade + '">' + row.grade + '</span></td>' +
            '</tr>'
        )
        .join('')
    : '<tr><td colspan="6" class="hint" style="padding:22px 14px">Nothing sold in this range.</td></tr>';

  const cover = coverAnalysis(30).slice(0, 12);
  $('#cover-body').innerHTML = cover.length
    ? cover
        .map((row) => {
          const days = row.cover === null ? '—' : row.cover.toFixed(1);
          const label = row.dead ? '<span class="pill out">No sales</span>' : row.cover !== null && row.cover < 7 ? '<span class="pill low">Reorder</span>' : '';
          return (
            '<tr>' +
            '<td><div class="cell-name"><strong>' + esc(row.product.name) + '</strong><span>' + num(row.units) + ' units / 30d</span></div></td>' +
            '<td class="num">' + num(row.product.stock) + '</td>' +
            '<td class="num">' + row.perDay.toFixed(2) + '</td>' +
            '<td class="num">' + days + ' ' + label + '</td>' +
            '</tr>'
          );
        })
        .join('')
    : '<tr><td colspan="4" class="hint" style="padding:22px 14px">No products yet.</td></tr>';
}

/* ------------------------------------------------------------------ *
 * ai analyst
 * ------------------------------------------------------------------ */

const AI_EMPTY = {
  answer:
    '<p class="ai-empty">Ask about reorder priorities, which SKUs carry the revenue, where margin is leaking, ' +
    'or which products are dead stock. Answers use the last 30 days of sales plus the current stock snapshot.</p>',
  insight:
    '<p class="ai-empty">Generate three quantified actions for the selected range: what to reorder, what to clear, ' +
    'and where margin is leaking.</p>'
};

const aiUi = {
  answer: { text: '', status: 'empty', error: '' },
  insight: { text: '', status: 'empty', error: '' }
};

const aiAbort = { answer: null, insight: null };

function aiParts(which) {
  return which === 'insight'
    ? { body: $('#ai-insight-body'), stop: $('#ai-insight-stop'), trigger: $('#ai-generate') }
    : { body: $('#ai-answer'), stop: $('#ai-stop'), trigger: $('#ai-ask') };
}

function paintAi(which) {
  const { body, stop, trigger } = aiParts(which);
  if (!body) return;
  const item = aiUi[which];

  body.textContent = '';

  if (item.status === 'empty') {
    body.innerHTML = AI_EMPTY[which];
  } else if (item.status === 'error') {
    const line = document.createElement('p');
    line.className = 'ai-error';
    line.textContent = item.error;
    body.appendChild(line);
  } else {
    const text = document.createElement('span');
    text.className = 'ai-text';
    text.textContent = item.text;
    body.appendChild(text);

    if (item.status === 'streaming') {
      const cursor = document.createElement('span');
      cursor.className = 'ai-cursor';
      cursor.setAttribute('aria-hidden', 'true');
      body.appendChild(cursor);
    }
  }

  if (stop) stop.hidden = item.status !== 'streaming';
  if (trigger) trigger.disabled = item.status === 'streaming';
}

function renderAiLabels() {
  const config = getLlmConfig();
  const label = 'Powered by ' + config.model;
  const answerLabel = $('#ai-model');
  if (answerLabel) answerLabel.textContent = label;
  const insightLabel = $('#ai-insight-model');
  if (insightLabel) insightLabel.textContent = label;

  const dot = $('#ai-dot');
  if (dot) dot.classList.toggle('on', hasLlmKey());
  const open = $('#ai-open');
  if (open) open.title = hasLlmKey() ? 'AI settings — key saved' : 'AI settings — no key yet';
}

function abortAi(which) {
  const controller = aiAbort[which];
  aiAbort[which] = null;
  if (controller) controller.abort();

  if (aiUi[which].status !== 'streaming') return;
  aiUi[which].status = aiUi[which].text.trim() ? 'done' : 'empty';
  paintAi(which);
}

function abortAllAi() {
  abortAi('answer');
  abortAi('insight');
}

async function runAi(which, run) {
  abortAi(which);

  const controller = new AbortController();
  aiAbort[which] = controller;
  aiUi[which] = { text: '', status: 'streaming', error: '' };
  paintAi(which);

  try {
    const result = await run({
      signal: controller.signal,
      onToken: (chunk) => {
        if (aiAbort[which] !== controller) return;
        aiUi[which].text += chunk;
        paintAi(which);
      }
    });

    if (aiAbort[which] !== controller) return;

    if (typeof result === 'string' && result.trim()) aiUi[which].text = result.trim();

    if (!aiUi[which].text.trim()) {
      aiUi[which].status = 'error';
      aiUi[which].error = 'The model returned an empty answer. Try rephrasing the question.';
      paintAi(which);
      toast(aiUi[which].error);
      return;
    }

    aiUi[which].status = 'done';
    paintAi(which);
    toast(which === 'insight' ? 'AI insight ready.' : 'AI answer ready.');
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    if (aiAbort[which] !== controller) return;

    const message = err && err.message ? err.message : 'Something went wrong talking to the AI provider.';
    aiUi[which].status = 'error';
    aiUi[which].error = message;
    paintAi(which);
    toast(message);
  } finally {
    if (aiAbort[which] === controller) {
      aiAbort[which] = null;
      paintAi(which);
    }
  }
}

function requireLlmKey() {
  if (hasLlmKey()) return true;
  toast('Add your API key in AI settings first.');
  openAiModal();
  return false;
}

function askAi(question) {
  const asked = String(question || '').trim();
  if (!asked) {
    toast('Type a question for the analyst first.');
    $('#ai-question').focus();
    return;
  }
  if (!requireLlmKey()) return;

  $('#ai-question').value = asked;
  const to = todayISO();
  const from = shiftDays(to, -29);

  runAi('answer', ({ signal, onToken }) => askAnalyst({ question: asked, fromISO: from, toISO: to, onToken, signal }));
}

function requestInsight() {
  if (!requireLlmKey()) return;
  runAi('insight', ({ signal }) => generateInsight({ fromISO: ui.reportFrom, toISO: ui.reportTo, signal }));
}

function openAiModal() {
  const config = getLlmConfig();
  const masked = maskKey(config.apiKey);
  const keyHint = masked ? masked + ' — leave blank to keep it' : 'sk-…';

  $('#modal-root').innerHTML =
    '<div class="modal-backdrop" data-close="1">' +
    '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="ai-modal-title">' +
    '<h3 id="ai-modal-title">AI settings</h3>' +
    '<p class="modal-sub">Bring your own OpenAI-compatible key. Nothing is proxied through a server.</p>' +
    '<form id="ai-form">' +
    '<div class="modal-grid">' +
    '<label class="field full"><span>Endpoint</span>' +
    '<input class="input" name="baseUrl" spellcheck="false" placeholder="https://api.openai.com/v1" value="' + esc(config.baseUrl) + '" /></label>' +
    '<label class="field full"><span>Model</span>' +
    '<input class="input" name="model" spellcheck="false" placeholder="gpt-4o-mini" value="' + esc(config.model) + '" /></label>' +
    '<label class="field full"><span>API key</span>' +
    '<input class="input" name="apiKey" type="password" autocomplete="off" spellcheck="false" placeholder="' + esc(keyHint) + '" /></label>' +
    '</div>' +
    '<p class="ai-note">The key is kept in this browser only (localStorage) and is sent straight to the endpoint above. ' +
    'When you ask a question, only the data snapshot and that question go to the provider.</p>' +
    '<div class="modal-actions">' +
    '<button class="btn ghost" type="button" data-close="1">Cancel</button>' +
    '<button class="btn danger-ghost" id="ai-clear" type="button">Clear</button>' +
    '<button class="btn primary" type="submit">Save</button>' +
    '</div>' +
    '</form>' +
    '</div>' +
    '</div>';

  const form = $('#ai-form');

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    const entered = String(data.apiKey || '').trim();

    const saved = setLlmConfig({
      baseUrl: data.baseUrl,
      model: data.model,
      apiKey: entered || getLlmConfig().apiKey
    });

    closeModal();
    renderAiLabels();
    toast(saved.apiKey ? 'AI settings saved — ' + saved.model + '.' : 'Settings saved. Add a key to ask the analyst.');
  });

  $('#ai-clear').addEventListener('click', () => {
    clearLlmConfig();
    abortAllAi();
    closeModal();
    renderAiLabels();
    toast('AI settings cleared. The key is gone from this browser.');
  });

  if (!hasLlmKey()) form.querySelector('input[name="apiKey"]').focus();
}

/* ------------------------------------------------------------------ *
 * exports
 * ------------------------------------------------------------------ */

function exportInventory() {
  const rows = visibleProducts().map((product) => ({
    sku: product.sku,
    name: product.name,
    category: product.category,
    cost: product.cost,
    price: product.price,
    stock: product.stock,
    reorder: product.reorder,
    stock_value: Math.round(product.stock * product.cost * 100) / 100,
    status: stockStatus(product).label
  }));

  downloadCSV(
    'stockroom-inventory.csv',
    toCSV(rows, [
      { key: 'sku', label: 'SKU' },
      { key: 'name', label: 'Product' },
      { key: 'category', label: 'Category' },
      { key: 'cost', label: 'Unit cost' },
      { key: 'price', label: 'Unit price' },
      { key: 'stock', label: 'Stock' },
      { key: 'reorder', label: 'Reorder level' },
      { key: 'stock_value', label: 'Stock value' },
      { key: 'status', label: 'Status' }
    ])
  );
  toast('Inventory exported.');
}

function exportSales() {
  const rows = [];
  for (const sale of state.sales) {
    for (const item of sale.items) {
      rows.push({
        date: sale.date,
        order: sale.id,
        product: item.name,
        qty: item.qty,
        unit_price: item.unitPrice,
        unit_cost: item.unitCost,
        revenue: Math.round(item.qty * item.unitPrice * 100) / 100,
        profit: Math.round(item.qty * (item.unitPrice - item.unitCost) * 100) / 100
      });
    }
  }

  downloadCSV(
    'stockroom-sales.csv',
    toCSV(rows, [
      { key: 'date', label: 'Date' },
      { key: 'order', label: 'Order' },
      { key: 'product', label: 'Product' },
      { key: 'qty', label: 'Qty' },
      { key: 'unit_price', label: 'Unit price' },
      { key: 'unit_cost', label: 'Unit cost' },
      { key: 'revenue', label: 'Revenue' },
      { key: 'profit', label: 'Profit' }
    ])
  );
  toast('Sales exported.');
}

function exportReport() {
  const sales = salesInRange(ui.reportFrom, ui.reportTo);
  const performance = abcAnalysis(productPerformance(sales));

  const rows = performance.map((row) => ({
    product: row.name,
    units: row.units,
    revenue: row.revenue,
    profit: row.profit,
    share_pct: row.share,
    cumulative_pct: row.cumulativeShare,
    grade: row.grade
  }));

  downloadCSV(
    'stockroom-report-' + ui.reportFrom + '-to-' + ui.reportTo + '.csv',
    toCSV(rows, [
      { key: 'product', label: 'Product' },
      { key: 'units', label: 'Units' },
      { key: 'revenue', label: 'Revenue' },
      { key: 'profit', label: 'Profit' },
      { key: 'share_pct', label: 'Share %' },
      { key: 'cumulative_pct', label: 'Cumulative %' },
      { key: 'grade', label: 'ABC grade' }
    ])
  );
  toast('Report exported.');
}

/* ------------------------------------------------------------------ *
 * events
 * ------------------------------------------------------------------ */

function bindShell() {
  const currencySelect = $('#currency');
  currencySelect.innerHTML = Object.entries(CURRENCIES)
    .map(([code, label]) => '<option value="' + code + '">' + code + ' · ' + label + '</option>')
    .join('');
  currencySelect.value = state.settings.currency;
  currencySelect.addEventListener('change', (event) => {
    state.settings.currency = event.target.value;
    persist();
    renderCurrent();
    toast('Currency set to ' + event.target.value + '.');
  });

  $('#reset-demo').addEventListener('click', () => {
    if (!confirm('Replace everything with the demo dataset? Your current products and sales will be lost.')) return;
    seed();
    cart = [];
    renderCurrent();
    toast('Demo data restored.');
  });

  $('#trend-toggle').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-days]');
    if (!button) return;
    ui.trendDays = Number(button.dataset.days);
    $$('#trend-toggle button').forEach((b) => b.classList.toggle('on', b === button));
    renderDashboard();
  });

  /* inventory filters */
  $('#inv-search').addEventListener('input', (event) => {
    ui.search = event.target.value;
    renderInventory();
  });

  $('#inv-category').innerHTML = '<option value="">All categories</option>' +
    CATEGORIES.map((category) => '<option>' + category + '</option>').join('');
  $('#inv-category').addEventListener('change', (event) => {
    ui.category = event.target.value;
    renderInventory();
  });

  $('#inv-status').addEventListener('change', (event) => {
    ui.status = event.target.value;
    renderInventory();
  });

  $('#inv-sort').addEventListener('change', (event) => {
    ui.sort = event.target.value;
    renderInventory();
  });

  $('#inv-clear').addEventListener('click', () => {
    ui.search = '';
    ui.category = '';
    ui.status = '';
    $('#inv-search').value = '';
    $('#inv-category').value = '';
    $('#inv-status').value = '';
    renderInventory();
  });

  $('#inv-add').addEventListener('click', () => openProductModal(null));
  $('#inv-export').addEventListener('click', exportInventory);
  $('#sales-export').addEventListener('click', exportSales);
  $('#report-export').addEventListener('click', exportReport);
  $('#print').addEventListener('click', () => window.print());

  /* ai */
  $('#ai-open').addEventListener('click', openAiModal);
  $('#ai-ask').addEventListener('click', () => askAi($('#ai-question').value));
  $('#ai-question').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    askAi($('#ai-question').value);
  });
  $('#ai-chips').addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (chip) askAi(chip.dataset.q);
  });
  $('#ai-stop').addEventListener('click', () => abortAi('answer'));
  $('#ai-generate').addEventListener('click', requestInsight);
  $('#ai-insight-stop').addEventListener('click', () => abortAi('insight'));

  /* sale form */
  $('#sale-form').addEventListener('submit', (event) => {
    event.preventDefault();
    addToCart();
  });

  $('#sale-record').addEventListener('click', () => {
    const sale = recordSale(cart);
    if (!sale) return;
    cart = [];
    renderSales();
    toast('Sale recorded — ' + money(sale.total, 2) + '.');
  });

  /* report range */
  $('#report-presets').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-days]');
    if (!button) return;
    const days = Number(button.dataset.days);
    abortAi('insight');
    ui.reportTo = todayISO();
    ui.reportFrom = days === 0 ? (state.sales.length ? state.sales[state.sales.length - 1].date : shiftDays(ui.reportTo, -89)) : shiftDays(ui.reportTo, -(days - 1));
    $$('#report-presets button').forEach((b) => b.classList.toggle('on', b === button));
    renderReports();
  });

  $('#report-from').addEventListener('change', (event) => {
    if (!event.target.value) return;
    abortAi('insight');
    ui.reportFrom = event.target.value;
    if (ui.reportFrom > ui.reportTo) ui.reportTo = ui.reportFrom;
    renderReports();
  });

  $('#report-to').addEventListener('change', (event) => {
    if (!event.target.value) return;
    abortAi('insight');
    ui.reportTo = event.target.value;
    if (ui.reportTo < ui.reportFrom) ui.reportFrom = ui.reportTo;
    renderReports();
  });

  /* delegated actions */
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-action]');
    if (trigger) {
      const { action, id } = trigger.dataset;

      if (action === 'edit-product') {
        const product = state.products.find((p) => p.id === id);
        if (product) openProductModal(product);
      } else if (action === 'delete-product') {
        const product = state.products.find((p) => p.id === id);
        if (product && confirm('Delete “' + product.name + '” from inventory?')) {
          deleteProduct(id);
          renderCurrent();
          toast('Product deleted.');
        }
      } else if (action === 'stock-inc') {
        adjustStock(id, 1);
        renderInventory();
      } else if (action === 'stock-dec') {
        adjustStock(id, -1);
        renderInventory();
      } else if (action === 'delete-sale') {
        if (confirm('Void this sale? Stock will be returned to inventory.')) {
          deleteSale(id);
          renderCurrent();
          toast('Sale voided and stock restored.');
        }
      } else if (action === 'cart-remove') {
        cart.splice(Number(trigger.dataset.index), 1);
        renderCart();
      }
      return;
    }

    if (event.target.matches('[data-close="1"]')) closeModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeModal();
  });

  window.addEventListener('hashchange', renderRoute);
}

/* ------------------------------------------------------------------ *
 * boot
 * ------------------------------------------------------------------ */

load();
bindShell();
paintAi('answer');
paintAi('insight');
renderRoute();
