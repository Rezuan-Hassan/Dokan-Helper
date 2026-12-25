/**
 * Dokan Helper — Unified Supabase Data & Multi-Model AI Service Layer
 *
 * ARCHITECTURE:
 * - Database & Auth: Supabase (PostgreSQL + Auth + RLS), scoped to `user.id`.
 * - Strict Schema Sanitization: Only exact snake_case columns are sent to Supabase.
 * - Offline Resilience: Lightweight read-caching in `localStorage`.
 * - AI Proxy: Server-side proxy routing through `/api/gemini` (zero client key exposure).
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { hybridRetrieve } from '../utils/hybridRetrieval';
import { convertToBaseUnit } from '../utils/unitConverter';
import { normalizeBdPhone } from '../utils/bakiRisk';
import {
  formatCurrency,
  findInventoryMatch,
  calculateTransactionTotals,
} from '../utils/calculations';
import { detectInventoryIntent } from '../utils/inventoryIntent';
import {
  hasBengaliLetters,
  hasLatinLetters,
  resolveWithDictionary,
} from '../utils/localize';
import {
  confirmDemoTransaction,
  collectDemoDuePayment,
  markDemoBakiPaid,
  adjustDemoInventoryStock,
  deleteDemoTransactionWithRollback,
  updateDemoCustomerPhone,
  deleteDemoCustomerDue,
  addDemoInventoryItem,
  importDemoBulkRows,
} from './demoLedger';
import {
  generateSmartOfflineAnswer,
  parseSmartOfflineCommand,
} from '../utils/offlineAssistant';
import {
  getBDDateString,
  getBDDateAnchors,
  getTxBDDateKey,
  buildBDDailyTotals,
} from '../utils/bdDate';

function isDemoUser(userId) {
  return !userId || userId === 'demo-bismillah-store';
}

// -------------------------------------------------------------
// STRICT SUPABASE SCHEMA WHITELIST & PAYLOAD SANITIZER
// -------------------------------------------------------------

const ALLOWED_COLUMNS = {
  shops: ['id', 'shop_name', 'owner_name', 'phone'],
  inventory: [
    'user_id',
    'name',
    'name_en',
    'name_bn',
    'category',
    'quantity',
    'unit',
    'buy_price',
    'sell_price',
    'low_stock_threshold',
    'supplier',
    'updated_at',
  ],
  customers: [
    'user_id',
    'name',
    'phone',
    'address',
    'notes',
    'total_due',
    'updated_at',
  ],
  transactions: [
    'user_id',
    'type',
    'item_name',
    'quantity',
    'unit',
    'unit_price',
    'amount',
    'paid_amount',
    'due_amount',
    'items',
    'profit',
    'payment_method',
    'category',
    'status',
    'customer_id',
    'customer_name',
    'note',
  ],
};

function sanitizePayload(table, rawPayload) {
  const allowed = ALLOWED_COLUMNS[table] || [];
  const clean = {};
  for (const key of allowed) {
    if (rawPayload[key] !== undefined) {
      clean[key] = rawPayload[key];
    }
  }
  return clean;
}

// Bengali to English digit translation map
const BENGALI_DIGIT_MAP = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9'
};

async function fetchWithTimeout(url, options = {}, timeoutMs = 25000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out on slow network. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(id);
  }
}

/**
 * Normalizes customer names by collapsing extra whitespace and trimming,
 * preventing duplicate customer due records from trailing spaces or casing.
 */
export function normalizeCustomerName(name = '') {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes text and converts Bengali numerals (০-৯) to standard English numbers (0-9)
 */
export function normalizeBengaliNumerals(str = '') {
  return str.replace(/[০-৯]/g, (digit) => BENGALI_DIGIT_MAP[digit] || digit);
}

/**
 * Formats a number into Bangladeshi Taka currency format (e.g., ৳1,450 or ৳62.50)
 */
export function formatTaka(amount = 0) {
  return formatCurrency(amount);
}

/**
 * Builds a 7-day cashflow trend array dynamically from real transaction records.
 */
export function buildWeeklyTrends(transactions = []) {
  const days = [];
  const today = new Date();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateKey = getBDDateString(d);
    const dayName = i === 0
      ? 'Today'
      : d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Dhaka' });
    const dateLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Dhaka' });

    const dayTxs = transactions.filter((tx) => getTxBDDateKey(tx) === dateKey);
    const sales = dayTxs
      .filter((tx) => tx.type === 'sale')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const expenses = dayTxs
      .filter((tx) => tx.type === 'expense')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const bakiGiven = dayTxs
      .filter((tx) => tx.type === 'baki')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    days.push({
      day: dayName,
      date: dateLabel,
      dateKey,
      sales,
      expenses,
      bakiGiven,
    });
  }

  return days;
}

export function createEmptyDokanState(shopOverrides = {}) {
  return {
    shopInfo: {
      id: shopOverrides.id || null,
      name: shopOverrides.name || 'My Dokan',
      proprietor: shopOverrides.proprietor || '',
      contact: shopOverrides.contact || '',
    },
    inventory: [],
    customersBaki: [],
    transactions: [],
    weeklyTrends: buildWeeklyTrends([]),
  };
}

// -------------------------------------------------------------
// OFFLINE READ-CACHE HELPERS (localStorage)
// -------------------------------------------------------------

const CACHE_KEY_PREFIX = 'dokan_cloud_cache_v2_';
let activeInMemoryState = createEmptyDokanState();

