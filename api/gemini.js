import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { z } from 'zod';
import {
  hasOpenRouterKey,
  resolveOpenRouterModels,
  callOpenRouter,
} from '../lib/openrouter.js';

// Ensure environment variables from .env are loaded
dotenv.config();

// Maximum allowed payload size: 10MB (to support base64 receipt photos)
const MAX_PAYLOAD_SIZE = 10 * 1024 * 1024;
// NOTE: Strictly stateless — NO module-level mutable user data, chat, or insights caches.

/**
 * Universal JSON response helper compatible with Vercel and raw Node/Vite connect middleware
 */
function sendJson(res, statusCode, data) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(data);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

/**
 * Reads stream body if not already parsed by middleware
 */
async function parseBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_PAYLOAD_SIZE) {
        req.destroy();
        reject(new Error('PAYLOAD_TOO_LARGE'));
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        resolve(null);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Robust JSON extractor: strips <think>...</think> reasoning blocks, markdown code fences,
 * and locates the outer JSON object or array safely.
 */
function extractJson(text) {
  if (!text || typeof text !== 'string') return {};
  // Strip <think>...</think> tags (common in reasoning models)
  const withoutThink = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  try {
    return JSON.parse(withoutThink);
  } catch (e) {
    const match = withoutThink.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (match && match[1]) {
      try {
        return JSON.parse(match[1].trim());
      } catch {}
    }
    const firstBrace = withoutThink.indexOf('{');
    const lastBrace = withoutThink.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(withoutThink.substring(firstBrace, lastBrace + 1));
      } catch {}
    }
    const firstBracket = withoutThink.indexOf('[');
    const lastBracket = withoutThink.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(withoutThink.substring(firstBracket, lastBracket + 1));
      } catch {}
    }
    throw e;
  }
}

// -------------------------------------------------------------
// STRICT & RESILIENT ZOD VALIDATION SCHEMAS
// -------------------------------------------------------------

const RequestEnvelopeSchema = z.object({
  action: z.enum(['parse_command', 'scan_receipt', 'scan_bulk_document', 'transcribe_audio', 'generate_insights', 'shop_qa', 'assistant_chat']),
  payload: z.any().optional().default({})
});

const toNumber = (fallback = 0) =>
  z.preprocess(
    (val) => {
      if (val === null || val === undefined || val === '') return fallback;
      const n = Number(String(val).replace(/[^0-9.-]+/g, ''));
      return isNaN(n) ? fallback : n;
    },
    fallback === null ? z.number().nullable().optional() : z.number()
  );

const CartLineItemSchema = z.object({
  matchedItemId: z.string().optional().nullable().default(null),
  isNewProduct: z.boolean().optional().default(false),
  item_name: z.string().optional().nullable().default('Item'),
  name_en: z.string().optional().nullable().default(''),
  name_bn: z.string().optional().nullable().default(''),
  quantity: toNumber(1).default(1),
  unit: z.string().optional().nullable().default('pcs'),
  buy_price: z.coerce.number().min(0).optional().default(0),
  sell_price: z.coerce.number().min(0).optional().default(0),
  buyPrice: z.coerce.number().min(0).optional(),
  sellPrice: z.coerce.number().min(0).optional(),
  unit_price: toNumber(0).default(0),
  line_total: toNumber(0).default(0),
});

const normalizeActionType = (val) => {
  const s = String(val || '').toLowerCase().trim();
  if (['baki_payment', 'shodh', 'cleared'].includes(s)) return 'baki_payment';
  if (['baki_add', 'baki', 'due', 'credit'].includes(s)) return 'baki_add';
  if (['expense', 'khoroch', 'cost'].includes(s)) return 'expense';
  if (['restock', 'purchase', 'wholesale'].includes(s)) return 'restock';
  return 'sale';
};

const ParsedCommandOutputSchema = z.object({
  type: z.string().optional().nullable().transform(normalizeActionType).default('sale'),
  matchedCustomerId: z.string().optional().nullable().default(null),
  customerName: z.string().optional().nullable().default(null),
  customer_name: z.string().optional().nullable().default(null),
  customer_phone: z.string().optional().nullable().default(null),
  matchedItemId: z.string().optional().nullable().default(null),
  itemName: z.string().optional().nullable().default(null),
  item_name: z.string().optional().nullable().default(null),
  quantity: toNumber(null).default(null),
  unit: z.string().optional().nullable().default(null),
  amount: toNumber(0).default(0),
  total_amount: toNumber(0).default(0),
  paid_amount: toNumber(0).default(0),
  due_amount: toNumber(0).default(0),
  payment_method: z.string().optional().nullable().default('Cash'),
  items: z.array(CartLineItemSchema).optional().nullable().default([]),
  note: z.string().optional().nullable().default('')
});

const BN_TO_EN_DIGIT_MAP = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

function cleanBengaliNumber(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const ascii = String(val)
    .replace(/[০-৯]/g, (d) => BN_TO_EN_DIGIT_MAP[d] || d)
    .replace(/\/=|\/-|৳|টাকা|tk|taka|,/gi, '')
    .trim();
  const match = ascii.match(/-?\d+(\.\d+)?/);
  if (!match) return fallback;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : fallback;
}

const ReceiptScanOutputSchema = z.object({
  type: z.string().optional().nullable().transform((val) => {
    const s = String(val || '').toLowerCase().trim();
    if (s === 'expense' || s === 'restock') return 'expense';
    return 'sale';
  }).default('sale'),
  item: z.string().optional().nullable().default('Scanned Items'),
  quantity: z.preprocess(val => String(val ?? '1'), z.string()).default('1'),
  amount: z.preprocess(val => cleanBengaliNumber(val, 0), z.number()).default(0),
  totalAmount: z.preprocess(val => cleanBengaliNumber(val, null), z.number().nullable().optional()).default(null),
  paidAmount: z.preprocess(val => cleanBengaliNumber(val, null), z.number().nullable().optional()).default(null),
  dueAmount: z.preprocess(val => cleanBengaliNumber(val, null), z.number().nullable().optional()).default(null),
  customer: z.string().optional().nullable().default(null),
  customerName: z.string().optional().nullable().default(null),
  note: z.string().optional().nullable().default(''),
  vendor: z.string().optional().nullable().default(''),
  lineItems: z.array(z.object({
    name: z.string().optional().nullable().default('Item'),
    qty: z.preprocess(val => cleanBengaliNumber(val, null), z.number().nullable().optional()).default(null),
    quantity: z.preprocess(val => cleanBengaliNumber(val, null), z.number().nullable().optional()).default(null),
    unit: z.string().optional().nullable().default(''),
    unitPrice: z.preprocess(val => cleanBengaliNumber(val, null), z.number().nullable().optional()).default(null),
    rate: z.preprocess(val => cleanBengaliNumber(val, null), z.number().nullable().optional()).default(null),
    total: z.preprocess(val => cleanBengaliNumber(val, 0), z.number()).default(0)
  })).optional().default([])
});

function inferNaturalUnit(name = '') {
  const s = String(name).toLowerCase();
  if (/(ডিম|dim|egg|সাবান|soap|বিস্কুট|biscuit|পাউরুটি|bread|পিস|pcs|শ্যাম্পু|shampoo|পেস্ট|paste|প্যাকেট|pack)/.test(s)) {
    return 'pcs';
  }
  if (/(তেল|tel|oil|দুধ|dudh|milk|পানি|pani|water|জুস|juice|লিটার|liter)/.test(s)) {
    return 'L';
  }
  return 'kg';
}

function sanitizeReceiptScanData(validated) {
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const lineItems = (validated.lineItems || []).map((it) => {
    const name = String(it.name || 'Item').trim() || 'Item';
    let qty = it.quantity ?? it.qty;
    let unitPrice = it.unitPrice ?? it.rate;
    let total = round2(it.total || 0);

    // Ensure mathematical consistency: qty * unitPrice === total (no invented decimals)
    if (qty > 0 && unitPrice > 0) {
      const product = round2(qty * unitPrice);
      if (total <= 0) {
        total = product;
      } else if (Math.abs(product - total) <= 1) {
        total = product;
      }
    } else if (qty > 0 && total > 0) {
      unitPrice = round2(total / qty);
    } else if (unitPrice > 0 && total > 0) {
      qty = round2(total / unitPrice);
    } else if (total > 0) {
      qty = 1;
      unitPrice = total;
    } else {
      qty = qty > 0 ? qty : 1;
      unitPrice = unitPrice > 0 ? unitPrice : 0;
      total = round2(qty * unitPrice);
    }

    const rawUnit = String(it.unit || '').trim();
    const unit = rawUnit || inferNaturalUnit(name);
    return { name, quantity: qty, qty, unit, unitPrice, total };
  });

  const sumLines = round2(lineItems.reduce((s, it) => s + (Number(it.total) || 0), 0));
  const totalAmount =
    validated.totalAmount !== null && validated.totalAmount > 0
      ? round2(validated.totalAmount)
      : validated.amount > 0
      ? round2(validated.amount)
      : sumLines;

  let paidAmount = validated.paidAmount !== null && validated.paidAmount >= 0 ? round2(validated.paidAmount) : null;
  let dueAmount = validated.dueAmount !== null && validated.dueAmount >= 0 ? round2(validated.dueAmount) : null;

  if (paidAmount !== null && dueAmount === null) {
    dueAmount = round2(Math.max(0, totalAmount - paidAmount));
  } else if (dueAmount !== null && paidAmount === null) {
    paidAmount = round2(Math.max(0, totalAmount - dueAmount));
  } else if (paidAmount === null && dueAmount === null) {
    paidAmount = totalAmount;
    dueAmount = 0;
  }

  return {
    type: validated.type || 'sale',
    item: lineItems[0]?.name || validated.item || 'Scanned Items',
    quantity: String(lineItems[0]?.quantity ?? validated.quantity ?? '1'),
    amount: totalAmount,
    totalAmount,
    paidAmount,
    dueAmount,
    customer: validated.customerName || validated.customer || null,
    customerName: validated.customerName || validated.customer || null,
    vendor: validated.vendor || '',
    note: validated.note || '',
    lineItems,
  };
}

