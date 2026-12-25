/**
 * In-Memory + sessionStorage Ledger Engine for Guest Demo Mode
 * Executes all CRUD operations (sales, expenses, stock adjustments, rollbacks, due collections)
 * locally without touching Supabase, while preserving exact state shapes.
 */

import { convertToBaseUnit } from '../utils/unitConverter';
import { normalizeBdPhone } from '../utils/bakiRisk';
import {
  formatCurrency,
  findInventoryMatch,
  calculateTransactionTotals,
  round2,
} from '../utils/calculations';
import { hasBengaliLetters, hasLatinLetters, resolveWithDictionary } from '../utils/localize';
import { saveDemoState } from './demoData';

function normName(name = '') {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

function getDhakaTodayKey() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().split('T')[0];
  }
}

function makeDemoTx(fields) {
  const now = new Date();
  const createdAt = now.toISOString();
  return {
    id: `demo-tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: fields.type || 'sale',
    description: fields.note || fields.item_name || 'Transaction',
    descriptionBn: '',
    itemName: fields.item_name || '',
    quantity: fields.quantity ?? null,
    unit: fields.unit || '',
    unitPrice: fields.unit_price ?? null,
    amount: Number(fields.amount) || 0,
    paidAmount: fields.paid_amount ?? null,
    dueAmount: fields.due_amount ?? null,
    items: Array.isArray(fields.items) ? fields.items : [],
    profit: Number(fields.profit) || 0,
    paymentMethod: fields.payment_method || 'Cash',
    category: fields.category || 'General',
    status: fields.status || 'completed',
    customerId: fields.customer_id || null,
    customer: fields.customer_name || 'Walk-in Customer',
    note: fields.note || '',
    timestamp: now.toLocaleString('en-GB', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    dateKey: getDhakaTodayKey(),
    createdAt,
  };
}

export function confirmDemoTransaction(txData, currentState) {
  const state = {
    ...currentState,
    inventory: [...(currentState?.inventory || [])],
    customersBaki: [...(currentState?.customersBaki || [])],
    transactions: [...(currentState?.transactions || [])],
  };

  const actionType = String(txData.type || 'sale').trim().toLowerCase();
  const enriched = calculateTransactionTotals({ ...txData, type: actionType }, state.inventory);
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
  if (paidAmount > 0 && dueAmount > 0) paymentMethod = 'Split';
  else if (dueAmount > 0 && paidAmount === 0) paymentMethod = 'Baki';

  const itemSummary = items.length > 0
    ? items.map((it) => `${it.item_name} (${it.quantity} ${it.unit})`).join(', ')
    : (txData.itemName || txData.matchedItem || txData.title || 'Transaction');

  const findCustIdx = (name, address = '') => {
    if (txData.matchedCustomerId) {
      const idx = state.customersBaki.findIndex((c) => c.id === txData.matchedCustomerId);
      if (idx >= 0) return idx;
    }
    const clean = normName(name).toLowerCase();
    const cleanAddr = normName(address).toLowerCase();
    if (!clean || ['walk-in customer', 'operating expense', 'wholesale supplier'].includes(clean)) return -1;
    return state.customersBaki.findIndex((c) => {
      const sameName = normName(c.customerName).toLowerCase() === clean;
      if (!sameName) return false;
      const existingAddr = normName(c.address || '').toLowerCase();
      // Same name with different non-empty Father's Name / Address = different customer!
      if (cleanAddr && existingAddr && cleanAddr !== existingAddr) return false;
      if (cleanAddr && !existingAddr) return false;
      return true;
    });
  };

  let newTx = null;
  let message = '';

  if (actionType === 'baki_payment') {
    const payAmt = paidAmount > 0 ? paidAmount : totalAmount;
    const idx = findCustIdx(txData.customerName || txData.customer_name);
    let custObj = null;
    if (idx >= 0) {
      custObj = { ...state.customersBaki[idx] };
      custObj.totalDue = Math.max(0, round2((Number(custObj.totalDue) || 0) - payAmt));
      custObj.status = custObj.totalDue === 0 ? 'paid' : 'unpaid';
      custObj.lastTransactionDate = getDhakaTodayKey();
      state.customersBaki[idx] = custObj;
      message = `${custObj.customerName} paid ${formatCurrency(payAmt)}. Remaining due: ${formatCurrency(custObj.totalDue)}`;
    } else {
      message = `Recorded payment of ${formatCurrency(payAmt)}`;
    }
    newTx = makeDemoTx({
      type: 'sale',
      item_name: 'Baki Payment',
      unit_price: payAmt,
      amount: payAmt,
      paid_amount: payAmt,
      due_amount: 0,
      payment_method: paymentMethod === 'Baki' ? 'Cash' : paymentMethod,
      category: 'Baki Settlement',
      customer_id: custObj?.id || null,
      customer_name: custObj?.customerName || txData.customerName || 'Customer',
      note: `Baki Payment: ${custObj?.customerName || txData.customerName || 'Customer'} paid ${formatCurrency(payAmt)}`,
    });
  } else if (actionType === 'expense') {
    newTx = makeDemoTx({
      type: 'expense',
      item_name: itemSummary || 'Shop Expense',
      quantity: items[0]?.quantity ?? null,
      unit: items[0]?.unit || '',
      unit_price: totalAmount,
      amount: totalAmount,
      paid_amount: totalAmount,
      due_amount: 0,
      items,
      payment_method: paymentMethod,
      category: txData.category || 'Operating Expense',
      customer_name: txData.customerName || 'Operating Expense',
      note: txData.title || itemSummary || 'Shop Expense',
    });
    message = `Expense recorded: ${formatCurrency(totalAmount)}`;
  } else if (actionType === 'restock') {
    const forceAllNew = txData.isNewProduct === true || txData.inventoryMode === 'NEW_PRODUCT';
    for (const line of items) {
      const match =
        forceAllNew || line.isNewProduct
          ? null
          : findInventoryMatch(line.item_name || '', line.matchedItemId || null, state.inventory);
      const lineQty = Math.max(0, Number(line.quantity) || 0);
      const lineUnit = (line.unit || match?.unit || 'pcs').trim();
      const baseQty = match ? convertToBaseUnit(lineQty, lineUnit, match.unit) : lineQty;
      const lineTotal = Number(line.line_total) || 0;
      const resolvedBuy = Number(line.buy_price) > 0
        ? Number(line.buy_price)
        : (lineTotal > 0 && baseQty > 0 ? round2(lineTotal / baseQty) : 0);

      if (match) {
        const idx = state.inventory.findIndex((i) => i.id === match.id);
        if (idx >= 0) {
          state.inventory[idx] = {
            ...state.inventory[idx],
            stock: Math.max(0, round2((Number(state.inventory[idx].stock) || 0) + baseQty)),
            costPrice: resolvedBuy > 0 ? resolvedBuy : state.inventory[idx].costPrice,
            sellingPrice: Number(line.sell_price) > 0 ? Number(line.sell_price) : state.inventory[idx].sellingPrice,
          };
        }
      } else if (line.item_name) {
        state.inventory.unshift({
          id: `demo-inv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: line.item_name.trim(),
          nameEn: line.name_en || line.item_name.trim(),
          nameBn: line.name_bn || '',
          category: txData.category || 'Grocery',
          stock: lineQty,
          unit: lineUnit,
          lowStockThreshold: 5,
          costPrice: resolvedBuy,
          sellingPrice: Number(line.sell_price) || 0,
          supplier: txData.supplier || '',
          sku: `SKU-D${String(Date.now()).slice(-4)}`,
        });
      }
    }
    if (txData.logPurchaseExpense !== false && totalAmount > 0) {
      newTx = makeDemoTx({
        type: 'expense',
        item_name: itemSummary || 'Inventory Restock',
        amount: totalAmount,
        paid_amount: totalAmount,
        due_amount: 0,
        items,
        payment_method: 'Cash',
        category: 'Inventory Restock',
        customer_name: txData.supplier || 'Wholesale Supplier',
        note: txData.title || `Restock: ${itemSummary}`,
      });
    }
    message = `Added to inventory: ${itemSummary}`;
  } else {
    // Sale / Baki / Split
    for (const line of items) {
      const match = line.isNewProduct
        ? null
        : findInventoryMatch(line.item_name || '', line.matchedItemId || null, state.inventory);
      if (match && Number(line.quantity) > 0) {
        const idx = state.inventory.findIndex((i) => i.id === match.id);
        if (idx >= 0) {
          const baseQty = convertToBaseUnit(line.quantity, line.unit, match.unit);
          state.inventory[idx] = {
            ...state.inventory[idx],
            stock: Math.max(0, Number((Number(state.inventory[idx].stock || 0) - baseQty).toFixed(4))),
          };
        }
      }
    }

    let customerId = null;
    const rawCustName = normName(txData.customerName || txData.customer_name || '') || 'Walk-in Customer';
    const normalizedPhone = normalizeBdPhone(txData.customerPhone || txData.customer_phone || txData.phone || '');

    if (dueAmount > 0) {
      const idx = findCustIdx(rawCustName, txData.address || '');
      if (idx >= 0) {
        const existing = { ...state.customersBaki[idx] };
        existing.totalDue = Math.max(0, round2((Number(existing.totalDue) || 0) + dueAmount));
        existing.phone = normalizedPhone || existing.phone || '';
        existing.address = normName(txData.address || '') || existing.address || '';
        existing.itemsNote = itemSummary || existing.itemsNote;
        existing.status = 'unpaid';
        existing.lastTransactionDate = getDhakaTodayKey();
        state.customersBaki[idx] = existing;
        customerId = existing.id;
      } else {
        customerId = `demo-cust-${Date.now()}`;
        state.customersBaki.unshift({
          id: customerId,
          customerName: rawCustName,
          customerNameBn: rawCustName,
          phone: normalizedPhone || '',
          address: txData.address || '',
          totalDue: dueAmount,
          lastTransactionDate: getDhakaTodayKey(),
          updatedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          itemsNote: itemSummary || 'Groceries',
          status: 'unpaid',
        });
      }
    }

    const txTypeForDb = dueAmount > 0 && paidAmount === 0 ? 'baki' : 'sale';
    newTx = makeDemoTx({
      type: txTypeForDb,
      item_name: itemSummary || 'Retail Sale',
      quantity: items.length === 1 ? items[0].quantity : null,
      unit: items.length === 1 ? items[0].unit : '',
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
    });
    message = `Recorded: ${formatCurrency(totalAmount)}`;
  }

  if (newTx) {
    state.transactions.unshift(newTx);
  }
  const saved = saveDemoState(state);
  return { success: true, state: saved, transaction: newTx, message };
}

