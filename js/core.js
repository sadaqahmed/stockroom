/**
 * Stockroom — data layer.
 * Everything lives in the browser: products, sales and settings are kept in
 * localStorage, so the app is fully usable with no server and no sign-up.
 */

const STORAGE_KEY = 'stockroom.v1';

export const CATEGORIES = ['Beverages', 'Snacks', 'Household', 'Electronics', 'Stationery'];

export const CURRENCIES = {
  USD: 'US Dollar',
  EUR: 'Euro',
  GBP: 'Pound Sterling',
  CNY: 'Chinese Yuan',
  KES: 'Kenyan Shilling'
};

export const state = {
  products: [],
  sales: [],
  settings: { currency: 'USD' }
};

/* ------------------------------------------------------------------ *
 * helpers
 * ------------------------------------------------------------------ */

let counter = 0;
export function uid(prefix) {
  counter += 1;
  return prefix + '_' + Date.now().toString(36) + counter.toString(36) + Math.random().toString(36).slice(2, 6);
}

function toISODate(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

export function todayISO() {
  return toISODate(new Date());
}

export function shiftDays(iso, days) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function daysBetween(fromISO, toISO) {
  const a = new Date(fromISO + 'T00:00:00').getTime();
  const b = new Date(toISO + 'T00:00:00').getTime();
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

export function round(n, digits = 2) {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

/* Deterministic PRNG so the demo dataset is identical on every machine. */
function mulberry32(seed) {
  let a = seed;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ *
 * seed data — a small shop with 90 days of trading history
 * ------------------------------------------------------------------ */

const CATALOG = {
  Beverages: [
    ['Espresso Beans 1kg', 18.5, 32, 24, 12],
    ['Single-Origin Filter 500g', 12.0, 22, 9, 10],
    ['Cold Brew Bottle 330ml', 1.8, 4.5, 86, 30],
    ['Matcha Powder 100g', 11.0, 21, 14, 8],
    ['Oat Milk 1L', 2.1, 4.2, 41, 20],
    ['Loose Leaf Tea 250g', 6.5, 13, 6, 8],
    ['Sparkling Water 12pk', 5.5, 11, 0, 10],
    ['Hot Chocolate 500g', 4.8, 9.5, 27, 10]
  ],
  Snacks: [
    ['Dark Chocolate 70% 100g', 2.2, 5.5, 64, 24],
    ['Granola Bar 6pk', 3.4, 7.5, 33, 15],
    ['Mixed Nuts 400g', 5.2, 10.5, 18, 10],
    ['Dried Mango 200g', 3.1, 6.8, 5, 12],
    ['Sea Salt Crackers', 1.6, 4.2, 52, 20],
    ['Protein Cookie', 1.1, 3.5, 71, 25],
    ['Honey Jar 500g', 4.4, 9, 12, 8]
  ],
  Household: [
    ['Dish Soap 750ml', 1.9, 4.9, 44, 16],
    ['Bamboo Towels 4pk', 3.8, 8.5, 21, 10],
    ['Laundry Pods 30ct', 7.2, 14.5, 15, 8],
    ['Trash Bags 50ct', 2.6, 6, 37, 14],
    ['All-Purpose Cleaner', 2.4, 5.5, 7, 10],
    ['Soy Candle 200g', 4.1, 11, 19, 6]
  ],
  Electronics: [
    ['USB-C Cable 1m', 2.9, 9.9, 58, 20],
    ['Power Bank 10000mAh', 12.5, 29.9, 11, 6],
    ['Wireless Mouse', 8.4, 21.5, 4, 8],
    ['Bluetooth Speaker', 17.5, 42, 6, 4],
    ['LED Desk Lamp', 11.2, 27.9, 13, 5],
    ['Phone Stand', 1.7, 6.5, 39, 12],
    ['Earbuds Case', 2.2, 7.9, 0, 8]
  ],
  Stationery: [
    ['A5 Notebook', 2.1, 6.5, 47, 18],
    ['Gel Pen 5pk', 1.4, 4.2, 63, 20],
    ['Sticky Notes 3pk', 1.1, 3.5, 3, 12],
    ['Desk Planner 2026', 3.2, 8.9, 16, 8],
    ['Highlighter Set', 2.3, 6, 25, 10],
    ['Cable Organizer', 1.2, 4.5, 34, 12],
    ['Whiteboard Marker 4pk', 2.8, 6.9, 9, 10]
  ]
};

function buildSeed() {
  const random = mulberry32(20260214);
  const products = [];
  let n = 0;

  for (const category of Object.keys(CATALOG)) {
    for (const [name, cost, price, stock, reorder] of CATALOG[category]) {
      n += 1;
      products.push({
        id: 'seed_p' + n,
        sku: category.slice(0, 3).toUpperCase() + '-' + String(1000 + n),
        name,
        category,
        cost,
        price,
        stock,
        reorder,
        createdAt: todayISO()
      });
    }
  }

  /* Popularity follows a rough power law so the ABC analysis has something
     real to say: a handful of products carry most of the revenue. */
  const weights = products.map((_, i) => Math.pow(0.915, i) * (0.65 + random() * 0.7));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  const sales = [];
  const today = todayISO();
  let order = 0;

  for (let back = 89; back >= 0; back -= 1) {
    const date = shiftDays(today, -back);
    const weekday = new Date(date + 'T00:00:00').getDay();
    const weekendBoost = weekday === 0 || weekday === 6 ? 1.45 : 1;
    const seasonality = 1 + Math.sin(back / 11) * 0.18;
    const orders = Math.max(1, Math.round((1.6 + random() * 5) * weekendBoost * seasonality));

    for (let o = 0; o < orders; o += 1) {
      order += 1;
      const lines = 1 + Math.floor(random() * 3);
      const items = [];
      const used = new Set();

      for (let l = 0; l < lines; l += 1) {
        let pick = 0;
        let ticket = random() * totalWeight;
        for (let i = 0; i < products.length; i += 1) {
          ticket -= weights[i];
          if (ticket <= 0) {
            pick = i;
            break;
          }
        }
        if (used.has(pick)) continue;
        used.add(pick);

        const product = products[pick];
        const qty = 1 + Math.floor(random() * 3);
        items.push({
          productId: product.id,
          name: product.name,
          qty,
          unitPrice: product.price,
          unitCost: product.cost
        });
      }

      if (!items.length) continue;

      const total = items.reduce((sum, it) => sum + it.qty * it.unitPrice, 0);
      const cost = items.reduce((sum, it) => sum + it.qty * it.unitCost, 0);
      const hour = 8 + Math.floor(random() * 11);
      const minute = Math.floor(random() * 60);

      sales.push({
        id: 'seed_s' + order,
        date,
        ts: date + 'T' + String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0') + ':00',
        items,
        total: round(total),
        cost: round(cost)
      });
    }
  }

  return { products, sales: sales.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0)), settings: { currency: 'USD' } };
}

/* ------------------------------------------------------------------ *
 * persistence
 * ------------------------------------------------------------------ */

export function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.products) && Array.isArray(parsed.sales)) {
        state.products = parsed.products;
        state.sales = parsed.sales.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
        state.settings = Object.assign({ currency: 'USD' }, parsed.settings);
        return false;
      }
    }
  } catch (err) {
    /* corrupt storage — fall through to a fresh demo dataset */
  }
  seed();
  return true;
}

