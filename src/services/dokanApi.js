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

// -------------------------------------------------------------
// STRICT SUPABASE SCHEMA WHITELIST & PAYLOAD SANITIZER
// -------------------------------------------------------------

const ALLOWED_COLUMNS = {
  shops: ['id', 'shop_name', 'owner_name', 'phone'],
  inventory: [
    'user_id',
    'name',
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

/**
 * Normalizes text and converts Bengali numerals (০-৯) to standard English numbers (0-9)
 */
export function normalizeBengaliNumerals(str = '') {
  return str.replace(/[০-৯]/g, (digit) => BENGALI_DIGIT_MAP[digit] || digit);
}

/**
 * Formats a number into Bangladeshi Taka currency format (e.g., ৳ 1,450)
 */
export function formatTaka(amount = 0) {
  const num = Math.round(Number(amount) || 0);
  return `৳ ${num.toLocaleString('en-IN')}`;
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
    const dateKey = d.toISOString().split('T')[0];
    const dayName = i === 0
      ? 'Today'
      : d.toLocaleDateString('en-US', { weekday: 'short' });
    const dateLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const dayTxs = transactions.filter((tx) => tx.dateKey === dateKey);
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
    nameBn: '',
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
    itemsNote: row.notes || '',
    status: totalDue === 0 ? 'paid' : 'unpaid',
  };
}

function mapTransactionRow(row) {
  const createdAt = row.created_at ? new Date(row.created_at) : new Date();
  const dateKey = createdAt.toISOString().split('T')[0];
  const timestamp = createdAt.toLocaleString('en-GB', {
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
    profit: Number(row.profit) || 0,
    paymentMethod: row.payment_method || 'Cash',
    category: row.category || 'General',
    status: row.status || 'completed',
    customerId: row.customer_id || null,
    customer: row.customer_name || 'Walk-in Customer',
    note: row.note || '',
    timestamp,
    dateKey,
  };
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
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'parse_command',
        payload: {
          text: rawInput.trim(),
          context
        }
      })
    });

    if (res.ok) {
      const json = await res.json();
      if (json.success && !json.fallback && json.data) {
        const d = json.data;

        let finalItemId = d.matchedItemId || null;
        let finalItemName = d.itemName || null;
        let finalUnit = d.unit || null;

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

        let title = '';
        const actionType = d.type || 'sale';
        const amt = Number(d.amount) || 0;

        if (actionType === 'baki_payment') {
          title = `Baki Payment: ${finalCustName || 'Customer'} paid ${formatTaka(amt)}`;
        } else if (actionType === 'baki_add') {
          title = `Baki (Due): ${finalItemName || 'Groceries'} - ${finalCustName || 'Customer'}`;
        } else if (actionType === 'restock') {
          title = `Restock: ${d.quantity ? `${d.quantity} ${finalUnit || 'units'} ` : ''}${finalItemName || 'Inventory Stock'}`;
        } else if (actionType === 'sale') {
          title = `Sale: ${d.quantity ? `${d.quantity} ${finalUnit || 'units'} ` : ''}${finalItemName || 'Retail Sale'}`;
        } else {
          title = `Expense: ${finalItemName || 'Shop Operating Expense'}`;
        }

        const modelProvider = json.provider || json.source || 'Gemini 3.8 Flash';

        return {
          success: true,
          isOfflineFallback: false,
          provider: modelProvider,
          source: modelProvider,
          rawPrompt: rawInput.trim(),
          parsed: {
            type: actionType,
            title,
            amount: amt,
            quantity: typeof d.quantity === 'number' ? d.quantity : (parseFloat(d.quantity) || null),
            unit: finalUnit || 'kg',
            matchedItem: finalItemName,
            matchedInventoryId: finalItemId,
            customerName: finalCustName || (actionType === 'expense' ? 'Operating Expense' : 'Walk-in Customer'),
            matchedCustomerId: finalCustId,
            confidence: 99,
            reasoning: d.note || `Matched existing records: ${finalCustId ? `Customer [${finalCustName}]` : 'New Customer'}, ${finalItemId ? `Item [${finalItemName}]` : 'General Item'}`
          }
        };
      }
    }
  } catch (err) {
    console.warn('Server-side AI call failed, using local fallback parser:', err);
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
          : [{ name: d.item || 'Scanned Items', qty: d.quantity || '1', total: d.amount || 0 }];

        const modelProvider = json.provider || json.source || 'Gemini 3.8 Flash Vision';

        return {
          receiptId: `GEMINI-${Math.floor(1000 + Math.random() * 9000)}`,
          vendor: d.vendor || d.customer || 'Counter Memo',
          date: new Date().toLocaleDateString('en-GB'),
          transactionType: d.type || 'expense',
          category: d.type === 'sale' ? 'Counter Sales' : 'Inventory Restock',
          customerName: d.customer || d.vendor || 'Supplier',
          lineItems: lineItems.map(item => ({
            name: item.name || 'Item',
            qty: parseFloat(item.qty) || 1,
            unit: 'units',
            unitPrice: Math.round(Number(item.total) / (parseFloat(item.qty) || 1)),
            total: Number(item.total) || 0
          })),
          totalAmount: Number(d.amount) || 0,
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
  if (!userId || !supabase) {
    throw new Error('Authentication required to save transactions.');
  }

  const nowIso = new Date().toISOString();
  const amount = Math.max(0, Number(txData.amount) || 0);
  const quantity = txData.quantity ? Number(txData.quantity) : null;
  const actionType = String(txData.type || 'sale').trim().toLowerCase(); // 'sale' | 'expense' | 'baki_add' | 'baki_payment' | 'restock' | 'baki'

  let message = '';

  // Case-insensitive customer resolver (memory + DB ilike check to avoid duplicates)
  const resolveCustomer = async () => {
    if (txData.matchedCustomerId) {
      const byId = (currentState.customersBaki || []).find(c => c.id === txData.matchedCustomerId);
      if (byId) return byId;
    }
    const cleanName = (txData.customerName || '').trim();
    if (!cleanName || ['walk-in customer', 'operating expense', 'wholesale supplier'].includes(cleanName.toLowerCase())) {
      return null;
    }
    const targetLower = cleanName.toLowerCase();
    const localMatch = (currentState.customersBaki || []).find(
      c =>
        c.customerName.trim().toLowerCase() === targetLower ||
        c.customerName.toLowerCase().includes(targetLower) ||
        targetLower.includes(c.customerName.toLowerCase().split(' ')[0])
    );
    if (localMatch) return localMatch;

    // Fallback DB case-insensitive check
    const { data: dbMatch } = await supabase
      .from('customers')
      .select('*')
      .eq('user_id', userId)
      .ilike('name', cleanName)
      .maybeSingle();
    return dbMatch ? mapCustomerRow(dbMatch) : null;
  };

  // Case-insensitive inventory resolver (memory + DB ilike check)
  const resolveInventoryItem = async () => {
    if (txData.matchedInventoryId) {
      const byId = (currentState.inventory || []).find(i => i.id === txData.matchedInventoryId);
      if (byId) return byId;
    }
    const itemName = (txData.matchedItem || txData.itemName || '').trim();
    if (!itemName) return null;
    const localMatch = (currentState.inventory || []).find(
      i => i.name.trim().toLowerCase() === itemName.toLowerCase()
    );
    if (localMatch) return localMatch;

    const { data: dbMatch } = await supabase
      .from('inventory')
      .select('*')
      .eq('user_id', userId)
      .ilike('name', itemName)
      .maybeSingle();
    return dbMatch ? mapInventoryRow(dbMatch) : null;
  };

  // Helper to update inventory quantity safely (clamped >= 0)
  const adjustInventoryStock = async (item, delta) => {
    if (!item || !delta) return null;
    const nextQuantity = Math.max(0, Number(item.stock || 0) + delta);
    const { error } = await supabase
      .from('inventory')
      .update(
        sanitizePayload('inventory', {
          quantity: nextQuantity,
          updated_at: nowIso,
        })
      )
      .eq('id', item.id)
      .eq('user_id', userId);
    if (error) throw error;
    return { item, nextQuantity };
  };

  const matchedItemObj = await resolveInventoryItem();
  const unitPrice = quantity && quantity > 0
    ? Math.round((amount / quantity) * 100) / 100
    : (matchedItemObj?.sellingPrice || amount);

  // 1. Baki Payment (Customer clears / pays existing due)
  if (actionType === 'baki_payment') {
    const cust = await resolveCustomer();
    if (cust) {
      const nextDue = Math.max(0, Number(cust.totalDue || 0) - amount);
      const { error: custErr } = await supabase
        .from('customers')
        .update(
          sanitizePayload('customers', {
            total_due: nextDue,
            updated_at: nowIso,
          })
        )
        .eq('id', cust.id)
        .eq('user_id', userId);
      if (custErr) throw custErr;
      message = `${cust.customerName} paid ${formatTaka(amount)}. Remaining due: ${formatTaka(nextDue)}`;
    } else {
      message = `Recorded payment of ${formatTaka(amount)} from ${txData.customerName || 'Customer'}`;
    }

    const { error: txErr } = await supabase
      .from('transactions')
      .insert(
        sanitizePayload('transactions', {
          user_id: userId,
          type: 'sale',
          item_name: 'Baki Payment',
          quantity: null,
          unit: null,
          unit_price: amount,
          amount,
          profit: 0,
          payment_method: 'Cash',
          category: 'Baki Settlement',
          status: 'completed',
          customer_id: cust?.id || null,
          customer_name: cust?.customerName || txData.customerName || 'Customer',
          note: `Baki Payment: ${cust?.customerName || txData.customerName || 'Customer'} paid ${formatTaka(amount)}`,
        })
      );
    if (txErr) throw txErr;

  // 2. Add Baki (Customer takes goods on credit)
  } else if (actionType === 'baki_add' || actionType === 'baki') {
    let cust = await resolveCustomer();
    let customerId = cust?.id || null;
    const customerName = cust?.customerName || (txData.customerName || 'Customer').trim();

    if (cust) {
      const nextDue = Math.max(0, Number(cust.totalDue || 0) + amount);
      const { error: custErr } = await supabase
        .from('customers')
        .update(
          sanitizePayload('customers', {
            total_due: nextDue,
            notes: txData.title || cust.itemsNote || 'Groceries',
            updated_at: nowIso,
          })
        )
        .eq('id', cust.id)
        .eq('user_id', userId);
      if (custErr) throw custErr;
      message = `Updated ${cust.customerName}'s due to ${formatTaka(nextDue)} (+${formatTaka(amount)})`;
    } else {
      const { data: insertedCust, error: newCustErr } = await supabase
        .from('customers')
        .insert(
          sanitizePayload('customers', {
            user_id: userId,
            name: customerName,
            phone: txData.phone || null,
            address: txData.address || null,
            notes: txData.title || 'Groceries',
            total_due: amount,
            updated_at: nowIso,
          })
        )
        .select('id')
        .maybeSingle();
      if (newCustErr) throw newCustErr;
      customerId = insertedCust?.id || null;
      message = `Added new due of ${formatTaka(amount)} for ${customerName}`;
    }

    if (matchedItemObj && quantity && quantity > 0) {
      await adjustInventoryStock(matchedItemObj, -quantity);
    }

    const { error: txErr } = await supabase
      .from('transactions')
      .insert(
        sanitizePayload('transactions', {
          user_id: userId,
          type: 'baki',
          item_name: matchedItemObj?.name || txData.matchedItem || 'Groceries',
          quantity,
          unit: txData.unit || matchedItemObj?.unit || null,
          unit_price: unitPrice,
          amount,
          profit: matchedItemObj && quantity ? Math.max(0, amount - (matchedItemObj.costPrice || 0) * quantity) : 0,
          payment_method: 'Baki / Credit',
          category: txData.category || matchedItemObj?.category || 'Baki Credit',
          status: 'unpaid',
          customer_id: customerId,
          customer_name: customerName,
          note: txData.title || `Baki: ${customerName}`,
        })
      );
    if (txErr) throw txErr;

  // 3. Restock (Auto-creates or updates inventory + logs expense)
  } else if (actionType === 'restock') {
    const restockName = (matchedItemObj?.name || txData.itemName || txData.matchedItem || '').trim();
    const restockQty = Math.max(0, Number(quantity) || 0);
    const restockUnit = (txData.unit || matchedItemObj?.unit || 'pcs').trim();
    const computedBuyPrice = amount > 0 && restockQty > 0
      ? Math.round((amount / restockQty) * 100) / 100
      : null;

    if (matchedItemObj) {
      const nextQuantity = Math.max(0, Number(matchedItemObj.stock || 0) + restockQty);
      const updateFields = {
        quantity: nextQuantity,
        unit: restockUnit || matchedItemObj.unit,
        updated_at: nowIso,
      };
      if (computedBuyPrice !== null) {
        updateFields.buy_price = computedBuyPrice;
      }
      const { error: invUpdateErr } = await supabase
        .from('inventory')
        .update(sanitizePayload('inventory', updateFields))
        .eq('id', matchedItemObj.id)
        .eq('user_id', userId);
      if (invUpdateErr) throw invUpdateErr;
      message = `Restocked ${restockQty} ${restockUnit} of ${matchedItemObj.name}. New stock: ${nextQuantity}`;
    } else if (restockName) {
      const { error: invInsertErr } = await supabase
        .from('inventory')
        .insert(
          sanitizePayload('inventory', {
            user_id: userId,
            name: restockName,
            category: txData.category || 'Grocery',
            quantity: restockQty,
            unit: restockUnit,
            buy_price: computedBuyPrice || 0,
            sell_price: 0,
            low_stock_threshold: 5,
            updated_at: nowIso,
          })
        );
      if (invInsertErr) throw invInsertErr;
      message = `Added ${restockQty} ${restockUnit} of ${restockName} to inventory`;
    } else {
      message = `Recorded restock purchase (${formatTaka(amount)})`;
    }

    const { error: txErr } = await supabase
      .from('transactions')
      .insert(
        sanitizePayload('transactions', {
          user_id: userId,
          type: 'expense',
          item_name: restockName || 'Inventory Restock',
          quantity: restockQty > 0 ? restockQty : quantity,
          unit: restockUnit || null,
          unit_price: computedBuyPrice || unitPrice,
          amount,
          profit: 0,
          payment_method: txData.paymentMethod || 'Cash',
          category: 'Inventory Restock',
          status: 'completed',
          customer_id: null,
          customer_name: txData.customerName || 'Wholesale Supplier',
          note: txData.title || `Restock: ${restockName || 'Inventory'}`,
        })
      );
    if (txErr) throw txErr;

  // 4. Sale (Deducts inventory + logs sale)
  } else if (actionType === 'sale') {
    if (matchedItemObj && quantity && quantity > 0) {
      await adjustInventoryStock(matchedItemObj, -quantity);
    }

    const computedProfit = matchedItemObj && quantity
      ? Math.max(0, amount - (matchedItemObj.costPrice || 0) * quantity)
      : 0;

    const { error: txErr } = await supabase
      .from('transactions')
      .insert(
        sanitizePayload('transactions', {
          user_id: userId,
          type: 'sale',
          item_name: matchedItemObj?.name || txData.matchedItem || 'Retail Sale',
          quantity,
          unit: txData.unit || matchedItemObj?.unit || null,
          unit_price: unitPrice,
          amount,
          profit: computedProfit,
          payment_method: txData.paymentMethod || 'Cash',
          category: txData.category || matchedItemObj?.category || 'Retail Sale',
          status: 'completed',
          customer_id: null,
          customer_name: txData.customerName || 'Walk-in Customer',
          note: txData.title || 'Retail Sale',
        })
      );
    if (txErr) throw txErr;
    message = `Sale recorded: ${formatTaka(amount)}`;

  // 5. Operating Expense
  } else {
    const { error: txErr } = await supabase
      .from('transactions')
      .insert(
        sanitizePayload('transactions', {
          user_id: userId,
          type: 'expense',
          item_name: txData.matchedItem || 'Shop Expense',
          quantity,
          unit: txData.unit || null,
          unit_price: amount,
          amount,
          profit: 0,
          payment_method: txData.paymentMethod || 'Cash',
          category: txData.category || 'Operating Expense',
          status: 'completed',
          customer_id: null,
          customer_name: txData.customerName || 'Operating Expense',
          note: txData.title || 'Shop Expense',
        })
      );
    if (txErr) throw txErr;
    message = `Expense recorded: ${formatTaka(amount)}`;
  }

  const { state: freshState } = await fetchDokanState({ id: userId, user_metadata: {} });
  return {
    success: true,
    state: freshState,
    message,
  };
}

export async function markBakiPaid(bakiId, currentState, userId) {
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
    message: `${customer.customerName} cleared ${formatTaka(paidAmount)} due.`,
  };
}