export function getCachedDokanState(userId) {
  if (!userId) return createEmptyDokanState();
  try {
    const raw = localStorage.getItem(`${CACHE_KEY_PREFIX}${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      activeInMemoryState = parsed;
      return parsed;
    }
  } catch (err) {
    console.warn('Failed to read offline cache:', err);
  }
  return createEmptyDokanState();
}

export function saveCachedDokanState(userId, state) {
  activeInMemoryState = state;
  if (!userId) return;
  try {
    localStorage.setItem(`${CACHE_KEY_PREFIX}${userId}`, JSON.stringify(state));
  } catch (err) {
    console.warn('Failed to write offline cache:', err);
  }
}

export function clearCachedDokanState(userId) {
  activeInMemoryState = createEmptyDokanState();
  if (!userId) return;
  try {
    localStorage.removeItem(`${CACHE_KEY_PREFIX}${userId}`);
  } catch (err) {
    console.warn('Failed to clear offline cache:', err);
  }
}

// -------------------------------------------------------------
// SUPABASE ROW -> UI STATE MAPPERS
// -------------------------------------------------------------

function mapShopRow(row, user) {
  if (!row) {
    const meta = user?.user_metadata || {};
    return {
      id: user?.id || null,
      name: meta.shop_name || 'My Dokan',
      proprietor: meta.owner_name || '',
      contact: meta.phone || '',
    };
  }
  return {
    id: row.id,
    name: row.shop_name || 'My Dokan',
    proprietor: row.owner_name || '',
    contact: row.phone || '',
  };
}

function mapInventoryRow(row) {
  return {
    id: row.id,
    name: row.name || 'Unnamed Item',
    nameEn: row.name_en || '',
    nameBn: row.name_bn || '',
    name_en: row.name_en || '',
    name_bn: row.name_bn || '',
    category: row.category || 'General',
    stock: Math.max(0, Number(row.quantity) || 0),
    unit: row.unit || 'pcs',
    lowStockThreshold: Number(row.low_stock_threshold) || 5,
    costPrice: Number(row.buy_price) || 0,
    sellingPrice: Number(row.sell_price) || 0,
    supplier: row.supplier || '',
    sku: `SKU-${String(row.id).slice(0, 6).toUpperCase()}`,
  };
}

function mapCustomerRow(row) {
  const totalDue = Math.max(0, Number(row.total_due) || 0);
  const dateSource = row.updated_at || row.created_at;
  return {
    id: row.id,
    customerName: row.name || 'Customer',
    customerNameBn: '',
    phone: row.phone || '',
    address: row.address || '',
    totalDue,
    lastTransactionDate: dateSource ? new Date(dateSource).toISOString().split('T')[0] : '',
    updatedAt: row.updated_at || null,
    createdAt: row.created_at || null,
    itemsNote: row.notes || '',
    status: totalDue === 0 ? 'paid' : 'unpaid',
  };
}

function mapTransactionRow(row) {
  const createdAt = row.created_at ? new Date(row.created_at) : new Date();
  const dateKey = getBDDateString(createdAt);
  const timestamp = createdAt.toLocaleString('en-GB', {
    timeZone: 'Asia/Dhaka',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const description = row.note || (row.item_name ? `${row.type === 'expense' ? 'Expense' : 'Sale'}: ${row.item_name}` : 'Transaction');

  return {
    id: row.id,
    type: row.type || 'sale',
    description,
    descriptionBn: '',
    itemName: row.item_name || '',
    quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : null,
    unit: row.unit || '',
    unitPrice: row.unit_price !== null && row.unit_price !== undefined ? Number(row.unit_price) : null,
    amount: Number(row.amount) || 0,
    paidAmount: row.paid_amount !== null && row.paid_amount !== undefined ? Number(row.paid_amount) : null,
    dueAmount: row.due_amount !== null && row.due_amount !== undefined ? Number(row.due_amount) : null,
    items: Array.isArray(row.items) ? row.items : [],
    profit: Number(row.profit) || 0,
    paymentMethod: row.payment_method || 'Cash',
    category: row.category || 'General',
    status: row.status || 'completed',
    customerId: row.customer_id || null,
    customer: row.customer_name || 'Walk-in Customer',
    note: row.note || '',
    timestamp,
    dateKey,
    createdAt: row.created_at || createdAt.toISOString(),
  };
}

/**
 * Matches parsed line items case-insensitively against live Supabase inventory,
 * auto-fills unit_price/line_total from inventory when unmentioned (0),
 * converts local Bangladeshi units via unitConverter, and computes real net profit.
 */
export function enrichCartWithInventoryPricing(rawAction, currentState) {
  return calculateTransactionTotals(rawAction, currentState?.inventory || []);
}

/**
 * Loads the authenticated user's shop, inventory, customers, and transactions from Supabase.
 * Falls back gracefully to localStorage read-cache if offline.
 */
export async function fetchDokanState(user) {
  if (!user?.id || !isSupabaseConfigured || !supabase) {
    return { state: createEmptyDokanState(), syncStatus: 'offline_cache' };
  }

  const userId = user.id;

  try {
    const [shopRes, invRes, custRes, txRes] = await Promise.all([
      supabase.from('shops').select('*').eq('id', userId).maybeSingle(),
      supabase.from('inventory').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      supabase.from('customers').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      supabase.from('transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    ]);

    if (shopRes.error) throw shopRes.error;
    if (invRes.error) throw invRes.error;
    if (custRes.error) throw custRes.error;
    if (txRes.error) throw txRes.error;

    // Ensure shop row exists if user signed up with email confirmation enabled
    let shopRow = shopRes.data;
    if (!shopRow && user.user_metadata?.shop_name) {
      const { data: insertedShop } = await supabase
        .from('shops')
        .upsert(
          sanitizePayload('shops', {
            id: userId,
            shop_name: user.user_metadata.shop_name,
            owner_name: user.user_metadata.owner_name || '',
            phone: user.user_metadata.phone || null,
          })
        )
        .select('*')
        .maybeSingle();
      if (insertedShop) shopRow = insertedShop;
    }

    const transactions = (txRes.data || []).map(mapTransactionRow);
    const inventory = (invRes.data || []).map(mapInventoryRow);
    const customersBaki = (custRes.data || []).map(mapCustomerRow);
    const shopInfo = mapShopRow(shopRow, user);

    const state = {
      shopInfo,
      inventory,
      customersBaki,
      transactions,
      weeklyTrends: buildWeeklyTrends(transactions),
    };

    saveCachedDokanState(userId, state);
    return { state, syncStatus: 'synced' };
  } catch (err) {
    console.warn('Supabase fetch failed, falling back to local offline cache:', err.message);
    const cached = getCachedDokanState(userId);
    return { state: cached, syncStatus: 'offline_cache' };
  }
}

// -------------------------------------------------------------
// LOCAL CONTEXT-AWARE FALLBACK PARSER (Offline Safety Net)
// -------------------------------------------------------------

function parseLocalFallback(rawInput, stateSnapshot) {
  const normalized = normalizeBengaliNumerals(rawInput.trim().toLowerCase());
  const original = rawInput.trim();
  const currentState = stateSnapshot || activeInMemoryState || createEmptyDokanState();
  const inventoryList = currentState.inventory || [];
  const customerList = currentState.customersBaki || [];

  let type = 'sale';

  const bakiPaymentKeywords = [
    'baki shodh', 'shodh dilo', 'shodh', 'baki dilo', 'baki payment', 'baki porishodh',
    'porishodh', 'cleared baki', 'cleared due', 'পরিশোধ', 'শোধ'
  ];
  const restockKeywords = [
    'restock', 'mal kinlam', 'stock anlam', 'mal anlam', 'পাইকারি', 'stock kora', 'মাল কিনলাম'
  ];
  const expenseKeywords = [
    'khoroch', 'khoroc', 'kharach', 'expense', 'bill', 'bili', 'rent', 'vara', 'bhara',
    'cha nasta', 'nasta', 'rickshaw', 'electric', 'biddut', 'biddut bill', 'খরচ', 'বিল', 'ভাড়া'
  ];
  const bakiAddKeywords = [
    'baki nilo', 'baki dilam', 'dharr', 'dhar', 'due', 'credit', 'hishab', 'বাকি নিল', 'বাকি'
  ];

  if (bakiPaymentKeywords.some(kw => normalized.includes(kw))) {
    type = 'baki_payment';
  } else if (restockKeywords.some(kw => normalized.includes(kw))) {
    type = 'restock';
  } else if (expenseKeywords.some(kw => normalized.includes(kw))) {
    type = 'expense';
  } else if (bakiAddKeywords.some(kw => normalized.includes(kw))) {
    type = 'baki_add';
  } else {
    type = 'sale';
  }

  let amount = 0;
  const takaRegex = /(\d+(?:\.\d+)?)\s*(?:taka|tk|৳|টাকা|ট)/i;
  const matchTaka = normalized.match(takaRegex);

  if (matchTaka) {
    amount = parseFloat(matchTaka[1]);
  } else {
    const numbers = normalized.match(/\d+(?:\.\d+)?/g);
    if (numbers && numbers.length > 0) {
      amount = Math.max(...numbers.map(Number));
    }
  }

  let quantity = null;
  let unit = null;
  const qtyRegex = /(\d+(?:\.\d+)?)\s*(kg|kilo|কেজি|liter|liters|লিটার|\bl\b|pcs|hali|হালি|pack|packs|প্যাকেট|\bta\b|টি|পিস)(?!\w)/i;
  const matchQty = normalized.match(qtyRegex);

  if (matchQty) {
    quantity = parseFloat(matchQty[1]);
    const matchedUnit = matchQty[2].toLowerCase();
    if (['kg', 'kilo', 'কেজি'].includes(matchedUnit)) unit = 'kg';
    else if (['liter', 'liters', 'লিটার', 'l'].includes(matchedUnit)) unit = 'liters';
    else if (['hali', 'হালি'].includes(matchedUnit)) {
      quantity = quantity * 4;
      unit = 'pcs';
    } else if (['pcs', 'ta', 'টি', 'পিস'].includes(matchedUnit)) unit = 'pcs';
    else if (['pack', 'packs', 'প্যাকেট'].includes(matchedUnit)) unit = 'packs';
  }

  // Case-insensitive match against live inventory
  let matchedItem = null;
  let matchedInventoryId = null;

  for (const invObj of inventoryList) {
    const nameLower = (invObj.name || '').toLowerCase();
    const tokens = nameLower.split(/[\s()/,-]+/).filter(t => t.length >= 3);
    if (
      (nameLower && normalized.includes(nameLower)) ||
      tokens.some(t => normalized.includes(t))
    ) {
      matchedItem = invObj.name;
      matchedInventoryId = invObj.id;
      if (!unit) unit = invObj.unit;
      break;
    }
  }

  // Case-insensitive match against live customers
  let customerName = null;
  let matchedCustomerId = null;

  for (const c of customerList) {
    const cleanName = (c.customerName || '').toLowerCase();
    const shortFirst = cleanName.split(' ')[0];
    if (
      (cleanName && normalized.includes(cleanName)) ||
      (shortFirst && shortFirst.length >= 2 && normalized.includes(shortFirst))
    ) {
      customerName = c.customerName;
      matchedCustomerId = c.id;
      break;
    }
  }

  if (!customerName && (type === 'baki_add' || type === 'baki_payment')) {
    const namePattern = /([a-zA-Z\u0980-\u09FF]+)\s+(bhai|mia|store|chachu|kaku|saheb|ভাই|মিয়া|স্টোর|সাহেব)/i;
    const matchCust = original.match(namePattern);
    if (matchCust) {
      customerName = matchCust[0].trim();
    } else {
      customerName = 'Walk-in Customer';
    }
  }

  if (type === 'expense') {
    customerName = 'Operating Expense';
  }

  let title = '';
  if (type === 'baki_payment') {
    title = `Baki Payment: ${customerName || 'Customer'} paid ${formatTaka(amount)}`;
  } else if (type === 'baki_add') {
    title = `Baki (Due): ${matchedItem || 'Groceries'} - ${customerName || 'Customer'}`;
  } else if (type === 'restock') {
    title = `Restock: ${quantity ? `${quantity} ${unit || 'units'} ` : ''}${matchedItem || 'Inventory Stock'}`;
  } else if (type === 'sale') {
    title = matchedItem
      ? `Sale: ${quantity ? `${quantity}${unit || ' units'} ` : ''}${matchedItem}`
      : `Retail Sale (${formatTaka(amount)})`;
  } else {
    title = `Expense: ${matchedItem || 'Shop Expense'}`;
  }

  return {
    success: true,
    isOfflineFallback: true,
    provider: 'Local Parser (Offline Fallback)',
    source: 'Local Parser (Offline Fallback)',
    rawPrompt: original,
    parsed: {
      type,
      title,
      amount,
      quantity,
      unit: unit || 'kg',
      matchedItem,
      matchedInventoryId,
      customerName: customerName || (type === 'expense' ? 'Operating Expense' : 'Walk-in Customer'),
      matchedCustomerId,
      confidence: 88,
      reasoning: `Local fallback match: ${type} ${matchedCustomerId ? `(Linked to ${customerName})` : ''} ${matchedInventoryId ? `(Linked to ${matchedItem})` : ''}`
    }
  };
}

// -------------------------------------------------------------
// NATURAL LANGUAGE AI PARSER (Passes Live Shop Context)
// -------------------------------------------------------------

export async function parseVoiceOrTextCommand(rawInput, stateSnapshot) {
  if (!rawInput || !rawInput.trim()) {
    throw new Error('No command text provided');
  }

  const currentState = stateSnapshot || activeInMemoryState || createEmptyDokanState();
  const context = {
    bakiList: (currentState.customersBaki || []).map(c => ({
      id: c.id,
      customerName: c.customerName,
      amount: c.totalDue
    })),
    inventory: (currentState.inventory || []).map(i => ({
      id: i.id,
      name: i.name,
      stock: i.stock,
      unit: i.unit,
      price: i.sellingPrice
    }))
  };

  try {
    const res = await fetchWithTimeout('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'parse_command',
        payload: {
          text: rawInput.trim(),
          context
        }
      })
    }, 25000);

    if (res.ok) {
      const json = await res.json();
      if (json.success && !json.fallback && json.data) {
        const d = json.data;
        const cmdInvMode = detectInventoryIntent(rawInput) || d.inventoryMode || (d.isNewProduct ? 'NEW_PRODUCT' : null);
        const cmdForceNew = cmdInvMode === 'NEW_PRODUCT';

        let finalItemId = cmdForceNew ? null : (d.matchedItemId || null);
        let finalItemName = d.itemName || null;
        let finalUnit = d.unit || null;

        if (!cmdForceNew) {
          if (finalItemId) {
            const inv = currentState.inventory.find(i => i.id === finalItemId);
            if (inv) {
              finalItemName = inv.name;
              if (!finalUnit) finalUnit = inv.unit;
            } else {
              finalItemId = null;
            }
          } else if (finalItemName) {
            const invByName = currentState.inventory.find(
              i => i.name.trim().toLowerCase() === finalItemName.trim().toLowerCase()
            );
            if (invByName) {
              finalItemId = invByName.id;
              finalItemName = invByName.name;
              if (!finalUnit) finalUnit = invByName.unit;
            }
          }
        }

        let finalCustId = d.matchedCustomerId || null;
        let finalCustName = d.customerName || null;

        if (finalCustId) {
          const cust = currentState.customersBaki.find(c => c.id === finalCustId);
          if (cust) {
            finalCustName = cust.customerName;
          } else {
            finalCustId = null;
          }
        } else if (finalCustName) {
          const custByName = currentState.customersBaki.find(
            c => c.customerName.trim().toLowerCase() === finalCustName.trim().toLowerCase()
          );
          if (custByName) {
            finalCustId = custByName.id;
            finalCustName = custByName.customerName;
          }
        }

        const actionType = cmdInvMode ? 'restock' : (d.type || 'sale');
        const enriched = enrichCartWithInventoryPricing(
          {
            ...d,
            type: actionType,
            inventoryMode: cmdInvMode,
            isNewProduct: cmdForceNew,
          },
          currentState
        );
        const amt = enriched.total_amount;
        const itemSummary = enriched.items.length > 1
          ? enriched.items.map(it => `${it.item_name} (${it.quantity} ${it.unit})`).join(', ')
          : (finalItemName || enriched.items[0]?.item_name || null);

        let title = '';
        if (actionType === 'baki_payment') {
          title = `Baki Payment: ${finalCustName || 'Customer'} paid ${formatTaka(amt)}`;
        } else if (actionType === 'baki_add') {
          title = `Baki (Due): ${itemSummary || 'Groceries'} - ${finalCustName || 'Customer'}`;
        } else if (actionType === 'restock') {
          title = cmdForceNew
            ? `New Product: ${itemSummary || 'Inventory Item'}`
            : `Restock: ${itemSummary || 'Inventory Stock'}`;
        } else if (actionType === 'sale') {
          title = `Sale: ${itemSummary || 'Retail Sale'}`;
        } else {
          title = `Expense: ${itemSummary || 'Shop Operating Expense'}`;
        }

        const modelProvider = json.modelUsed || json.provider || json.source || '';

        return {
          success: true,
          isOfflineFallback: false,
          provider: modelProvider,
          source: modelProvider,
          rawPrompt: rawInput.trim(),
          parsed: {
            type: actionType,
            inventoryMode: cmdInvMode,
            isNewProduct: cmdForceNew,
            title,
            amount: amt,
            total_amount: amt,
            paid_amount: enriched.paid_amount,
            due_amount: enriched.due_amount,
            paymentMethod: enriched.payment_method,
            profit: enriched.profit,
            items: enriched.items,
            quantity: typeof d.quantity === 'number' ? d.quantity : (enriched.items[0]?.quantity ?? null),
            unit: finalUnit || enriched.items[0]?.unit || 'kg',
            matchedItem: finalItemName || enriched.items[0]?.item_name || null,
            matchedInventoryId: finalItemId || enriched.items[0]?.matchedItemId || null,
            customerName: finalCustName || (actionType === 'expense' ? 'Operating Expense' : 'Walk-in Customer'),
            customerPhone: d.customer_phone || '',
            matchedCustomerId: finalCustId,
            confidence: 99,
            reasoning: d.note || `Matched ${enriched.items.length} item(s)${finalCustId ? ` · Customer [${finalCustName}]` : ''}`
          }
        };
      }
    }
  } catch (err) {
    console.warn('Server-side AI call failed, using smart offline parser:', err);
  }

  const offlineParsed = parseSmartOfflineCommand(rawInput, currentState);
  if (offlineParsed && (offlineParsed.items?.length > 0 || offlineParsed.amount > 0)) {
    const enrichedOffline = enrichCartWithInventoryPricing(offlineParsed, currentState);
    return {
      isOfflineFallback: true,
      source: 'Offline Assistant',
      rawPrompt: rawInput,
      parsed: {
        ...offlineParsed,
        items: enrichedOffline.items,
        amount: enrichedOffline.total_amount || offlineParsed.amount,
        total_amount: enrichedOffline.total_amount || offlineParsed.amount,
        paid_amount: enrichedOffline.paid_amount,
        due_amount: enrichedOffline.due_amount,
        paymentMethod: enrichedOffline.payment_method || offlineParsed.paymentMethod,
        confidence: 88,
        reasoning: offlineParsed.title,
      },
    };
  }
  return parseLocalFallback(rawInput, currentState);
}

// -------------------------------------------------------------
// RECEIPT SCANNER (Gemini Multimodal Vision + Safe Fallback)
// -------------------------------------------------------------

export async function scanReceiptWithGemini(base64Image, mimeType = 'image/jpeg') {
  try {
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'scan_receipt',
        payload: { image: base64Image, mimeType }
      })
    });

    if (res.ok) {
      const json = await res.json();
      if (json.success && !json.fallback && json.data) {
        const d = json.data;
        const lineItems = Array.isArray(d.lineItems) && d.lineItems.length > 0
          ? d.lineItems
          : [{ name: d.item || 'Scanned Items', quantity: parseFloat(d.quantity) || 1, unit: 'pcs', unitPrice: Number(d.amount) || 0, total: Number(d.amount) || 0 }];

        const modelProvider = json.provider || json.source || 'Gemini 3.5 Flash-Lite';
        const mappedItems = lineItems.map((item) => {
          const qty = Number(item.quantity ?? item.qty) || 1;
          const rawTotal = Number(item.total) || 0;
          const unitPrice =
            Number(item.unitPrice) > 0
              ? Number(item.unitPrice)
              : qty > 0 && rawTotal > 0
              ? Math.round((rawTotal / qty) * 100) / 100
              : 0;
          const lineTotal = rawTotal > 0 ? rawTotal : Math.round(qty * unitPrice * 100) / 100;
          return {
            name: item.name || 'Item',
            qty,
            quantity: qty,
            unit: item.unit || 'pcs',
            unitPrice,
            total: lineTotal,
          };
        });

        const sumItems = Math.round(mappedItems.reduce((s, it) => s + (Number(it.total) || 0), 0) * 100) / 100;
        const totalAmount = Number(d.totalAmount ?? d.amount) > 0 ? Number(d.totalAmount ?? d.amount) : sumItems;
        const hasPaid = d.paidAmount !== null && d.paidAmount !== undefined && Number.isFinite(Number(d.paidAmount));
        const hasDue = d.dueAmount !== null && d.dueAmount !== undefined && Number.isFinite(Number(d.dueAmount));
        const paidAmount = hasPaid
          ? Math.max(0, Number(d.paidAmount))
          : hasDue
          ? Math.max(0, totalAmount - Number(d.dueAmount))
          : totalAmount;
        const dueAmount = hasDue
          ? Math.max(0, Number(d.dueAmount))
          : Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);

        return {
          receiptId: `GEMINI-${Math.floor(1000 + Math.random() * 9000)}`,
          vendor: d.vendor || d.customerName || d.customer || '',
          date: new Date().toLocaleDateString('en-GB'),
          transactionType: d.type || 'sale',
          category: d.type === 'expense' ? 'Inventory Restock' : 'Counter Sales',
          customerName: d.customerName || d.customer || '',
          lineItems: mappedItems,
          totalAmount,
          paidAmount,
          dueAmount,
          note: d.note || '',
          confidence: 99,
          provider: modelProvider,
          source: modelProvider
        };
      }
    }
  } catch (err) {
    console.warn('Gemini receipt scan failed:', err);
  }

  throw new Error('Could not extract receipt details. Please check your connection or enter manually.');
}

export async function simulateReceiptScan(presetType = 'wholesale_memo') {
  await new Promise(resolve => setTimeout(resolve, 600));
  return {
    receiptId: `MANUAL-${Math.floor(1000 + Math.random() * 9000)}`,
    vendor: presetType === 'customer_counter_slip' ? 'Counter Sales Entry' : 'Supplier Purchase Entry',
    date: new Date().toLocaleDateString('en-GB'),
    transactionType: presetType === 'customer_counter_slip' ? 'sale' : 'expense',
    category: presetType === 'customer_counter_slip' ? 'Daily Sales' : 'Inventory Restock',
    customerName: presetType === 'customer_counter_slip' ? 'Walk-in Customer' : 'Wholesale Supplier',
    lineItems: [],
    totalAmount: 0,
    confidence: 100,
    source: 'Manual Receipt Template'
  };
}

// -------------------------------------------------------------
// SUPABASE ATOMIC TRANSACTION & INVENTORY MUTATIONS
// -------------------------------------------------------------

export async function confirmTransaction(txData, currentState, userId) {
  if (isDemoUser(userId)) {
    return confirmDemoTransaction(txData, currentState);
  }
  if (!userId || !supabase) {
    throw new Error('Authentication required to save transactions.');
  }

  const nowIso = new Date().toISOString();
  const actionType = String(txData.type || 'sale').trim().toLowerCase();

  // Enrich multi-item cart & calculate profit/totals
  const enriched = enrichCartWithInventoryPricing({ ...txData, type: actionType }, currentState);
  const items = enriched.items;
  const totalAmount = Math.max(0, Number(txData.total_amount ?? txData.amount ?? enriched.total_amount) || 0);
  let paidAmount = Math.max(0, Number(txData.paid_amount ?? enriched.paid_amount) || 0);
  let dueAmount = Math.max(0, Number(txData.due_amount ?? enriched.due_amount) || 0);

  if (actionType === 'sale' && paidAmount === 0 && dueAmount === 0 && totalAmount > 0) {
    paidAmount = totalAmount;
  } else if ((actionType === 'baki_add' || actionType === 'baki') && paidAmount === 0 && dueAmount === 0 && totalAmount > 0) {
    dueAmount = totalAmount;
  }

  let paymentMethod = txData.paymentMethod || txData.payment_method || enriched.payment_method || 'Cash';
  if (paidAmount > 0 && dueAmount > 0) {
    paymentMethod = 'Split';
  } else if (dueAmount > 0 && paidAmount === 0) {
    paymentMethod = 'Baki';
  }

  const itemSummary = items.length > 0
    ? items.map(it => `${it.item_name} (${it.quantity} ${it.unit})`).join(', ')
    : (txData.itemName || txData.matchedItem || txData.title || 'Transaction');

  let message = '';

  // Case-insensitive & whitespace-normalized customer resolver (memory + DB check to avoid duplicates)
  const resolveCustomer = async () => {
    if (txData.matchedCustomerId) {
      const byId = (currentState.customersBaki || []).find(c => c.id === txData.matchedCustomerId);
      if (byId) return byId;
    }
    const cleanName = normalizeCustomerName(txData.customerName || txData.customer_name || '');
    const cleanAddr = normalizeCustomerName(txData.address || '');
    if (!cleanName || ['walk-in customer', 'operating expense', 'wholesale supplier'].includes(cleanName.toLowerCase())) {
      return null;
    }
    const targetLower = cleanName.toLowerCase();
    const addrLower = cleanAddr.toLowerCase();
    const matchesAddress = (custAddr) => {
      const ex = normalizeCustomerName(custAddr || '').toLowerCase();
      if (addrLower && ex && addrLower !== ex) return false;
      if (addrLower && !ex) return false;
      return true;
    };

    const localMatch = (currentState.customersBaki || []).find(
      c => normalizeCustomerName(c.customerName).toLowerCase() === targetLower && matchesAddress(c.address)
    ) || (!addrLower
      ? (currentState.customersBaki || []).find(
          c =>
            c.customerName.toLowerCase().includes(targetLower) ||
            targetLower.includes(c.customerName.toLowerCase().split(' ')[0])
        )
      : null);
    if (localMatch) return localMatch;

    const { data: allCustRows } = await supabase
      .from('customers')
      .select('*')
      .eq('user_id', userId);
    const normalizedDbMatch = (allCustRows || []).find(
      (r) => normalizeCustomerName(r.name).toLowerCase() === targetLower && matchesAddress(r.address)
    );
    return normalizedDbMatch ? mapCustomerRow(normalizedDbMatch) : null;
  };

  // Case-insensitive & synonym-aware inventory resolver for a specific line item
  const resolveLineInventory = async (lineItem) => {
    const localMatch = findInventoryMatch(
      lineItem?.item_name || '',
      lineItem?.matchedItemId || null,
      currentState.inventory || []
    );
    if (localMatch) return localMatch;

    const name = (lineItem?.item_name || '').trim();
    if (!name) return null;

    const { data: dbMatch } = await supabase
      .from('inventory')
      .select('*')
      .eq('user_id', userId)
      .ilike('name', name)
      .maybeSingle();
    return dbMatch ? mapInventoryRow(dbMatch) : null;
  };

  // 1. Baki Payment (Customer clears / pays existing due)
  if (actionType === 'baki_payment') {
    const payAmt = paidAmount > 0 ? paidAmount : totalAmount;
    const cust = await resolveCustomer();
    if (cust) {
      const nextDue = Math.max(0, Number(cust.totalDue || 0) - payAmt);
      const { error: custErr } = await supabase
        .from('customers')
        .update(sanitizePayload('customers', { total_due: nextDue, updated_at: nowIso }))
        .eq('id', cust.id)
        .eq('user_id', userId);
      if (custErr) throw custErr;
      message = `${cust.customerName} paid ${formatTaka(payAmt)}. Remaining due: ${formatTaka(nextDue)}`;
    } else {
      message = `Recorded payment of ${formatTaka(payAmt)} from ${txData.customerName || 'Customer'}`;
    }

    const { error: txErr } = await supabase.from('transactions').insert(
      sanitizePayload('transactions', {
        user_id: userId,
        type: 'sale',
        item_name: 'Baki Payment',
        quantity: null,
        unit: null,
        unit_price: payAmt,
        amount: payAmt,
        paid_amount: payAmt,
        due_amount: 0,
        items: [],
        profit: 0,
        payment_method: paymentMethod === 'Baki' ? 'Cash' : paymentMethod,
        category: 'Baki Settlement',
        status: 'completed',
        customer_id: cust?.id || null,
        customer_name: cust?.customerName || txData.customerName || 'Customer',
        note: `Baki Payment: ${cust?.customerName || txData.customerName || 'Customer'} paid ${formatTaka(payAmt)}`,
      })
    );
    if (txErr) throw txErr;

  // 2. Operating Expense
  } else if (actionType === 'expense') {
    const { error: txErr } = await supabase.from('transactions').insert(
      sanitizePayload('transactions', {
        user_id: userId,
        type: 'expense',
        item_name: itemSummary || 'Shop Expense',
        quantity: items[0]?.quantity ?? null,
        unit: items[0]?.unit || null,
        unit_price: totalAmount,
        amount: totalAmount,
        paid_amount: totalAmount,
        due_amount: 0,
        items,
        profit: 0,
        payment_method: paymentMethod,
        category: txData.category || 'Operating Expense',
        status: 'completed',
        customer_id: null,
        customer_name: txData.customerName || 'Operating Expense',
        note: txData.title || itemSummary || 'Shop Expense',
      })
    );
    if (txErr) throw txErr;
    message = `Expense recorded: ${formatTaka(totalAmount)}`;

  // 3. Restock (Loops through items[], HARD BYPASS matching for NEW_PRODUCT, else strict whole-word match)
  } else if (actionType === 'restock') {
    const forceAllNew = txData.isNewProduct === true || txData.inventoryMode === 'NEW_PRODUCT';
    for (const line of items) {
      const invObj = forceAllNew || line.isNewProduct ? null : await resolveLineInventory(line);
      const lineQty = Math.max(0, Number(line.quantity) || 0);
      const lineUnit = (line.unit || invObj?.unit || 'pcs').trim();
      const baseQty = invObj ? convertToBaseUnit(lineQty, lineUnit, invObj.unit) : lineQty;
      const lineTotal = Number(line.line_total) || 0;
      const explicitBuyPrice = Number(line.buy_price) || 0;
      const explicitSellPrice = Number(line.sell_price) || 0;
      const resolvedBuyPrice = explicitBuyPrice > 0
        ? explicitBuyPrice
        : (lineTotal > 0 && baseQty > 0 ? Math.round((lineTotal / baseQty) * 100) / 100 : 0);

      if (invObj) {
        const nextQty = Math.max(0, Number(invObj.stock || 0) + baseQty);
        const updateFields = { quantity: nextQty, updated_at: nowIso };
        if (resolvedBuyPrice > 0) updateFields.buy_price = resolvedBuyPrice;
        if (explicitSellPrice > 0) updateFields.sell_price = explicitSellPrice;
        const { error: invErr } = await supabase
          .from('inventory')
          .update(sanitizePayload('inventory', updateFields))
          .eq('id', invObj.id)
          .eq('user_id', userId);
        if (invErr) throw invErr;
      } else if (line.item_name) {
        const exactName = line.item_name.trim();
        const { error: invInsertErr } = await supabase
          .from('inventory')
          .insert(
            sanitizePayload('inventory', {
              user_id: userId,
              name: exactName,
              name_en: line.name_en || exactName,
              name_bn: line.name_bn || '',
              category: txData.category || 'Grocery',
              quantity: lineQty,
              unit: lineUnit,
              buy_price: resolvedBuyPrice,
              sell_price: explicitSellPrice,
              low_stock_threshold: 5,
              supplier: txData.supplier || null,
              updated_at: nowIso,
            })
          );
        if (invInsertErr) throw invInsertErr;
      }
    }

    const shouldLogExpense = txData.logPurchaseExpense !== false && totalAmount > 0;
    if (shouldLogExpense) {
      const safePm = paymentMethod === 'Baki' || paymentMethod === 'Baki / Credit' || paymentMethod === 'Split' ? 'Cash' : paymentMethod;
      const { error: txErr } = await supabase.from('transactions').insert(
        sanitizePayload('transactions', {
          user_id: userId,
          type: 'expense',
          item_name: itemSummary || 'Inventory Restock',
          quantity: items.length === 1 ? items[0].quantity : null,
          unit: items.length === 1 ? items[0].unit : null,
          unit_price: items.length === 1 ? (items[0].buy_price || items[0].unit_price) : totalAmount,
          amount: totalAmount,
          paid_amount: totalAmount,
          due_amount: 0,
          items,
          profit: 0,
          payment_method: safePm,
          category: 'Inventory Restock',
          status: 'completed',
          customer_id: null,
          customer_name: txData.supplier || 'Wholesale Supplier',
          note: txData.title || `Restock: ${itemSummary}`,
        })
      );
      if (txErr) throw txErr;
    }
    message = `Added to inventory: ${itemSummary}`;

  // 4. Sale / Baki / Split-Payment Cart
  } else {
    // Deduct every item from inventory using Bangladeshi unit conversion
    for (const line of items) {
      const invObj = await resolveLineInventory(line);
      if (invObj && Number(line.quantity) > 0) {
        const baseQty = convertToBaseUnit(line.quantity, line.unit, invObj.unit);
        const nextQty = Math.max(0, Number((Number(invObj.stock || 0) - baseQty).toFixed(4)));
        const { error: invErr } = await supabase
          .from('inventory')
          .update(sanitizePayload('inventory', { quantity: nextQty, updated_at: nowIso }))
          .eq('id', invObj.id)
          .eq('user_id', userId);
        if (invErr) throw invErr;
      }
    }

    // Handle customer credit when dueAmount > 0 (ALWAYS persist due, even for Walk-in Customer)
    let customerId = null;
    const rawCustName = normalizeCustomerName(txData.customerName || txData.customer_name || '') || 'Walk-in Customer';
    const normalizedPhone = normalizeBdPhone(txData.customerPhone || txData.customer_phone || txData.phone || '');

    if (dueAmount > 0) {
      const existingCust = await resolveCustomer();
      if (existingCust) {
        customerId = existingCust.id;
        const nextDue = Math.max(0, Number(existingCust.totalDue || 0) + dueAmount);
        const { error: custErr } = await supabase
          .from('customers')
          .update(
            sanitizePayload('customers', {
              total_due: nextDue,
              phone: normalizedPhone || existingCust.phone || null,
              notes: itemSummary || existingCust.itemsNote || 'Groceries',
              updated_at: nowIso,
            })
          )
          .eq('id', existingCust.id)
          .eq('user_id', userId);
        if (custErr) throw custErr;
      } else {
        const { data: insertedCust, error: newCustErr } = await supabase
          .from('customers')
          .insert(
            sanitizePayload('customers', {
              user_id: userId,
              name: rawCustName,
              phone: normalizedPhone || null,
              address: txData.address || null,
              notes: itemSummary || 'Groceries',
              total_due: dueAmount,
              updated_at: nowIso,
            })
          )
          .select('id')
          .maybeSingle();
        if (newCustErr) throw newCustErr;
        customerId = insertedCust?.id || null;
      }
    }

    const txTypeForDb = dueAmount > 0 && paidAmount === 0 ? 'baki' : 'sale';
    const { error: txErr } = await supabase.from('transactions').insert(
      sanitizePayload('transactions', {
        user_id: userId,
        type: txTypeForDb,
        item_name: itemSummary || 'Retail Sale',
        quantity: items.length === 1 ? items[0].quantity : null,
        unit: items.length === 1 ? items[0].unit : null,
        unit_price: items.length === 1 ? items[0].unit_price : totalAmount,
        amount: totalAmount,
        paid_amount: paidAmount,
        due_amount: dueAmount,
        items,
        profit: enriched.profit,
        payment_method: paymentMethod,
        category: txData.category || (txTypeForDb === 'baki' ? 'Baki Credit' : 'Retail Sale'),
        status: dueAmount > 0 ? (paidAmount > 0 ? 'partial' : 'unpaid') : 'completed',
        customer_id: customerId,
        customer_name: rawCustName || 'Walk-in Customer',
        note: txData.title || `${txTypeForDb === 'baki' ? 'Baki' : 'Sale'}: ${itemSummary}`,
      })
    );
    if (txErr) throw txErr;

    if (paidAmount > 0 && dueAmount > 0) {
      message = `Split sale saved: ${formatTaka(paidAmount)} paid + ${formatTaka(dueAmount)} due (${rawCustName})`;
    } else if (dueAmount > 0) {
      message = `Recorded ${formatTaka(dueAmount)} due for ${rawCustName || 'Customer'}`;
    } else {
      message = `Sale recorded: ${formatTaka(totalAmount)}`;
    }
  }

  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return {
    success: true,
    state: freshState,
    transaction: freshState?.transactions?.[0] || null,
    message,
  };
}

export async function collectDuePayment(
  { customerId, amount, paymentMethod = 'Cash', note = '' },
  currentState,
  userId
) {
  if (isDemoUser(userId)) {
    return collectDemoDuePayment({ customerId, amount, paymentMethod, note }, currentState);
  }
  if (!userId || !supabase) {
    throw new Error('Authentication required.');
  }

  const customer = (currentState?.customersBaki || []).find((c) => c.id === customerId);
  if (!customer) {
    throw new Error('Customer due record not found.');
  }

  const currentDue = Math.max(0, Number(customer.totalDue) || 0);
  const cleanAmt = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
  if (!Number.isFinite(cleanAmt) || cleanAmt <= 0 || cleanAmt > currentDue + 0.001) {
    throw new Error('Invalid due collection amount.');
  }

  const paidAmount = Math.min(cleanAmt, currentDue);
  const nextDue = Math.max(0, Math.round((currentDue - paidAmount + Number.EPSILON) * 100) / 100);
  const nowIso = new Date().toISOString();

  const { error: custErr } = await supabase
    .from('customers')
    .update(
      sanitizePayload('customers', {
        total_due: nextDue,
        updated_at: nowIso,
      })
    )
    .eq('id', customerId)
    .eq('user_id', userId);
  if (custErr) throw custErr;

  const cleanNote = String(note || '').trim();
  const txNote = cleanNote
    ? `Baki Payment: ${customer.customerName} (${cleanNote})`
    : nextDue === 0
    ? `Baki Cleared: ${customer.customerName}`
    : `Baki Payment: ${customer.customerName} paid ${formatTaka(paidAmount)}`;

  const { error: txErr } = await supabase.from('transactions').insert(
    sanitizePayload('transactions', {
      user_id: userId,
      type: 'sale',
      item_name: 'Baki Payment',
      quantity: null,
      unit: null,
      unit_price: paidAmount,
      amount: paidAmount,
      paid_amount: paidAmount,
      due_amount: 0,
      items: [],
      profit: 0,
      payment_method: paymentMethod || 'Cash',
      category: 'Baki Settlement',
      status: 'completed',
      customer_id: customerId,
      customer_name: customer.customerName,
      note: txNote,
    })
  );
  if (txErr) throw txErr;

  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return {
    success: true,
    state: freshState,
    paidAmount,
    remainingDue: nextDue,
    transaction: freshState?.transactions?.[0] || null,
    message: `${customer.customerName} paid ${formatTaka(paidAmount)}.`,
  };
}

export async function markBakiPaid(bakiId, currentState, userId) {
  if (isDemoUser(userId)) {
    return markDemoBakiPaid(bakiId, currentState);
  }
  if (!userId || !supabase) {
    throw new Error('Authentication required.');
  }

  const customer = (currentState.customersBaki || []).find(c => c.id === bakiId);
  if (!customer) {
    throw new Error('Customer due record not found');
  }

  const paidAmount = Math.max(0, Number(customer.totalDue) || 0);
  const nowIso = new Date().toISOString();

  const { error: custErr } = await supabase
    .from('customers')
    .update(
      sanitizePayload('customers', {
        total_due: 0,
        updated_at: nowIso,
      })
    )
    .eq('id', bakiId)
    .eq('user_id', userId);
  if (custErr) throw custErr;

  const { error: txErr } = await supabase
    .from('transactions')
    .insert(
      sanitizePayload('transactions', {
        user_id: userId,
        type: 'sale',
        item_name: 'Baki Settlement',
        quantity: null,
        unit: null,
        unit_price: paidAmount,
        amount: paidAmount,
        profit: 0,
        payment_method: 'Cash',
        category: 'Baki Settlement',
        status: 'completed',
        customer_id: bakiId,
        customer_name: customer.customerName,
        note: `Baki Cleared: ${customer.customerName}`,
      })
    );
  if (txErr) throw txErr;

  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return {
    success: true,
    state: freshState,
    transaction: freshState?.transactions?.[0] || null,
    message: `${customer.customerName} cleared ${formatTaka(paidAmount)} due.`,
  };
}

export async function updateInventoryStock(itemId, newStockCount, userId, currentState = null) {
  if (isDemoUser(userId)) {
    return adjustDemoInventoryStock(itemId, newStockCount, { decreaseMode: 'correction' }, currentState);
  }
  if (!userId || !supabase) throw new Error('Authentication required.');
  const safeStock = Math.max(0, Number(newStockCount) || 0);
  const { error } = await supabase
    .from('inventory')
    .update(
      sanitizePayload('inventory', {
        quantity: safeStock,
        updated_at: new Date().toISOString(),
      })
    )
    .eq('id', itemId)
    .eq('user_id', userId);
  if (error) throw error;
  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return freshState;
}

/**
 * Smart Inventory Stock Adjustment with Financial Ledger Synchronization:
 * - Increase (+delta): optionally records an Inventory Restock expense in transactions.
 * - Decrease (-delta): supports 'cash_sale' (records Cash Sale + profit), 'damage', or 'correction'.
 */
export async function adjustInventoryStock(item, newStockCount, options = {}, userId, currentState = null) {
  if (isDemoUser(userId)) {
    return adjustDemoInventoryStock(item, newStockCount, options, currentState);
  }
  if (!userId || !supabase) throw new Error('Authentication required.');
  if (!item?.id) throw new Error('Inventory item is required.');

  const nowIso = new Date().toISOString();
  const prevStock = Math.max(0, Number(item.stock ?? item.quantity) || 0);
  const safeNewStock = Math.max(0, Math.round((Number(newStockCount) + Number.EPSILON) * 1000) / 1000);
  const delta = Math.round((safeNewStock - prevStock + Number.EPSILON) * 1000) / 1000;

  const updateFields = {
    quantity: safeNewStock,
    updated_at: nowIso,
  };
  const hasNewPrice =
    options?.newPrice !== undefined &&
    options?.newPrice !== null &&
    Number.isFinite(Number(options.newPrice)) &&
    Number(options.newPrice) >= 0;
  if (hasNewPrice) {
    updateFields.sell_price = Math.round((Number(options.newPrice) + Number.EPSILON) * 100) / 100;
  }

  const { error: invErr } = await supabase
    .from('inventory')
    .update(sanitizePayload('inventory', updateFields))
    .eq('id', item.id)
    .eq('user_id', userId);
  if (invErr) throw invErr;

  const itemUnit = item.unit || 'pcs';
  const displayNameBn = item.nameBn || item.name_bn || item.name || 'Product';

  if (delta > 0 && options.recordExpense) {
    const purchaseCost = Math.max(0, Math.round((Number(options.purchaseCost) + Number.EPSILON) * 100) / 100);
    if (purchaseCost > 0) {
      const unitBuy = Math.round((purchaseCost / delta) * 100) / 100;
      const { error: expErr } = await supabase.from('transactions').insert(
        sanitizePayload('transactions', {
          user_id: userId,
          type: 'expense',
          item_name: item.name,
          quantity: delta,
          unit: itemUnit,
          unit_price: unitBuy,
          amount: purchaseCost,
          paid_amount: purchaseCost,
          due_amount: 0,
          items: [
            {
              matchedItemId: item.id,
              item_name: item.name,
              name_en: item.nameEn || item.name_en || item.name,
              name_bn: item.nameBn || item.name_bn || '',
              quantity: delta,
              unit: itemUnit,
              unit_price: unitBuy,
              line_total: purchaseCost,
            },
          ],
          profit: 0,
          payment_method: 'Cash',
          category: 'Inventory Restock',
          status: 'completed',
          customer_id: null,
          customer_name: item.supplier || 'Wholesale Supplier',
          note: `স্টক ক্রয়: ${displayNameBn} (+${delta} ${itemUnit})`,
        })
      );
      if (expErr) throw expErr;
    }
  } else if (delta < 0 && options.decreaseMode === 'cash_sale') {
    const removedQty = Math.abs(delta);
    const unitSell = Math.max(0, Number(options.unitPrice ?? item.sellingPrice ?? item.sell_price) || 0);
    const saleAmount = Math.max(0, Math.round((removedQty * unitSell + Number.EPSILON) * 100) / 100);
    const unitCost = Math.max(0, Number(item.costPrice ?? item.buy_price) || 0);
    const profit = unitCost > 0
      ? Math.round(((unitSell - unitCost) * removedQty + Number.EPSILON) * 100) / 100
      : 0;

    const { error: saleErr } = await supabase.from('transactions').insert(
      sanitizePayload('transactions', {
        user_id: userId,
        type: 'sale',
        item_name: `${item.name} (${removedQty} ${itemUnit})`,
        quantity: removedQty,
        unit: itemUnit,
        unit_price: unitSell,
        amount: saleAmount,
        paid_amount: saleAmount,
        due_amount: 0,
        items: [
          {
            matchedItemId: item.id,
            item_name: item.name,
            name_en: item.nameEn || item.name_en || item.name,
            name_bn: item.nameBn || item.name_bn || '',
            quantity: removedQty,
            unit: itemUnit,
            unit_price: unitSell,
            buy_price: unitCost,
            line_total: saleAmount,
          },
        ],
        profit,
        payment_method: 'Cash',
        category: 'Retail Sale',
        status: 'completed',
        customer_id: null,
        customer_name: 'Walk-in Customer',
        note: `Sale: ${item.name} (${removedQty} ${itemUnit})`,
      })
    );
    if (saleErr) throw saleErr;
  }

  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return freshState;
}

/**
 * Deletes a transaction and automatically rolls back affected inventory stock & customer dues.
 * - Sale / Baki: restores sold item quantities to inventory (+qty) and subtracts unpaid due from customer (clamped >= 0).
 * - Due Collection (Baki Payment / Settlement): restores collected amount back to customer's due balance.
 */
export async function deleteTransactionWithRollback(txId, currentState, userId) {
  if (isDemoUser(userId)) {
    return deleteDemoTransactionWithRollback(txId, currentState);
  }
  if (!userId || !supabase) throw new Error('Authentication required.');
  if (!txId) throw new Error('Transaction ID is required.');

  let tx = (currentState?.transactions || []).find((t) => t.id === txId);
  if (!tx) {
    const { data: row, error: fetchErr } = await supabase
      .from('transactions')
      .select('*')
      .eq('id', txId)
      .eq('user_id', userId)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!row) throw new Error('Transaction not found.');
    tx = mapTransactionRow(row);
  }

  const nowIso = new Date().toISOString();
  const isSettlement =
    tx.type === 'baki_payment' ||
    tx.category === 'Baki Settlement' ||
    String(tx.itemName || '').toLowerCase() === 'baki payment' ||
    String(tx.itemName || '').toLowerCase() === 'baki settlement' ||
    String(tx.note || '').startsWith('Baki Payment:') ||
    String(tx.note || '').startsWith('Baki Cleared:');

  const findCustomerForTx = async () => {
    const custId = tx.customerId || tx.customer_id;
    const localList = currentState?.customersBaki || [];
    if (custId) {
      const byId = localList.find((c) => c.id === custId);
      if (byId) return byId;
      const { data: dbById } = await supabase
        .from('customers')
        .select('*')
        .eq('id', custId)
        .eq('user_id', userId)
        .maybeSingle();
      if (dbById) return mapCustomerRow(dbById);
    }

    const cleanName = normalizeCustomerName(tx.customer || tx.customer_name || '');
    const lower = cleanName.toLowerCase();
    if (!cleanName || ['walk-in customer', 'operating expense', 'wholesale supplier'].includes(lower)) {
      return null;
    }

    const byName = localList.find(
      (c) => normalizeCustomerName(c.customerName).toLowerCase() === lower
    );
    if (byName) return byName;

    const { data: allCust } = await supabase
      .from('customers')
      .select('*')
      .eq('user_id', userId);
    const dbMatch = (allCust || []).find(
      (c) => normalizeCustomerName(c.name).toLowerCase() === lower
    );
    return dbMatch ? mapCustomerRow(dbMatch) : null;
  };

  if (isSettlement) {
    const collectedAmt = Math.max(0, Number(tx.paidAmount ?? tx.amount) || 0);
    if (collectedAmt > 0) {
      const cust = await findCustomerForTx();
      if (cust) {
        const nextDue = Math.max(
          0,
          Math.round((Number(cust.totalDue || 0) + collectedAmt + Number.EPSILON) * 100) / 100
        );
        const { error: custErr } = await supabase
          .from('customers')
          .update(sanitizePayload('customers', { total_due: nextDue, updated_at: nowIso }))
          .eq('id', cust.id)
          .eq('user_id', userId);
        if (custErr) throw custErr;
      }
    }
  } else if (tx.type === 'sale' || tx.type === 'baki') {
    // 1. Restore sold item quantities back to inventory (+qty)
    const lineItems =
      Array.isArray(tx.items) && tx.items.length > 0
        ? tx.items
        : tx.itemName && Number(tx.quantity) > 0
        ? [{ item_name: tx.itemName, quantity: tx.quantity, unit: tx.unit }]
        : [];

    for (const line of lineItems) {
      const qty = Math.max(0, Number(line?.quantity) || 0);
      if (qty <= 0) continue;

      let invObj = findInventoryMatch(
        line.item_name || '',
        line.matchedItemId || null,
        currentState?.inventory || []
      );
      if (!invObj && line.item_name) {
        const { data: dbInv } = await supabase
          .from('inventory')
          .select('*')
          .eq('user_id', userId)
          .ilike('name', String(line.item_name).trim())
          .maybeSingle();
        if (dbInv) invObj = mapInventoryRow(dbInv);
      }

      if (invObj) {
        const baseQty = convertToBaseUnit(qty, line.unit || invObj.unit, invObj.unit);
        const currentStock = Math.max(0, Number(invObj.stock) || 0);
        const nextStock = Math.max(
          0,
          Math.round((currentStock + baseQty + Number.EPSILON) * 10000) / 10000
        );
        const { error: invErr } = await supabase
          .from('inventory')
          .update(sanitizePayload('inventory', { quantity: nextStock, updated_at: nowIso }))
          .eq('id', invObj.id)
          .eq('user_id', userId);
        if (invErr) throw invErr;
      }
    }

    // 2. Roll back unpaid due from customer's balance (clamped >= 0)
    const unpaidDue =
      tx.dueAmount !== null && tx.dueAmount !== undefined
        ? Math.max(0, Number(tx.dueAmount) || 0)
        : tx.type === 'baki'
        ? Math.max(0, Number(tx.amount) || 0)
        : 0;

    if (unpaidDue > 0) {
      const cust = await findCustomerForTx();
      if (cust) {
        const nextDue = Math.max(
          0,
          Math.round((Number(cust.totalDue || 0) - unpaidDue + Number.EPSILON) * 100) / 100
        );
        const { error: custErr } = await supabase
          .from('customers')
          .update(sanitizePayload('customers', { total_due: nextDue, updated_at: nowIso }))
          .eq('id', cust.id)
          .eq('user_id', userId);
        if (custErr) throw custErr;
      }
    }
  }

  const { error: delErr } = await supabase
    .from('transactions')
    .delete()
    .eq('id', txId)
    .eq('user_id', userId);
  if (delErr) throw delErr;

  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return { success: true, state: freshState, deletedTx: tx };
}

export async function updateCustomerPhone(customerId, phone, userId, currentState = null) {
  if (isDemoUser(userId)) {
    return updateDemoCustomerPhone(customerId, phone, currentState);
  }
  if (!userId || !supabase) throw new Error('Authentication required.');
  if (!customerId) throw new Error('Customer ID is required.');
  const cleanPhone = normalizeBdPhone(phone);
  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('customers')
    .update(
      sanitizePayload('customers', {
        phone: cleanPhone || null,
        updated_at: nowIso,
      })
    )
    .eq('id', customerId)
    .eq('user_id', userId);
  if (error) throw error;
  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return freshState;
}

export async function deleteCustomerDue(customerId, userId, currentState = null) {
  if (isDemoUser(userId)) {
    return deleteDemoCustomerDue(customerId, currentState);
  }
  if (!userId || !supabase) throw new Error('Authentication required.');
  if (!customerId) throw new Error('Customer ID is required.');
  const { error } = await supabase
    .from('customers')
    .delete()
    .eq('id', customerId)
    .eq('user_id', userId);
  if (error) throw error;
  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return freshState;
}

export async function addInventoryItem(itemData, userId, currentState = null) {
  if (isDemoUser(userId)) {
    return addDemoInventoryItem(itemData, currentState);
  }
  if (!userId || !supabase) throw new Error('Authentication required.');
  const cleanName = (itemData.name || '').trim();
  if (!cleanName) throw new Error('Product name is required.');

  // Resolve dual EN/BN names cleanly
  let nameEn = String(itemData.nameEn || itemData.name_en || '').trim();
  let nameBn = String(itemData.nameBn || itemData.name_bn || '').trim();
  if (!nameEn && hasLatinLetters(cleanName)) nameEn = cleanName;
  if (!nameBn && hasBengaliLetters(cleanName)) nameBn = cleanName;
  if (!nameBn && nameEn) {
    const dict = resolveWithDictionary(nameEn, 'bn');
    if (dict.exact && dict.resolved) nameBn = dict.resolved;
  }
  if (!nameEn && nameBn) {
    const dict = resolveWithDictionary(nameBn, 'en');
    if (dict.exact && dict.resolved) nameEn = dict.resolved;
  }

  const nowIso = new Date().toISOString();
  const addedQty = Math.max(0, Number(itemData.stock) || 0);

  // Case-insensitive check to avoid duplicate inventory rows
  const { data: existing } = await supabase
    .from('inventory')
    .select('*')
    .eq('user_id', userId)
    .ilike('name', cleanName)
    .maybeSingle();

  if (existing) {
    const updateBody = sanitizePayload('inventory', {
      quantity: Math.max(0, Number(existing.quantity || 0) + addedQty),
      buy_price: itemData.costPrice ? Number(itemData.costPrice) : existing.buy_price,
      sell_price: itemData.sellingPrice ? Number(itemData.sellingPrice) : existing.sell_price,
      name_en: nameEn || existing.name_en || undefined,
      name_bn: nameBn || existing.name_bn || undefined,
      updated_at: nowIso,
    });
    const { error: updateErr } = await supabase
      .from('inventory')
      .update(updateBody)
      .eq('id', existing.id)
      .eq('user_id', userId);
    if (updateErr) {
      // Fallback if name_en/name_bn columns are not yet on table
      delete updateBody.name_en;
      delete updateBody.name_bn;
      const { error: retryErr } = await supabase
        .from('inventory')
        .update(updateBody)
        .eq('id', existing.id)
        .eq('user_id', userId);
      if (retryErr) throw retryErr;
    }
  } else {
    const insertBody = sanitizePayload('inventory', {
      user_id: userId,
      name: nameEn || cleanName,
      name_en: nameEn || undefined,
      name_bn: nameBn || undefined,
      category: itemData.category || 'General',
      quantity: addedQty,
      unit: itemData.unit || 'pcs',
      buy_price: Math.max(0, Number(itemData.costPrice) || 0),
      sell_price: Math.max(0, Number(itemData.sellingPrice) || 0),
      low_stock_threshold: Math.max(0, Number(itemData.lowStockThreshold) || 5),
      supplier: itemData.supplier || null,
      updated_at: nowIso,
    });
    const { error } = await supabase.from('inventory').insert(insertBody);
    if (error) {
      delete insertBody.name_en;
      delete insertBody.name_bn;
      const { error: retryErr } = await supabase.from('inventory').insert(insertBody);
      if (retryErr) throw retryErr;
    }
  }

  const initialExpenseAmt = Math.max(
    0,
    Math.round((Number(itemData.initialExpenseAmount) + Number.EPSILON) * 100) / 100
  );
  if (itemData.recordInitialExpense && initialExpenseAmt > 0 && addedQty > 0) {
    const unitBuy = Math.round((initialExpenseAmt / addedQty) * 100) / 100;
    const { error: expErr } = await supabase.from('transactions').insert(
      sanitizePayload('transactions', {
        user_id: userId,
        type: 'expense',
        item_name: nameEn || cleanName,
        quantity: addedQty,
        unit: itemData.unit || 'pcs',
        unit_price: unitBuy,
        amount: initialExpenseAmt,
        paid_amount: initialExpenseAmt,
        due_amount: 0,
        items: [
          {
            item_name: nameEn || cleanName,
            name_en: nameEn || cleanName,
            name_bn: nameBn || '',
            quantity: addedQty,
            unit: itemData.unit || 'pcs',
            unit_price: unitBuy,
            line_total: initialExpenseAmt,
          },
        ],
        profit: 0,
        payment_method: 'Cash',
        category: 'Inventory Restock',
        status: 'completed',
        customer_id: null,
        customer_name: itemData.supplier || 'Wholesale Supplier',
        note: `স্টক ক্রয়: ${nameBn || nameEn || cleanName} (+${addedQty} ${itemData.unit || 'pcs'})`,
      })
    );
    if (expErr) throw expErr;
  }

  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return freshState;
}

// -------------------------------------------------------------
// DYNAMIC AI BUSINESS INSIGHTS (Gemini / Groq + Local Fallback)
// -------------------------------------------------------------

export async function getLiveGeminiInsights(state) {
  if (!state || (state.transactions.length === 0 && state.inventory.length === 0 && state.customersBaki.length === 0)) {
    return generateBusinessInsights(state);
  }

  try {
    const todaySales = state.weeklyTrends[state.weeklyTrends.length - 1]?.sales || 0;
    const todayExpenses = state.weeklyTrends[state.weeklyTrends.length - 1]?.expenses || 0;
    const totalBaki = state.customersBaki.reduce((sum, c) => sum + (c.totalDue || 0), 0);
    const lowStockItems = state.inventory
      .filter(i => i.stock <= i.lowStockThreshold)
      .map(i => `${i.name} (${i.stock} ${i.unit})`);

    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'generate_insights',
        payload: {
          summary: {
            todaySales,
            todayExpenses,
            totalBaki,
            debtorCount: state.customersBaki.filter(c => c.totalDue > 0).length,
            lowStockItems
          }
        }
      })
    });

    if (res.ok) {
      const json = await res.json();
      if (json.success && !json.fallback && Array.isArray(json.data) && json.data.length > 0) {
        return json.data;
      }
    }
  } catch (err) {
    console.warn('AI insights call failed, using local insights:', err);
  }

  return generateBusinessInsights(state);
}

export function generateBusinessInsights(state) {
  if (!state) return [];
  const insights = [];

  const lowStockItems = (state.inventory || []).filter(i => i.stock <= i.lowStockThreshold);
  if (lowStockItems.length > 0) {
    const itemNames = lowStockItems.map(i => `${i.name} (${i.stock} ${i.unit})`).join(', ');
    insights.push({
      id: 'insight-stock',
      type: 'warning',
      title: `${lowStockItems.length} Products Low on Stock`,
      desc: `Reorder needed: ${itemNames}.`,
      actionText: 'Inventory'
    });
  }

  const totalDue = (state.customersBaki || []).reduce((sum, c) => sum + (c.totalDue || 0), 0);
  if (totalDue > 0) {
    const topDebtor = [...state.customersBaki].sort((a, b) => b.totalDue - a.totalDue)[0];
    insights.push({
      id: 'insight-baki',
      type: 'tip',
      title: `Pending Baki (${formatTaka(totalDue)})`,
      desc: topDebtor
        ? `Top customer due: ${topDebtor.customerName} (${formatTaka(topDebtor.totalDue)}).`
        : `Track and collect outstanding dues.`,
      actionText: 'Baki List'
    });
  }

  const todaySales = state.weeklyTrends?.[state.weeklyTrends.length - 1]?.sales || 0;
  if (todaySales > 0) {
    insights.push({
      id: 'insight-sales',
      type: 'success',
      title: "Today's Revenue",
      desc: `Today's recorded sales reached ${formatTaka(todaySales)}.`,
      actionText: 'Transactions'
    });
  } else if (insights.length === 0) {
    insights.push({
      id: 'insight-welcome',
      type: 'success',
      title: 'Your Shop is Ready',
      desc: 'Tap the microphone or type a sale, expense, or Baki command above to record your first entry.',
      actionText: 'Add Inventory'
    });
  }

  return insights;
}