export function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    /* private mode / quota: the app still works for this session */
  }
}

export function seed() {
  const fresh = buildSeed();
  state.products = fresh.products;
  state.sales = fresh.sales;
  state.settings = fresh.settings;
  persist();
}

export function clearAll() {
  state.products = [];
  state.sales = [];
  persist();
}

/* ------------------------------------------------------------------ *
 * product CRUD
 * ------------------------------------------------------------------ */

export function addProduct(input) {
  const product = {
    id: uid('p'),
    sku: input.sku.trim().toUpperCase(),
    name: input.name.trim(),
    category: input.category,
    cost: round(Number(input.cost) || 0),
    price: round(Number(input.price) || 0),
    stock: Math.max(0, Math.round(Number(input.stock) || 0)),
    reorder: Math.max(0, Math.round(Number(input.reorder) || 0)),
    createdAt: todayISO()
  };
  state.products.unshift(product);
  persist();
  return product;
}

export function updateProduct(id, input) {
  const product = state.products.find((p) => p.id === id);
  if (!product) return null;
  product.sku = input.sku.trim().toUpperCase();
  product.name = input.name.trim();
  product.category = input.category;
  product.cost = round(Number(input.cost) || 0);
  product.price = round(Number(input.price) || 0);
  product.stock = Math.max(0, Math.round(Number(input.stock) || 0));
  product.reorder = Math.max(0, Math.round(Number(input.reorder) || 0));
  persist();
  return product;
}