export function collectDemoDuePayment({ customerId, amount, paymentMethod = 'Cash', note = '' }, currentState) {
  const state = {
    ...currentState,
    customersBaki: [...(currentState?.customersBaki || [])],
    transactions: [...(currentState?.transactions || [])],
  };
  const idx = state.customersBaki.findIndex((c) => c.id === customerId);
  if (idx < 0) throw new Error('Customer due record not found.');

  const customer = { ...state.customersBaki[idx] };
  const currentDue = Math.max(0, Number(customer.totalDue) || 0);
  const cleanAmt = round2(Number(amount) || 0);
  if (!Number.isFinite(cleanAmt) || cleanAmt <= 0 || cleanAmt > currentDue + 0.001) {
    throw new Error('Invalid due collection amount.');
  }

  const paidAmount = Math.min(cleanAmt, currentDue);
  const nextDue = Math.max(0, round2(currentDue - paidAmount));
  customer.totalDue = nextDue;
  customer.status = nextDue === 0 ? 'paid' : 'unpaid';
  customer.lastTransactionDate = getDhakaTodayKey();
  state.customersBaki[idx] = customer;

  const cleanNote = String(note || '').trim();
  const txNote = cleanNote
    ? `Baki Payment: ${customer.customerName} (${cleanNote})`
    : nextDue === 0
    ? `Baki Cleared: ${customer.customerName}`
    : `Baki Payment: ${customer.customerName} paid ${formatCurrency(paidAmount)}`;

  const newTx = makeDemoTx({
    type: 'sale',
    item_name: 'Baki Payment',
    unit_price: paidAmount,
    amount: paidAmount,
    paid_amount: paidAmount,
    due_amount: 0,
    payment_method: paymentMethod || 'Cash',
    category: 'Baki Settlement',
    customer_id: customerId,
    customer_name: customer.customerName,
    note: txNote,
  });
  state.transactions.unshift(newTx);

  const saved = saveDemoState(state);
  return {
    success: true,
    state: saved,
    paidAmount,
    remainingDue: nextDue,
    transaction: newTx,
    message: `${customer.customerName} paid ${formatCurrency(paidAmount)}.`,
  };
}

