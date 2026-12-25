import React, { useState, useMemo } from 'react';
import { Plus, X, AlertCircle } from 'lucide-react';
import { formatTaka } from '../services/dokanApi';
import { isValidBdPhone } from '../utils/bakiRisk';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { ProductBadgeIcon } from '../utils/productIconMapper';
import { findInventoryMatch, round2 } from '../utils/calculations';
import CustomerSuggestDropdown from './CustomerSuggestDropdown';
import { buildCustomerDirectory, findMatchingCustomers } from '../utils/customerMatch';

export default function CartItemsEditor({
  type = 'sale',
  items = [],
  onItemsChange,
  totalAmount = 0,
  paidAmount = 0,
  onPaidChange,
  onTotalChange,
  paymentMethod = 'Cash',
  onPaymentMethodChange,
  customerName = '',
  onCustomerNameChange,
  customerPhone = '',
  onCustomerPhoneChange,
  supplier = '',
  onSupplierChange,
  logPurchaseExpense = true,
  onLogPurchaseExpenseChange,
  disabled = false,
  showItems = true,
  isNewProduct = false,
  inventoryList = [],
  customersList = [],
}) {
  const { t, lang } = useLanguage();
  const { td } = useLocalize();
  const [suggestField, setSuggestField] = useState(null);
  const [suggestIdx, setSuggestIdx] = useState(-1);
  const [justSelected, setJustSelected] = useState(false);

  const customerDirectory = useMemo(
    () => buildCustomerDirectory(customersList, []),
    [customersList]
  );
  const normalizedType = String(type || 'sale').trim().toLowerCase();
  const isRestock = normalizedType === 'restock';
  const isExpense = normalizedType === 'expense';
  const isSaleOrBaki = !isRestock && !isExpense;

  const safeTotal = Math.max(0, Number(totalAmount) || 0);
  const safePaid = Math.max(0, Math.min(safeTotal, Number(paidAmount) || 0));
  const dueAmount = isSaleOrBaki ? Math.max(0, safeTotal - safePaid) : 0;
  const needsCustomer =
    isSaleOrBaki &&
    dueAmount > 0 &&
    (!customerName || customerName.trim() === '' || customerName.trim().toLowerCase() === 'walk-in customer');
  const needsPhone = isSaleOrBaki && dueAmount > 0 && !isValidBdPhone(customerPhone);
  const hasMissingPrice =
    showItems &&
    isSaleOrBaki &&
    items.some((it) => Number(it.line_total) <= 0);

  const handleItemField = (idx, field, val) => {
    const next = items.map((item, i) => {
      if (i !== idx) return item;
      const updated = { ...item, [field]: val };

      if (isRestock) {
        const q = Number(field === 'quantity' ? val : updated.quantity) || 0;
        const bp = Number(field === 'buy_price' ? val : updated.buy_price) || 0;
        if (field === 'quantity' || field === 'buy_price') {
          updated.unit_price = bp;
          updated.line_total = round2(q * bp);
        }
      } else {
        if (field === 'quantity' || field === 'unit_price') {
          const q = Number(field === 'quantity' ? val : updated.quantity) || 0;
          const p = Number(field === 'unit_price' ? val : updated.unit_price) || 0;
          updated.line_total = round2(q * p);
        } else if (field === 'line_total') {
          const q = Number(updated.quantity) || 1;
          const lt = Number(val) || 0;
          if (q > 0) updated.unit_price = round2(lt / q);
        }
      }

      if (field === 'item_name' && inventoryList.length > 0 && !isNewProduct && !updated.isNewProduct) {
        const match = findInventoryMatch(String(val), null, inventoryList);
        updated.matchedItemId = match ? match.id : null;
        if (match && !isRestock && Number(updated.unit_price) === 0 && Number(match.sellingPrice) > 0) {
          updated.unit = updated.unit || match.unit || 'pcs';
          updated.unit_price = Number(match.sellingPrice);
          updated.line_total = round2((Number(updated.quantity) || 1) * Number(match.sellingPrice));
        }
      }
      return updated;
    });
    onItemsChange(next);
  };

  const handleAddItem = () => {
    onItemsChange([
      ...items,
      {
        matchedItemId: null,
        item_name: '',
        quantity: 1,
        unit: 'kg',
        buy_price: 0,
        sell_price: 0,
        unit_price: 0,
        line_total: 0,
      }
    ]);
  };

  const handleRemoveItem = (idx) => {
    if (items.length <= 1) return;
    onItemsChange(items.filter((_, i) => i !== idx));
  };

  const stockTotalValue = items.reduce(
    (sum, it) => sum + Math.round((Number(it.quantity) || 0) * (Number(it.buy_price) || 0)),
    0
  );

  return (
    <div className="space-y-3">
      {/* Multi-Item Editable List */}
      {showItems && (
        <div className="space-y-2 rounded-2xl bg-slate-50/80 border border-slate-200/80 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              {t('hitl.itemsLabel')} ({items.length})
            </span>
            {!disabled && (
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 hover:text-brand-800 bg-brand-50 hover:bg-brand-100 px-2 py-0.5 rounded-lg border border-brand-200 transition"
              >
                <Plus className="w-3 h-3" />
                <span>{t('hitl.addItem')}</span>
              </button>
            )}
          </div>

          {/* Desktop Column Headers (non-restock) */}
          {!isRestock && (
            <div className="hidden sm:grid grid-cols-12 gap-1.5 px-2 text-[10px] font-bold text-slate-500">
              <div className="col-span-4 pl-7">{lang === 'bn' ? 'পণ্যের নাম' : 'Item Name'}</div>
              <div className="col-span-2">{lang === 'bn' ? 'পরিমাণ' : 'Qty'}</div>
              <div className="col-span-2">{lang === 'bn' ? 'একক' : 'Unit'}</div>
              <div className="col-span-2">{lang === 'bn' ? 'দর (৳)' : 'Rate (৳)'}</div>
              <div className="col-span-2 text-right pr-6">{lang === 'bn' ? 'মোট' : 'Total'}</div>
            </div>
          )}

          <div className="space-y-2">
            {items.map((item, idx) => {
              const rowStockValue = Math.round((Number(item.quantity) || 0) * (Number(item.buy_price) || 0));
              const computedLineTotal = round2((Number(item.quantity) || 0) * (Number(item.unit_price) || 0));
              return isRestock ? (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-end bg-white p-2.5 rounded-xl border border-slate-200/70 text-xs">
                  <div className="col-span-12 sm:col-span-4">
                    <label className="text-[9px] font-bold text-slate-400 uppercase block mb-0.5">{t('hitl.itemNamePh')}</label>
                    <input
                      type="text"
                      disabled={disabled}
                      placeholder={t('hitl.itemNamePh')}
                      value={item.item_name || ''}
                      onChange={(e) => handleItemField(idx, 'item_name', e.target.value)}
                      className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-slate-50/50 font-medium text-slate-800 disabled:opacity-70"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[9px] font-bold text-slate-400 uppercase block mb-0.5">{t('hitl.qtyPh')}</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={disabled}
                      value={item.quantity ?? ''}
                      onChange={(e) => handleItemField(idx, 'quantity', e.target.value)}
                      className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-slate-50/50 text-slate-800 disabled:opacity-70"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-1">
                    <label className="text-[9px] font-bold text-slate-400 uppercase block mb-0.5">{t('hitl.unitPh')}</label>
                    <input
                      type="text"
                      disabled={disabled}
                      value={item.unit || ''}
                      onChange={(e) => handleItemField(idx, 'unit', e.target.value)}
                      className="w-full px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50/50 text-slate-600 disabled:opacity-70"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[9px] font-bold text-slate-400 uppercase block mb-0.5">{t('hitl.buyPricePh')}</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={disabled}
                      value={item.buy_price ?? 0}
                      onChange={(e) => handleItemField(idx, 'buy_price', e.target.value)}
                      className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-slate-50/50 text-slate-800 font-semibold disabled:opacity-70"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-2">
                    <label className="text-[9px] font-bold text-emerald-700 uppercase block mb-0.5">{t('hitl.sellPricePh')}</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={disabled}
                      value={item.sell_price ?? 0}
                      onChange={(e) => handleItemField(idx, 'sell_price', e.target.value)}
                      className="w-full px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50/40 text-emerald-800 font-bold disabled:opacity-70"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-1 flex items-center justify-end gap-1 pb-1">
                    <span className="text-[10px] font-bold text-slate-500" title="Stock Value (Qty × Buy Price)">
                      {formatTaka(rowStockValue)}
                    </span>
                    {!disabled && items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        title="Remove item"
                        className="p-1 text-slate-400 hover:text-coral-600 rounded-md hover:bg-coral-50"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-end sm:items-center bg-white p-2.5 sm:p-2 rounded-xl border border-slate-200/70 text-xs">
                  {/* 1. Item Name */}
                  <div className="col-span-12 sm:col-span-4">
                    <label className="sm:hidden text-[9px] font-bold text-slate-400 block mb-0.5 pl-7">
                      {lang === 'bn' ? 'পণ্যের নাম' : 'Item Name'}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <ProductBadgeIcon name={item.item_name} size="sm" />
                      <input
                        type="text"
                        disabled={disabled}
                        placeholder={t('hitl.itemNamePh')}
                        value={item.item_name || ''}
                        onChange={(e) => handleItemField(idx, 'item_name', e.target.value)}
                        className="w-full min-w-0 px-2 py-1.5 sm:py-1 rounded-lg border border-slate-200 bg-slate-50/50 font-medium text-slate-800 disabled:opacity-70"
                      />
                    </div>
                  </div>
                  {/* 2. Qty */}
                  <div className="col-span-3 sm:col-span-2">
                    <label className="sm:hidden text-[9px] font-bold text-slate-400 block mb-0.5">
                      {lang === 'bn' ? 'পরিমাণ' : 'Qty'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={disabled}
                      placeholder={lang === 'bn' ? 'পরিমাণ' : 'Qty'}
                      value={item.quantity ?? ''}
                      onChange={(e) => handleItemField(idx, 'quantity', e.target.value)}
                      className="w-full min-w-0 px-2 py-1.5 sm:py-1 rounded-lg border border-slate-200 bg-slate-50/50 text-slate-800 font-semibold disabled:opacity-70"
                    />
                  </div>
                  {/* 3. Unit */}
                  <div className="col-span-3 sm:col-span-2">
                    <label className="sm:hidden text-[9px] font-bold text-slate-400 block mb-0.5">
                      {lang === 'bn' ? 'একক' : 'Unit'}
                    </label>
                    <input
                      type="text"
                      list="dokan-unit-options"
                      disabled={disabled}
                      placeholder={lang === 'bn' ? 'একক' : 'Unit'}
                      value={item.unit || ''}
                      onChange={(e) => handleItemField(idx, 'unit', e.target.value)}
                      className="w-full min-w-0 px-2 py-1.5 sm:py-1 rounded-lg border border-slate-200 bg-slate-50/50 text-slate-600 disabled:opacity-70"
                    />
                  </div>
                  {/* 4. Unit Price (Rate) */}
                  <div className="col-span-3 sm:col-span-2">
                    <label className="sm:hidden text-[9px] font-bold text-slate-400 block mb-0.5">
                      {lang === 'bn' ? 'দর (৳)' : 'Rate'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={disabled}
                      placeholder={lang === 'bn' ? 'দর' : 'Rate'}
                      title={lang === 'bn' ? 'প্রতি একক দর' : 'Unit price'}
                      value={item.unit_price ?? 0}
                      onChange={(e) => handleItemField(idx, 'unit_price', e.target.value)}
                      className={`w-full min-w-0 px-2 py-1.5 sm:py-1 rounded-lg border bg-slate-50/50 text-slate-800 font-semibold disabled:opacity-70 ${
                        isSaleOrBaki && computedLineTotal <= 0
                          ? 'border-amber-400 ring-1 ring-amber-200'
                          : 'border-slate-200'
                      }`}
                    />
                  </div>
                  {/* 5. Read-Only Calculated Line Total (Qty × Rate) + Remove × */}
                  <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1 pb-1 sm:pb-0">
                    <span
                      title={`${item.quantity || 0} × ${item.unit_price || 0} = ${computedLineTotal}`}
                      className={`px-1.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap tabular-nums ${
                        isSaleOrBaki && computedLineTotal <= 0
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-emerald-50 text-[#054437] border border-emerald-100'
                      }`}
                    >
                      {formatTaka(computedLineTotal)}
                    </span>
                    {!disabled && items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        title={lang === 'bn' ? 'বাদ দিন' : 'Remove item'}
                        aria-label={lang === 'bn' ? 'বাদ দিন' : 'Remove item'}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 shrink-0 transition"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <datalist id="dokan-unit-options">
            <option value="kg" />
            <option value="pcs" />
            <option value="L" />
            <option value="gm" />
            <option value="ml" />
            <option value="pack" />
            <option value="hali" />
            <option value="dozen" />
            <option value="bosta" />
          </datalist>
          {hasMissingPrice && (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-xl">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{t('hitl.missingPriceWarn')}</span>
            </div>
          )}
        </div>
      )}

      {/* CONDITIONAL FOOTER BY TRANSACTION TYPE */}
      {isRestock && (
        <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="bg-white p-2 rounded-xl border border-slate-200/70">
              <div className="text-[10px] font-bold text-slate-400 uppercase">{t('hitl.totalStockValue')}</div>
              <div className="text-sm font-extrabold text-slate-900 mt-0.5">{formatTaka(stockTotalValue || safeTotal)}</div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase block mb-0.5">{t('hitl.supplierOpt')}</label>
              <input
                type="text"
                disabled={disabled}
                placeholder={t('hitl.supplierPh')}
                value={supplier}
                onChange={(e) => onSupplierChange && onSupplierChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 disabled:opacity-70"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase block mb-0.5">{t('hitl.paymentMethod')}</label>
              <select
                disabled={disabled}
                value={paymentMethod === 'Split' || paymentMethod === 'Baki' || paymentMethod === 'Baki / Credit' ? 'Cash' : paymentMethod}
                onChange={(e) => onPaymentMethodChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 font-medium disabled:opacity-70"
              >
                <option value="Cash">Cash</option>
                <option value="bKash">bKash</option>
                <option value="Nagad">Nagad</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer select-none pt-0.5">
            <input
              type="checkbox"
              disabled={disabled}
              checked={logPurchaseExpense}
              onChange={(e) => onLogPurchaseExpenseChange && onLogPurchaseExpenseChange(e.target.checked)}
              className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            <span>{t('hitl.logExpenseCheck')}</span>
          </label>
        </div>
      )}

      {isExpense && (
        <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="bg-white p-2 rounded-xl border border-slate-200/70">
            <label className="text-[10px] font-bold text-slate-400 uppercase block">{t('hitl.totalExpense')}</label>
            <input
              type="number"
              min="0"
              disabled={disabled}
              value={safeTotal}
              onChange={(e) => onTotalChange && onTotalChange(Math.max(0, Number(e.target.value) || 0))}
              className="w-full mt-0.5 font-extrabold text-sm text-coral-600 bg-transparent focus:outline-none disabled:opacity-75"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase block mb-0.5">Payment Method</label>
            <select
              disabled={disabled}
              value={paymentMethod === 'Split' || paymentMethod === 'Baki' || paymentMethod === 'Baki / Credit' ? 'Cash' : paymentMethod}
              onChange={(e) => onPaymentMethodChange(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 font-medium disabled:opacity-70"
            >
              <option value="Cash">Cash</option>
              <option value="bKash">bKash</option>
              <option value="Nagad">Nagad</option>
            </select>
          </div>
          <datalist id="dokan-unit-options">
            <option value="kg" />
            <option value="pcs" />
            <option value="L" />
            <option value="gm" />
            <option value="ml" />
            <option value="pack" />
            <option value="hali" />
            <option value="dozen" />
            <option value="bosta" />
          </datalist>
          {hasMissingPrice && (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-xl">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{t('hitl.missingPriceWarn')}</span>
            </div>
          )}
        </div>
      )}

      {isSaleOrBaki && (
        <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white p-2 rounded-xl border border-slate-200/70">
              <div className="text-[10px] font-bold text-slate-400 uppercase">{t('hitl.totalBill')}</div>
              <div className="text-sm font-extrabold text-slate-900 mt-0.5">{formatTaka(safeTotal)}</div>
            </div>

            <div className="bg-white p-2 rounded-xl border border-emerald-200">
              <label className="text-[10px] font-bold text-emerald-700 uppercase block">{t('hitl.paidNow')}</label>
              <input
                type="number"
                min="0"
                max={safeTotal}
                disabled={disabled}
                value={safePaid}
                onChange={(e) => onPaidChange(Math.max(0, Number(e.target.value) || 0))}
                className="w-full mt-0.5 font-extrabold text-sm text-emerald-700 bg-transparent focus:outline-none disabled:opacity-75"
              />
            </div>

            <div className={`p-2 rounded-xl border ${dueAmount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200/70'}`}>
              <div className="text-[10px] font-bold text-amber-800 uppercase">{t('hitl.remainingDue')}</div>
              <div className={`text-sm font-extrabold mt-0.5 ${dueAmount > 0 ? 'text-amber-800' : 'text-slate-400'}`}>
                {formatTaka(dueAmount)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {dueAmount === 0 && (
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-0.5">{t('hitl.paidVia')}</label>
                <select
                  disabled={disabled}
                  value={paymentMethod === 'Split' || paymentMethod === 'Baki' || paymentMethod === 'Baki / Credit' ? 'Cash' : paymentMethod}
                  onChange={(e) => onPaymentMethodChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 font-medium disabled:opacity-70"
                >
                  <option value="Cash">Cash</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                </select>
              </div>
            )}

            {(() => {
              const q =
                suggestField === 'name'
                  ? customerName
                  : suggestField === 'phone'
                  ? customerPhone
                  : '';
              const matches =
                suggestField && !justSelected && !disabled
                  ? findMatchingCustomers(q, customerDirectory, td, 5)
                  : [];

              const selectCustomer = (cust) => {
                onCustomerNameChange?.(cust.name || '');
                if (cust.phone) onCustomerPhoneChange?.(cust.phone);
                setJustSelected(true);
                setSuggestField(null);
                setSuggestIdx(-1);
              };

              const handleKeyDown = (e) => {
                if (matches.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSuggestIdx((p) => (p < matches.length - 1 ? p + 1 : 0));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSuggestIdx((p) => (p > 0 ? p - 1 : matches.length - 1));
                } else if (e.key === 'Enter' && suggestIdx >= 0) {
                  e.preventDefault();
                  selectCustomer(matches[suggestIdx]);
                } else if (e.key === 'Escape') {
                  setSuggestField(null);
                  setSuggestIdx(-1);
                }
              };

              return (
                <>
                  <div className="relative">
                    <label className="text-[10px] font-bold text-slate-400 uppercase block mb-0.5">
                      {t('hitl.customerNameReq')} {dueAmount > 0 && <span className="text-rose-600">*</span>}
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      disabled={disabled}
                      required={dueAmount > 0}
                      placeholder={dueAmount > 0 ? t('hitl.customerNamePhReq') : t('hitl.customerNamePhOpt')}
                      value={customerName}
                      onFocus={() => setSuggestField('name')}
                      onBlur={() => setSuggestField(null)}
                      onKeyDown={handleKeyDown}
                      onChange={(e) => {
                        setJustSelected(false);
                        setSuggestField('name');
                        setSuggestIdx(-1);
                        onCustomerNameChange(e.target.value);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-xl border bg-white text-slate-800 disabled:opacity-70 ${
                        needsCustomer ? 'border-rose-400 ring-1 ring-rose-200' : 'border-slate-200'
                      }`}
                    />
                    <CustomerSuggestDropdown
                      isOpen={suggestField === 'name'}
                      matches={matches}
                      activeIndex={suggestIdx}
                      onSelect={selectCustomer}
                    />
                  </div>

                  {dueAmount > 0 && (
                    <div className="relative">
                      <label className="text-[10px] font-bold text-slate-400 uppercase block mb-0.5">
                        {t('hitl.whatsappReq')} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="tel"
                        autoComplete="off"
                        disabled={disabled}
                        required
                        placeholder={t('hitl.whatsappPh')}
                        value={customerPhone}
                        onFocus={() => setSuggestField('phone')}
                        onBlur={() => setSuggestField(null)}
                        onKeyDown={handleKeyDown}
                        onChange={(e) => {
                          setJustSelected(false);
                          setSuggestField('phone');
                          setSuggestIdx(-1);
                          onCustomerPhoneChange && onCustomerPhoneChange(e.target.value);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-xl border bg-white text-slate-800 disabled:opacity-70 ${
                          needsPhone ? 'border-rose-400 ring-1 ring-rose-200' : 'border-slate-200'
                        }`}
                      />
                      <CustomerSuggestDropdown
                        isOpen={suggestField === 'phone'}
                        matches={matches}
                        activeIndex={suggestIdx}
                        onSelect={selectCustomer}
                      />
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {(needsCustomer || needsPhone) && (
            <div className="flex items-center gap-1.5 text-[11px] text-rose-800 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>
                {t('hitl.bakiValidationWarn', { amount: formatTaka(dueAmount) })}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