const InsightItemSchema = z.object({
  id: z.string().optional().nullable().default(() => `insight-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`),
  type: z.string().optional().nullable().transform((val) => {
    const s = String(val || '').toLowerCase().trim();
    if (s.includes('warn')) return 'warning';
    if (s.includes('succ') || s.includes('good')) return 'success';
    return 'tip';
  }).default('tip'),
  title: z.string().optional().nullable().default(''),
  desc: z.string().optional().nullable().default(''),
  actionText: z.string().optional().nullable().default('View')
});

const InsightsOutputSchema = z.array(InsightItemSchema);

const ShopQaOutputSchema = z.object({
  answer: z.string().optional().nullable().default(''),
  answerBn: z.string().optional().nullable().default(''),
  keyMetric: z.string().optional().nullable().default(''),
  intent: z.string().optional().nullable().default('general')
});

// Deterministic keyword detector separating NEW_PRODUCT vs RESTOCK (kept standalone for Vercel serverless bundle)
const NEW_PRODUCT_KEYWORDS = [
  'add to inventory', 'add product', 'add new', 'new product', 'create product',
  'ইনভেন্টরিতে অ্যাড', 'ইনভেন্টরিতে যোগ', 'পণ্য যোগ', 'প্রোডাক্ট যোগ', 'নতুন পণ্য', 'নতুন প্রোডাক্ট',
];
const RESTOCK_KEYWORDS = [
  'restock', 're-stock', 'increase stock', 'add stock', 'update stock',
  'রিস্টক', 'স্টক বাড়াও', 'স্টক বাড়াও', 'স্টক বাড়ান', 'স্টক বাড়ান', 'স্টক যোগ', 'স্টক আপডেট', 'মাল তুলেছি', 'মাল আনছি',
];
function detectInventoryIntent(rawText = '') {
  const lower = String(rawText || '').trim().toLowerCase();
  if (!lower) return null;
  if (NEW_PRODUCT_KEYWORDS.some((kw) => lower.includes(kw))) return 'NEW_PRODUCT';
  if (RESTOCK_KEYWORDS.some((kw) => lower.includes(kw))) return 'RESTOCK';
  return null;
}

const ProposedActionSchema = z.object({
  type: z.string().optional().nullable().transform(normalizeActionType).default('sale'),
  inventoryMode: z.enum(['NEW_PRODUCT', 'RESTOCK']).optional().nullable().default(null),
  isNewProduct: z.boolean().optional().default(false),
  item_name: z.string().optional().nullable().default(null),
  matchedItemId: z.string().optional().nullable().default(null),
  quantity: toNumber(null).default(null),
  unit: z.string().optional().nullable().default(null),
  amount: toNumber(0).default(0),
  total_amount: toNumber(0).default(0),
  paid_amount: toNumber(0).default(0),
  due_amount: toNumber(0).default(0),
  payment_method: z.string().optional().nullable().default('Cash'),
  customer_name: z.string().optional().nullable().default(null),
  customer_phone: z.string().optional().nullable().default(null),
  matchedCustomerId: z.string().optional().nullable().default(null),
  items: z.array(CartLineItemSchema).optional().nullable().default([]),
  note: z.string().optional().nullable().default('')
});

function finalizeParsedPayload(d, rawUserText = '') {
  if (!d) return d;
  const detectedMode = detectInventoryIntent(rawUserText);
  const effectiveInvMode = detectedMode || d.inventoryMode || (d.isNewProduct ? 'NEW_PRODUCT' : null);
  const forceNewProduct = effectiveInvMode === 'NEW_PRODUCT';
  const effectiveType = effectiveInvMode ? 'restock' : d.type;

  const firstItemName = d.item_name || d.itemName || null;
  let items = Array.isArray(d.items) ? d.items.filter(it => it && (it.item_name || it.matchedItemId)) : [];
  const rawAmt = Number(d.total_amount || d.amount || 0);

  if (items.length === 0 && (firstItemName || d.matchedItemId)) {
    const qty = Number(d.quantity) || 1;
    const lineTotal = rawAmt;
    items = [{
      matchedItemId: forceNewProduct ? null : (d.matchedItemId || null),
      isNewProduct: forceNewProduct,
      item_name: firstItemName || 'Item',
      name_en: '',
      name_bn: '',
      quantity: qty,
      unit: d.unit || 'pcs',
      buy_price: 0,
      sell_price: 0,
      unit_price: qty > 0 && lineTotal > 0 ? Math.round((lineTotal / qty) * 100) / 100 : 0,
      line_total: lineTotal,
    }];
  }

  // Normalize line totals when buy_price is provided on restock & preserve NEW_PRODUCT flags
  items = items.map((it) => {
    const qty = Number(it.quantity) || 1;
    const buyP = Number(it.buy_price ?? it.buyPrice ?? (effectiveType === 'restock' ? it.unit_price : 0)) || 0;
    const sellP = Number(it.sell_price ?? it.sellPrice ?? (effectiveType === 'sale' ? it.unit_price : 0)) || 0;
    let unitP = Number(it.unit_price) || 0;
    let lineT = Number(it.line_total) || 0;

    if (effectiveType === 'restock' && buyP > 0) {
      unitP = buyP;
      if (lineT === 0) lineT = Math.round(qty * buyP);
    } else if (unitP > 0 && lineT === 0) {
      lineT = Math.round(qty * unitP);
    } else if (lineT > 0 && unitP === 0 && qty > 0) {
      unitP = Math.round((lineT / qty) * 100) / 100;
    }

    const itemIsNew = forceNewProduct || Boolean(it.isNewProduct);
    return {
      matchedItemId: itemIsNew ? null : (it.matchedItemId || null),
      isNewProduct: itemIsNew,
      item_name: it.item_name || 'Item',
      name_en: it.name_en || '',
      name_bn: it.name_bn || '',
      quantity: qty,
      unit: it.unit || 'pcs',
      buy_price: buyP,
      sell_price: sellP,
      unit_price: unitP,
      line_total: lineT,
    };
  });

  if (effectiveInvMode) {
    d.type = 'restock';
    d.inventoryMode = effectiveInvMode;
    d.isNewProduct = forceNewProduct;
    if (forceNewProduct) {
      d.matchedItemId = null;
    }
  }

  const itemsSum = items.reduce((sum, it) => sum + (Number(it.line_total) || 0), 0);
  const totalAmount = itemsSum > 0 ? itemsSum : rawAmt;
  let paidAmount = Number(d.paid_amount) || 0;
  let dueAmount = Number(d.due_amount) || 0;
  let paymentMethod = d.payment_method || 'Cash';
  let finalCustName = d.customerName || d.customer_name || null;
  let finalCustId = d.matchedCustomerId || null;

  if (d.type === 'restock' || d.type === 'expense') {
    // NEVER treat restock or operating expense as Customer Baki
    dueAmount = 0;
    paidAmount = totalAmount;
    finalCustName = null;
    finalCustId = null;
    if (paymentMethod === 'Baki' || paymentMethod === 'Baki / Credit' || paymentMethod === 'Split') {
      paymentMethod = 'Cash';
    }
  } else {
    if (paidAmount > 0 && dueAmount === 0 && totalAmount > paidAmount) {
      dueAmount = Math.max(0, totalAmount - paidAmount);
    } else if (d.type === 'baki_add' && paidAmount === 0 && dueAmount === 0 && totalAmount > 0) {
      dueAmount = totalAmount;
    } else if (d.type === 'sale' && paidAmount === 0 && dueAmount === 0 && totalAmount > 0) {
      paidAmount = totalAmount;
    }

    if (paidAmount > 0 && dueAmount > 0) {
      paymentMethod = 'Split';
    } else if (dueAmount > 0 && paidAmount === 0) {
      paymentMethod = 'Baki';
    }
  }

  return {
    ...d,
    itemName: firstItemName || items[0]?.item_name || null,
    item_name: firstItemName || items[0]?.item_name || null,
    customerName: finalCustName,
    customer_name: finalCustName,
    matchedCustomerId: finalCustId,
    quantity: d.quantity ?? items[0]?.quantity ?? null,
    unit: d.unit || items[0]?.unit || null,
    amount: totalAmount,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    due_amount: dueAmount,
    payment_method: paymentMethod,
    items,
  };
}

const AssistantChatOutputSchema = z.object({
  mode: z.string().optional().nullable().transform((val) => {
    return String(val || '').toLowerCase().trim() === 'action' ? 'action' : 'answer';
  }).default('answer'),
  reply: z.string().optional().nullable().default(''),
  proposedAction: ProposedActionSchema.optional().nullable().default(null)
});

// -------------------------------------------------------------
// MODEL CATALOG & DISPLAY NAMES (Exact 5 Configured Models)
// -------------------------------------------------------------

const MODEL_DISPLAY_NAMES = {
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
  'gemini-3.1-flash-lite-preview': 'Gemini 3.1 Flash-Lite',
  'gemini-3.5-flash': 'Gemini 3.5 Flash',
  'openai/gpt-oss-120b': 'GPT-OSS 120B',
  'openai/gpt-oss-20b': 'GPT-OSS 20B',
  'nvidia/nemotron-3.5-super-vl:free': 'Nemotron 3.5 Super VL',
  'openrouter/free': 'OpenRouter Free',
};

const DEFAULT_GOOGLE_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.5-flash',
];

const DEFAULT_GROQ_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
];