export function deleteProduct(id) {
  state.products = state.products.filter((p) => p.id !== id);
  persist();
}

export function adjustStock(id, delta) {
  const product = state.products.find((p) => p.id === id);
  if (!product) return;
  product.stock = Math.max(0, product.stock + delta);
  persist();
}

/* ------------------------------------------------------------------ *
 * sales
 * ------------------------------------------------------------------ */

export function recordSale(cart) {
  if (!cart.length) return null;
  const items = cart.map((line) => {
    const product = state.products.find((p) => p.id === line.productId);
    return {
      productId: line.productId,
      name: product ? product.name : line.name,
      qty: line.qty,
      unitPrice: product ? product.price : line.unitPrice,
      unitCost: product ? product.cost : line.unitCost
    };
  });

  const now = new Date();
  const sale = {
    id: uid('s'),
    date: todayISO(),
    ts: now.toISOString(),
    items,
    total: round(items.reduce((sum, it) => sum + it.qty * it.unitPrice, 0)),
    cost: round(items.reduce((sum, it) => sum + it.qty * it.unitCost, 0))
  };

  for (const item of items) {
    const product = state.products.find((p) => p.id === item.productId);
    if (product) product.stock = Math.max(0, product.stock - item.qty);
  }

  state.sales.unshift(sale);
  persist();
  return sale;
}

export function deleteSale(id) {
  const sale = state.sales.find((s) => s.id === id);
  if (!sale) return;
  for (const item of sale.items) {
    const product = state.products.find((p) => p.id === item.productId);
    if (product) product.stock += item.qty;
  }
  state.sales = state.sales.filter((s) => s.id !== id);
  persist();
}

/* ------------------------------------------------------------------ *
 * analytics
 * ------------------------------------------------------------------ */

export function salesInRange(fromISO, toISO) {
  return state.sales.filter((s) => s.date >= fromISO && s.date <= toISO);
}

export function summarise(sales) {
  const revenue = sales.reduce((sum, s) => sum + s.total, 0);
  const cogs = sales.reduce((sum, s) => sum + s.cost, 0);
  const units = sales.reduce((sum, s) => sum + s.items.reduce((n, it) => n + it.qty, 0), 0);
  const orders = sales.length;
  const profit = revenue - cogs;

  return {
    revenue: round(revenue),
    cogs: round(cogs),
    profit: round(profit),
    units,
    orders,
    margin: revenue > 0 ? round((profit / revenue) * 100, 1) : 0,
    aov: orders > 0 ? round(revenue / orders) : 0
  };
}

export function productPerformance(sales) {
  const map = new Map();

  for (const sale of sales) {
    for (const item of sale.items) {
      const entry = map.get(item.productId) || {
        productId: item.productId,
        name: item.name,
        units: 0,
        revenue: 0,
        profit: 0
      };
      entry.units += item.qty;
      entry.revenue += item.qty * item.unitPrice;
      entry.profit += item.qty * (item.unitPrice - item.unitCost);
      map.set(item.productId, entry);
    }
  }

  const rows = Array.from(map.values()).map((row) => ({
    ...row,
    revenue: round(row.revenue),
    profit: round(row.profit)
  }));
  rows.sort((a, b) => b.revenue - a.revenue);
  return rows;
}

