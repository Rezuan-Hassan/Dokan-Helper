import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  CheckCircle2,
  Receipt,
  Sparkles,
  User,
  Phone,
  AlertCircle,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { ProductBadgeIcon } from '../utils/productIconMapper';
import { calculateTransactionTotals, round2 } from '../utils/calculations';
import { getUnitFamily, convertToBaseUnit } from '../utils/unitConverter';
import { isValidBdPhone, normalizeBdPhone } from '../utils/bakiRisk';
import { confirmTransaction, normalizeBengaliNumerals } from '../services/dokanApi';

function getSwitchableUnits(baseUnit = 'pcs') {
  const family = getUnitFamily(baseUnit);
  if (family === 'weight') return ['kg', 'gm'];
  if (family === 'volume') return ['liter', 'ml'];
  if (family === 'count') return ['pcs', 'hali', 'dozen'];
  return [baseUnit || 'pcs'];
}

export default function SellProduct({
  state,
  user,
  onStateUpdated,
  onViewCashMemo,
  onNotify,
}) {
  const { t } = useLanguage();
  const { td, fc, fq, fp, fn, lu, lc, lpm } = useLocalize();

  const inventory = useMemo(
    () => (Array.isArray(state?.inventory) ? state.inventory.filter(Boolean) : []),
    [state?.inventory]
  );
  const customers = useMemo(
    () => (Array.isArray(state?.customersBaki) ? state.customersBaki.filter(Boolean) : []),
    [state?.customersBaki]
  );

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paidNow, setPaidNow] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [completedTx, setCompletedTx] = useState(null);

  const categories = useMemo(() => {
    const set = new Set();
    inventory.forEach((item) => {
      if (item?.category) set.add(item.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [inventory]);

  const filteredInventory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      if (!item) return false;
      if (selectedCategory !== 'ALL' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const rawName = String(item.name || '').toLowerCase();
      const localizedName = String(td(item.name) || '').toLowerCase();
      const rawCat = String(item.category || '').toLowerCase();
      const localizedCat = String(lc(item.category) || '').toLowerCase();
      return (
        rawName.includes(q) ||
        localizedName.includes(q) ||
        rawCat.includes(q) ||
        localizedCat.includes(q)
      );
    });
  }, [inventory, search, selectedCategory, td, lc]);

  const addToCart = (item) => {
    const stockVal = Number(item?.stock ?? item?.quantity ?? 0) || 0;
    if (!item || stockVal <= 0) return;
    setCompletedTx(null);
    setErrorMsg('');
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.id === item.id ? { ...c, qty: round2(Number(c.qty || 0) + 1) } : c
        );
      }
      return [
        ...prev,
        {
          id: item.id,
          name: item.name || 'Item',
          baseUnit: item.unit || 'pcs',
          unit: item.unit || 'pcs',
          qty: 1,
          unitPrice: round2(item.sellingPrice ?? item.sell_price ?? item.costPrice ?? item.buy_price ?? 0),
          buyPrice: round2(item.costPrice ?? item.buy_price ?? 0),
          maxStock: stockVal,
        },
      ];
    });
  };

  const updateCartItem = (id, patch) => {
    setErrorMsg('');
    setCart((prev) =>
      prev
        .map((c) => (c.id === id ? { ...c, ...patch } : c))
        .filter((c) => Number(c.qty) > 0)
    );
  };

  const changeUnit = (cartItem, nextUnit) => {
    const inv = inventory.find((i) => i.id === cartItem.id);
    const baseUnitPrice = round2(inv?.sellingPrice || inv?.sell_price || cartItem.unitPrice || 0);
    const factor = convertToBaseUnit(1, nextUnit, cartItem.baseUnit) || 1;
    const nextPrice = round2(baseUnitPrice * factor);
    updateCartItem(cartItem.id, {
      unit: nextUnit,
      unitPrice: nextPrice,
    });
  };

  const stepQty = (cartItem, delta) => {
    const next = round2(Math.max(0, Number(cartItem.qty || 0) + delta));
    if (next <= 0) {
      setCart((prev) => prev.filter((c) => c.id !== cartItem.id));
    } else {
      updateCartItem(cartItem.id, { qty: next });
    }
  };

  const isDueOrPartial = paymentMethod === 'Due' || paymentMethod === 'Partial';

  const billSummary = useMemo(() => {
    const cleanDiscount = Math.max(0, round2(normalizeBengaliNumerals(String(discount || '0'))));
    const rawItems = cart.map((c) => ({
      matchedItemId: c.id,
      product_id: c.id,
      item_name: c.name,
      quantity: Math.max(0, Number(c.qty) || 0),
      unit: c.unit,
      unit_price: round2(c.unitPrice),
      buy_price: round2(c.buyPrice),
      line_total: round2((Number(c.qty) || 0) * round2(c.unitPrice)),
    }));

    const parsedPaid =
      paymentMethod === 'Due'
        ? 0
        : paymentMethod === 'Partial'
        ? Math.max(0, round2(normalizeBengaliNumerals(String(paidNow || '0'))))
        : undefined;

    const computed = calculateTransactionTotals(
      {
        type: paymentMethod === 'Due' ? 'baki' : 'sale',
        items: rawItems,
        discount: cleanDiscount,
        payment_method: paymentMethod,
        paid_amount: parsedPaid,
      },
      inventory
    );

    return computed;
  }, [cart, discount, paymentMethod, paidNow, inventory]);

  const handleCompleteSale = async () => {
    if (cart.length === 0 || isSubmitting) return;
    setErrorMsg('');

    const normalizedPhone = normalizeBdPhone(normalizeBengaliNumerals(customerPhone));
    if (isDueOrPartial) {
      if (!customerName.trim() || !isValidBdPhone(normalizedPhone)) {
        setErrorMsg(t('sell.dueValidationError'));
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const txPayload = {
        type: paymentMethod === 'Due' ? 'baki' : 'sale',
        items: billSummary.items,
        subtotal: billSummary.subtotal,
        discount: billSummary.discount,
        total_amount: billSummary.total_amount,
        amount: billSummary.total_amount,
        paid_amount: billSummary.paid_amount,
        due_amount: billSummary.due_amount,
        profit: billSummary.profit,
        payment_method: paymentMethod,
        customerName: customerName.trim() || undefined,
        customerPhone: normalizedPhone || undefined,
      };

      const res = await confirmTransaction(txPayload, state, user?.id);
      if (res?.state) {
        onStateUpdated(res.state);
      }
      setCompletedTx(res?.transaction || null);
      setCart([]);
      setDiscount('');
      setPaidNow('');
      setCustomerName('');
      setCustomerPhone('');
      setPaymentMethod('Cash');
      if (onNotify) {
        onNotify(t('sell.saleSuccessTitle'), 'success');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to record sale');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#054437] tracking-tight flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-emerald-100 text-[#054437] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </span>
            {t('sell.title')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">{t('sell.subtitle')}</p>
        </div>
      </div>

      {/* Success Banner */}
      {completedTx && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#054437]">{t('sell.saleSuccessTitle')}</p>
              <p className="text-xs text-emerald-700 mt-0.5">
                {t('sell.grandTotal')}: {fc(completedTx.amount)} • {lpm(completedTx.paymentMethod || 'Cash')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onViewCashMemo && onViewCashMemo(completedTx)}
              className="px-4 py-2 rounded-xl bg-[#054437] hover:bg-[#065747] text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs"
            >
              <Receipt className="w-4 h-4" />
              {t('sell.viewCashMemo')}
            </button>
            <button
              type="button"
              onClick={() => setCompletedTx(null)}
              className="px-3 py-2 rounded-xl bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t('sell.newSale')}
            </button>
          </div>
        </div>
      )}

      {/* Two-Column POS Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL: Instant Product Catalog */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E2EBE7] p-4 sm:p-5 shadow-xs space-y-4">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('sell.searchPlaceholder')}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F4F7F6] border border-[#E2EBE7] text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#10B981]"
            />
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-[#054437] text-white shadow-xs'
                      : 'bg-[#F4F7F6] text-slate-600 hover:bg-emerald-50 hover:text-[#054437]'
                  }`}
                >
                  {cat === 'ALL' ? t('sell.allCategories') : lc(cat)}
                </button>
              );
            })}
          </div>

          {/* Product Grid */}
          {filteredInventory.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              {t('sell.emptyInventory')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[600px] overflow-y-auto pr-1">
              {filteredInventory.map((item) => {
                const stockNum = Number(item.stock ?? item.quantity ?? 0) || 0;
                const threshold = Number(item.lowStockThreshold ?? item.low_stock_threshold ?? 0) || 0;
                const itemSellPrice = round2(item.sellingPrice ?? item.sell_price ?? item.costPrice ?? item.buy_price ?? 0);
                const itemUnit = String(item.unit || 'pcs');
                const isOut = stockNum <= 0;
                const isLow = !isOut && stockNum <= threshold;
                const inCart = cart.find((c) => c.id === item.id);

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 transition flex flex-col justify-between gap-3 ${
                      inCart
                        ? 'border-[#10B981] bg-emerald-50/40 shadow-xs'
                        : 'border-[#E2EBE7] bg-white hover:border-emerald-200'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <ProductBadgeIcon name={item.name} category={item.category} size="lg" />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-slate-800 truncate">
                          {td(item.name)}
                        </h3>
                        <p className="text-xs font-semibold text-[#054437] mt-0.5">
                          {fc(itemSellPrice)} / {lu(itemUnit)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          isOut
                            ? 'bg-rose-50 text-rose-600'
                            : isLow
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {isOut
                          ? t('sell.outOfStock')
                          : `${fq(stockNum, itemUnit)} ${t('sell.leftInStock')}`}
                      </span>

                      {inCart ? (
                        <div className="flex items-center gap-1.5 bg-white border border-[#10B981] rounded-xl px-1.5 py-1">
                          <button
                            type="button"
                            onClick={() => stepQty(inCart, -1)}
                            className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-rose-100 hover:text-rose-600 flex items-center justify-center text-slate-700 transition"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-bold text-[#054437] min-w-[24px] text-center">
                            {fn(inCart.qty)}
                          </span>
                          <button
                            type="button"
                            onClick={() => stepQty(inCart, 1)}
                            className="w-6 h-6 rounded-lg bg-emerald-100 hover:bg-[#10B981] hover:text-white flex items-center justify-center text-[#054437] transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isOut}
                          onClick={() => addToCart(item)}
                          className="px-3 py-1.5 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold flex items-center gap-1 transition shadow-xs"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {t('sell.addToBill')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT PANEL: Live Sale Bill & Checkout */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E2EBE7] p-4 sm:p-5 shadow-xs space-y-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#054437]">{t('sell.billTitle')}</h2>
              {cart.length > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-[#054437]">
                  {fn(cart.length)} {t('sell.itemsCount')}
                </span>
              )}
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setErrorMsg('');
                }}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700"
              >
                {t('sell.clearBill')}
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#F4F7F6] text-slate-400 flex items-center justify-center mx-auto">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700">{t('sell.emptyBillTitle')}</p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">{t('sell.emptyBillDesc')}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Cart Items List */}
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                {cart.map((c) => {
                  const switchUnits = getSwitchableUnits(c.baseUnit);
                  const lineTotal = round2((Number(c.qty) || 0) * round2(c.unitPrice));
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-[#E2EBE7] bg-[#F4F7F6]/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-800 truncate">
                          {td(c.name)}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-bold text-[#054437]">
                            {fc(lineTotal)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) => prev.filter((item) => item.id !== c.id))
                            }
                            className="text-slate-400 hover:text-rose-600 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {/* Qty Controls */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => stepQty(c, -0.5)}
                            className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={c.qty}
                            onChange={(e) =>
                              updateCartItem(c.id, {
                                qty: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-14 text-center py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800"
                          />
                          <button
                            type="button"
                            onClick={() => stepQty(c, 0.5)}
                            className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>

                          {switchUnits.length > 1 ? (
                            <select
                              value={c.unit}
                              onChange={(e) => changeUnit(c, e.target.value)}
                              className="ml-1 py-1 px-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700"
                            >
                              {switchUnits.map((u) => (
                                <option key={u} value={u}>
                                  {lu(u)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="ml-1 text-xs font-semibold text-slate-500">
                              {lu(c.unit)}
                            </span>
                          )}
                        </div>

                        {/* Rate override */}
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] text-slate-500">{t('sell.unitPrice')}:</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={c.unitPrice}
                            onChange={(e) =>
                              updateCartItem(c.id, {
                                unitPrice: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-16 text-right py-1 px-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800"
                          />
                        </div>
                      </div>

                      {/* Quick quantity pills */}
                      <div className="flex items-center gap-1.5">
                        {[0.5, 1, 2, 5].map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => updateCartItem(c.id, { qty: q })}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition ${
                              Number(c.qty) === q
                                ? 'bg-[#054437] text-white border-[#054437]'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                            }`}
                          >
                            {fn(q)}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Discount & Totals */}
              <div className="rounded-xl bg-[#F4F7F6] p-3.5 space-y-2 border border-[#E2EBE7]">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>{t('sell.subtotal')}</span>
                  <span className="font-semibold">{fc(billSummary.subtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>{t('sell.discount')}</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    placeholder={fn(0)}
                    className="w-24 text-right py-1 px-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800"
                  />
                </div>
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-bold text-[#054437]">{t('sell.grandTotal')}</span>
                  <span className="text-lg font-extrabold text-[#054437]">
                    {fc(billSummary.total_amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-[#10B981]" />
                    {t('sell.estimatedProfit')}
                  </span>
                  <span className="font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    +{fc(billSummary.profit)}
                  </span>
                </div>
              </div>

              {/* Payment Method Pills */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 block">
                  {t('sell.paymentMethod')}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {['Cash', 'bKash', 'Nagad', 'Due', 'Partial'].map((method) => {
                    const active = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(method);
                          setErrorMsg('');
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                          active
                            ? 'bg-[#054437] text-white border-[#054437] shadow-xs'
                            : 'bg-white text-slate-600 border-[#E2EBE7] hover:border-emerald-300'
                        }`}
                      >
                        {lpm(method)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Partial Paid Now */}
              {paymentMethod === 'Partial' && (
                <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-amber-900">{t('sell.paidNow')}</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={paidNow}
                      onChange={(e) => setPaidNow(e.target.value)}
                      placeholder={fn(0)}
                      className="w-28 text-right py-1.5 px-2.5 rounded-lg bg-white border border-amber-300 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-amber-800 font-semibold">{t('sell.remainingDue')}</span>
                    <span className="font-bold text-rose-600">{fc(billSummary.due_amount)}</span>
                  </div>
                </div>
              )}

              {/* Customer Info for Due / Partial */}
              {isDueOrPartial && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                  {customers.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold text-slate-500 block">
                        {t('sell.quickCustomers')}:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {customers.slice(0, 6).map((cust) => {
                          const cName = String(cust.customerName ?? cust.name ?? '');
                          const cPhone = String(cust.phone ?? cust.customer_phone ?? '');
                          return (
                            <button
                              key={cust.id}
                              type="button"
                              onClick={() => {
                                setCustomerName(cName);
                                setCustomerPhone(cPhone);
                                setErrorMsg('');
                              }}
                              className="px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-[#10B981] text-[11px] font-semibold text-slate-700 transition"
                            >
                              {td(cName)}
                              {cPhone ? ` (${fp(cPhone)})` : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                        <User className="w-3 h-3" /> {t('sell.customerName')} *
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder={t('sell.customerNamePlaceholder')}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {t('sell.customerPhone')} *
                      </label>
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder={t('sell.customerPhonePlaceholder')}
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-800"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Validation Error */}
              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Primary Complete Sale CTA */}
              <button
                type="button"
                disabled={isSubmitting || cart.length === 0}
                onClick={handleCompleteSale}
                className="w-full py-3.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold flex items-center justify-center gap-2 transition shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('sell.completingSale')}
                  </>
                ) : (
                  <>
                    <Receipt className="w-4 h-4" />
                    {t('sell.completeSaleBtn')}
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