async function callGoogleModel(ai, model, contents, temperature = 0.2, systemInstruction = null, jsonMode = true) {
  const isGemma = model.startsWith('gemma-');
  const config = {};
  if (typeof temperature === 'number') config.temperature = temperature;
  if (jsonMode && !isGemma) config.responseMimeType = 'application/json';
  if (systemInstruction && !isGemma) config.systemInstruction = systemInstruction;

  // Normalize contents: wrap string/array parts safely and ensure last turn is role: 'user'
  let normalizedContents = contents;
  if (Array.isArray(contents) && contents.length > 0 && typeof contents[0] === 'string') {
    normalizedContents = [{ role: 'user', parts: [{ text: contents.join('\n') }] }];
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await ai.models.generateContent({
      model,
      contents: normalizedContents,
      config: { ...config, abortSignal: controller.signal },
    });

    const rawText = String(response?.text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (!rawText) {
      throw new Error(`Google model ${model} returned empty content`);
    }

    return {
      text: rawText,
      provider: MODEL_DISPLAY_NAMES[model] || model,
      modelId: model,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function callGoogleCascade(ai, contents, temperature = 0.2, candidateModels = DEFAULT_GOOGLE_MODELS, systemInstruction = null, jsonMode = true) {
  let lastErr = null;
  for (const model of candidateModels) {
    try {
      const res = await callGoogleModel(ai, model, contents, temperature, systemInstruction, jsonMode);
      return res;
    } catch (err) {
      lastErr = err;
      console.error(`[AI Router] Google model ${model} failed:`, err?.status || '', err?.message || err);
    }
  }
  throw lastErr || new Error('All Google candidate models failed');
}

async function callGroqModel(model, promptText, temperature = 0.2, useJsonMode = true) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'your_groq_api_key_here') {
    throw new Error('GROQ_API_KEY is not configured');
  }

  const reqBody = {
    model,
    messages: [{ role: 'user', content: promptText }],
    temperature,
    max_tokens: 1536,
  };
  if (useJsonMode) {
    reqBody.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 11000);
  let response;
  try {
    response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify(reqBody),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    if (useJsonMode && response.status === 400 && /response_format|json/i.test(errText)) {
      console.warn(`[AI Router] Groq ${model} rejected json_object, retrying plain text`);
      return callGroqModel(model, promptText, temperature, false);
    }
    const err = new Error(`Groq HTTP ${response.status}: ${errText}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const rawContent = data.choices?.[0]?.message?.content || '';
  const cleaned = String(rawContent).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!cleaned) {
    throw new Error(`Groq model ${model} returned empty content`);
  }
  return {
    text: cleaned,
    provider: MODEL_DISPLAY_NAMES[model] || model,
    modelId: model,
  };
}

async function callGroqCascade(promptText, temperature = 0.2, candidateModels = DEFAULT_GROQ_MODELS) {
  let lastErr = null;
  for (const model of candidateModels) {
    try {
      const res = await callGroqModel(model, promptText, temperature);
      return res;
    } catch (err) {
      lastErr = err;
      console.error(`[AI Router] Groq model ${model} failed:`, err?.status || '', err?.message || err);
    }
  }
  throw lastErr || new Error('All Groq candidate models failed');
}

// -------------------------------------------------------------
// VERCEL SERVERLESS FUNCTION & VITE PROXY HANDLER
// -------------------------------------------------------------

export default async function handler(req, res) {
  // 1. Allow POST only
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method Not Allowed. Only POST is supported.' });
  }

  // 2. Read and parse request body
  let rawBody;
  try {
    rawBody = await parseBody(req);
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'Payload too large. Maximum size is 10MB.' });
    }
    return sendJson(res, 400, { error: 'Invalid JSON payload' });
  }

  // Fast-path lightweight audio transcription branch ({ mode: 'transcribe', audioBase64, mimeType, lang })
  if (rawBody?.mode === 'transcribe') {
    const geminiKey = process.env.GEMINI_API_KEY;
    const hasGemini = !!(geminiKey && geminiKey.trim() !== '' && geminiKey !== 'your_gemini_api_key_here');
    const rawAudio = rawBody?.audioBase64 || rawBody?.audio || '';
    const mimeType = rawBody?.mimeType || 'audio/webm';
    const audioLang = rawBody?.lang || rawBody?.language || 'bn';

    if (!rawAudio) {
      return sendJson(res, 400, { error: 'Missing audioBase64 data', transcript: '' });
    }
    if (!hasGemini) {
      return sendJson(res, 200, {
        success: false,
        transcript: '',
        modelUsed: '',
        error: 'GEMINI_API_KEY is not configured for audio transcription.',
      });
    }

    const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const cleanBase64 = String(rawAudio).replace(/^data:[^;]+(?:;[^;]+)*;base64,/, '').trim();
    const promptText = `Transcribe the spoken audio accurately for a Bangladeshi local shopkeeper (language hint: ${audioLang}). Preserve Bangla, Banglish, or English words and numbers naturally (e.g., '২ কেজি মিনিকেট চাল বিক্রি ৩০০ টাকা' or 'Rahim 500 taka baki'). If the audio contains only silence, background noise, or no clear human speech, return an empty string and nothing else. Return ONLY the plain transcribed text with no quotes, markdown, or explanation.`;

    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey.trim() });
      const contents = [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: cleanMime, data: cleanBase64 } },
            { text: promptText },
          ],
        },
      ];
      const { text, provider: modelLabel, modelId: usedId } = await callGoogleCascade(
        ai,
        contents,
        0.05,
        ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview'],
        null,
        false
      );
      const transcript = String(text || '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const modelUsed = MODEL_DISPLAY_NAMES[usedId] || modelLabel || 'Gemini 3.5 Flash-Lite';
      return sendJson(res, 200, {
        success: true,
        transcript,
        modelUsed,
        provider: 'gemini',
      });
    } catch (err) {
      console.error('[AI Router] mode=transcribe failed:', err?.status || '', err?.message || err);
      return sendJson(res, 200, {
        success: false,
        transcript: '',
        modelUsed: '',
        error: err?.message || 'Audio transcription failed',
      });
    }
  }

  // 3. Strict Zod Validation of Request Payload
  const parseResult = RequestEnvelopeSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendJson(res, 400, {
      error: 'Invalid request schema',
      details: parseResult.error.format()
    });
  }

  const { action, payload } = parseResult.data;
  const lang = payload?.lang || rawBody?.lang || rawBody?.language || 'en';
  const geminiKey = process.env.GEMINI_API_KEY;
  const hasGemini = !!(geminiKey && geminiKey.trim() !== '' && geminiKey !== 'your_gemini_api_key_here');
  const groqKey = process.env.GROQ_API_KEY;
  const hasGroq = !!(groqKey && groqKey.trim() !== '' && groqKey !== 'your_groq_api_key_here');
  const hasOpenRouter = hasOpenRouterKey();

  if (!hasGemini && !hasGroq && !hasOpenRouter) {
    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'No AI API keys configured on server. Falling back to local offline engine.',
      mode: 'offline_fallback'
    });
  }

  const ai = hasGemini ? new GoogleGenAI({ apiKey: geminiKey.trim() }) : null;

  // ==========================================================================
  // ACTION 1: parse_command (Primary: Gemini Flash-Lite -> Fallback: Groq GPT-OSS)
  // ==========================================================================
  if (action === 'parse_command') {
    const text = payload?.text || '';
    const context = payload?.context || {};
    const bakiList = Array.isArray(context.bakiList) ? context.bakiList : [];
    const inventory = Array.isArray(context.inventory) ? context.inventory : [];

    if (!text.trim()) {
      return sendJson(res, 400, { error: 'No text provided for parse_command' });
    }

    const cmdInventoryMode = detectInventoryIntent(text);
    const cmdModeBanner =
      cmdInventoryMode === 'NEW_PRODUCT'
        ? `\n[MANDATORY OVERRIDE — NEW_PRODUCT MODE]:\nExtract every item name EXACTLY as written by the user. Do NOT match, replace, or map to any existing inventory product, even if the name is similar. Set "type": "restock", "inventoryMode": "NEW_PRODUCT", "isNewProduct": true, and "matchedItemId": null on every item.\n`
        : cmdInventoryMode === 'RESTOCK'
        ? `\n[MANDATORY OVERRIDE — RESTOCK MODE]:\nSet "type": "restock", "inventoryMode": "RESTOCK", and "isNewProduct": false. Match against [CURRENT INVENTORY CATALOG] strictly by whole-word product meaning (NEVER match "cha" inside "chal").\n`
        : '';

    const commandPrompt = `Act as an intelligent retail bookkeeping assistant for a Bangladeshi grocery shop (Mudi Dokan).
Analyze the shopkeeper's voice transcript or typed entry in Bangla, Banglish, or English:
"${text}"${cmdModeBanner}

CURRENT LIVE STORE CONTEXT:
[EXISTING BAKI / DEBTOR CUSTOMERS]:
${JSON.stringify(bakiList, null, 2)}

[CURRENT INVENTORY CATALOG]:
${JSON.stringify(inventory, null, 2)}

PARSING RULES & INSTRUCTIONS:
1. Transaction "type":
   - "sale": Regular retail sale of goods (e.g. "bikri", "bechlam", "বিক্রি", "sold", "cash sale").
   - "expense": Operating costs, utilities/bills, rent, transport, tea/snacks ("khoroch", "bill", "rent", "vara", "খরচ").
   - "baki_add": Customer takes goods on credit/due ("baki nilo", "bakite dilam", "বাকি", "due", "credit", "dhar").
   - "baki_payment": Customer pays back / clears existing due ("baki shodh", "shodh dilo", "baki dilo", "বাকি পরিশোধ", "পরিশোধ").
   - "restock": Shopkeeper purchases wholesale inventory ("mal kinlam", "restock", "mal anlam", "পাইকারি কিনলাম").

2. ADD NEW PRODUCT VS. RESTOCK EXISTING PRODUCT (CRITICAL):
   - **ADD TO INVENTORY (New Product — NO Matching):** If the user says "add to inventory", "add new product", "new product", "নতুন পণ্য", or "ইনভেন্টরিতে অ্যাড করো" (WITHOUT explicitly saying "restock", "রিস্টক", "স্টক বাড়াও", or "স্টক যোগ"):
     * Set "type": "restock" AND set "isNewProduct": true and "matchedItemId": null on EVERY item.
     * SKIP existing-inventory fuzzy matching completely and keep the EXACT product name the user provided (NEVER replace or merge it with an existing product — e.g., NEVER turn "Ispahani Tea" / "চা পাতা" into "Miniket Chal").
   - **RESTOCK (Existing Product — Strict Whole-Word Matching):** If the user explicitly says "restock", "রিস্টক", "স্টক বাড়াও", or "স্টক যোগ":
     * Set "type": "restock" and "isNewProduct": false.
     * Match against [CURRENT INVENTORY CATALOG] strictly by exact/whole-word product meaning (NEVER false substring matches like "cha" inside "Miniket Chal"). If no genuine match exists, keep "matchedItemId": null and keep the user's exact name.
   - **Context-Aware Matching (Sales / Dues / Payments):**
     * For sales/baki, match genuine existing products in [CURRENT INVENTORY CATALOG] (e.g. "ডিম" -> "Egg") and existing customers in [EXISTING BAKI / DEBTOR CUSTOMERS] (e.g. "রহিম মিয়া" -> "Rahim Mia").
   - **Standardize New Entity Names:** Populate "name_en" and authentic semantic "name_bn" (e.g., "Wheat" -> "গম", never phonetic "হুইট"), while keeping "item_name" exact to what the user requested when "isNewProduct": true. Standardize units ("kg", "L", "pcs", "gm", "ml", "powa", "hali", "dozen", "bosta", "packs").

3. MULTI-ITEM, BANGLADESHI UNITS & SPLIT PAYMENT EXTRACTION:
   - Convert Bengali numerals (০-৯) to 0-9. Preserve Bangladeshi retail units like "kg", "powa", "gm", "bosta", "L", "ml", "hali", "dozen", "pcs", "packs".
   - "items": ALWAYS return an array of objects (even for 1 item):
     { "matchedItemId": string | null, "item_name": string, "name_en": string, "name_bn": string, "quantity": number, "unit": string, "buy_price": number, "sell_price": number, "unit_price": number, "line_total": number }
     - ALWAYS populate BOTH "name_en" (clean English grocery name, e.g. "Wheat", "Mustard Oil", "Miniket Rice") AND "name_bn" (authentic Bangladeshi Bangla meaning — NEVER phonetic transliteration like "হুইট" for Wheat; "Wheat" MUST be "গম", "Salt" MUST be "লবণ", "Flour" MUST be "আটা"/"ময়দা", "Pran Mustard Oil" -> "প্রাণ সরিষার তেল").
   - When adding stock/items to inventory (e.g. "Miniket Chal buy_price 65 sell_price 80 stock 20 kg add koro"), set "type": "restock", populate both "buy_price" and "sell_price" on each item, set "unit_price" = "buy_price", compute "line_total" = quantity * buy_price, set "due_amount": 0, and NEVER set "customerName" or "due_amount" > 0 for "restock" or "expense".
   - If the user specifies buy price / kina dam AND/OR sell price / bikri dam, ALWAYS extract both numbers into "buy_price" and "sell_price".
   - If the user does NOT explicitly mention a price/amount for an item (e.g. "10 kg sugar stock koresi"), set "buy_price": 0, "sell_price": 0, "unit_price": 0, and "line_total": 0 — NEVER guess or invent a random price.
   - "total_amount": Sum of line_totals (or total explicitly stated by user, or 0 if unmentioned).
   - "paid_amount": Cash/digital amount paid right now (e.g., "300 taka cash" -> 300). If full sale with no split/baki, equals total_amount.
   - "due_amount": Unpaid credit/baki amount (total_amount - paid_amount if split, or total_amount if full baki).
   - "payment_method": "Cash" | "bKash" | "Nagad" | "Baki" | "Split".
   - "customer_phone": If the user speaks or types a phone number (e.g., "Rahim 01711223344 300 taka baki nilo"), extract it cleanly (e.g. "01711223344"), else null.
   - "note": 1-line clean summary of what was detected.

Return strictly a valid JSON object matching this schema (no extra prose):
{
  "type": "sale" | "expense" | "baki_add" | "baki_payment" | "restock",
  "matchedCustomerId": string | null,
  "customerName": string | null,
  "customer_phone": string | null,
  "matchedItemId": string | null,
  "itemName": string | null,
  "quantity": number | null,
  "unit": string | null,
  "amount": number,
  "total_amount": number,
  "paid_amount": number,
  "due_amount": number,
  "payment_method": "Cash" | "bKash" | "Nagad" | "Baki" | "Split",
  "items": [
    {
      "matchedItemId": string | null,
      "isNewProduct": boolean,
      "item_name": string,
      "name_en": string,
      "name_bn": string,
      "quantity": number,
      "unit": string,
      "buy_price": number,
      "sell_price": number,
      "unit_price": number,
      "line_total": number
    }
  ],
  "note": string
}`;

    // Tier 1: Primary — Google Gemini (fast, accurate Bangla/Banglish/English JSON extraction)
    if (hasGemini) {
      try {
        const { text: rawText, provider, modelId: usedId } = await callGoogleCascade(ai, [commandPrompt], 0.1, DEFAULT_GOOGLE_MODELS);
        const rawJson = extractJson(rawText);
        const validated = finalizeParsedPayload(ParsedCommandOutputSchema.parse(rawJson), text);
        const modelUsed = MODEL_DISPLAY_NAMES[usedId] || provider || 'Gemini 3.5 Flash-Lite';
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider: 'gemini',
          modelUsed,
          source: modelUsed,
          data: validated
        });
      } catch (geminiErr) {
        console.error('[AI Router] parse_command Tier 1 Gemini failed:', geminiErr?.status || '', geminiErr?.message || geminiErr);
      }
    }

    // Tier 2: Secondary — Groq GPT-OSS 120B / 20B
    if (hasGroq) {
      try {
        const { text: rawText, provider, modelId: usedId } = await callGroqCascade(commandPrompt, 0.1, DEFAULT_GROQ_MODELS);
        const rawJson = extractJson(rawText);
        const validated = finalizeParsedPayload(ParsedCommandOutputSchema.parse(rawJson), text);
        const modelUsed = MODEL_DISPLAY_NAMES[usedId] || provider || 'GPT-OSS 120B';
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider: 'groq',
          modelUsed,
          source: modelUsed,
          data: validated
        });
      } catch (groqErr) {
        console.error('[AI Router] parse_command Tier 2 Groq failed:', groqErr?.status || '', groqErr?.message || groqErr);
      }
    }

    // Tier 3: Last Fallback — OpenRouter
    if (hasOpenRouter) {
      try {
        const { text: rawText, modelUsed: rawSlug } = await callOpenRouter({
          messages: [{ role: 'user', content: commandPrompt }],
          modelCandidates: ['nvidia/nemotron-3.5-super-vl:free', 'openrouter/free'],
          jsonMode: true,
          temperature: 0.1,
          timeoutMs: 12000,
        });
        const rawJson = extractJson(rawText);
        const validated = finalizeParsedPayload(ParsedCommandOutputSchema.parse(rawJson), text);
        const prettyOR = MODEL_DISPLAY_NAMES[rawSlug] || 'OpenRouter Free';
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider: 'openrouter',
          modelUsed: prettyOR,
          source: prettyOR,
          data: validated
        });
      } catch (orErr) {
        console.error('[AI Router] parse_command Tier 3 OpenRouter failed:', orErr?.status || '', orErr?.message || orErr);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'All AI models unavailable. Using local fallback.',
      mode: 'offline_fallback'
    });
  }

  // ==========================================================================
  // ACTION 2: scan_receipt (Multimodal Receipt Image Scanning -> Gemini Flash-Lite)
  // ==========================================================================
  if (action === 'scan_receipt') {
    const { image, mimeType = 'image/jpeg' } = payload || {};
    if (!image) {
      return sendJson(res, 400, { error: 'Missing base64 image data in payload' });
    }

    const cleanBase64 = image.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    const receiptPrompt = `You are a precision OCR parser for handwritten and printed Bangladeshi shop memos (মুদি দোকানের ক্যাশ মেমো / খাতা).
Shops write memos in MANY layouts — e.g.:
- "নাম | দর | টাকা" with multiplication expressions like "৭০ × ৫ | ৩৫০/="
- "নাম | পরিমাণ | দর | মোট"
- Freeform lines like "গম ৫ কেজি ৩৫০"
- Optional footer lines: "টোটাল / মোট", "জমা / নগদ / পেইড", "বাকি / ডিউ", and customer name.

STRICT ACCURACY RULES:
1. READ EXACTLY WHAT IS WRITTEN — NEVER hallucinate or substitute an item with an unrelated product (for example, if the memo says "গম", return "গম" — NEVER turn it into "Miniket Chal" or invent unrelated prices).
2. BENGALI DIGITS & CURRENCY: Convert ALL Bengali digits (০ ১ ২ ৩ ৪ ৫ ৬ ৭ ৮ ৯) to standard Western digits (0-9). Strip "/=", "/-", "৳", "টাকা", "tk". Look carefully at handwritten Bengali digits: "৪" is a closed double-loop (like "8"), whereas "৫" has an open bottom/left curve curving right; "১" is a single hooked stroke, whereas "২" curves back across at the bottom. Cross-check every digit of "জমা" and "বাকি" visually against "টোটাল".
3. MULTIPLICATION EXPRESSIONS (CRITICAL):
   - When you see "দর × পরিমাণ" or "পরিমাণ × দর" (like "৭০ × ৫" -> 70 x 5, "১৪০ × ২" -> 140 x 2, "১৩ × ২" -> 13 x 2), mathematically cross-check against the line total ("টাকা" column):
     * "quantity" = number of units (e.g., 5, 2, 2)
     * "unitPrice" = rate per unit (e.g., 70, 140, 13)
     * "total" = line total (e.g., 350, 280, 26)
     * Verify: quantity * unitPrice === total!
   - If only quantity and total are written, compute unitPrice = +(total / quantity).toFixed(2).
   - If only total is written with no quantity, set quantity = 1 and unitPrice = total.
   - NEVER invent fake decimals like 70.5 or 64.2 when whole numbers are written on the memo.
4. NATURAL UNITS: Infer accurate units ("kg" for চাল/গম/চিনি/আটা/ডাল/আলু, "pcs" for ডিম/সাবান/বিস্কুট/পিস, "L" for তেল/দুধ) instead of blindly setting everything to "kg".
5. BOTTOM FINANCIAL SUMMARY (CRITICAL):
   - Carefully read "টোটাল" / "মোট" -> "totalAmount"
   - Carefully read "জমা" / "নগদ" / "পেইড" -> "paidAmount" (null ONLY if not written)
   - Carefully read "বাকি" / "ডিউ" -> "dueAmount" (null ONLY if not written)
   - Cross-check: totalAmount - paidAmount === dueAmount!
   - Read customer name if written -> "customerName".
6. Determine "type": "expense" ONLY if clearly a wholesale supplier purchase invoice; otherwise "sale".
7. Preserve Bangla item names as written (e.g., "গম", "চিনি", "ডিম") — fix obvious spelling only, never replace with a different item.

Return strictly a valid JSON object:
{
  "type": "sale" | "expense",
  "customerName": string | null,
  "vendor": string,
  "lineItems": [
    { "name": string, "quantity": number, "unit": "kg" | "pcs" | "L" | "gm" | "ml" | "pack", "unitPrice": number, "total": number }
  ],
  "totalAmount": number,
  "paidAmount": number | null,
  "dueAmount": number | null,
  "note": string
}`;

    let rawText = '';
    let provider = '';
    if (hasGemini) {
      try {
        const contents = [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: cleanBase64,
            }
          },
          receiptPrompt
        ];
        const gRes = await callGoogleCascade(ai, contents, 0.1, ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemma-4-31b-it']);
        rawText = gRes.text;
        provider = gRes.provider;
      } catch (geminiErr) {
        console.warn('[AI Router] Gemini Vision failed for scan_receipt:', geminiErr.message);
      }
    }

    if (!rawText && hasOpenRouter) {
      try {
        const catalog = await resolveOpenRouterModels();
        const orRes = await callOpenRouter({
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: receiptPrompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${cleanBase64}` },
                },
              ],
            },
          ],
          modelCandidates: catalog.nemotronChain,
          jsonMode: true,
          temperature: 0.1,
          timeoutMs: 25000,
        });
        rawText = orRes.text;
        provider = `OpenRouter (${orRes.modelUsed})`;
      } catch (orErr) {
        console.warn('[AI Router] OpenRouter Vision failed for scan_receipt:', orErr.message);
      }
    }

    if (rawText) {
      try {
        const rawJson = extractJson(rawText);
        const validated = sanitizeReceiptScanData(ReceiptScanOutputSchema.parse(rawJson));
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (parseErr) {
        console.warn('[AI Router] scan_receipt JSON parse failed:', parseErr.message);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'Receipt scan vision fallback triggered.',
      mode: 'offline_fallback'
    });
  }

  // ==========================================================================
  // ACTION 3: generate_insights (Stateless per request — no shared global cache)
  // ==========================================================================
  if (action === 'generate_insights') {
    const { summary } = payload || {};

    const insightsPrompt = `You are an experienced retail business advisor for Bangladeshi grocery shopkeepers.
Here is the current snapshot of today's shop operations:
- Today's Sales: ৳${summary?.todaySales || 0}
- Today's Expenses: ৳${summary?.todayExpenses || 0}
- Net Profit: ৳${(summary?.todaySales || 0) - (summary?.todayExpenses || 0)}
- Total Outstanding Customer Baki (Dues): ৳${summary?.totalBaki || 0} (${summary?.debtorCount || 0} customers pending)
- Low Stock Products: ${JSON.stringify(summary?.lowStockItems || [])}

Provide exactly 2 to 3 practical, friendly, high-impact business insights or recommendations tailored for a local Bangladeshi store.
Format your answer strictly as a JSON object with an "insights" array:
{
  "insights": [
    {
      "id": string,
      "type": "warning" | "tip" | "success",
      "title": string,
      "desc": string,
      "actionText": string
    }
  ]
}`;

    if (hasOpenRouter) {
      try {
        const catalog = await resolveOpenRouterModels();
        const { text: rawText, modelUsed } = await callOpenRouter({
          messages: [{ role: 'user', content: insightsPrompt }],
          modelCandidates: catalog.backendTextFreeChain,
          jsonMode: true,
          temperature: 0.3,
        });
        const parsed = extractJson(rawText);
        const list = Array.isArray(parsed) ? parsed : (parsed.insights || parsed.recommendations || []);
        const validated = InsightsOutputSchema.parse(list);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider: `OpenRouter (${modelUsed})`,
          source: `OpenRouter (${modelUsed})`,
          data: validated
        });
      } catch (orErr) {
        console.warn('OpenRouter failed for generate_insights, trying Groq/Gemini:', orErr.message);
      }
    }

    if (hasGroq) {
      try {
        const { text: rawText, provider } = await callGroqCascade(insightsPrompt, 0.3, ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
        const parsed = extractJson(rawText);
        const list = Array.isArray(parsed) ? parsed : (parsed.insights || parsed.recommendations || []);
        const validated = InsightsOutputSchema.parse(list);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (groqErr) {
        console.warn('Groq failed for generate_insights, trying Google fallback:', groqErr.message);
      }
    }

    if (hasGemini) {
      try {
        const { text: rawText, provider } = await callGoogleCascade(ai, [insightsPrompt], 0.3, DEFAULT_GOOGLE_MODELS);
        const parsed = extractJson(rawText);
        const list = Array.isArray(parsed) ? parsed : (parsed.insights || parsed.recommendations || []);
        const validated = InsightsOutputSchema.parse(list);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (geminiErr) {
        console.error('Google fallback failed for generate_insights:', geminiErr.message);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Rules Engine',
      source: 'Local Rules Engine',
      message: 'AI unavailable for insights, using local rules.',
      mode: 'offline_fallback'
    });
  }

  // ==========================================================================
  // ACTION 4: shop_qa (Hybrid Q&A -> Groq GPT-OSS 20B/120B -> Gemini Flash-Lite)
  // ==========================================================================
  if (action === 'shop_qa') {
    const { question, retrievedContext } = payload || {};
    if (!question || !question.trim()) {
      return sendJson(res, 400, { error: 'No question provided for shop_qa' });
    }

    const qaPrompt = `You are "Dokan Helper AI", the dedicated financial and operational intelligence assistant for a Bangladeshi grocery shop.
Answer the shopkeeper's question accurately using ONLY the verified shop context provided below.

QUESTION ASKED BY SHOPKEEPER:
"${question}"

VERIFIED SHOP GROUND TRUTH CONTEXT (Hybrid Retrieved):
${JSON.stringify(retrievedContext || {}, null, 2)}

GUIDELINES:
1. Provide a direct, crisp, helpful answer with exact numbers (in ৳ Taka) and names.
2. Provide both a clear English response AND an authentic, natural Bengali response ("সহজ বাংলা").
3. Extract the single most important summary metric (e.g. "৳ ৩,৪০০ বাকি (করিম স্টোর)" or "২টি পণ্য স্টকে কম" or "আজকের লাভ ৳ ১,৪৫০").
4. Return strictly a valid JSON object matching:
{
  "answer": "Clear English answer stating the exact figure, person, or stock situation.",
  "answerBn": "সহজ বাংলায় স্পষ্ট ও সরাসরি উত্তর।",
  "keyMetric": "Short badge text highlighting the key metric",
  "intent": "baki" | "inventory" | "finance" | "general"
}`;

    if (hasGroq) {
      try {
        const { text: rawText, provider } = await callGroqCascade(qaPrompt, 0.2, ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']);
        const parsed = extractJson(rawText);
        const validated = ShopQaOutputSchema.parse(parsed);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (groqErr) {
        console.warn('Groq failed for shop_qa, trying Google fallback:', groqErr.message);
      }
    }

    if (hasGemini) {
      try {
        const { text: rawText, provider } = await callGoogleCascade(ai, [qaPrompt], 0.2, DEFAULT_GOOGLE_MODELS);
        const parsed = extractJson(rawText);
        const validated = ShopQaOutputSchema.parse(parsed);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (geminiErr) {
        console.error('Google fallback failed for shop_qa:', geminiErr.message);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'AI unavailable for Q&A, using local hybrid retrieval answer.',
      mode: 'offline_fallback'
    });
  }

  // ==========================================================================
  // ACTION 5: assistant_chat (Stateless Automatic Failover: Gemini -> Groq -> OpenRouter)
  // ==========================================================================
  if (action === 'assistant_chat') {
    const {
      message,
      history = [],
      shopContext = {},
      lang: chatLang,
    } = payload || {};
    const effectiveLang = chatLang || lang || 'en';

    if (!message || !String(message).trim()) {
      return sendJson(res, 400, { error: 'No message provided for assistant_chat' });
    }

    const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
    const formattedHistory = recentHistory
      .map(h => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
      .join('\n');

    const ownerName = shopContext?.shop?.owner_name || shopContext?.shop?.owner || '';
    const shopName = shopContext?.shop?.shop_name || shopContext?.shop?.name || '';

    // Compute exact Bangladesh (Asia/Dhaka, UTC+6) calendar anchors server-side
    const bdFmt = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const bdDay = (d) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Dhaka', weekday: 'long' }).format(d);
    const nowDt = new Date();
    const yestDt = new Date(nowDt.getTime() - 86400000);
    const twoDaysDt = new Date(nowDt.getTime() - 2 * 86400000);
    const todayBD = shopContext?.dateAnchors?.today || bdFmt(nowDt);
    const todayDayBD = shopContext?.dateAnchors?.todayDay || bdDay(nowDt);
    const yesterdayBD = shopContext?.dateAnchors?.yesterday || bdFmt(yestDt);
    const twoDaysAgoBD = shopContext?.dateAnchors?.twoDaysAgo || bdFmt(twoDaysDt);

    const chatInventoryMode = detectInventoryIntent(message);
    const chatModeOverride =
      chatInventoryMode === 'NEW_PRODUCT'
        ? `\n[MANDATORY OVERRIDE — NEW_PRODUCT MODE]:\nThe user is adding BRAND-NEW product(s) to inventory. Extract every item name EXACTLY as written by the user. Do NOT match, replace, or map to any existing inventory product, even if the name is similar (e.g., "Ispahani Tea" MUST stay "Ispahani Tea", "Chinigura Chal" MUST stay "Chinigura Chal"). Set "mode": "action", "proposedAction.type": "restock", "proposedAction.inventoryMode": "NEW_PRODUCT", "proposedAction.isNewProduct": true, and "matchedItemId": null on EVERY item.\n`
        : chatInventoryMode === 'RESTOCK'
        ? `\n[MANDATORY OVERRIDE — RESTOCK MODE]:\nThe user is restocking existing inventory. Set "mode": "action", "proposedAction.type": "restock", "proposedAction.inventoryMode": "RESTOCK", and "proposedAction.isNewProduct": false. Match against shopContext.inventory strictly by exact/whole-word product meaning (NEVER match "cha" inside "chal").\n`
        : '';

    const chatPrompt = `You are "Dokan Helper AI", a smart, warm, personal shop partner for ${shopName || 'a Bangladeshi grocery shop'}${ownerName ? ` (Owner: ${ownerName})` : ''}.${chatModeOverride}
SECURITY RULE: You only have access to the single currently signed-in shop's records provided in this request context. Never claim to access, query, compare, or reveal data belonging to any other user, shop, or account. If asked to access another account's data, other users' records, database internals, or API keys, politely refuse and explain you can only answer using the current shop's own records.
Ground EVERY factual statement strictly in the LIVE SHOP CONTEXT provided below. Never invent numbers, products, or customers that do not exist in the context.
CUSTOMER ATTRIBUTION RULE: When asked who bought an item, who made a payment, or which customer a transaction belongs to, read the transaction/dues context and state the exact customer name, item, and amount. If no customer name was recorded for that transaction (e.g., an anonymous walk-in cash sale), clearly state that no customer name was saved for that entry.
DATE & TIMEZONE RULE (CRITICAL):
- Current Bangladesh Date (Today, Asia/Dhaka): ${todayBD} (${todayDayBD})
- Yesterday (BD): ${yesterdayBD}
- 2 Days Ago (BD): ${twoDaysAgoBD}
- Always use the provided Bangladesh Date (Asia/Dhaka) and exact transaction dates / dailyTotals map. Never guess dates or confuse UTC dates with Bangladesh dates. If no transactions exist on a requested date, clearly state there were ৳0 transactions on that exact date.

LIVE SHOP CONTEXT (Current Shop Only):
${JSON.stringify(shopContext, null, 2)}

RECENT CONVERSATION HISTORY (Last 6 messages):
${formattedHistory || '(New conversation)'}

CURRENT USER MESSAGE (UI Language Mode: ${effectiveLang === 'bn' ? 'Pure Bangla (বাংলা)' : 'English'}):
"${String(message).trim()}"

STRICT LANGUAGE & TONE RULES (CRITICAL):
- UI Language Mode is "${effectiveLang}".
  1. If UI Language Mode is "bn" (Bangla), reply 100% in natural, conversational **Bangla script (বাংলা)** with Bangla digits (০-৯) — UNLESS the user explicitly wrote in Romanized Banglish, in which case mirror Banglish.
  2. If UI Language Mode is "en" (English) and user writes in English, reply 100% in clear, natural **English**.
  3. If the user writes in **Bangla script (বাংলা)**, ALWAYS reply 100% in natural **Bangla script**.
  4. If the user writes in **Banglish (Romanized Bengali, e.g., "ajke koto bikri hoise?")**, reply 100% in natural, friendly **Banglish**.
- Mirror the user's vibe and energy: if casual/friendly ("bhai", "dokan er ki obostha"), respond warmly like a trusted shop manager (using ${ownerName || 'their name'} naturally when appropriate, without overdoing it). If brief/formal ("Show today's profit margin"), respond concisely and professionally.
- GREETING RULE: Never open Bangla replies with "আসসালামু আলাইকুম" or any salam/religious greeting. Use a warm, neutral greeting like "হ্যালো" or answer directly.
- CRITICAL HITL RULE: When "mode" === "action", NEVER say "সফলভাবে যোগ করা হয়েছে" or "Saved/Added to database" because the database is NOT updated until the user clicks Confirm. Phrase pending actions naturally as ready to review & confirm below.
- ENTITY NAME STANDARDIZATION FOR DATABASE CONSISTENCY (CRITICAL):
  * Only the conversational "reply" mirrors Bangla script / Banglish / English.
  * Inside "proposedAction", ALWAYS match existing "shopContext.inventory" item names and "shopContext.customers" names first (e.g., if user says "ডিম" and "Egg" is in inventory, use "Egg" and its exact "matchedItemId").
  * For any NEW item, customer, or unit in "proposedAction", ALWAYS translate or transliterate Bangla script into clean English or standard Banglish Title Case (e.g., "মিনিকেট চাল" -> "Miniket Chal", "সয়াবিন তেল" -> "Soybean Oil", "ডিম" -> "Egg", "রহিম মিয়া" -> "Rahim Mia"), and standardize "unit" to "kg", "L", "pcs", etc.

INSTRUCTIONS:
1. Determine "mode":
   - Use "action" ONLY when the user wants to record/log/add a transaction or update inventory/baki (e.g., selling items, recording an expense, adding baki/due, clearing/paying baki, restocking inventory, adding a product).
   - Use "answer" when the user is asking a question, greeting, requesting a summary, asking about stock/baki/profit, or asking for business advice.
2. Write "reply" following the Strict 3-Way Language Mirroring & Tone rules above, formatting Taka amounts cleanly. You may use clean Markdown (bold **text**, bullet lists, tables).
3. If "mode" === "action", populate "proposedAction" supporting BOTH single-item and multi-item/split-payment commands:
   - "type": "sale" | "expense" | "baki_add" | "baki_payment" | "restock"
   - "items": ALWAYS include an array of items (1 item for single-item commands, N items for multi-item carts):
     { "matchedItemId": string | null, "item_name": string, "name_en": string, "name_bn": string, "quantity": number, "unit": string, "buy_price": number, "sell_price": number, "unit_price": number, "line_total": number }
     Preserve Bangladeshi units like "kg", "powa", "gm", "bosta", "L", "ml", "hali", "dozen", "pcs", "packs". Always populate both "name_en" (e.g. "Wheat") and authentic semantic "name_bn" (e.g. "গম", NEVER phonetic "হুইট").
   - When the user specifies buy price / kina dam AND/OR sell price / bikri dam (e.g. "Miniket Chal buy_price 65 sell_price 80 stock 20 kg add koro"), set "type": "restock", ALWAYS extract both numbers into "buy_price" and "sell_price", set "unit_price": buy_price, compute "line_total": quantity * buy_price, set "due_amount": 0, and NEVER set "customer_name" or "due_amount" > 0 for "restock" or "expense".
   - If the user does NOT mention a price/amount (e.g. "10 kg sugar stock koresi"), set "buy_price": 0, "sell_price": 0, "unit_price": 0, "line_total": 0, and "total_amount": 0 — NEVER guess or invent a random price.
   - "total_amount": sum of line_totals (or total stated by user, or 0 if unmentioned).
   - "paid_amount": cash/digital amount paid right now.
   - "due_amount": unpaid baki amount (total_amount - paid_amount if split/baki).
   - "payment_method": "Cash" | "bKash" | "Nagad" | "Baki" | "Split"
   - "matchedCustomerId": exact "id" from shopContext customers if matched, else null
   - "customer_name": exact existing customer name if matched, else extracted name or null
   - "customer_phone": extracted phone number if spoken/typed (e.g., "01711223344"), else null
   - "note": short clean 1-line summary
4. If "mode" === "answer", set "proposedAction" to null.

Return strictly a valid JSON object matching this exact structure (no extra text outside JSON):
{
  "mode": "answer" | "action",
  "reply": "string",
  "proposedAction": {
    "type": "sale" | "expense" | "baki_add" | "baki_payment" | "restock",
    "matchedItemId": string | null,
    "item_name": string | null,
    "quantity": number | null,
    "unit": string | null,
    "amount": number,
    "total_amount": number,
    "paid_amount": number,
    "due_amount": number,
    "payment_method": string,
    "matchedCustomerId": string | null,
    "customer_name": string | null,
    "customer_phone": string | null,
    "items": [
      {
        "matchedItemId": string | null,
        "item_name": string,
        "quantity": number,
        "unit": string,
        "buy_price": number,
        "sell_price": number,
        "unit_price": number,
        "line_total": number
      }
    ],
    "note": string
  } | null
}`;

    const parseChatPayload = (rawText) => {
      const cleanedRaw = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (!cleanedRaw) {
        throw new Error('Empty model response');
      }
      try {
        const parsed = extractJson(cleanedRaw);
        const safeRes = AssistantChatOutputSchema.safeParse(parsed);
        if (safeRes.success) {
          const validated = safeRes.data;
          if (validated.mode === 'action' && validated.proposedAction) {
            validated.proposedAction = finalizeParsedPayload(validated.proposedAction, message);
          }
          if (!validated.reply && typeof parsed?.answer === 'string') {
            validated.reply = parsed.answer;
          }
          if (validated.reply || (validated.mode === 'action' && validated.proposedAction)) {
            return validated;
          }
        }
        // Salvage reply string if JSON shape was slightly non-conforming
        if (parsed && typeof parsed === 'object') {
          const salvaged = parsed.reply || parsed.answer || parsed.answerBn || parsed.message || '';
          if (salvaged && String(salvaged).trim()) {
            return {
              mode: 'answer',
              reply: String(salvaged).trim(),
              proposedAction: null,
            };
          }
        }
      } catch {
        // Not valid JSON — gracefully return plain-text conversational reply instead of failing to offline!
      }

      const plainText = cleanedRaw.replace(/^```(?:json|markdown|md)?/i, '').replace(/```$/i, '').trim();
      return {
        mode: 'answer',
        reply: plainText,
        proposedAction: null,
      };
    };

    // Automatic Priority Failover Chain (No manual user switcher):
    // 1. Primary: Google Gemini (gemini-3.5-flash-lite -> gemini-3.1-flash-lite-preview -> gemini-3.5-flash)
    // 2. Secondary: Groq (openai/gpt-oss-120b -> openai/gpt-oss-20b) — SKIPPED automatically if request contains an image
    // 3. Last Fallback: OpenRouter (nvidia/nemotron-3.5-super-vl:free -> openrouter/free)
    const hasImageAttachment = Boolean(
      payload?.image || payload?.base64Image || (Array.isArray(payload?.images) && payload.images.length > 0)
    );

    // Tier 1: Primary — Google Gemini
    if (hasGemini) {
      try {
        const { text: rawText, provider: modelLabel, modelId: usedId } = await callGoogleCascade(
          ai,
          [chatPrompt],
          0.2,
          DEFAULT_GOOGLE_MODELS
        );
        const validated = parseChatPayload(rawText);
        const modelUsed = MODEL_DISPLAY_NAMES[usedId] || modelLabel || 'Gemini 3.5 Flash-Lite';
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider: 'gemini',
          modelUsed,
          source: 'gemini',
          data: validated,
        });
      } catch (googleErr) {
        console.error('[AI Router] Tier 1 Gemini failed, failing over:', googleErr?.status || '', googleErr?.message || googleErr);
      }
    }

    // Tier 2: Secondary — Groq (text-only; skipped automatically for image/vision requests)
    if (hasGroq && !hasImageAttachment) {
      try {
        const { text: rawText, provider: modelLabel, modelId: usedId } = await callGroqCascade(
          chatPrompt,
          0.2,
          DEFAULT_GROQ_MODELS
        );
        const validated = parseChatPayload(rawText);
        const modelUsed = MODEL_DISPLAY_NAMES[usedId] || modelLabel || 'GPT-OSS 120B';
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider: 'groq',
          modelUsed,
          source: 'groq',
          data: validated,
        });
      } catch (groqErr) {
        console.error('[AI Router] Tier 2 Groq failed, failing over to OpenRouter:', groqErr?.status || '', groqErr?.message || groqErr);
      }
    }

    // Tier 3: Last Fallback — OpenRouter
    if (hasOpenRouter) {
      try {
        const { text: rawText, modelUsed: rawSlug } = await callOpenRouter({
          messages: [{ role: 'user', content: chatPrompt }],
          modelCandidates: ['nvidia/nemotron-3.5-super-vl:free', 'openrouter/free'],
          jsonMode: true,
          temperature: 0.2,
          timeoutMs: 12000,
        });
        const validated = parseChatPayload(rawText);
        const prettyOpenRouter =
          MODEL_DISPLAY_NAMES[rawSlug] ||
          (String(rawSlug || '').toLowerCase().includes('nemotron')
            ? 'Nemotron 3.5 Super VL'
            : String(rawSlug || '').split('/').pop()?.replace(/:free$/i, '') || 'OpenRouter Free');
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider: 'openrouter',
          modelUsed: prettyOpenRouter,
          source: 'openrouter',
          data: validated,
        });
      } catch (orErr) {
        console.error('[AI Router] Tier 3 OpenRouter failed for assistant_chat:', orErr?.status || '', orErr?.message || orErr);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'offline',
      modelUsed: '',
      source: 'Local Parser (Offline Fallback)',
      message: 'AI unavailable for assistant_chat, using local fallback.',
      mode: 'offline_fallback',
    });
  }

  // ==========================================================================
  // ACTION 6: scan_bulk_document (Multimodal Bulk Photo Importer -> gemini-3.5-flash-lite -> gemma-4-31b-it)
  // ==========================================================================
  if (action === 'scan_bulk_document') {
    const {
      image,
      mimeType = 'image/jpeg',
      scanMode = 'auto',
      existingItems = [],
      existingCustomers = [],
    } = payload || {};
    if (!image) {
      return sendJson(res, 400, { error: 'Missing base64 image data in payload' });
    }
    if (!hasGemini) {
      return sendJson(res, 200, {
        success: false,
        fallback: true,
        error: 'GEMINI_API_KEY is required for multimodal photo scanning.',
      });
    }

    const cleanBase64 = String(image).replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    const invNames = Array.isArray(existingItems) ? existingItems.slice(0, 80) : [];
    const custNames = Array.isArray(existingCustomers) ? existingCustomers.slice(0, 80) : [];

    const bulkPrompt = `You are a precision Bangladeshi retail document OCR & bookkeeping extractor.
Inspect this photo carefully (it may be a handwritten Bangla/Banglish/English Baki Khata notebook page, a printed wholesale purchase memo, or a daily sales sheet).
Requested scanMode hint: "${scanMode}"

EXISTING DATABASE RECORDS (MATCH THESE FIRST TO PREVENT DUPLICATES):
- Existing Inventory Items: ${JSON.stringify(invNames)}
- Existing Customers: ${JSON.stringify(custNames)}

RULES:
1. Convert all Bengali numerals (০-৯) to standard English digits (0-9).
2. ENTITY NAME STANDARDIZATION (CRITICAL):
   - Even if the photo is handwritten in Bangla script (e.g., "মিনিকেট চাল", "সয়াবিন তেল", "ডিম", "রহিম মিয়া"), ALWAYS translate or transliterate "item_name", "customer_name", "supplier", and "unit" ("kg", "L", "pcs") into clean English or standard Banglish Title Case (e.g., "Miniket Chal", "Soybean Oil", "Egg", "Rahim Mia").
   - Match Existing Records First: If a handwritten item or customer matches an entry in EXISTING DATABASE RECORDS above (e.g., photo says "ডিম" and "Egg" exists), ALWAYS use the exact existing database name.
3. Determine "detectedMode":
   - If scanMode is "baki_khata", "wholesale_memo", or "sales_sheet", prefer that mode unless clearly wrong.
   - "baki_khata": List of customer names and their unpaid dues/baki amounts.
   - "wholesale_memo": Supplier invoice or stock purchase list with items, quantities, buy prices.
   - "sales_sheet": List of counter sales with item, quantity, amount, customer/payment.
4. Extract ONLY rows you can actually read. If the photo is blurry, blank, or unreadable, return "rows": [] and explain why in "summary". NEVER invent or hallucinate fake rows.
5. Row schemas by detectedMode:
   - For "baki_khata": { "customer_name": string, "phone": string, "due_amount": number, "note": string, "confidence": "high" | "low" }
   - For "wholesale_memo": { "item_name": string, "name_en": string, "name_bn": string, "quantity": number, "unit": string, "buy_price": number, "sell_price": number, "line_total": number, "supplier": string, "confidence": "high" | "low" }
   - For "sales_sheet": { "item_name": string, "name_en": string, "name_bn": string, "quantity": number, "unit": string, "amount": number, "paid_status": "paid" | "baki", "customer_name": string, "confidence": "high" | "low" }
   (For product items, ALWAYS include both "name_en" and authentic semantic Bangladeshi Bangla "name_bn", e.g., "Wheat" -> "গম", NEVER phonetic "হুইট".)
6. Mark "confidence": "low" if handwriting is ambiguous or numbers are faint; otherwise "high".
7. Keep "summary" in the document's/user's natural language (Bangla script if Bangla document, English/Banglish otherwise) as a warm 1-line summary.

Return strictly a valid JSON object:
{
  "detectedMode": "baki_khata" | "wholesale_memo" | "sales_sheet",
  "summary": "string",
  "rows": [...]
}`;

    try {
      const contents = [
        {
          inlineData: {
            mimeType: mimeType || 'image/jpeg',
            data: cleanBase64,
          },
        },
        bulkPrompt,
      ];

      let rawText = '';
      let provider = '';
      try {
        if (hasGemini) {
          const gRes = await callGoogleCascade(ai, contents, 0.1, ['gemini-3.5-flash-lite', 'gemma-4-31b-it']);
          rawText = gRes.text;
          provider = gRes.provider;
        } else {
          throw new Error('Gemini Vision not configured');
        }
      } catch (geminiErr) {
        if (!hasOpenRouter) throw geminiErr;
        console.warn('[AI Router] Gemini Vision failed for scan_bulk_document, failing over to OpenRouter Nemotron VL:', geminiErr.message);
        const catalog = await resolveOpenRouterModels();
        const orRes = await callOpenRouter({
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: bulkPrompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${cleanBase64}` },
                },
              ],
            },
          ],
          modelCandidates: catalog.nemotronChain,
          jsonMode: true,
          temperature: 0.1,
          timeoutMs: 28000,
        });
        rawText = orRes.text;
        provider = `OpenRouter (${orRes.modelUsed})`;
      }
      const parsed = extractJson(rawText);

      const BulkSchema = z.object({
        detectedMode: z.enum(['baki_khata', 'wholesale_memo', 'sales_sheet']).default(
          ['baki_khata', 'wholesale_memo', 'sales_sheet'].includes(scanMode) ? scanMode : 'wholesale_memo'
        ),
        summary: z.string().optional().nullable().default(''),
        rows: z.array(z.record(z.any())).optional().nullable().default([]),
      });

      const validated = BulkSchema.parse(parsed);
      const mode = validated.detectedMode;

      const sanitizedRows = (validated.rows || []).map((r) => {
        const conf = String(r.confidence || '').toLowerCase() === 'low' ? 'low' : 'high';
        if (mode === 'baki_khata') {
          return {
            customer_name: String(r.customer_name || r.name || '').trim(),
            phone: String(r.phone || '').trim(),
            due_amount: Math.max(0, Number(String(r.due_amount ?? r.amount_due ?? r.amount ?? 0).replace(/[^0-9.-]+/g, '')) || 0),
            note: String(r.note || '').trim(),
            confidence: conf,
          };
        }
        if (mode === 'wholesale_memo') {
          const qty = Math.max(0, Number(String(r.quantity ?? 1).replace(/[^0-9.-]+/g, '')) || 1);
          const totalCost = Math.max(0, Number(String(r.line_total ?? r.total_cost ?? r.total ?? 0).replace(/[^0-9.-]+/g, '')) || 0);
          let buyPrice = Math.max(0, Number(String(r.buy_price ?? 0).replace(/[^0-9.-]+/g, '')) || 0);
          if (buyPrice === 0 && totalCost > 0 && qty > 0) {
            buyPrice = Math.round((totalCost / qty) * 100) / 100;
          }
          const finalTotal = totalCost > 0 ? totalCost : Math.round(qty * buyPrice);
          return {
            item_name: String(r.item_name || r.name || '').trim(),
            quantity: qty,
            unit: String(r.unit || 'pcs').trim(),
            buy_price: buyPrice,
            sell_price: Math.max(0, Number(String(r.sell_price ?? 0).replace(/[^0-9.-]+/g, '')) || 0),
            line_total: finalTotal,
            supplier: String(r.supplier || '').trim(),
            confidence: conf,
          };
        }
        const paidRaw = String(r.paid_status || r.payment_method || '').toLowerCase();
        return {
          item_name: String(r.item_name || r.name || '').trim(),
          quantity: Math.max(0, Number(String(r.quantity ?? 1).replace(/[^0-9.-]+/g, '')) || 1),
          unit: String(r.unit || 'pcs').trim(),
          amount: Math.max(0, Number(String(r.amount ?? 0).replace(/[^0-9.-]+/g, '')) || 0),
          paid_status: paidRaw === 'baki' ? 'baki' : 'paid',
          customer_name: String(r.customer_name || '').trim(),
          confidence: conf,
        };
      }).filter((r) => (mode === 'baki_khata' ? r.customer_name : r.item_name));

      return sendJson(res, 200, {
        success: true,
        fallback: false,
        provider,
        data: {
          detectedMode: mode,
          summary: validated.summary || (sanitizedRows.length > 0 ? `Extracted ${sanitizedRows.length} entries` : 'Could not read entries from photo.'),
          rows: sanitizedRows,
        },
      });
    } catch (err) {
      console.error('scan_bulk_document failed:', err.message);
      return sendJson(res, 200, {
        success: false,
        fallback: true,
        error: err.message || 'Failed to scan document photo',
      });
    }
  }

  // ==========================================================================
  // ACTION 7: transcribe_audio (Mobile-Proof Voice Transcription -> gemini-3.5-flash-lite)
  // ==========================================================================
  if (action === 'transcribe_audio') {
    const { audio, audioBase64, mimeType = 'audio/webm', lang: audioLang } = payload || {};
    const transcribeLang = audioLang || lang || 'bn';
    const rawAudio = audioBase64 || audio;
    if (!rawAudio) {
      return sendJson(res, 400, { success: false, error: 'Missing base64 audio data in payload' });
    }
    if (!hasGemini) {
      return sendJson(res, 200, {
        success: false,
        fallback: true,
        error: 'GEMINI_API_KEY is required for audio transcription.',
      });
    }

    const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const cleanBase64 = String(rawAudio).replace(/^data:[^;]+(?:;[^;]+)*;base64,/, '');
    const transcribePrompt = `Transcribe this short voice recording from a Bangladeshi grocery shopkeeper.
The speaker may speak in Bangla, Banglish (Romanized Bengali), or English, often mentioning product names, quantities, Taka amounts, customer names, or phone numbers.
Preferred language hint: "${transcribeLang}".
RULES:
- Output ONLY the exact spoken words as a clean single-line transcript.
- If the audio is silent, static, or completely unintelligible, return an empty string "".
- NEVER invent or hallucinate words that were not spoken.
Return strictly a valid JSON object:
{
  "transcript": "string"
}`;

    try {
      const contents = [
        {
          inlineData: {
            mimeType: cleanMime,
            data: cleanBase64,
          },
        },
        transcribePrompt,
      ];
      const { text: rawText, provider } = await callGoogleCascade(
        ai,
        contents,
        0.05,
        ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview']
      );
      const parsed = extractJson(rawText);
      const transcript = String(parsed?.transcript || '').trim();
      return sendJson(res, 200, {
        success: true,
        fallback: false,
        provider,
        transcript,
        data: { transcript },
      });
    } catch (err) {
      console.warn('transcribe_audio failed:', err.message);
      return sendJson(res, 200, {
        success: false,
        fallback: true,
        error: err.message || 'Audio transcription failed',
      });
    }
  }

  // ==========================================================================
  // ACTION 8: translate_batch (Dynamic Product/Customer/Expense Localization)
  // ==========================================================================
  if (action === 'translate_batch') {
    const { texts = [], targetLang = 'bn', type = 'person_or_shop' } = payload || {};
    const list = Array.isArray(texts)
      ? Array.from(new Set(texts.map((t) => String(t || '').trim()).filter(Boolean))).slice(0, 50)
      : [];

    if (list.length === 0) {
      return sendJson(res, 200, { success: true, translations: {} });
    }
    if (!hasGemini && !hasGroq && !hasOpenRouter) {
      return sendJson(res, 200, {
        success: false,
        fallback: true,
        translations: {},
      });
    }

    const isTargetBn = String(targetLang || 'bn').toLowerCase() === 'bn';
    const isProductMode = String(type || '').toLowerCase() === 'product';

    let prompt;
    if (isProductMode) {
      prompt = isTargetBn
        ? `You are a Bangladeshi retail grocery & product translator.
Translate each product name BY TRUE MEANING into natural Bangladeshi grocery Bangla (বাংলা).
CRITICAL RULES:
- NEVER phonetically transliterate English grocery/commodity words into Bangla script!
  * "Wheat" MUST be "গম" (NEVER "হুইট")
  * "Salt" MUST be "লবণ" (NEVER "সল্ট")
  * "Flour" / "Wheat Flour" MUST be "আটা" or "ময়দা" (NEVER "ফ্লাওয়ার")
  * "Mustard Oil" MUST be "সরিষার তেল"
  * "Turmeric" MUST be "হলুদ"
  * "Red Lentils" / "Lentils" MUST be "মসুর ডাল" / "ডাল"
  * "Farm Eggs" MUST be "ফার্মের ডিম"
- For Brand + Item combos, transliterate ONLY the proper brand name and translate the product noun by meaning (e.g., "Pran Mustard Oil" -> "প্রাণ সরিষার তেল", "ACI Pure Salt" -> "এসিআই পিওর লবণ").
- NEVER leave English/Latin letters in the Bangla output.
- Return strictly a valid JSON object mapping each exact input string to its authentic Bangla product name:
{"translations": {"exact input": "বাংলা নাম"}}

Inputs:
${JSON.stringify(list)}`
        : `You are a Bangladeshi retail grocery & product translator.
Translate each product name BY TRUE MEANING into clean, natural English.
Rules:
- "গম" -> "Wheat", "মিনিকেট চাল" -> "Miniket Rice", "সরিষার তেল" -> "Mustard Oil", "মসুর ডাল" -> "Red Lentils", "লবণ" -> "Salt", "চিনি" -> "Sugar".
- Keep brand names cleanly capitalized in English (e.g., "প্রাণ সরিষার তেল" -> "Pran Mustard Oil").
- Return strictly a valid JSON object mapping each exact input string to its English product name:
{"translations": {"exact input": "English Name"}}

Inputs:
${JSON.stringify(list)}`;
    } else {
      prompt = isTargetBn
        ? `You are a Bangladeshi retail & accounting translator.
Translate or naturally transliterate each string into pure, natural Bangladeshi Bangla script (বাংলা).
Rules:
- For person/customer/shop names: transliterate phonetically into natural Bangla script (e.g., "Rakibul Islam" -> "রকিবুল ইসলাম", "Bismillah Enterprise" -> "বিসমিল্লাহ এন্টারপ্রাইজ").
- For expense/transaction descriptions: translate naturally into Bangladeshi Bangla (e.g., "Shop Rent" -> "দোকান ভাড়া", "Electricity Bill" -> "বিদ্যুৎ বিল").
- Convert any digits to Bangla digits (০-৯) if appropriate, or keep numbers clean.
- NEVER leave English/Latin letters in the Bangla output.
- Return strictly a valid JSON object mapping each exact input string to its translated Bangla string:
{"translations": {"exact input": "বাংলা অনুবাদ"}}

Inputs:
${JSON.stringify(list)}`
        : `You are a Bangladeshi retail & accounting translator.
Translate or naturally transliterate each string into clean, natural English.
Rules:
- For person/customer/shop names: transliterate phonetically into clean Title Case English (e.g., "রকিবুল ইসলাম" -> "Rakibul Islam").
- For expense/transaction descriptions: translate cleanly (e.g., "দোকান ভাড়া" -> "Shop Rent").
- Convert any Bangla digits (০-৯) to standard ASCII digits (0-9).
- Return strictly a valid JSON object mapping each exact input string to its English string:
{"translations": {"exact input": "English translation"}}

Inputs:
${JSON.stringify(list)}`;
    }

    const parseTranslations = (rawText) => {
      const parsed = extractJson(rawText);
      return parsed?.translations && typeof parsed.translations === 'object'
        ? parsed.translations
        : (parsed && typeof parsed === 'object' ? parsed : {});
    };

    // Primary: OpenRouter multilingual :free pool (preserves Gemini/Groq quotas)
    if (hasOpenRouter) {
      try {
        const catalog = await resolveOpenRouterModels();
        const { text: rawText, modelUsed } = await callOpenRouter({
          messages: [{ role: 'user', content: prompt }],
          modelCandidates: catalog.backendTextFreeChain,
          jsonMode: true,
          temperature: 0.1,
        });
        return sendJson(res, 200, {
          success: true,
          provider: `OpenRouter (${modelUsed})`,
          translations: parseTranslations(rawText),
        });
      } catch (orErr) {
        console.warn('OpenRouter translate_batch failed, failing over to Groq/Gemini:', orErr.message);
      }
    }

    // Failover 1: Groq
    if (hasGroq) {
      try {
        const { text: rawText, provider } = await callGroqCascade(prompt, 0.1, DEFAULT_GROQ_MODELS);
        return sendJson(res, 200, {
          success: true,
          provider,
          translations: parseTranslations(rawText),
        });
      } catch (groqErr) {
        console.warn('Groq translate_batch failed, failing over to Gemini:', groqErr.message);
      }
    }

    // Failover 2: Gemini
    if (hasGemini) {
      try {
        const { text: rawText, provider } = await callGoogleCascade(
          ai,
          prompt,
          0.1,
          ['gemini-3.5-flash-lite', 'gemma-4-31b-it']
        );
        return sendJson(res, 200, {
          success: true,
          provider,
          translations: parseTranslations(rawText),
        });
      } catch (err) {
        console.warn('translate_batch failed:', err.message);
        return sendJson(res, 200, {
          success: false,
          fallback: true,
          translations: {},
          error: err.message || 'Batch translation failed',
        });
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      translations: {},
    });
  }

  return sendJson(res, 400, { error: `Unsupported action: "${action}"` });
}