// -------------------------------------------------------------
// "ASK YOUR SHOP" AI Q&A (Hybrid Retrieval + Multi-Model AI)
// -------------------------------------------------------------

export async function askShopQuestion(question, state) {
  if (!question || !question.trim()) {
    throw new Error('No question provided');
  }

  const retrievedContext = hybridRetrieve(question, state);

  try {
    const res = await fetchWithTimeout('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'shop_qa',
        payload: {
          question: question.trim(),
          retrievedContext
        }
      })
    }, 25000);

    if (res.ok) {
      const json = await res.json();
      if (json.success && !json.fallback && json.data) {
        const modelProvider = json.provider || json.source || 'Qwen 3.8 27B (Groq)';
        return {
          success: true,
          isOfflineFallback: false,
          provider: modelProvider,
          source: modelProvider,
          answer: json.data.answer,
          answerBn: json.data.answerBn,
          keyMetric: json.data.keyMetric,
          intent: json.data.intent || retrievedContext.primaryIntent,
          retrievedContext
        };
      }
    }
  } catch (err) {
    console.warn('AI Shop Q&A failed, falling back to local hybrid answer:', err);
  }

  return generateDeterministicQaAnswer(question, retrievedContext);
}

function generateDeterministicQaAnswer(question, retrievedContext) {
  const { primaryIntent, metricsSummary, relevantBaki, relevantInventory } = retrievedContext;

  if (primaryIntent === 'baki') {
    const topDebtor = relevantBaki[0];
    if (topDebtor) {
      return {
        success: true,
        source: 'Hybrid Retrieval Engine (Local)',
        answer: `The customer with the highest outstanding due is ${topDebtor.customerName} with ${formatTaka(topDebtor.totalDue)}. Total store dues are ${formatTaka(metricsSummary.totalStoreBaki)} across ${metricsSummary.pendingDebtorCount} customers.`,
        answerBn: `সবচেয়ে বেশি বাকি রয়েছে ${topDebtor.customerNameBn || topDebtor.customerName}-এর কাছে: ${formatTaka(topDebtor.totalDue)}। মোট বাকি ${formatTaka(metricsSummary.totalStoreBaki)}।`,
        keyMetric: `${formatTaka(topDebtor.totalDue)} Due (${topDebtor.customerName})`,
        intent: 'baki',
        retrievedContext
      };
    }
    return {
      success: true,
      source: 'Hybrid Retrieval Engine (Local)',
      answer: `Total customer dues are currently ${formatTaka(metricsSummary.totalStoreBaki)}.`,
      answerBn: `দোকানের বর্তমান মোট বাকি ${formatTaka(metricsSummary.totalStoreBaki)}।`,
      keyMetric: `${formatTaka(metricsSummary.totalStoreBaki)} Total Due`,
      intent: 'baki',
      retrievedContext
    };
  }

  if (primaryIntent === 'inventory') {
    if (relevantInventory.length > 0) {
      const itemsList = relevantInventory.map(i => `${i.name} (${i.stock} ${i.unit})`).join(', ');
      return {
        success: true,
        source: 'Hybrid Retrieval Engine (Local)',
        answer: `There are ${relevantInventory.length} products with stock below threshold: ${itemsList}.`,
        answerBn: `বর্তমানে ${relevantInventory.length}টি পণ্যের স্টক কম: ${itemsList}। দ্রুত পাইকারি অর্ডার করা প্রয়োজন।`,
        keyMetric: `${relevantInventory.length} Items Low Stock`,
        intent: 'inventory',
        retrievedContext
      };
    }
    return {
      success: true,
      source: 'Hybrid Retrieval Engine (Local)',
      answer: `All catalog products are currently above their minimum stock thresholds.`,
      answerBn: `সব পণ্যের পর্যাপ্ত স্টক আছে, কোনো ঘাটতি নেই।`,
      keyMetric: `Stock Healthy`,
      intent: 'inventory',
      retrievedContext
    };
  }

  if (primaryIntent === 'finance') {
    return {
      success: true,
      source: 'Hybrid Retrieval Engine (Local)',
      answer: `Today's net profit is ${formatTaka(metricsSummary.todayNetProfit)} (Sales: ${formatTaka(metricsSummary.todaySales)} minus Expenses: ${formatTaka(metricsSummary.todayExpenses)}).`,
      answerBn: `আজকের নিট লাভ ${formatTaka(metricsSummary.todayNetProfit)} (বিক্রি ${formatTaka(metricsSummary.todaySales)} এবং খরচ ${formatTaka(metricsSummary.todayExpenses)})।`,
      keyMetric: `${formatTaka(metricsSummary.todayNetProfit)} Net Profit`,
      intent: 'finance',
      retrievedContext
    };
  }

  return {
    success: true,
    source: 'Hybrid Retrieval Engine (Local)',
    answer: `Today's shop balance: Sales ${formatTaka(metricsSummary.todaySales)}, Expenses ${formatTaka(metricsSummary.todayExpenses)}, Total Baki ${formatTaka(metricsSummary.totalStoreBaki)}.`,
    answerBn: `আজকের হিসাব: মোট বিক্রি ${formatTaka(metricsSummary.todaySales)}, খরচ ${formatTaka(metricsSummary.todayExpenses)}, মোট বাকি ${formatTaka(metricsSummary.totalStoreBaki)}।`,
    keyMetric: `${formatTaka(metricsSummary.todaySales)} Sales`,
    intent: 'general',
    retrievedContext
  };
}