export async function updateInventoryStock(itemId, newStockCount, userId) {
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

export async function addInventoryItem(itemData, userId) {
  if (!userId || !supabase) throw new Error('Authentication required.');
  const cleanName = (itemData.name || '').trim();
  if (!cleanName) throw new Error('Product name is required.');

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
    const { error: updateErr } = await supabase
      .from('inventory')
      .update(
        sanitizePayload('inventory', {
          quantity: Math.max(0, Number(existing.quantity || 0) + addedQty),
          buy_price: itemData.costPrice ? Number(itemData.costPrice) : existing.buy_price,
          sell_price: itemData.sellingPrice ? Number(itemData.sellingPrice) : existing.sell_price,
          updated_at: nowIso,
        })
      )
      .eq('id', existing.id)
      .eq('user_id', userId);
    if (updateErr) throw updateErr;
  } else {
    const { error } = await supabase
      .from('inventory')
      .insert(
        sanitizePayload('inventory', {
          user_id: userId,
          name: cleanName,
          category: itemData.category || 'General',
          quantity: addedQty,
          unit: itemData.unit || 'pcs',
          buy_price: Math.max(0, Number(itemData.costPrice) || 0),
          sell_price: Math.max(0, Number(itemData.sellingPrice) || 0),
          low_stock_threshold: Math.max(0, Number(itemData.lowStockThreshold) || 5),
          supplier: itemData.supplier || null,
          updated_at: nowIso,
        })
      );
    if (error) throw error;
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
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'shop_qa',
        payload: {
          question: question.trim(),
          retrievedContext
        }
      })
    });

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
  modelId = 'gemini-2.5-flash-lite',
  provider = 'google',
}) {
  if (!message || !message.trim()) {
    throw new Error('Message cannot be empty');
  }

  const currentState = state || activeInMemoryState || createEmptyDokanState();
  const retrieved = hybridRetrieve(message, currentState);

  const shopContext = {
    shop: {
      name: currentState.shopInfo?.name || 'My Dokan',
      owner: currentState.shopInfo?.proprietor || '',
    },
    metricsSummary: retrieved.metricsSummary,
    inventory: (currentState.inventory || []).slice(0, 40).map(i => ({
      id: i.id,
      name: i.name,
      category: i.category,
      stock: i.stock,
      unit: i.unit,
      sell_price: i.sellingPrice,
      buy_price: i.costPrice,
      low_stock_threshold: i.lowStockThreshold,
    })),
    customers: (currentState.customersBaki || []).slice(0, 40).map(c => ({
      id: c.id,
      name: c.customerName,
      total_due: c.totalDue,
      phone: c.phone,
    })),
    recentTransactions: (currentState.transactions || []).slice(0, 15).map(t => ({
      type: t.type,
      item_name: t.itemName,
      quantity: t.quantity,
      unit: t.unit,
      amount: t.amount,
      payment_method: t.paymentMethod,
      customer_name: t.customer,
      note: t.note || t.description,
      date: t.dateKey,
    })),
  };

  try {
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'assistant_chat',
        payload: {
          message: message.trim(),
          history: history.slice(-8).map(m => ({ role: m.role, content: m.content })),
          shopContext,
          modelId,
          provider,
        },
      }),
    });

    if (res.ok) {
      const json = await res.json();
      if (json.success && !json.fallback && json.data) {
        return {
          success: true,
          isOfflineFallback: false,
          provider: json.provider || json.source || modelId,
          mode: json.data.mode || 'answer',
          reply: json.data.reply || '',
          proposedAction: json.data.proposedAction || null,
        };
      }
    }
  } catch (err) {
    console.warn('assistant_chat request failed, using offline fallback:', err);
  }

  // Graceful offline fallback
  const lower = normalizeBengaliNumerals(message.toLowerCase());
  const looksLikeAction = /\d/.test(lower) && /(bikri|bechlam|sold|sale|baki|due|khoroch|expense|bill|restock|kinlam|shodh|বিক্রি|বাকি|খরচ|কিনলাম|শোধ|টাকা|taka|tk)/i.test(lower);

  if (looksLikeAction) {
    const parsedRes = parseLocalFallback(message, currentState);
    const p = parsedRes.parsed;
    return {
      success: true,
      isOfflineFallback: true,
      provider: 'Local Parser (Offline)',
      mode: 'action',
      reply: `I parsed your entry offline. Please review and confirm before saving:`,
      proposedAction: {
        type: p.type,
        matchedItemId: p.matchedInventoryId,
        item_name: p.matchedItem || p.title,
        quantity: p.quantity,
        unit: p.unit,
        amount: p.amount,
        payment_method: p.type === 'baki_add' ? 'Baki / Credit' : 'Cash',
        matchedCustomerId: p.matchedCustomerId,
        customer_name: p.customerName,
        note: p.title,
      },
    };
  }

  const qaFallback = generateDeterministicQaAnswer(message, retrieved);
  return {
    success: true,
    isOfflineFallback: true,
    provider: qaFallback.source || 'Local Engine (Offline)',
    mode: 'answer',
    reply: `${qaFallback.answerBn ? qaFallback.answerBn + '\n\n' : ''}${qaFallback.answer}`,
    proposedAction: null,
  };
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
