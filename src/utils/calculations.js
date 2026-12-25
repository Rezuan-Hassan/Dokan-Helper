import { convertToBaseUnit } from './unitConverter.js';

/**
 * Rounds any numeric value cleanly to 2 decimal places (prevents 140.00000000003 / NaN).
 */
export function round2(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Formats currency cleanly with ৳ and up to 2 decimals only when needed.
 */
export function formatCurrency(amount) {
  const n = round2(amount);
  const hasDecimals = Math.abs(n - Math.round(n)) > 0.001;
  return `৳${n.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Synonym groups across English, Banglish, and Bangla script for fuzzy inventory matching.
 */
const SYNONYM_GROUPS = [
  ['sugar', 'chini', 'চিনি'],
  ['rice', 'chal', 'চাল', 'miniket', 'মিনিকেট', 'najirshail', 'নাজিরশাইল', 'atarop', 'আতপ'],
  ['oil', 'tel', 'তেল', 'soybean', 'সয়াবিন', 'সয়াবিন', 'mustard', 'sorisha', 'সরিষা'],
  ['egg', 'eggs', 'dim', 'ডিম'],
  ['milk', 'dudh', 'দুধ'],
  ['salt', 'lobon', 'লবণ', 'লবন'],
  ['flour', 'atta', 'আটা', 'moida', 'ময়দা', 'ময়দা'],
  ['lentil', 'lentils', 'dal', 'ডাল', 'masoor', 'মসুর'],
  ['potato', 'alu', 'আলু'],
  ['onion', 'peyaj', 'পেঁয়াজ', 'পেঁয়াজ', 'পিয়াজ'],
  ['garlic', 'rosun', 'রসুন'],
  ['ginger', 'ada', 'আদা'],
  ['tea', 'cha', 'চা'],
  ['coffee', 'কফি'],
  ['water', 'pani', 'পানি'],
  ['soap', 'saban', 'সাবান'],
  ['biscuit', 'biscuits', 'বিস্কুট'],
  ['bread', 'ruti', 'রুটি', 'paoruti', 'পাউরুটি'],
  ['chicken', 'murgi', 'মুরগি'],
  ['fish', 'mach', 'মাছ'],
  ['beef', 'goru', 'গরু', 'meat', 'মাংস'],
  ['turmeric', 'holud', 'হলুদ'],
  ['chili', 'chilli', 'morich', 'মরিচ'],
  ['noodles', 'নুডলস'],
  ['semolina', 'suji', 'সুজি'],
  ['ghee', 'ঘি'],
];

function getSynonymTokens(text = '') {
  const lower = String(text || '').trim().toLowerCase();
  if (!lower) return [];
  const words = lower.split(/[\s,()\-_/]+/).filter(Boolean);
  const expanded = new Set([lower, ...words]);
  for (const group of SYNONYM_GROUPS) {
    if (group.some((alias) => words.includes(alias) || lower === alias)) {
      for (const alias of group) expanded.add(alias);
    }
  }
  return Array.from(expanded);
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strict whole-word / token match (prevents false substring matches like "cha" inside "Miniket Chal").
 * Works across English, Banglish, and Bangla script.
 */
function hasWholeTokenMatch(haystack = '', needle = '') {
  const h = String(haystack || '').trim().toLowerCase();
  const n = String(needle || '').trim().toLowerCase();
  if (!h || !n) return false;
  if (h === n) return true;
  const hTokens = h.split(/[\s,./()\-_]+/).filter(Boolean);
  const nTokens = n.split(/[\s,./()\-_]+/).filter(Boolean);
  if (nTokens.length === 0 || hTokens.length === 0) return false;
  // Every token in the needle must exist as an EXACT full token in haystack
  if (nTokens.every((tok) => hTokens.includes(tok))) return true;
  // Or word-boundary match for ASCII-only single words >= 3 chars
  if (/^[a-z0-9]+$/.test(n) && n.length >= 3) {
    return new RegExp(`\\b${escapeRegExp(n)}\\b`, 'i').test(h);
  }
  return false;
}

/**
 * Matches an item against live Supabase inventory using ID, exact name, strict whole-word/product-level match,
 * and English <-> Banglish <-> Bangla synonym aliases.
 * NEVER does loose substring matching (so "cha" will NOT match "Miniket Chal").
 */
export function findInventoryMatch(itemName = '', matchedItemId = null, inventory = [], options = {}) {
  if (options?.isNewProduct) return null;
  if (!Array.isArray(inventory) || inventory.length === 0) return null;

  if (matchedItemId) {
    const byId = inventory.find((i) => i.id === matchedItemId);
    if (byId) return byId;
  }

  const clean = String(itemName || '').trim().toLowerCase();
  if (!clean) return null;

  // 1. Exact name match (checks name, nameEn, nameBn)
  const exact = inventory.find((i) => {
    const candidates = [i.name, i.nameEn, i.name_en, i.nameBn, i.name_bn]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);
    return candidates.includes(clean);
  });
  if (exact) return exact;

  // 2. Strict whole-word / token-level match (prevents "cha" matching "Miniket Chal")
  const wholeMatch = inventory.find((i) => {
    const candidates = [i.name, i.nameEn, i.name_en, i.nameBn, i.name_bn]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);
    return candidates.some(
      (c) => hasWholeTokenMatch(c, clean) || hasWholeTokenMatch(clean, c)
    );
  });
  if (wholeMatch) return wholeMatch;

  // 3. Synonym / cross-script exact-token match (e.g., "চিনি" -> "Sugar")
  const tokens = getSynonymTokens(clean);
  for (const inv of inventory) {
    const invLower = String(inv.name || '').trim().toLowerCase();
    const invTokens = getSynonymTokens(invLower);
    if (tokens.some((t) => t.length >= 2 && invTokens.includes(t))) {
      return inv;
    }
  }

  return null;
}

/**
 * Computes unit-safe pricing, cost, and profit for a single cart/transaction line item.
 */
export function calculateSaleLineItem(rawItem = {}, inventory = [], actionType = 'sale') {
  const type = String(actionType || 'sale').trim().toLowerCase();
  const isRestock = type === 'restock';
  const isSaleOrBaki = type === 'sale' || type === 'baki_add' || type === 'baki';

  const qty = Math.max(0, Number(rawItem.quantity ?? rawItem.qty) || 1);
  const itemName = String(rawItem.item_name || rawItem.name || '').trim();
  const isNewProduct = Boolean(rawItem.isNewProduct);
  const inv = isNewProduct
    ? null
    : findInventoryMatch(
        itemName,
        rawItem.matchedItemId || rawItem.product_id || null,
        inventory
      );

  const unit = String(rawItem.unit || inv?.unit || 'pcs').trim() || 'pcs';
  const targetUnit = inv?.unit || unit;
  const baseQty = convertToBaseUnit(qty, unit, targetUnit) || qty;

  let lineTotal = round2(rawItem.line_total ?? rawItem.lineTotal ?? rawItem.total ?? 0);
  let unitPrice = round2(
    rawItem.unit_price ?? rawItem.unitPrice ?? rawItem.unit_sell_price ?? 0
  );

  const parsedBuyPrice = round2(
    rawItem.buy_price ?? rawItem.buyPrice ?? rawItem.unit_buy_price ?? (isRestock ? unitPrice : 0)
  );
  const parsedSellPrice = round2(
    rawItem.sell_price ?? rawItem.sellPrice ?? rawItem.unit_sell_price ?? (isSaleOrBaki ? unitPrice : 0)
  );

  const invBuyPrice = round2(inv?.costPrice ?? inv?.buy_price ?? 0);
  const invSellPrice = round2(inv?.sellingPrice ?? inv?.sell_price ?? 0);

  const buyPrice = parsedBuyPrice > 0 ? parsedBuyPrice : invBuyPrice;
  const sellPrice = parsedSellPrice > 0 ? parsedSellPrice : invSellPrice;

  if (isRestock) {
    if (unitPrice === 0 && buyPrice > 0) {
      unitPrice = qty > 0 ? round2((baseQty * buyPrice) / qty) : buyPrice;
    }
    if (lineTotal === 0 && buyPrice > 0) {
      lineTotal = round2(baseQty * buyPrice);
    } else if (lineTotal === 0 && unitPrice > 0) {
      lineTotal = round2(qty * unitPrice);
    } else if (lineTotal > 0 && unitPrice === 0 && qty > 0) {
      unitPrice = round2(lineTotal / qty);
    }
  } else {
    // Sale / Baki: hydrate from inventory sell_price if AI/user left price as 0
    if (lineTotal === 0 && unitPrice > 0) {
      lineTotal = round2(qty * unitPrice);
    } else if (lineTotal > 0 && unitPrice === 0 && qty > 0) {
      unitPrice = round2(lineTotal / qty);
    } else if (lineTotal === 0 && unitPrice === 0 && invSellPrice > 0) {
      lineTotal = round2(baseQty * invSellPrice);
      unitPrice = qty > 0 ? round2(lineTotal / qty) : invSellPrice;
    }
  }

  const costTotal = isSaleOrBaki && buyPrice > 0 ? round2(baseQty * buyPrice) : 0;
  const lineProfit =
    isSaleOrBaki && buyPrice > 0 && lineTotal > 0
      ? round2(lineTotal - costTotal)
      : 0;

  return {
    matchedItemId: isNewProduct ? null : (inv?.id || rawItem.matchedItemId || rawItem.product_id || null),
    product_id: isNewProduct ? null : (inv?.id || rawItem.matchedItemId || rawItem.product_id || null),
    isNewProduct,
    item_name: isNewProduct ? (itemName || 'Item') : (inv?.name || itemName || 'Item'),
    name: isNewProduct ? (itemName || 'Item') : (inv?.name || itemName || 'Item'),
    name_en: rawItem.name_en || inv?.name_en || inv?.nameEn || '',
    name_bn: rawItem.name_bn || inv?.name_bn || inv?.nameBn || '',
    quantity: qty,
    qty,
    unit,
    base_qty: round2(baseQty),
    buy_price: buyPrice,
    unit_buy_price: buyPrice,
    sell_price: sellPrice,
    unit_sell_price: unitPrice > 0 ? unitPrice : sellPrice,
    unit_price: unitPrice,
    line_total: lineTotal,
    cost_total: costTotal,
    line_profit: lineProfit,
    profit: lineProfit,
  };
}

/**
 * Computes consistent transaction totals, cost, net profit, and payment split.
 */
export function calculateTransactionTotals(rawAction = {}, inventory = []) {
  const actionType = String(rawAction?.type || 'sale').trim().toLowerCase();
  const forceNewProduct =
    rawAction?.inventoryMode === 'NEW_PRODUCT' || Boolean(rawAction?.isNewProduct);
  const isRestock = actionType === 'restock' || forceNewProduct;
  const isExpense = actionType === 'expense';

  let rawItems = Array.isArray(rawAction?.items) ? [...rawAction.items] : [];
  if (
    rawItems.length === 0 &&
    (rawAction?.item_name || rawAction?.itemName || rawAction?.matchedItem)
  ) {
    rawItems = [
      {
        matchedItemId: forceNewProduct ? null : (rawAction.matchedItemId || rawAction.matchedInventoryId || null),
        isNewProduct: forceNewProduct,
        item_name: rawAction.item_name || rawAction.itemName || rawAction.matchedItem || 'Item',
        quantity: Number(rawAction.quantity) || 1,
        unit: rawAction.unit || 'pcs',
        unit_price: round2(rawAction.unit_price || 0),
        line_total: round2(rawAction.total_amount || rawAction.amount || 0),
      },
    ];
  }

  const items = rawItems.map((it) =>
    calculateSaleLineItem(
      forceNewProduct ? { ...it, isNewProduct: true, matchedItemId: null, product_id: null } : it,
      inventory,
      isRestock ? 'restock' : actionType
    )
  );
  const subtotal = round2(items.reduce((sum, it) => sum + (Number(it.line_total) || 0), 0));
  const discount = Math.max(0, round2(rawAction?.discount || 0));
  const explicitTotal = round2(rawAction?.total_amount ?? rawAction?.amount ?? 0);
  const totalAmount =
    subtotal > 0 ? Math.max(0, round2(subtotal - discount)) : explicitTotal;

  const totalCost = round2(items.reduce((sum, it) => sum + (Number(it.cost_total) || 0), 0));
  const itemsProfit = round2(items.reduce((sum, it) => sum + (Number(it.line_profit) || 0), 0));
  const netProfit =
    !isRestock && !isExpense && totalCost > 0
      ? round2(totalAmount - totalCost)
      : itemsProfit;

  let paidAmount = round2(rawAction?.paid_amount ?? 0);
  let dueAmount = round2(rawAction?.due_amount ?? 0);
  let paymentMethod = rawAction?.payment_method || rawAction?.paymentMethod || 'Cash';

  if (isRestock || isExpense) {
    dueAmount = 0;
    paidAmount = totalAmount;
    if (
      paymentMethod === 'Baki' ||
      paymentMethod === 'Baki / Credit' ||
      paymentMethod === 'Split'
    ) {
      paymentMethod = 'Cash';
    }
  } else {
    if (paidAmount > 0 && dueAmount === 0 && totalAmount > paidAmount) {
      dueAmount = round2(Math.max(0, totalAmount - paidAmount));
    } else if (
      (actionType === 'baki_add' || actionType === 'baki') &&
      paidAmount === 0 &&
      totalAmount > 0
    ) {
      dueAmount = totalAmount;
    } else if (
      actionType === 'sale' &&
      paidAmount === 0 &&
      dueAmount === 0 &&
      totalAmount > 0
    ) {
      paidAmount = totalAmount;
    }

    if (totalAmount > 0 && paidAmount > totalAmount) {
      paidAmount = totalAmount;
      dueAmount = 0;
    }

    if (paidAmount > 0 && dueAmount > 0) {
      paymentMethod = 'Split';
    } else if (dueAmount > 0 && paidAmount === 0) {
      paymentMethod = 'Baki';
    }
  }

  return {
    items,
    subtotal,
    discount,
    total_amount: totalAmount,
    total_cost: totalCost,
    net_profit: netProfit,
    profit: netProfit,
    paid_amount: paidAmount,
    due_amount: dueAmount,
    payment_method: paymentMethod,
  };
}

/**
 * Hydrates a saved or legacy transaction for Cash Memo & KPI calculations
 * so Cash Memo NEVER shows ৳0 when items or inventory prices exist.
 */
export function hydrateTransactionForDisplay(tx = {}, inventory = []) {
  const isBakiType = tx.type === 'baki' || tx.type === 'baki_add';
  const rawItems = Array.isArray(tx.items) ? tx.items : [];

  const hydratedItems =
    rawItems.length > 0
      ? rawItems.map((it) => calculateSaleLineItem(it, inventory, tx.type || 'sale'))
      : tx.itemName
      ? [
          calculateSaleLineItem(
            {
              item_name: tx.itemName,
              quantity: tx.quantity || 1,
              unit: tx.unit || 'pcs',
              unit_price: tx.unitPrice || 0,
              line_total: tx.amount || 0,
            },
            inventory,
            tx.type || 'sale'
          ),
        ]
      : [];

  const itemsSubtotal = round2(
    hydratedItems.reduce((sum, it) => sum + (Number(it.line_total) || 0), 0)
  );
  const rawAmount = round2(tx.amount ?? tx.total_amount ?? 0);
  const totalBill = rawAmount > 0 ? rawAmount : itemsSubtotal;

  const paidAmt =
    tx.paidAmount !== null && tx.paidAmount !== undefined
      ? round2(tx.paidAmount)
      : isBakiType
      ? 0
      : totalBill;
  const dueAmt =
    tx.dueAmount !== null && tx.dueAmount !== undefined
      ? round2(tx.dueAmount)
      : round2(Math.max(0, totalBill - paidAmt));

  const savedProfit = round2(tx.profit || 0);
  const computedProfit = round2(
    hydratedItems.reduce((sum, it) => sum + (Number(it.line_profit) || 0), 0)
  );
  const effectiveProfit = savedProfit !== 0 ? savedProfit : computedProfit;

  return {
    items: hydratedItems,
    subtotal: itemsSubtotal > 0 ? itemsSubtotal : totalBill,
    totalBill,
    paidAmt,
    dueAmt,
    profit: effectiveProfit,
  };
}
