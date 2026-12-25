import React, { useState, useEffect } from 'react';
import { 
  CheckCircle, 
  X, 
  Sparkles, 
  TrendingUp, 
  TrendingDown, 
  BookOpen, 
  Package, 
  User, 
  FileCheck,
  RotateCcw,
  PlusCircle,
  CheckCheck,
  AlertTriangle
} from 'lucide-react';
import { formatTaka, normalizeCustomerName } from '../services/dokanApi';
import { calculateCustomerRisk, isValidBdPhone } from '../utils/bakiRisk';
import { calculateTransactionTotals, findInventoryMatch } from '../utils/calculations';
import { detectInventoryIntent } from '../utils/inventoryIntent';
import { convertToBaseUnit } from '../utils/unitConverter';
import { useLanguage } from '../i18n/LanguageContext';
import CartItemsEditor from './CartItemsEditor';

export default function HitlConfirmationModal({ 
  isOpen, 
  onClose, 
  parsedResult, 
  onConfirm,
  inventoryList = [],
  bakiList = [],
  transactions = []
}) {
  const { t, lang } = useLanguage();
  if (!isOpen || !parsedResult) return null;

  const [formData, setFormData] = useState({
    type: 'sale',
    title: '',
    amount: 0,
    total_amount: 0,
    paid_amount: 0,
    due_amount: 0,
    items: [],
    quantity: '',
    unit: 'kg',
    customerName: '',
    customerPhone: '',
    matchedCustomerId: null,
    supplier: '',
    logPurchaseExpense: true,
    paymentMethod: 'Cash',
    matchedInventoryId: '',
    category: 'General'
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPaidManuallyEdited, setIsPaidManuallyEdited] = useState(false);

  useEffect(() => {
    if (parsedResult?.parsed) {
      const p = parsedResult.parsed;
      const detectedInvMode =
        detectInventoryIntent(parsedResult?.rawPrompt) ||
        p.inventoryMode ||
        (p.isNewProduct ? 'NEW_PRODUCT' : null);
      const forceNewProduct = detectedInvMode === 'NEW_PRODUCT';
      const initialType = detectedInvMode ? 'restock' : (p.type === 'baki' ? 'baki_add' : (p.type || 'sale'));
      const isReceiptScan = Boolean(p.isReceiptScan);
      const rawItems = Array.isArray(p.items) && p.items.length > 0
        ? p.items
        : [{
            matchedItemId: p.matchedInventoryId || null,
            item_name: p.matchedItem || p.title || '',
            quantity: p.quantity ?? 1,
            unit: p.unit || (p.matchedInventoryId ? (inventoryList.find(i => i.id === p.matchedInventoryId)?.unit || 'pcs') : 'kg'),
            buy_price: p.buy_price ?? p.buyPrice ?? 0,
            sell_price: p.sell_price ?? p.sellPrice ?? 0,
            unit_price: p.quantity > 0 && Number(p.total_amount ?? p.amount ?? 0) > 0 ? Math.round((Number(p.total_amount ?? p.amount ?? 0) / p.quantity) * 100) / 100 : Number(p.total_amount ?? p.amount ?? 0),
            line_total: Number(p.total_amount ?? p.amount ?? 0),
          }];

      let initialItems;
      let totalAmt;
      let paidAmt;
      let dueAmt;

      if (isReceiptScan) {
        // Preserve EXACT scanned OCR values — never force-match unrelated inventory items or overwrite partial paid_amount
        initialItems = rawItems.map((it) => {
          const qty = Number(it.quantity) || 1;
          const unitPrice = Number(it.unit_price ?? it.unitPrice) || 0;
          const lineTotal = Math.round((qty * unitPrice) * 100) / 100 || Number(it.line_total ?? it.total) || 0;
          return {
            matchedItemId: null,
            item_name: String(it.item_name || it.name || '').trim(),
            quantity: qty,
            unit: it.unit || 'pcs',
            buy_price: 0,
            sell_price: unitPrice,
            unit_price: unitPrice,
            line_total: lineTotal,
          };
        });
        const sumLines = Math.round(initialItems.reduce((s, it) => s + (Number(it.line_total) || 0), 0) * 100) / 100;
        totalAmt = sumLines > 0 ? sumLines : (Number(p.total_amount ?? p.amount) || 0);
        const hasExplicitPaid = p.paid_amount !== undefined && p.paid_amount !== null;
        paidAmt = hasExplicitPaid
          ? Math.max(0, Math.min(totalAmt, Number(p.paid_amount) || 0))
          : (initialType === 'baki_add' ? 0 : totalAmt);
        dueAmt = Math.max(0, Math.round((totalAmt - paidAmt) * 100) / 100);
        setIsPaidManuallyEdited(dueAmt > 0 && paidAmt > 0);
      } else {
        const calculated = calculateTransactionTotals(
          {
            type: initialType,
            inventoryMode: detectedInvMode,
            isNewProduct: forceNewProduct,
            items: rawItems,
            total_amount: p.total_amount ?? p.amount ?? 0,
            paid_amount: p.paid_amount ?? (initialType === 'baki_add' ? 0 : undefined),
            due_amount: p.due_amount ?? 0,
            payment_method: p.paymentMethod || (initialType === 'baki_add' ? 'Baki' : 'Cash'),
          },
          inventoryList
        );
        initialItems = calculated.items;
        totalAmt = calculated.total_amount;
        paidAmt = calculated.paid_amount;
        dueAmt = calculated.due_amount;
        setIsPaidManuallyEdited(dueAmt > 0 && paidAmt > 0);
      }

      const custNameVal = normalizeCustomerName(
        p.customerName || (initialType === 'expense' ? 'Operating Expense' : 'Walk-in Customer')
      );
      const matchedCust = bakiList.find(
        (c) =>
          (p.matchedCustomerId && c.id === p.matchedCustomerId) ||
          (custNameVal && c.customerName && normalizeCustomerName(c.customerName).toLowerCase() === custNameVal.toLowerCase())
      );

      const dynamicTitle = isReceiptScan
        ? `${lang === 'bn' ? 'মেমো স্ক্যান' : 'Memo Scan'}: ${initialItems
            .map((it) => `${it.item_name} (${it.quantity} ${it.unit})`)
            .filter(Boolean)
            .join(', ')}`
        : (p.title || '');

      setFormData({
        type: initialType,
        inventoryMode: detectedInvMode,
        isNewProduct: forceNewProduct,
        title: dynamicTitle,
        amount: totalAmt,
        total_amount: totalAmt,
        paid_amount: paidAmt,
        due_amount: dueAmt,
        items: initialItems,
        quantity: p.quantity !== null && p.quantity !== undefined ? p.quantity : (initialItems[0]?.quantity ?? ''),
        unit: p.unit || initialItems[0]?.unit || 'kg',
        customerName: custNameVal,
        customerPhone: p.customerPhone || p.customer_phone || matchedCust?.phone || '',
        matchedCustomerId: p.matchedCustomerId || matchedCust?.id || null,
        supplier: p.supplier || '',
        logPurchaseExpense: initialType === 'restock' ? totalAmt > 0 : true,
        paymentMethod: p.paymentMethod || (dueAmt > 0 && paidAmt > 0 ? 'Split' : (initialType === 'baki_add' || (dueAmt > 0 && paidAmt === 0) ? 'Baki' : 'Cash')),
        matchedInventoryId: isReceiptScan ? '' : (p.matchedInventoryId || initialItems[0]?.matchedItemId || ''),
        category: p.category || 'General'
      });
    }
  }, [parsedResult, inventoryList]);

  const handleChange = (field, value) => {
    setFormData(prev => {
      const updated = { ...prev, [field]: value };
      if (field === 'type') {
        if (value === 'baki_add') {
          updated.paymentMethod = 'Baki';
          updated.paid_amount = 0;
          updated.due_amount = updated.total_amount;
        } else if (value === 'baki_payment' || value === 'sale') {
          updated.paymentMethod = 'Cash';
          updated.paid_amount = updated.total_amount;
          updated.due_amount = 0;
        }
      }
      return updated;
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const totalAmt = Number(formData.total_amount ?? formData.amount) || 0;
      const paidAmt = Math.max(0, Math.min(totalAmt, Number(formData.paid_amount) || 0));
      const dueAmt = Math.max(0, totalAmt - paidAmt);
      await onConfirm({
        ...formData,
        amount: totalAmt,
        total_amount: totalAmt,
        paid_amount: paidAmt,
        due_amount: dueAmt,
        quantity: formData.items[0]?.quantity ?? (formData.quantity ? Number(formData.quantity) : null),
        unit: formData.items[0]?.unit || formData.unit,
        matchedInventoryId: formData.items[0]?.matchedItemId || formData.matchedInventoryId || null,
        matchedItem: formData.items[0]?.item_name || formData.title,
        paymentMethod: paidAmt > 0 && dueAmt > 0 ? 'Split' : (dueAmt > 0 && paidAmt === 0 ? 'Baki' : formData.paymentMethod),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const matchedItemObj = inventoryList.find(i => i.id === formData.matchedInventoryId);
  const matchedCustomerObj = bakiList.find(c => c.id === formData.matchedCustomerId || c.customerName.toLowerCase() === (formData.customerName || '').trim().toLowerCase());
  const customerRisk = matchedCustomerObj ? calculateCustomerRisk(matchedCustomerObj, transactions) : null;
  const showCreditWarning =
    (formData.type === 'sale' || formData.type === 'baki_add') &&
    Number(formData.due_amount) > 0 &&
    matchedCustomerObj &&
    customerRisk &&
    (customerRisk.level === 'High Risk' || customerRisk.level === 'Medium Risk' || Number(matchedCustomerObj.totalDue) > 0);

  const hasMissingSalePrice =
    (formData.type === 'sale' || formData.type === 'baki_add') &&
    (Number(formData.total_amount) <= 0 ||
      (Array.isArray(formData.items) && formData.items.some((it) => Number(it.line_total) <= 0)));

  const missingRequiredBakiInfo =
    (formData.type === 'sale' || formData.type === 'baki_add') &&
    Number(formData.due_amount) > 0 &&
    (!formData.customerName ||
      !formData.customerName.trim() ||
      formData.customerName.trim().toLowerCase() === 'walk-in customer' ||
      !isValidBdPhone(formData.customerPhone));

  const overStockItems =
    formData.type === 'sale' || formData.type === 'baki_add'
      ? (Array.isArray(formData.items) ? formData.items : []).filter((line) => {
          const inv = findInventoryMatch(line?.item_name || '', line?.matchedItemId || null, inventoryList);
          if (!inv) return false;
          const reqBase = convertToBaseUnit(Number(line.quantity) || 0, line.unit || inv.unit, inv.unit);
          return reqBase > Math.max(0, Number(inv.stock) || 0) + 0.0001;
        })
      : [];

  const typeConfig = [
    { id: 'sale', label: t('hitl.typeSale'), icon: TrendingUp, color: 'brand' },
    { id: 'expense', label: t('hitl.typeExpense'), icon: TrendingDown, color: 'coral' },
    { id: 'baki_add', label: t('hitl.typeDueAdd'), icon: BookOpen, color: 'amber' },
    { id: 'baki_payment', label: t('hitl.typeDuePaid'), icon: CheckCheck, color: 'emerald' },
    { id: 'restock', label: t('hitl.typeRestock'), icon: PlusCircle, color: 'blue' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fade-in">
      <div className="relative w-full max-w-lg bg-white/95 backdrop-blur-2xl border border-white rounded-3xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center">
              <CheckCircle className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-800 text-sm">{t('hitl.modalTitle')}</h3>
                <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
                  {t('hitl.aiConfidence')}
                </span>
              </div>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Input prompt & match notice */}
        {parsedResult.rawPrompt && (
          <div className="px-5 py-2 bg-slate-50 border-b border-slate-100 text-xs text-slate-500 truncate flex items-center justify-between">
            <span className="truncate italic">"{parsedResult.rawPrompt}"</span>
            <span className={`font-semibold text-[11px] ml-2 flex-shrink-0 px-2 py-0.5 rounded-md ${
              parsedResult.isOfflineFallback
                ? 'bg-slate-100 text-slate-600 border border-slate-200'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            }`}>
              {parsedResult.provider || parsedResult.source || (parsedResult.isOfflineFallback ? 'Offline Mode' : 'AI Verified')}
            </span>
          </div>
        )}

        {/* Editable Form */}
        <form onSubmit={handleSave} className="p-5 space-y-4 max-h-[80dvh] overflow-y-auto">
          {/* Action Type Selector */}
          <div>
            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
              Action Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {typeConfig.map(tc => {
                const Icon = tc.icon;
                const isSelected = formData.type === tc.id;
                return (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => handleChange('type', tc.id)}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl text-xs font-semibold border transition ${
                      isSelected
                        ? 'bg-slate-800 text-white border-slate-900 shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="truncate">{tc.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Over-stock warning */}
          {overStockItems.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-800">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {lang === 'bn'
                  ? `সতর্কতা: "${overStockItems.map((i) => i.item_name).join(', ')}" বর্তমান স্টকের চেয়ে বেশি পরিমাণে বিক্রি হচ্ছে (স্টক ০-তে সীমাবদ্ধ থাকবে)।`
                  : `Warning: "${overStockItems.map((i) => i.item_name).join(', ')}" exceeds current stock (stock will clamp at 0).`}
              </span>
            </div>
          )}

          {/* Description / Memo */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('hitl.descriptionLabel')}
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => handleChange('title', e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 focus:border-brand-500 focus:outline-none bg-white"
            />
          </div>

          {/* Customer Match Indicator */}
          {matchedCustomerObj && formData.type !== 'restock' && formData.type !== 'expense' && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/70 p-2.5 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <CheckCheck className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span>
                  {t('hitl.linkedDebtor')} <strong>{matchedCustomerObj.customerName}</strong>
                </span>
              </div>
              <span className="font-bold">
                {t('hitl.currentDue')} {formatTaka(matchedCustomerObj.totalDue)}
              </span>
            </div>
          )}

          {/* Live Credit Risk Warning Banner (Advisory Only) */}
          {showCreditWarning && (
            <div
              className={`text-xs p-3 rounded-xl border flex items-start gap-2.5 ${
                customerRisk.level === 'High Risk'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  customerRisk.level === 'High Risk' ? 'text-rose-600' : 'text-amber-600'
                }`}
              />
              <div className="leading-snug">
                <span className="font-bold">Credit Alert ({customerRisk.level}): </span>
                <span>
                  {matchedCustomerObj.customerName} already has{' '}
                  <strong>{formatTaka(matchedCustomerObj.totalDue)}</strong> pending
                  {customerRisk.daysPending > 0 ? ` (${customerRisk.daysPending} days)` : ''}. New total due will be{' '}
                  <strong>
                    {formatTaka((Number(matchedCustomerObj.totalDue) || 0) + (Number(formData.due_amount) || 0))}
                  </strong>
                  .
                </span>
              </div>
            </div>
          )}

          {/* Multi-Item Cart + Live Payment Split Bar */}
          <CartItemsEditor
            type={formData.type}
            items={formData.items}
            onItemsChange={(nextItems) => {
              const nextTotal = Math.round(nextItems.reduce((s, it) => s + (Number(it.line_total) || 0), 0) * 100) / 100;
              setFormData(prev => {
                const nextPaid = prev.type === 'baki_add'
                  ? 0
                  : isPaidManuallyEdited
                  ? Math.min(nextTotal, Math.max(0, Number(prev.paid_amount) || 0))
                  : nextTotal;
                const nextDue = prev.type === 'restock' || prev.type === 'expense'
                  ? 0
                  : Math.max(0, Math.round((nextTotal - nextPaid) * 100) / 100);
                return {
                  ...prev,
                  items: nextItems,
                  amount: nextTotal,
                  total_amount: nextTotal,
                  paid_amount: nextPaid,
                  due_amount: nextDue,
                };
              });
            }}
            totalAmount={formData.total_amount}
            paidAmount={formData.paid_amount}
            onPaidChange={(paid) => {
              setIsPaidManuallyEdited(true);
              setFormData(prev => ({
                ...prev,
                paid_amount: paid,
                due_amount: Math.max(0, Math.round(((Number(prev.total_amount) || 0) - paid) * 100) / 100),
              }));
            }}
            onTotalChange={(tot) => setFormData(prev => ({
              ...prev,
              amount: tot,
              total_amount: tot,
              paid_amount: tot,
              due_amount: 0,
            }))}
            paymentMethod={formData.paymentMethod}
            onPaymentMethodChange={(pm) => handleChange('paymentMethod', pm)}
            customerName={formData.customerName}
            onCustomerNameChange={(cn) => {
              const match = bakiList.find(
                (c) => c.customerName && c.customerName.toLowerCase() === String(cn || '').trim().toLowerCase()
              );
              setFormData((prev) => ({
                ...prev,
                customerName: cn,
                matchedCustomerId: match ? match.id : null,
                customerPhone: match?.phone ? match.phone : prev.customerPhone,
              }));
            }}
            customerPhone={formData.customerPhone}
            onCustomerPhoneChange={(cp) => handleChange('customerPhone', cp)}
            supplier={formData.supplier}
            onSupplierChange={(sup) => handleChange('supplier', sup)}
            logPurchaseExpense={formData.logPurchaseExpense}
            onLogPurchaseExpenseChange={(val) => handleChange('logPurchaseExpense', val)}
            showItems={formData.type !== 'baki_payment' && formData.type !== 'expense'}
            isNewProduct={Boolean(formData.isNewProduct)}
            inventoryList={inventoryList}
            customersList={bakiList}
          />

          {/* Actions */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 transition"
            >
              {t('hitl.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || missingRequiredBakiInfo || hasMissingSalePrice}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-[#10B981] hover:bg-[#16B381] disabled:bg-slate-300 disabled:cursor-not-allowed text-white shadow-xs flex items-center gap-1.5 transition active:scale-95"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              <span>
                {formData.type === 'restock'
                  ? t('hitl.confirmRestock')
                  : t('hitl.confirmSave', { amount: formatTaka(formData.amount) })}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