export function revenueSeries(sales, fromISO, toISO) {
  const buckets = new Map();
  for (const sale of salesInRange(fromISO, toISO)) {
    const bucket = buckets.get(sale.date) || { date: sale.date, revenue: 0, profit: 0, units: 0 };
    bucket.revenue += sale.total;
    bucket.profit += sale.total - sale.cost;
    bucket.units += sale.items.reduce((n, it) => n + it.qty, 0);
    buckets.set(sale.date, bucket);
  }

  const points = [];
  const total = daysBetween(fromISO, toISO);
  for (let i = 0; i < total; i += 1) {
    const date = shiftDays(fromISO, i);
    const bucket = buckets.get(date) || { revenue: 0, profit: 0, units: 0 };
    points.push({
      date,
      revenue: round(bucket.revenue),
      profit: round(bucket.profit),
      units: bucket.units
    });
  }
  return points;
}

export function categoryMix(sales) {
  const map = new Map();
  for (const sale of sales) {
    for (const item of sale.items) {
      const product = state.products.find((p) => p.id === item.productId);
      const category = product ? product.category : 'Other';
      map.set(category, (map.get(category) || 0) + item.qty * item.unitPrice);
    }
  }
  return Array.from(map.entries())
    .map(([label, value]) => ({ label, value: round(value) }))
    .sort((a, b) => b.value - a.value);
}

export function abcAnalysis(performance) {
  const total = performance.reduce((sum, row) => sum + row.revenue, 0) || 1;
  let cumulative = 0;
  return performance.map((row) => {
    cumulative += row.revenue;
    const share = (row.revenue / total) * 100;
    const cumulativeShare = (cumulative / total) * 100;
    return {
      ...row,
      share: round(share, 1),
      cumulativeShare: round(cumulativeShare, 1),
      grade: cumulativeShare <= 80 ? 'A' : cumulativeShare <= 95 ? 'B' : 'C'
    };
  });
}

export function inventoryStats() {
  const products = state.products;
  const inventoryValue = products.reduce((sum, p) => sum + p.stock * p.cost, 0);
  const retailValue = products.reduce((sum, p) => sum + p.stock * p.price, 0);
  const unitsOnHand = products.reduce((sum, p) => sum + p.stock, 0);
  const lowStock = products.filter((p) => p.stock > 0 && p.stock <= p.reorder);
  const outOfStock = products.filter((p) => p.stock === 0);

  return {
    inventoryValue: round(inventoryValue),
    retailValue: round(retailValue),
    unitsOnHand,
    lowStock,
    outOfStock,
    skuCount: products.length
  };
}

/**
 * Days of cover = stock on hand ÷ average daily units sold in the window.
 * Products with no recent sales get `null`, which the UI shows as dead stock.
 */
export function coverAnalysis(days = 30) {
  const to = todayISO();
  const from = shiftDays(to, -(days - 1));
  const recent = salesInRange(from, to);
  const sold = new Map();

  for (const sale of recent) {
    for (const item of sale.items) {
      sold.set(item.productId, (sold.get(item.productId) || 0) + item.qty);
    }
  }

  return state.products
    .map((product) => {
      const units = sold.get(product.id) || 0;
      const perDay = units / days;
      const cover = perDay > 0 ? round(product.stock / perDay, 1) : null;
      return {
        product,
        units,
        perDay: round(perDay, 2),
        cover,
        dead: units === 0
      };
    })
    .sort((a, b) => {
      if (a.cover === null && b.cover === null) return 0;
      if (a.cover === null) return 1;
      if (b.cover === null) return -1;
      return a.cover - b.cover;
    });
}

/* ------------------------------------------------------------------ *
 * CSV
 * ------------------------------------------------------------------ */

export function toCSV(rows, headers) {
  const escape = (value) => {
    const str = value === null || value === undefined ? '' : String(value);
    return /[",\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
  };
  const head = headers.map((h) => escape(h.label)).join(',');
  const body = rows.map((row) => headers.map((h) => escape(row[h.key])).join(',')).join('\n');
  return head + '\n' + body;
}

export function downloadCSV(filename, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