// -------------------------------------------------------------
// FULL-PAGE SMART ASSISTANT CHATBOT (Multi-Model + Hybrid Context)
// -------------------------------------------------------------

export async function sendAssistantChat({
  message,
  history = [],
  state,
  shopProfile = null,
  lang = 'en',
  signal = undefined,
}) {
  if (!message || !message.trim()) {
    throw new Error('Message cannot be empty');
  }

  const currentState = state || createEmptyDokanState();
  const retrieved = hybridRetrieve(message, currentState);

  const resolvedShopName = shopProfile?.shop_name || currentState.shopInfo?.name || 'My Dokan';
  const resolvedOwnerName = shopProfile?.owner_name || currentState.shopInfo?.proprietor || '';
  const resolvedShopType = shopProfile?.shop_type || 'Grocery';

  const shopContext = {
    shop: {
      name: resolvedShopName,
      shop_name: resolvedShopName,
      shop_type: resolvedShopType,
      owner: resolvedOwnerName,
      owner_name: resolvedOwnerName,
    },
    dateAnchors: getBDDateAnchors(),
    dailyTotals: buildBDDailyTotals(currentState.transactions || [], 30),
    metricsSummary: retrieved.metricsSummary,
    inventory: (currentState.inventory || []).slice(0, 60).map(i => ({
      id: i.id,
      name: i.name,
      name_en: i.nameEn || i.name_en || i.name,
      name_bn: i.nameBn || i.name_bn || '',
      category: i.category,
      stock: i.stock,
      unit: i.unit,
      sell_price: i.sellingPrice,
      buy_price: i.costPrice,
      low_stock_threshold: i.lowStockThreshold,
    })),
    dues: (currentState.customersBaki || []).slice(0, 60).map(c => ({
      id: c.id,
      customerName: c.customerName,
      name: c.customerName,
      amount: c.totalDue,
      total_due: c.totalDue,
      phone: c.phone || '',
    })),
    customers: (currentState.customersBaki || []).slice(0, 60).map(c => ({
      id: c.id,
      name: c.customerName,
      address: c.address || '',
      total_due: c.totalDue,
      phone: c.phone || '',
    })),
    recentTransactions: (currentState.transactions || []).slice(0, 45).map(tx => ({
      date: getTxBDDateKey(tx),
      type: tx.type,
      itemName: tx.itemName || '',
      item_name: tx.itemName || '',
      items: Array.isArray(tx.items)
        ? tx.items.map(it => ({
            item_name: it?.item_name || '',
            name_bn: it?.name_bn || '',
            quantity: it?.quantity ?? null,
            unit: it?.unit || '',
            line_total: it?.line_total ?? 0,
          }))
        : [],
      quantity: tx.quantity ?? null,
      unit: tx.unit || '',
      amount: Number(tx.amount) || 0,
      paidAmount: tx.paidAmount ?? null,
      dueAmount: tx.dueAmount ?? null,
      paymentMethod: tx.paymentMethod || 'Cash',
      customerName: tx.customer || 'Walk-in Customer',
      customer_name: tx.customer || 'Walk-in Customer',
      note: tx.note || tx.description || '',
    })),
  };

  // Attach Supabase access token when signed in so backend can verify caller identity
  const headers = { 'Content-Type': 'application/json' };
  try {
    if (supabase) {
      const { data: sessData } = await supabase.auth.getSession();
      const accessToken = sessData?.session?.access_token;
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
    }
  } catch {
    // non-fatal for Demo Mode
  }

  const offlineAnswer = () => {
    const lower = normalizeBengaliNumerals(message.toLowerCase());
    const looksLikeAction =
      /\d/.test(lower) &&
      !/(transact|transist|tranzact|history|list|hisab|ki ki|who bought|who paid|ke kinse|lav|labh|low stock|stock|বাকি কত|লেনদেন|কী কী)/i.test(lower) &&
      /(bikri|bechlam|sold|sale|baki|due|khoroch|expense|bill|restock|kinlam|shodh|joma|বিক্রি|বাকি|খরচ|কিনলাম|শোধ|জমা|টাকা|taka|tk)/i.test(lower);

    if (looksLikeAction) {
      const p = parseSmartOfflineCommand(message, currentState);
      const offlineLabel = lang === 'bn' ? 'অফলাইন সহায়ক' : 'Offline Assistant';
      return {
        success: true,
        isOfflineFallback: true,
        provider: 'offline',
        modelUsed: offlineLabel,
        mode: 'action',
        reply:
          lang === 'bn'
            ? 'অফলাইনে হিসাবটি প্রস্তুত করা হয়েছে। সেভ করার আগে যাচাই ও নিশ্চিত করুন:'
            : 'I parsed your entry offline. Please review and confirm before saving:',
        proposedAction: {
          ...p,
          item_name: p.matchedItem || p.title,
          payment_method: p.type === 'baki_add' ? 'Baki / Credit' : 'Cash',
          customer_name: p.customerName,
          note: p.title,
        },
      };
    }

    const smart = generateSmartOfflineAnswer(message, currentState, lang);
    return {
      success: true,
      isOfflineFallback: true,
      provider: 'offline',
      modelUsed: smart.modelUsed,
      mode: 'answer',
      reply: smart.reply,
      proposedAction: null,
    };
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return offlineAnswer();
  }

  try {
    const res = await fetchWithTimeout('/api/gemini', {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        action: 'assistant_chat',
        payload: {
          message: message.trim(),
          history: history.slice(-6).map(m => ({ role: m.role, content: m.content })),
          shopContext,
          lang,
        },
      }),
    }, 25000);

    if (res.ok) {
      const json = await res.json();
      if (json.success && !json.fallback && json.data) {
        let proposed = json.data.proposedAction || null;
        if (json.data.mode === 'action' && proposed) {
          const chatInvMode = detectInventoryIntent(message) || proposed.inventoryMode || (proposed.isNewProduct ? 'NEW_PRODUCT' : null);
          const chatForceNew = chatInvMode === 'NEW_PRODUCT';
          const effectiveProposed = chatInvMode
            ? {
                ...proposed,
                type: 'restock',
                inventoryMode: chatInvMode,
                isNewProduct: chatForceNew,
                matchedItemId: chatForceNew ? null : proposed.matchedItemId,
              }
            : proposed;
          const enriched = enrichCartWithInventoryPricing(effectiveProposed, currentState);
          proposed = {
            ...effectiveProposed,
            items: enriched.items,
            total_amount: enriched.total_amount,
            amount: enriched.total_amount,
            paid_amount: enriched.paid_amount,
            due_amount: enriched.due_amount,
            payment_method: enriched.payment_method,
            profit: enriched.profit,
          };
        }
        return {
          success: true,
          isOfflineFallback: false,
          provider: json.provider || json.source || '',
          modelUsed: json.modelUsed || '',
          mode: json.data.mode || 'answer',
          reply: json.data.reply || '',
          proposedAction: proposed,
        };
      }
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    console.warn('assistant_chat request failed, using Smart Offline Assistant:', err);
  }

  return offlineAnswer();
}

