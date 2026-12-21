/**
 * Stockroom — the AI analyst.
 *
 * `buildContext` turns the current data into a compact JSON snapshot; the two
 * prompt helpers send that snapshot (plus the user's question) to whatever
 * OpenAI-compatible endpoint the user configured in AI settings. No model can
 * see anything outside the snapshot.
 */

import {
  state,
  todayISO,
  shiftDays,
  daysBetween,
  salesInRange,
  summarise,
  productPerformance,
  abcAnalysis,
  categoryMix,
  inventoryStats,
  coverAnalysis,
  round
} from './core.js';

import { streamChat, completeOnce } from './llm.js';

/* ------------------------------------------------------------------ *
 * prompt
 * ------------------------------------------------------------------ */

const SYSTEM_PROMPT = [
  'You are a retail data analyst working inside the Stockroom inventory dashboard.',
  'Answer only from the JSON data snapshot the user supplies.',
  'Quote the actual figures you use and keep them in the snapshot currency.',
  'Be concise: 150 words at most. Use plain English and short sentences.',
  'Do not use markdown tables, headings or bullet markup; write short paragraphs.',
  'If the snapshot cannot answer the question, say "the data does not show that" and name the report that would.'
].join(' ');

const INSIGHT_INSTRUCTION = [
  'Give exactly three prioritised actions for this shop, in this order:',
  '(1) what to reorder first, (2) what to discount or clear, (3) where margin is leaking.',
  'Quantify every action with numbers and product names from the snapshot.',
  'Write three short paragraphs, one per action, 40 words each at most.',
  'Plain text only, no headings, no tables.'
].join(' ');

/* ------------------------------------------------------------------ *
 * context
 * ------------------------------------------------------------------ */

function perProduct(row) {
  return {
    name: row.name,
    units: row.units,
    revenue: round(row.revenue),
    share: row.share,
    grade: row.grade
  };
}

/**
 * A dense but small snapshot: roughly 1.5–2k tokens for a 35-SKU catalogue.
 * Everything the model is allowed to reason about lives in here.
 */
export function buildContext(fromISO, toISO) {
  const to = toISO || todayISO();
  const from = fromISO || shiftDays(to, -29);

  const sales = salesInRange(from, to);
  const summary = summarise(sales);
  const abc = abcAnalysis(productPerformance(sales));
  const mix = categoryMix(sales);
  const inventory = inventoryStats();

  const lowestCover = coverAnalysis(30)
    .slice(0, 8)
    .map((row) => ({
      name: row.product.name,
      stock: row.product.stock,
      reorderLevel: row.product.reorder,
      unitsSold30d: row.units,
      unitsPerDay: row.perDay,
      daysLeft: row.cover === null ? 'no sales in 30 days' : row.cover
    }));

  return {
    period: { from, to, days: daysBetween(from, to) },
    currency: state.settings.currency || 'USD',
    summary: {
      revenue: round(summary.revenue),
      cogs: round(summary.cogs),
      profit: round(summary.profit),
      marginPct: summary.margin,
      orders: summary.orders,
      aov: round(summary.aov),
      units: summary.units
    },
    topProducts: abc.slice(0, 10).map(perProduct),
    bottomSellers: abc.slice(-5).reverse().map(perProduct),
    categoryMix: mix.map((row) => ({ category: row.label, revenue: round(row.value) })),
    inventory: {
      skuCount: inventory.skuCount,
      valueAtCost: round(inventory.inventoryValue),
      valueAtRetail: round(inventory.retailValue),
      unitsOnHand: inventory.unitsOnHand,
      lowStockCount: inventory.lowStock.length,
      outOfStockCount: inventory.outOfStock.length
    },
    lowestCover
  };
}

/* ------------------------------------------------------------------ *
 * prompts
 * ------------------------------------------------------------------ */

function snapshotMessage(context, tail) {
  return 'Data snapshot (JSON):\n' + JSON.stringify(context) + '\n\n' + tail;
}

export async function askAnalyst({ question, fromISO, toISO, onToken, signal }) {
  const context = buildContext(fromISO, toISO);
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: snapshotMessage(context, 'Question: ' + String(question || '').trim()) }
  ];
  await streamChat({ messages, onToken, signal });
}

export async function generateInsight({ fromISO, toISO, signal }) {
  const context = buildContext(fromISO, toISO);
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: snapshotMessage(context, INSIGHT_INSTRUCTION) }
  ];
  return completeOnce({ messages, signal });
}