export function markDemoBakiPaid(bakiId, currentState) {
  const customer = (currentState?.customersBaki || []).find((c) => c.id === bakiId);
  if (!customer) throw new Error('Customer due record not found.');
  return collectDemoDuePayment(
    { customerId: bakiId, amount: customer.totalDue, paymentMethod: 'Cash' },
    currentState
  );
}

export function adjustDemoInventoryStock(item, newStockCount, options = {}, currentState) {
  const state = {
    ...currentState,
    inventory: [...(currentState?.inventory || [])],
    transactions: [...(currentState?.transactions || [])],
  };
  const itemId = typeof item === 'object' ? item.id : item;
  const idx = state.inventory.findIndex((i) => i.id === itemId);
  if (idx < 0) return saveDemoState(state);

  const target = { ...state.inventory[idx] };
  const prevStock = Math.max(0, Number(target.stock) || 0);
  const safeNewStock = Math.max(0, Math.round((Number(newStockCount) + Number.EPSILON) * 1000) / 1000);
  const delta = Math.round((safeNewStock - prevStock + Number.EPSILON) * 1000) / 1000;

  target.stock = safeNewStock;
  if (
    options?.newPrice !== undefined &&
    options?.newPrice !== null &&
    Number.isFinite(Number(options.newPrice)) &&
    Number(options.newPrice) >= 0
  ) {
    const safePrice = round2(Number(options.newPrice));
    target.sellingPrice = safePrice;
    target.sell_price = safePrice;
  }
  state.inventory[idx] = target;

  const itemUnit = target.unit || 'pcs';
  if (delta > 0 && options?.recordExpense) {
    const purchaseCost = Math.max(0, round2(Number(options.purchaseCost) || 0));
    if (purchaseCost > 0) {
      state.transactions.unshift(
        makeDemoTx({
          type: 'expense',
          item_name: target.name,
          quantity: delta,
          unit: itemUnit,
          unit_price: round2(purchaseCost / delta),
          amount: purchaseCost,
          paid_amount: purchaseCost,
          due_amount: 0,
          payment_method: 'Cash',
          category: 'Inventory Restock',
          customer_name: target.supplier || 'Wholesale Supplier',
          note: `স্টক ক্রয়: ${target.nameBn || target.name} (+${delta} ${itemUnit})`,
        })
      );
    }
  } else if (delta < 0 && options?.decreaseMode === 'cash_sale') {
    const removedQty = Math.abs(delta);
    const unitSell = Math.max(0, Number(options.unitPrice ?? target.sellingPrice) || 0);
    const saleAmount = Math.max(0, round2(removedQty * unitSell));
    const unitCost = Math.max(0, Number(target.costPrice) || 0);
    const profit = unitCost > 0 ? round2((unitSell - unitCost) * removedQty) : 0;

    state.transactions.unshift(
      makeDemoTx({
        type: 'sale',
        item_name: `${target.name} (${removedQty} ${itemUnit})`,
        quantity: removedQty,
        unit: itemUnit,
        unit_price: unitSell,
        amount: saleAmount,
        paid_amount: saleAmount,
        due_amount: 0,
        items: [
          {
            matchedItemId: target.id,
            item_name: target.name,
            name_en: target.nameEn || target.name,
            name_bn: target.nameBn || '',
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
        customer_name: 'Walk-in Customer',
        note: `Sale: ${target.name} (${removedQty} ${itemUnit})`,
      })
    );
  }

  return saveDemoState(state);
}

export function deleteDemoTransactionWithRollback(txId, currentState) {
  const state = {
    ...currentState,
    inventory: [...(currentState?.inventory || [])],
    customersBaki: [...(currentState?.customersBaki || [])],
    transactions: [...(currentState?.transactions || [])],
  };

  const txIdx = state.transactions.findIndex((t) => t.id === txId);
  if (txIdx < 0) return { success: false, state };
  const tx = state.transactions[txIdx];

  const isSettlement =
    tx.type === 'baki_payment' ||
    tx.category === 'Baki Settlement' ||
    String(tx.itemName || '').toLowerCase() === 'baki payment' ||
    String(tx.itemName || '').toLowerCase() === 'baki settlement' ||
    String(tx.note || '').startsWith('Baki Payment:') ||
    String(tx.note || '').startsWith('Baki Cleared:');

  const findCustIdx = () => {
    if (tx.customerId) {
      const idx = state.customersBaki.findIndex((c) => c.id === tx.customerId);
      if (idx >= 0) return idx;
    }
    const clean = normName(tx.customer || '').toLowerCase();
    if (!clean || ['walk-in customer', 'operating expense', 'wholesale supplier'].includes(clean)) return -1;
    return state.customersBaki.findIndex((c) => normName(c.customerName).toLowerCase() === clean);
  };

  if (isSettlement) {
    const collected = Math.max(0, Number(tx.paidAmount ?? tx.amount) || 0);
    const cIdx = findCustIdx();
    if (cIdx >= 0 && collected > 0) {
      const nextDue = Math.max(0, round2((Number(state.customersBaki[cIdx].totalDue) || 0) + collected));
      state.customersBaki[cIdx] = {
        ...state.customersBaki[cIdx],
        totalDue: nextDue,
        status: nextDue === 0 ? 'paid' : 'unpaid',
      };
    }
  } else if (tx.type === 'sale' || tx.type === 'baki') {
    const lineItems =
      Array.isArray(tx.items) && tx.items.length > 0
        ? tx.items
        : tx.itemName && Number(tx.quantity) > 0
        ? [{ item_name: tx.itemName, quantity: tx.quantity, unit: tx.unit }]
        : [];

    for (const line of lineItems) {
      const qty = Math.max(0, Number(line?.quantity) || 0);
      if (qty <= 0) continue;
      const match = findInventoryMatch(line.item_name || '', line.matchedItemId || null, state.inventory);
      if (match) {
        const iIdx = state.inventory.findIndex((i) => i.id === match.id);
        if (iIdx >= 0) {
          const baseQty = convertToBaseUnit(qty, line.unit || match.unit, match.unit);
          state.inventory[iIdx] = {
            ...state.inventory[iIdx],
            stock: Math.max(0, round2((Number(state.inventory[iIdx].stock) || 0) + baseQty)),
          };
        }
      }
    }

    const unpaidDue =
      tx.dueAmount !== null && tx.dueAmount !== undefined
        ? Math.max(0, Number(tx.dueAmount) || 0)
        : tx.type === 'baki'
        ? Math.max(0, Number(tx.amount) || 0)
        : 0;

    if (unpaidDue > 0) {
      const cIdx = findCustIdx();
      if (cIdx >= 0) {
        const nextDue = Math.max(0, round2((Number(state.customersBaki[cIdx].totalDue) || 0) - unpaidDue));
        state.customersBaki[cIdx] = {
          ...state.customersBaki[cIdx],
          totalDue: nextDue,
          status: nextDue === 0 ? 'paid' : 'unpaid',
        };
      }
    }
  }

  state.transactions.splice(txIdx, 1);
  const saved = saveDemoState(state);
  return { success: true, state: saved, deletedTx: tx };
}

export function addDemoInventoryItem(itemData, currentState) {
  const state = {
    ...currentState,
    inventory: [...(currentState?.inventory || [])],
    transactions: [...(currentState?.transactions || [])],
  };

  const cleanName = String(itemData.name || '').trim();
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

  const addedQty = Math.max(0, Number(itemData.stock) || 0);
  const existingIdx = state.inventory.findIndex(
    (i) => String(i.name || '').trim().toLowerCase() === cleanName.toLowerCase()
  );

  if (existingIdx >= 0) {
    const ex = { ...state.inventory[existingIdx] };
    ex.stock = Math.max(0, round2((Number(ex.stock) || 0) + addedQty));
    if (itemData.costPrice) ex.costPrice = Number(itemData.costPrice);
    if (itemData.sellingPrice) ex.sellingPrice = Number(itemData.sellingPrice);
    if (nameEn) ex.nameEn = nameEn;
    if (nameBn) ex.nameBn = nameBn;
    state.inventory[existingIdx] = ex;
  } else {
    state.inventory.unshift({
      id: `demo-inv-${Date.now()}`,
      name: nameEn || cleanName,
      nameEn: nameEn || cleanName,
      nameBn: nameBn || '',
      name_en: nameEn || cleanName,
      name_bn: nameBn || '',
      category: itemData.category || 'Grocery',
      stock: addedQty,
      unit: itemData.unit || 'pcs',
      lowStockThreshold: Math.max(0, Number(itemData.lowStockThreshold) || 5),
      costPrice: Math.max(0, Number(itemData.costPrice) || 0),
      sellingPrice: Math.max(0, Number(itemData.sellingPrice) || 0),
      supplier: itemData.supplier || '',
      sku: `SKU-D${String(Date.now()).slice(-4)}`,
    });
  }

  const expAmt = Math.max(0, round2(Number(itemData.initialExpenseAmount) || 0));
  if (itemData.recordInitialExpense && expAmt > 0 && addedQty > 0) {
    state.transactions.unshift(
      makeDemoTx({
        type: 'expense',
        item_name: nameEn || cleanName,
        quantity: addedQty,
        unit: itemData.unit || 'pcs',
        unit_price: round2(expAmt / addedQty),
        amount: expAmt,
        paid_amount: expAmt,
        due_amount: 0,
        payment_method: 'Cash',
        category: 'Inventory Restock',
        customer_name: itemData.supplier || 'Wholesale Supplier',
        note: `স্টক ক্রয়: ${nameBn || nameEn || cleanName} (+${addedQty} ${itemData.unit || 'pcs'})`,
      })
    );
  }

  return saveDemoState(state);
}

export function updateDemoCustomerPhone(customerId, phone, currentState) {
  const state = {
    ...currentState,
    customersBaki: [...(currentState?.customersBaki || [])],
  };
  const idx = state.customersBaki.findIndex((c) => c.id === customerId);
  if (idx >= 0) {
    state.customersBaki[idx] = {
      ...state.customersBaki[idx],
      phone: normalizeBdPhone(phone) || '',
    };
  }
  return saveDemoState(state);
}

export function deleteDemoCustomerDue(customerId, currentState) {
  const state = {
    ...currentState,
    customersBaki: (currentState?.customersBaki || []).filter((c) => c.id !== customerId),
  };
  return saveDemoState(state);
}

export function importDemoBulkRows({ mode, rows = [], logRestockExpense = true }, currentState) {
  let working = { ...currentState };
  let importedCount = 0;

  if (mode === 'baki_khata') {
    for (const row of rows) {
      const custName = normName(row.customer_name || '');
      const dueAmount = Number(row.due_amount) || 0;
      if (!custName || dueAmount <= 0) continue;
      const res = confirmDemoTransaction(
        {
          type: 'baki_add',
          customerName: custName,
          customerPhone: row.phone || '',
          amount: dueAmount,
          total_amount: dueAmount,
          paid_amount: 0,
          due_amount: dueAmount,
          title: row.note || 'Imported from Baki Khata photo',
          items: [{ item_name: 'Baki Khata Import', quantity: 1, unit: 'entry', unit_price: dueAmount, line_total: dueAmount }],
        },
        working
      );
      working = res.state;
      importedCount += 1;
    }
  } else if (mode === 'wholesale_memo') {
    for (const row of rows) {
      const itemName = String(row.item_name || '').trim();
      if (!itemName) continue;
      const res = confirmDemoTransaction(
        {
          type: 'restock',
          logPurchaseExpense: logRestockExpense,
          items: [row],
          total_amount: Number(row.line_total) || 0,
        },
        working
      );
      working = res.state;
      importedCount += 1;
    }
  } else if (mode === 'sales_sheet') {
    for (const row of rows) {
      const itemName = String(row.item_name || '').trim();
      if (!itemName) continue;
      const isBaki = String(row.paid_status || '').toLowerCase() === 'baki';
      const amt = Number(row.amount) || 0;
      const res = confirmDemoTransaction(
        {
          type: isBaki ? 'baki_add' : 'sale',
          customerName: row.customer_name || (isBaki ? 'Credit Customer' : 'Walk-in Customer'),
          total_amount: amt,
          paid_amount: isBaki ? 0 : amt,
          due_amount: isBaki ? amt : 0,
          items: [{ item_name: itemName, quantity: Number(row.quantity) || 1, unit: row.unit || 'pcs', line_total: amt }],
        },
        working
      );
      working = res.state;
      importedCount += 1;
    }
  }

  return { state: working, importedCount };
}