// -------------------------------------------------------------
// 1-CLICK CSV EXPORT WITH UTF-8 BOM (\uFEFF) FOR EXCEL/SHEETS
// -------------------------------------------------------------

export function exportToCsvWithBom(filename, csvContent) {
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

export function exportTransactionsCsv(transactions) {
  const headers = 'Transaction ID,Type,Description,Customer,Payment Method,Amount (BDT),Date Time\n';
  const rows = transactions.map(t => {
    const desc = (t.description || '').replace(/"/g, '""');
    const cust = (t.customer || '').replace(/"/g, '""');
    const time = (t.timestamp || '').replace(/"/g, '""');
    return `"${t.id}","${t.type}","${desc}","${cust}","${t.paymentMethod || 'Cash'}","${t.amount}","${time}"`;
  }).join('\n');
  exportToCsvWithBom('dokan-helper-transactions.csv', headers + rows);
}

export function exportInventoryCsv(inventory) {
  const headers = 'SKU,Product Name,Category,Current Stock,Unit,Buy Price (BDT),Sell Price (BDT),Inventory Value (BDT),Status\n';
  const rows = inventory.map(item => {
    const isLow = item.stock <= item.lowStockThreshold;
    const totalVal = Math.round(item.stock * item.sellingPrice);
    const name = (item.name || '').replace(/"/g, '""');
    return `"${item.sku}","${name}","${item.category}","${item.stock}","${item.unit}","${item.costPrice}","${item.sellingPrice}","${totalVal}","${isLow ? 'Low Stock' : 'Healthy'}"`;
  }).join('\n');
  exportToCsvWithBom('dokan-helper-inventory.csv', headers + rows);
}

// -------------------------------------------------------------
// BULK PHOTO IMPORTER (Gemini 3.5 Flash-Lite Vision + Batch Sync)
// -------------------------------------------------------------

export async function scanBulkDocument({
  image,
  mimeType = 'image/jpeg',
  scanMode = 'auto',
  existingItems = [],
  existingCustomers = [],
}) {
  if (!image) {
    throw new Error('Please upload or capture a photo first.');
  }

  const res = await fetchWithTimeout('/api/gemini', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'scan_bulk_document',
      payload: { image, mimeType, scanMode, existingItems, existingCustomers },
    }),
  }, 35000);

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Scan failed with status ${res.status}`);
  }

  const json = await res.json();
  if (!json.success || !json.data) {
    throw new Error(json.error || 'Could not extract rows from this photo.');
  }

  return {
    detectedMode: json.data.detectedMode || (scanMode !== 'auto' ? scanMode : 'wholesale_memo'),
    summary: json.data.summary || '',
    rows: Array.isArray(json.data.rows) ? json.data.rows : [],
    provider: json.provider || 'Gemini 3.5 Flash-Lite',
  };
}

export async function importBulkRows({ mode, rows = [], logRestockExpense = true }, _currentState, userId) {
  if (isDemoUser(userId)) {
    return importDemoBulkRows({ mode, rows, logRestockExpense }, _currentState);
  }
  if (!userId || !supabase) {
    throw new Error('Authentication required to import records.');
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('No rows selected to import.');
  }

  const nowIso = new Date().toISOString();
  let importedCount = 0;

  if (mode === 'baki_khata') {
    const { data: existingCustRows } = await supabase
      .from('customers')
      .select('id, name, phone, notes, total_due')
      .eq('user_id', userId);
    const custPool = Array.isArray(existingCustRows) ? existingCustRows : [];

    for (const row of rows) {
      const custName = normalizeCustomerName(row.customer_name || '');
      const dueAmount = Number(row.due_amount) || 0;
      if (!custName || dueAmount <= 0) continue;

      const phone = normalizeBdPhone(String(row.phone || '').trim());
      const note = String(row.note || '').trim();
      const targetLower = custName.toLowerCase();

      const existing = custPool.find(
        (c) => normalizeCustomerName(c.name).toLowerCase() === targetLower
      );

      let customerId = null;
      if (existing) {
        customerId = existing.id;
        const nextDue = Math.max(0, Math.round((Number(existing.total_due || 0) + dueAmount) * 100) / 100);
        existing.total_due = nextDue;
        const updatePayload = sanitizePayload('customers', {
          total_due: nextDue,
          phone: existing.phone || phone || null,
          notes: note ? [existing.notes, note].filter(Boolean).join(' · ') : existing.notes,
          updated_at: nowIso,
        });
        await supabase.from('customers').update(updatePayload).eq('id', customerId).eq('user_id', userId);
      } else {
        const insertPayload = sanitizePayload('customers', {
          user_id: userId,
          name: custName,
          phone: phone || null,
          notes: note || 'Imported from Baki Khata photo',
          total_due: dueAmount,
          created_at: nowIso,
          updated_at: nowIso,
        });
        const { data: inserted } = await supabase
          .from('customers')
          .insert(insertPayload)
          .select('id, name, phone, notes, total_due')
          .single();
        customerId = inserted?.id || null;
        if (inserted) custPool.push(inserted);
      }

      const txPayload = sanitizePayload('transactions', {
        user_id: userId,
        type: 'baki',
        item_name: 'Baki Khata Import',
        quantity: 1,
        unit: 'entry',
        unit_price: dueAmount,
        amount: dueAmount,
        profit: 0,
        payment_method: 'Baki',
        category: 'Baki Ledger',
        status: 'Verified',
        customer_id: customerId,
        customer_name: custName,
        note: note || 'Imported from Baki Khata photo',
        created_at: nowIso,
      });
      await supabase.from('transactions').insert(txPayload);
      importedCount += 1;
    }
  } else if (mode === 'wholesale_memo') {
    for (const row of rows) {
      const itemName = String(row.item_name || '').trim();
      if (!itemName) continue;

      const rawQty = Number(row.quantity) || 1;
      const converted = convertToBaseUnit(rawQty, row.unit || 'pcs');
      const qty = converted.quantity > 0 ? converted.quantity : rawQty;
      const unit = converted.unit || String(row.unit || 'pcs').trim() || 'pcs';

      const rawLineTotal = Number(row.line_total) || 0;
      const buyPrice = Number(row.buy_price) > 0
        ? Number(row.buy_price)
        : (qty > 0 && rawLineTotal > 0 ? Math.round((rawLineTotal / qty) * 100) / 100 : 0);
      const sellPrice = Number(row.sell_price) > 0 ? Number(row.sell_price) : 0;
      const lineTotal = rawLineTotal > 0 ? rawLineTotal : Math.round(qty * buyPrice);

      const { data: existingList } = await supabase
        .from('inventory')
        .select('id, name, quantity, unit, buy_price, sell_price')
        .eq('user_id', userId)
        .ilike('name', itemName)
        .limit(1);

      if (existingList && existingList.length > 0) {
        const existing = existingList[0];
        const nextQty = Math.round((Number(existing.quantity || 0) + qty) * 1000) / 1000;
        const updatePayload = sanitizePayload('inventory', {
          quantity: nextQty,
          unit: unit || existing.unit || 'pcs',
          buy_price: buyPrice > 0 ? buyPrice : Number(existing.buy_price || 0),
          sell_price: sellPrice > 0 ? sellPrice : Number(existing.sell_price || 0),
          updated_at: nowIso,
        });
        await supabase.from('inventory').update(updatePayload).eq('id', existing.id).eq('user_id', userId);
      } else {
        const insertPayload = sanitizePayload('inventory', {
          user_id: userId,
          name: itemName,
          category: 'Grocery',
          quantity: qty,
          unit,
          buy_price: buyPrice,
          sell_price: sellPrice,
          low_stock_threshold: 5,
          created_at: nowIso,
          updated_at: nowIso,
        });
        await supabase.from('inventory').insert(insertPayload);
      }

      if (logRestockExpense && lineTotal > 0) {
        const txPayload = sanitizePayload('transactions', {
          user_id: userId,
          type: 'restock',
          item_name: itemName,
          quantity: qty,
          unit,
          unit_price: buyPrice,
          amount: lineTotal,
          profit: 0,
          payment_method: 'Cash',
          category: 'Inventory Restock',
          status: 'Verified',
          customer_name: 'Wholesale Supplier',
          note: 'Imported from Wholesale Memo photo',
          created_at: nowIso,
        });
        await supabase.from('transactions').insert(txPayload);
      }
      importedCount += 1;
    }
  } else if (mode === 'sales_sheet') {
    const { data: existingCustRows } = await supabase
      .from('customers')
      .select('id, name, total_due')
      .eq('user_id', userId);
    const custPool = Array.isArray(existingCustRows) ? existingCustRows : [];

    for (const row of rows) {
      const itemName = String(row.item_name || '').trim();
      if (!itemName) continue;

      const rawQty = Number(row.quantity) || 1;
      const converted = convertToBaseUnit(rawQty, row.unit || 'pcs');
      const qty = converted.quantity > 0 ? converted.quantity : rawQty;
      const unit = converted.unit || String(row.unit || 'pcs').trim() || 'pcs';

      const amount = Number(row.amount) || 0;
      const unitPrice = qty > 0 && amount > 0 ? Math.round((amount / qty) * 100) / 100 : 0;
      const isBaki = String(row.paid_status || '').toLowerCase() === 'baki';
      const custName = normalizeCustomerName(row.customer_name || '');

      let profit = 0;
      const { data: existingInv } = await supabase
        .from('inventory')
        .select('id, quantity, buy_price')
        .eq('user_id', userId)
        .ilike('name', itemName)
        .limit(1);

      if (existingInv && existingInv.length > 0) {
        const inv = existingInv[0];
        const nextQty = Math.max(0, Math.round((Number(inv.quantity || 0) - qty) * 1000) / 1000);
        if (Number(inv.buy_price || 0) > 0 && amount > 0) {
          profit = Math.round((amount - Number(inv.buy_price) * qty) * 100) / 100;
        }
        await supabase
          .from('inventory')
          .update(sanitizePayload('inventory', { quantity: nextQty, updated_at: nowIso }))
          .eq('id', inv.id)
          .eq('user_id', userId);
      }

      let customerId = null;
      if (isBaki && custName && amount > 0) {
        const targetLower = custName.toLowerCase();
        const existingCust = custPool.find(
          (c) => normalizeCustomerName(c.name).toLowerCase() === targetLower
        );

        if (existingCust) {
          customerId = existingCust.id;
          const nextDue = Math.max(0, Math.round((Number(existingCust.total_due || 0) + amount) * 100) / 100);
          existingCust.total_due = nextDue;
          await supabase
            .from('customers')
            .update(sanitizePayload('customers', { total_due: nextDue, updated_at: nowIso }))
            .eq('id', customerId)
            .eq('user_id', userId);
        } else {
          const { data: insertedCust } = await supabase
            .from('customers')
            .insert(sanitizePayload('customers', {
              user_id: userId,
              name: custName,
              total_due: amount,
              created_at: nowIso,
              updated_at: nowIso,
            }))
            .select('id, name, total_due')
            .single();
          customerId = insertedCust?.id || null;
          if (insertedCust) custPool.push(insertedCust);
        }
      }

      const txPayload = sanitizePayload('transactions', {
        user_id: userId,
        type: isBaki ? 'baki' : 'sale',
        item_name: itemName,
        quantity: qty,
        unit,
        unit_price: unitPrice,
        amount,
        profit,
        payment_method: isBaki ? 'Baki' : 'Cash',
        category: isBaki ? 'Baki Ledger' : 'Daily Sales',
        status: 'Verified',
        customer_id: customerId,
        customer_name: custName || (isBaki ? 'Credit Customer' : 'Walk-in Customer'),
        note: 'Imported from Sales Sheet photo',
        created_at: nowIso,
      });
      await supabase.from('transactions').insert(txPayload);
      importedCount += 1;
    }
  }

  const freshState = await fetchDokanState(userId);
  return { state: freshState, importedCount };
}
