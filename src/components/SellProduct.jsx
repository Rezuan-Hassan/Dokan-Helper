import React, { useState, useMemo, useRef, useEffect } from 'react';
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
  MessageCircle,
  MapPin,
  Banknote,
  ArrowDown,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { useShopProfile } from '../context/ShopProfileContext';
import { ProductBadgeIcon } from '../utils/productIconMapper';
import { calculateTransactionTotals, round2 } from '../utils/calculations';
import { getUnitFamily, convertToBaseUnit } from '../utils/unitConverter';
import {
  isValidBdPhone,
  normalizeBdPhone,
} from '../utils/bakiRisk';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { confirmTransaction, normalizeBengaliNumerals } from '../services/dokanApi';
import CustomerSuggestDropdown from './CustomerSuggestDropdown';
import { buildCustomerDirectory, findMatchingCustomers } from '../utils/customerMatch';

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
  const { t, lang } = useLanguage();
  const { td, tp, fc, fq, fp, fn, fnum, lu, lc, lpm } = useLocalize();
  const { profile } = useShopProfile();

  const inventory = useMemo(
    () => (Array.isArray(state?.inventory) ? state.inventory.filter(Boolean) : []),
    [state?.inventory]
  );
  const duesCustomers = useMemo(
    () => (Array.isArray(state?.customersBaki) ? state.customersBaki.filter(Boolean) : []),
    [state?.customersBaki]
  );
  const recentTransactions = useMemo(
    () => (Array.isArray(state?.transactions) ? state.transactions.filter(Boolean) : []),
    [state?.transactions]
  );

  // Silent in-memory deduplicated customer directory (only queried while typing)
  const customerDirectory = useMemo(
    () => buildCustomerDirectory(duesCustomers, recentTransactions),
    [duesCustomers, recentTransactions]
  );

  const [activeSuggestField, setActiveSuggestField] = useState(null); // 'name' | 'phone' | null
  const [suggestActiveIdx, setSuggestActiveIdx] = useState(-1);
  const [justSelectedCustomer, setJustSelectedCustomer] = useState(false);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [isPaidManuallyEdited, setIsPaidManuallyEdited] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [selectedPrevDue, setSelectedPrevDue] = useState(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [stockWarning, setStockWarning] = useState('');
  const [saleReceipt, setSaleReceipt] = useState(null);

  const nameInputRef = useRef(null);
  const phoneInputRef = useRef(null);
  const billPanelRef = useRef(null);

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
      const nameEn = String(item.nameEn || item.name_en || '').toLowerCase();
      const nameBn = String(item.nameBn || item.name_bn || '').toLowerCase();
      const localizedName = String(tp(item) || '').toLowerCase();
      const rawCat = String(item.category || '').toLowerCase();
      const localizedCat = String(lc(item.category) || '').toLowerCase();
      return (
        rawName.includes(q) ||
        nameEn.includes(q) ||
        nameBn.includes(q) ||
        localizedName.includes(q) ||
        rawCat.includes(q) ||
        localizedCat.includes(q)
      );
    });
  }, [inventory, search, selectedCategory, tp, lc]);

  // Compute subtotal, discount, grandTotal, and profit via centralized calculations.js
  const billSummary = useMemo(() => {
    const cleanDiscount = Math.max(
      0,
      round2(normalizeBengaliNumerals(String(discount || '0')))
    );
    const rawItems = cart.map((c) => ({
      matchedItemId: c.id,
      product_id: c.id,
      item_name: c.name,
      name_en: c.name_en || '',
      name_bn: c.name_bn || '',
      quantity: Math.max(0, Number(c.qty) || 0),
      unit: c.unit,
      unit_price: round2(c.unitPrice),
      buy_price: round2(c.buyPrice),
      line_total: round2((Number(c.qty) || 0) * round2(c.unitPrice)),
    }));

    return calculateTransactionTotals(
      {
        type: paymentMethod === 'Due' ? 'baki' : 'sale',
        items: rawItems,
        discount: cleanDiscount,
        payment_method: paymentMethod,
      },
      inventory
    );
  }, [cart, discount, paymentMethod, inventory]);

  const grandTotal = round2(billSummary.total_amount || 0);

  // Keep paidAmountInput synced automatically unless user manually edited it
  useEffect(() => {
    if (cart.length === 0) {
      setPaidAmountInput('');
      setIsPaidManuallyEdited(false);
      return;
    }
    if (!isPaidManuallyEdited) {
      setPaidAmountInput(paymentMethod === 'Due' ? '0' : String(grandTotal));
    }
  }, [grandTotal, paymentMethod, cart.length, isPaidManuallyEdited]);

  const parsedPaidEntered = Math.max(
    0,
    round2(normalizeBengaliNumerals(String(paidAmountInput === '' ? '0' : paidAmountInput)))
  );
  const dueAmount =
    grandTotal > 0 && parsedPaidEntered < grandTotal
      ? round2(grandTotal - parsedPaidEntered)
      : 0;
  const changeAmount =
    parsedPaidEntered > grandTotal ? round2(parsedPaidEntered - grandTotal) : 0;
  const recordedPaidAmount = Math.min(parsedPaidEntered, grandTotal);

  const showStockAlert = (msg) => {
    setStockWarning(msg);
    setTimeout(() => setStockWarning(''), 3000);
  };

  const addToCart = (item) => {
    const stockVal = Number(item?.stock ?? item?.quantity ?? 0) || 0;
    if (!item || stockVal <= 0) return;
    setSaleReceipt(null);
    setErrorMsg('');

    const existing = cart.find((c) => c.id === item.id);
    if (existing) {
      const nextBase = convertToBaseUnit(
        round2(Number(existing.qty || 0) + 1),
        existing.unit,
        existing.baseUnit
      );
      if (nextBase > stockVal + 0.0001) {
        showStockAlert(`${t('sell.stockLimitAlert')} (${fq(stockVal, existing.baseUnit)})`);
        return;
      }
    }

    setCart((prev) => {
      const found = prev.find((c) => c.id === item.id);
      if (found) {
        return prev.map((c) =>
          c.id === item.id ? { ...c, qty: round2(Number(c.qty || 0) + 1) } : c
        );
      }
      return [
        ...prev,
        {
          id: item.id,
          name: item.name || 'Item',
          name_en: item.nameEn || item.name_en || '',
          name_bn: item.nameBn || item.name_bn || '',
          baseUnit: item.unit || 'pcs',
          unit: item.unit || 'pcs',
          qty: 1,
          unitPrice: round2(
            item.sellingPrice ?? item.sell_price ?? item.costPrice ?? item.buy_price ?? 0
          ),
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
        .map((c) => {
          if (c.id !== id) return c;
          const nextItem = { ...c, ...patch };
          const baseNeeded = convertToBaseUnit(
            Number(nextItem.qty || 0),
            nextItem.unit,
            nextItem.baseUnit
          );
          if (baseNeeded > nextItem.maxStock + 0.0001) {
            showStockAlert(
              `${t('sell.stockLimitAlert')} (${fq(nextItem.maxStock, nextItem.baseUnit)})`
            );
            return c;
          }
          return nextItem;
        })
        .filter((c) => Number(c.qty) > 0)
    );
  };

  const changeUnit = (cartItem, nextUnit) => {
    const inv = inventory.find((i) => i.id === cartItem.id);
    const baseUnitPrice = round2(
      inv?.sellingPrice ?? inv?.sell_price ?? cartItem.unitPrice ?? 0
    );
    const factor = convertToBaseUnit(1, nextUnit, cartItem.baseUnit) || 1;
    const nextPrice = round2(baseUnitPrice * factor);
    const maxInNewUnit = round2(cartItem.maxStock / factor);
    const clampedQty =
      Number(cartItem.qty) > maxInNewUnit ? maxInNewUnit : Number(cartItem.qty);
    updateCartItem(cartItem.id, {
      unit: nextUnit,
      unitPrice: nextPrice,
      qty: clampedQty > 0 ? clampedQty : 1,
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

  const handleSelectPaymentMethod = (method) => {
    setPaymentMethod(method);
    setErrorMsg('');
    setIsPaidManuallyEdited(false);
    setPaidAmountInput(method === 'Due' ? '0' : String(grandTotal));
  };

  const handleCompleteSale = async () => {
    if (cart.length === 0 || isSubmitting) return;
    setErrorMsg('');

    const cleanName = customerName.trim();
    const normalizedPhone = normalizeBdPhone(normalizeBengaliNumerals(customerPhone));

    // Conditional Mandatory Validation ONLY when dueAmount > 0
    if (dueAmount > 0) {
      if (!cleanName) {
        setErrorMsg(t('sell.dueNameRequired'));
        nameInputRef.current?.focus();
        return;
      }
      if (!isValidBdPhone(normalizedPhone)) {
        setErrorMsg(t('sell.duePhoneRequired'));
        phoneInputRef.current?.focus();
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const effectivePaymentMethod =
        dueAmount > 0 && recordedPaidAmount > 0
          ? 'Split'
          : dueAmount > 0 && recordedPaidAmount === 0
          ? 'Baki'
          : paymentMethod === 'Due'
          ? 'Cash'
          : paymentMethod;

      const txPayload = {
        type: dueAmount > 0 && recordedPaidAmount === 0 ? 'baki' : 'sale',
        items: billSummary.items,
        subtotal: billSummary.subtotal,
        discount: billSummary.discount,
        total_amount: grandTotal,
        amount: grandTotal,
        paid_amount: recordedPaidAmount,
        due_amount: dueAmount,
        profit: billSummary.profit,
        payment_method: effectivePaymentMethod,
        customerName: cleanName || 'Walk-in Customer',
        customerPhone: isValidBdPhone(normalizedPhone) ? normalizedPhone : undefined,
        address: customerNote.trim() || undefined,
        note: customerNote.trim() || undefined,
      };

      const res = await confirmTransaction(txPayload, state, user?.id);
      if (res?.state) {
        onStateUpdated(res.state);
      }

      setSaleReceipt({
        transaction: res?.transaction || {
          id: `POS-${Date.now().toString().slice(-6)}`,
          type: txPayload.type,
          items: billSummary.items,
          discount: billSummary.discount,
          amount: grandTotal,
          paid_amount: recordedPaidAmount,
          due_amount: dueAmount,
          paymentMethod: effectivePaymentMethod,
          customer: cleanName || 'Walk-in Customer',
          customerPhone: isValidBdPhone(normalizedPhone) ? normalizedPhone : '',
          address: customerNote.trim() || '',
          createdAt: new Date().toISOString(),
        },
        items: billSummary.items,
        grandTotal,
        paidEntered: parsedPaidEntered,
        recordedPaid: recordedPaidAmount,
        dueAmount,
        changeAmount,
        paymentMethod: effectivePaymentMethod,
        customerName: cleanName || '',
        customerAddress: customerNote.trim() || '',
        customerPhone: isValidBdPhone(normalizedPhone) ? normalizedPhone : '',
      });

      setCart([]);
      setDiscount('');
      setPaidAmountInput('');
      setIsPaidManuallyEdited(false);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerNote('');
      setSelectedPrevDue(0);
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

  // ALWAYS generate WhatsApp Cash Memo strictly in Bangla (even if UI is English)
  const handleSendWhatsAppReceipt = () => {
    if (!saleReceipt) return;
    const toBnDigits = (v) =>
      String(v ?? '').replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)] || d);
    const shopName = profile?.shop_name || state?.shopInfo?.name || 'দোকান হেল্পার';
    const bkash = profile?.bkash_number ? toBnDigits(profile.bkash_number) : '';
    const nagad = profile?.nagad_number ? toBnDigits(profile.nagad_number) : '';
    const custLabel = saleReceipt.customerName || 'নগদ ক্রেতা';
    const waDate = toBnDigits(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(new Date())
    );

    const itemLines = (saleReceipt.items || [])
      .map((it) => {
        const name = it.name_bn || it.item_name || it.name || 'পণ্য';
        const qty = toBnDigits(it.quantity ?? 1);
        const total = toBnDigits(Math.round(Number(it.line_total || 0)).toLocaleString('en-IN'));
        return `• ${name} × ${qty} = ৳${total}`;
      })
      .join('\n');

    const lines = [
      `🧾 *ক্যাশ মেমো — ${shopName}*`,
      `📅 তারিখ: ${waDate}`,
      `👤 ক্রেতা: ${custLabel}`,
      saleReceipt.customerAddress ? `📍 ${saleReceipt.customerAddress}` : null,
      `────────────────`,
      itemLines,
      `────────────────`,
      `💰 মোট বিল: ৳${toBnDigits(Math.round(Number(saleReceipt.grandTotal || 0)).toLocaleString('en-IN'))}`,
      `✅ জমা: ৳${toBnDigits(Math.round(Number(saleReceipt.recordedPaid || 0)).toLocaleString('en-IN'))}`,
      saleReceipt.dueAmount > 0
        ? `📌 বাকি: ৳${toBnDigits(Math.round(Number(saleReceipt.dueAmount || 0)).toLocaleString('en-IN'))}`
        : null,
      bkash ? `বিকাশ: ${bkash}` : null,
      nagad ? `নগদ: ${nagad}` : null,
      ``,
      `ধন্যবাদ, আবার আসবেন!`,
    ]
      .filter((l) => l !== null)
      .join('\n');

    const url = buildWhatsAppUrl(saleReceipt.customerPhone, lines);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const isDueSale = dueAmount > 0;
  const latestSaleTx =
    saleReceipt?.transaction ||
    (Array.isArray(state?.transactions)
      ? state.transactions.find((tx) => tx && ['sale', 'baki'].includes(tx.type))
      : null);

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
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

        {latestSaleTx && onViewCashMemo && (
          <button
            type="button"
            onClick={() => onViewCashMemo(latestSaleTx)}
            className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-[#E2EBE7] hover:border-emerald-300 text-[#054437] text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
          >
            <Receipt className="w-4 h-4 text-[#10B981]" />
            <span>{lang === 'bn' ? 'ক্যাশ মেমো' : 'Cash Memo'}</span>
          </button>
        )}
      </div>

      {/* Post-Sale Success Card */}
      {saleReceipt && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#10B981] text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#054437]">{t('sell.saleSuccessTitle')}</p>
                <p className="text-xs text-emerald-800 mt-0.5">
                  {t('memo.customer')}:{' '}
                  <strong>
                    {saleReceipt.customerName
                      ? td(saleReceipt.customerName)
                      : t('sell.walkInCustomer')}
                  </strong>{' '}
                  • {t('sell.grandTotal')}: <strong>{fc(saleReceipt.grandTotal)}</strong> •{' '}
                  {t('sell.paidAmount')}: <strong>{fc(saleReceipt.recordedPaid)}</strong>
                  {saleReceipt.dueAmount > 0 && (
                    <span className="text-rose-700 font-bold">
                      {' '}
                      • {t('sell.remainingDueStatus')}: {fc(saleReceipt.dueAmount)}
                    </span>
                  )}
                  {saleReceipt.changeAmount > 0 && (
                    <span className="text-teal-700 font-bold">
                      {' '}
                      • {t('sell.changeToReturn')}: {fc(saleReceipt.changeAmount)}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {saleReceipt.transaction && (
                <button
                  type="button"
                  onClick={() => onViewCashMemo && onViewCashMemo(saleReceipt.transaction)}
                  className="px-4 py-2 rounded-xl bg-[#054437] hover:bg-[#065747] text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs"
                >
                  <Receipt className="w-4 h-4" />
                  {t('sell.viewCashMemo')}
                </button>
              )}
              {saleReceipt.customerPhone && (
                <button
                  type="button"
                  onClick={handleSendWhatsAppReceipt}
                  className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs"
                >
                  <MessageCircle className="w-4 h-4" />
                  {t('sell.sendWhatsappBill')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSaleReceipt(null)}
                className="px-3 py-2 rounded-xl bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('sell.newSale')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Warning Toast Banner */}
      {stockWarning && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-amber-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{stockWarning}</span>
        </div>
      )}

      {/* Two-Column POS Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL: Instant Product Catalog */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E2EBE7] p-4 sm:p-5 shadow-xs space-y-4">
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

          {filteredInventory.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              {t('sell.emptyInventory')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[620px] overflow-y-auto pr-1">
              {filteredInventory.map((item) => {
                const stockNum = Number(item.stock ?? item.quantity ?? 0) || 0;
                const threshold =
                  Number(item.lowStockThreshold ?? item.low_stock_threshold ?? 0) || 0;
                const itemSellPrice = round2(
                  item.sellingPrice ?? item.sell_price ?? item.costPrice ?? item.buy_price ?? 0
                );
                const itemUnit = String(item.unit || 'pcs');
                const isOut = stockNum <= 0;
                const isLow = !isOut && stockNum <= threshold;
                const inCart = cart.find((c) => c.id === item.id);

                const usedBase = inCart
                  ? convertToBaseUnit(Number(inCart.qty || 0), inCart.unit, inCart.baseUnit)
                  : 0;
                const remainingAfterCart = Math.max(0, round2(stockNum - usedBase));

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
                          {tp(item)}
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
                          : inCart
                          ? `${t('sell.stockPreview')}: ${fnum(stockNum)} → ${fq(
                              remainingAfterCart,
                              itemUnit
                            )}`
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

        {/* RIGHT PANEL: Live Sale Bill, Calculator & Customer Details */}
        <div
          ref={billPanelRef}
          id="pos-bill-panel"
          className="lg:col-span-5 bg-white rounded-2xl border border-[#E2EBE7] p-4 sm:p-5 shadow-xs space-y-4 lg:sticky lg:top-20"
        >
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
                  setDiscount('');
                  setPaidAmountInput('');
                  setIsPaidManuallyEdited(false);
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
              <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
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
                          {tp(c)}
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

              {/* Totals Summary */}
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
                  <span className="text-lg font-extrabold text-[#054437]">{fc(grandTotal)}</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-[#10B981]" />
                    {t('sell.netProfit')}
                  </span>
                  <span className="font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    +{fc(billSummary.profit)}
                  </span>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 block">
                  {t('sell.paymentMethod')}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {['Cash', 'bKash', 'Nagad', 'Due'].map((method) => {
                    const active = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => handleSelectPaymentMethod(method)}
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

              {/* Smart Amount Paid / Due / Change Calculator */}
              <div className="rounded-xl border border-[#E2EBE7] bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-[#10B981]" />
                    {t('sell.paidAmount')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={paidAmountInput}
                    onChange={(e) => {
                      setIsPaidManuallyEdited(true);
                      setPaidAmountInput(e.target.value);
                      setErrorMsg('');
                    }}
                    placeholder={fn(grandTotal)}
                    className="w-32 text-right py-1.5 px-3 rounded-xl bg-white border border-emerald-300 text-sm font-extrabold text-[#054437] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                  />
                </div>

                {/* 1-Tap Quick-Fill Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPaidManuallyEdited(true);
                      setPaidAmountInput(String(grandTotal));
                      setErrorMsg('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[11px] font-bold transition"
                  >
                    {t('sell.fullPaidPill')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPaidManuallyEdited(true);
                      setPaidAmountInput('0');
                      setErrorMsg('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-[11px] font-bold transition"
                  >
                    {t('sell.fullDuePill')}
                  </button>
                  {[100, 500, 1000].map((noteVal) => (
                    <button
                      key={noteVal}
                      type="button"
                      onClick={() => {
                        setIsPaidManuallyEdited(true);
                        setPaidAmountInput(String(noteVal));
                        setErrorMsg('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#10B981] text-slate-700 text-[11px] font-semibold transition"
                    >
                      {fc(noteVal)}
                    </button>
                  ))}
                </div>

                {/* Live Status Banner */}
                {dueAmount > 0 ? (
                  <div className="flex items-center justify-between rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs">
                    <span className="font-bold text-amber-900">
                      {t('sell.remainingDueStatus')}
                    </span>
                    <span className="font-extrabold text-rose-600 text-sm">
                      {fc(dueAmount)}
                    </span>
                  </div>
                ) : changeAmount > 0 ? (
                  <div className="flex items-center justify-between rounded-xl bg-teal-50 border border-teal-200 px-3 py-2 text-xs">
                    <span className="font-bold text-teal-900">{t('sell.changeToReturn')}</span>
                    <span className="font-extrabold text-teal-700 text-sm">
                      {fc(changeAmount)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs">
                    <span className="font-bold text-emerald-800">
                      {t('sell.fullyPaidStatus')}
                    </span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                )}
              </div>

              {/* Always-Accessible Customer Details Card (clean minimal inputs + type-to-match) */}
              {(() => {
                const activeQuery =
                  activeSuggestField === 'name'
                    ? customerName
                    : activeSuggestField === 'phone'
                    ? customerPhone
                    : '';
                const customerMatches =
                  activeSuggestField && !justSelectedCustomer
                    ? findMatchingCustomers(activeQuery, customerDirectory, td, 5)
                    : [];

                const handleSelectCustomer = (cust) => {
                  setCustomerName(cust.name || '');
                  setCustomerPhone(cust.phone || '');
                  if (cust.address && !customerNote.trim()) {
                    setCustomerNote(cust.address);
                  }
                  setSelectedPrevDue(cust.previousDue || 0);
                  setJustSelectedCustomer(true);
                  setActiveSuggestField(null);
                  setSuggestActiveIdx(-1);
                  setErrorMsg('');
                };

                const handleSuggestKeyDown = (e) => {
                  if (customerMatches.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSuggestActiveIdx((prev) =>
                      prev < customerMatches.length - 1 ? prev + 1 : 0
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSuggestActiveIdx((prev) =>
                      prev > 0 ? prev - 1 : customerMatches.length - 1
                    );
                  } else if (e.key === 'Enter' && suggestActiveIdx >= 0) {
                    e.preventDefault();
                    handleSelectCustomer(customerMatches[suggestActiveIdx]);
                  } else if (e.key === 'Escape') {
                    setActiveSuggestField(null);
                    setSuggestActiveIdx(-1);
                  }
                };

                return (
                  <div className="rounded-xl border border-[#E2EBE7] bg-white p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#054437] flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5" />
                        {t('sell.customerDetailsTitle')}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isDueSale
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {isDueSale ? t('sell.requiredBadge') : t('sell.optionalBadge')}
                      </span>
                    </div>

                    {selectedPrevDue > 0 && (
                      <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        {t('sell.previousDue')}: {fc(selectedPrevDue)}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="relative">
                        <label className="text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                          <User className="w-3 h-3" />
                          {t('sell.customerName')}
                          {isDueSale && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          ref={nameInputRef}
                          type="text"
                          autoComplete="off"
                          value={customerName}
                          onFocus={() => setActiveSuggestField('name')}
                          onBlur={() => setActiveSuggestField(null)}
                          onKeyDown={handleSuggestKeyDown}
                          onChange={(e) => {
                            setCustomerName(e.target.value);
                            setSelectedPrevDue(0);
                            setJustSelectedCustomer(false);
                            setActiveSuggestField('name');
                            setSuggestActiveIdx(-1);
                            setErrorMsg('');
                          }}
                          placeholder={t('sell.customerNamePlaceholder')}
                          className={`w-full px-3 py-2 rounded-xl bg-[#F4F7F6] border text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#10B981] ${
                            isDueSale && !customerName.trim()
                              ? 'border-rose-300'
                              : 'border-[#E2EBE7]'
                          }`}
                        />
                        <CustomerSuggestDropdown
                          isOpen={activeSuggestField === 'name'}
                          matches={customerMatches}
                          activeIndex={suggestActiveIdx}
                          onSelect={handleSelectCustomer}
                        />
                      </div>

                      <div className="relative">
                        <label className="text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {t('sell.customerPhone')}
                          {isDueSale && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          ref={phoneInputRef}
                          type="tel"
                          autoComplete="off"
                          value={customerPhone}
                          onFocus={() => setActiveSuggestField('phone')}
                          onBlur={() => setActiveSuggestField(null)}
                          onKeyDown={handleSuggestKeyDown}
                          onChange={(e) => {
                            setCustomerPhone(e.target.value);
                            setJustSelectedCustomer(false);
                            setActiveSuggestField('phone');
                            setSuggestActiveIdx(-1);
                            setErrorMsg('');
                          }}
                          placeholder={t('sell.customerPhonePlaceholder')}
                          className={`w-full px-3 py-2 rounded-xl bg-[#F4F7F6] border text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#10B981] ${
                            isDueSale &&
                            !isValidBdPhone(normalizeBdPhone(normalizeBengaliNumerals(customerPhone)))
                              ? 'border-rose-300'
                              : 'border-[#E2EBE7]'
                          }`}
                        />
                        <CustomerSuggestDropdown
                          isOpen={activeSuggestField === 'phone'}
                          matches={customerMatches}
                          activeIndex={suggestActiveIdx}
                          onSelect={handleSelectCustomer}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {t('sell.customerNote')}{' '}
                        <span className="text-[10px] font-normal text-slate-400">
                          ({t('sell.optionalBadge')})
                        </span>
                      </label>
                      <input
                        type="text"
                        value={customerNote}
                        onChange={(e) => setCustomerNote(e.target.value)}
                        placeholder={t('sell.customerNotePlaceholder')}
                        className="w-full px-3 py-2 rounded-xl bg-[#F4F7F6] border border-[#E2EBE7] text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#10B981]"
                      />
                    </div>
                  </div>
                );
              })()}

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

      {/* Sticky Mobile Checkout Summary Bar */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#054437] text-white px-4 py-3 shadow-xl border-t border-white/15 flex items-center justify-between gap-3">
          <div className="text-xs">
            <span className="font-bold">
              {fn(cart.length)} {t('sell.itemsCount')}
            </span>
            <span className="mx-1.5 text-emerald-300">•</span>
            <span className="font-extrabold text-sm text-emerald-300">{fc(grandTotal)}</span>
          </div>
          <button
            type="button"
            onClick={() =>
              billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            className="px-3.5 py-1.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold flex items-center gap-1 transition"
          >
            <span>{t('sell.mobileJumpBill')}</span>
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
