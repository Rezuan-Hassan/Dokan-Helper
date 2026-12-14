import React, { useState } from 'react';
import {
  Package,
  Search,
  AlertTriangle,
  Plus,
  Minus,
  Download,
  Camera,
  XCircle,
  Wallet,
  Banknote,
  Check,
} from 'lucide-react';
import { exportInventoryCsv, normalizeBengaliNumerals } from '../services/dokanApi';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { ProductBadgeIcon } from '../utils/productIconMapper';

export default function InventoryView({
  state,
  onUpdateStock,
  onAddItem,
  onOpenBulkImporter,
}) {
  const { t, lang } = useLanguage();
  const { td, tp, fc, fq, fnum, fn, lu, lc } = useLocalize();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'in_stock' | 'low_stock' | 'out_of_stock'
  const [adjustModalItem, setAdjustModalItem] = useState(null);
  const [adjustQty, setAdjustQty] = useState(0);
  const [recordPurchaseExpense, setRecordPurchaseExpense] = useState(true);
  const [purchaseCostInput, setPurchaseCostInput] = useState('');
  const [decreaseMode, setDecreaseMode] = useState('cash_sale'); // 'cash_sale' | 'damage' | 'correction'
  const [damageNote, setDamageNote] = useState('');
  const [isAdjustSaving, setIsAdjustSaving] = useState(false);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newItemForm, setNewItemForm] = useState({
    name: '',
    nameBn: '',
    category: 'Grocery',
    stock: '',
    unit: 'kg',
    costPrice: '',
    sellingPrice: '',
    lowStockThreshold: '5',
    recordInitialExpense: false,
    initialExpenseAmount: '',
  });

  const inventory = state.inventory || [];
  const totalInventoryValue = inventory.reduce(
    (sum, i) => sum + i.stock * (i.sellingPrice || i.costPrice || 0),
    0
  );
  const lowStockCount = inventory.filter(
    (i) => i.stock > 0 && i.stock <= i.lowStockThreshold
  ).length;
  const outOfStockCount = inventory.filter((i) => i.stock <= 0).length;

  const filteredItems = inventory.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      String(item.nameEn || '').toLowerCase().includes(search.toLowerCase()) ||
      String(item.nameBn || '').toLowerCase().includes(search.toLowerCase()) ||
      String(tp(item) || '').toLowerCase().includes(search.toLowerCase()) ||
      item.category?.toLowerCase().includes(search.toLowerCase()) ||
      String(lc(item.category) || '').toLowerCase().includes(search.toLowerCase()) ||
      item.sku.toLowerCase().includes(search.toLowerCase());

    const isOut = item.stock <= 0;
    const isLow = item.stock > 0 && item.stock <= item.lowStockThreshold;
    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'out_of_stock'
        ? isOut
        : statusFilter === 'low_stock'
        ? isLow
        : !isOut && !isLow;

    return matchesSearch && matchesStatus;
  });

  const parseSafeNum = (val) => {
    const normalized = normalizeBengaliNumerals(String(val ?? ''));
    const num = Number(normalized);
    return Number.isFinite(num) ? num : 0;
  };

  const openAdjustModal = (item) => {
    const startStock = Math.max(0, Number(item.stock) || 0);
    setAdjustModalItem(item);
    setAdjustQty(startStock);
    setRecordPurchaseExpense(true);
    setPurchaseCostInput('');
    setDecreaseMode('cash_sale');
    setDamageNote('');
  };

  const handleAdjustQtyChange = (nextRaw) => {
    if (!adjustModalItem) return;
    const clamped = Math.max(0, parseSafeNum(nextRaw));
    setAdjustQty(clamped);
    const prev = Math.max(0, Number(adjustModalItem.stock) || 0);
    const diff = Math.round((clamped - prev + Number.EPSILON) * 1000) / 1000;
    if (diff > 0) {
      const estCost = Math.round((diff * (Number(adjustModalItem.costPrice) || 0) + Number.EPSILON) * 100) / 100;
      setPurchaseCostInput(estCost > 0 ? String(estCost) : '');
    }
  };

  const handleStockSave = async (e) => {
    e.preventDefault();
    if (!adjustModalItem || isAdjustSaving) return;
    const targetStock = Math.max(0, parseSafeNum(adjustQty));
    const prevStock = Math.max(0, Number(adjustModalItem.stock) || 0);
    const delta = Math.round((targetStock - prevStock + Number.EPSILON) * 1000) / 1000;

    setIsAdjustSaving(true);
    try {
      await onUpdateStock(adjustModalItem, targetStock, {
        delta,
        recordExpense: delta > 0 ? recordPurchaseExpense : false,
        purchaseCost: delta > 0 ? Math.max(0, parseSafeNum(purchaseCostInput)) : 0,
        decreaseMode: delta < 0 ? decreaseMode : 'correction',
        note: damageNote,
      });
      setAdjustModalItem(null);
    } finally {
      setIsAdjustSaving(false);
    }
  };

  const kpis = [
    {
      label: t('inventory.totalProducts'),
      value: fn(inventory.length),
      icon: Package,
      circle: 'bg-sky-100 text-sky-600',
    },
    {
      label: t('inventory.lowStock'),
      value: fn(lowStockCount),
      icon: AlertTriangle,
      circle: 'bg-amber-100 text-amber-600',
    },
    {
      label: t('inventory.outOfStock'),
      value: fn(outOfStockCount),
      icon: XCircle,
      circle: 'bg-rose-100 text-rose-600',
    },
    {
      label: t('inventory.inventoryValue'),
      value: fc(totalInventoryValue),
      icon: Wallet,
      circle: 'bg-emerald-100 text-emerald-600',
    },
  ];

  const statusTabs = [
    { id: 'all', label: t('inventory.allProducts') },
    { id: 'in_stock', label: t('inventory.inStock') },
    { id: 'low_stock', label: t('inventory.lowStock') },
    { id: 'out_of_stock', label: t('inventory.outOfStock') },
  ];

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
          {t('inventory.title')}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">{t('inventory.subtitle')}</p>
      </div>

      {/* 4 KPI Cards (Matched to Reference Screenshot 4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-[#E8EFEC] p-4 shadow-glass flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-semibold text-slate-500">{kpi.label}</div>
                <div className="text-2xl font-extrabold text-slate-900 mt-1">{kpi.value}</div>
              </div>
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${kpi.circle}`}
              >
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Product Inventory Card */}
      <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-4">
        {/* Card Header & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-slate-900 text-base">
            {t('inventory.productInventory')}
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenBulkImporter && (
              <button
                type="button"
                onClick={() => onOpenBulkImporter('wholesale_memo')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{t('inventory.importMemo')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => exportInventoryCsv(filteredItems)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#F4F7F6] hover:bg-slate-200/70 text-slate-700 border border-[#E2EBE7] transition"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>{t('inventory.exportCsv')}</span>
            </button>

            {onAddItem && (
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#10B981] hover:bg-[#16B381] text-white shadow-xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('inventory.addProduct')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {statusTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                  statusFilter === tab.id
                    ? 'bg-emerald-50 text-[#059669] border border-emerald-200'
                    : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('inventory.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl text-xs bg-[#F8FAF9] border border-[#E2EBE7] focus:bg-white focus:outline-none focus:border-[#10B981]"
            />
          </div>
        </div>

        {/* Product Table with Visual Stock Progress Bar */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-3">{t('inventory.colProduct')}</th>
                <th className="py-3 px-3">{t('inventory.colCategory')}</th>
                <th className="py-3 px-3 w-48">{t('inventory.colStock')}</th>
                <th className="py-3 px-3">{t('inventory.colBuyPrice')}</th>
                <th className="py-3 px-3">{t('inventory.colSellPrice')}</th>
                <th className="py-3 px-3">{t('inventory.colStatus')}</th>
                <th className="py-3 px-3 text-right">{t('inventory.colAction')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-slate-400">
                    {t('inventory.empty')}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isOut = item.stock <= 0;
                  const isLow = item.stock > 0 && item.stock <= item.lowStockThreshold;
                  const targetMax = Math.max(item.lowStockThreshold * 3, item.stock, 10);
                  const pct = Math.min(100, Math.max(4, Math.round((item.stock / targetMax) * 100)));

                  return (
                    <tr key={item.id} className="hover:bg-[#F8FAF9] transition">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <ProductBadgeIcon name={item.name} category={item.category} size="md" />
                          <div>
                            <div className="font-bold text-slate-800">{tp(item)}</div>
                            <div className="text-[11px] text-slate-400">{fn(item.sku)}</div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-slate-600">
                        <span className="bg-slate-100 px-2.5 py-1 rounded-lg text-[11px] font-medium">
                          {lc(item.category)}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate-800">
                              {fq(item.stock, item.unit)}
                            </span>
                            <span className="text-slate-400">
                              {t('inventory.minThreshold', { min: fnum(item.lowStockThreshold) })}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isOut
                                  ? 'bg-rose-500'
                                  : isLow
                                  ? 'bg-amber-500'
                                  : 'bg-[#10B981]'
                              }`}
                              style={{ width: `${isOut ? 0 : pct}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-slate-500 font-medium whitespace-nowrap">
                        {fc(item.costPrice)} / {lu(item.unit)}
                      </td>

                      <td className="py-3 px-3 text-[#059669] font-bold whitespace-nowrap">
                        {fc(item.sellingPrice)} / {lu(item.unit)}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            isOut
                              ? 'bg-rose-100 text-rose-700'
                              : isLow
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {isOut
                            ? t('inventory.statusOutOfStock')
                            : isLow
                            ? t('inventory.statusLowStock')
                            : t('inventory.statusInStock')}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => openAdjustModal(item)}
                          className="px-3 py-1.5 rounded-xl bg-[#F4F7F6] hover:bg-emerald-50 hover:text-[#059669] border border-[#E2EBE7] font-semibold text-[11px] text-slate-600 transition"
                        >
                          {t('inventory.adjust')}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Smart Stock Adjustment Modal */}
      {adjustModalItem && (() => {
        const prevStock = Math.max(0, Number(adjustModalItem.stock) || 0);
        const currentInputNum = Math.max(0, parseSafeNum(adjustQty));
        const delta = Math.round((currentInputNum - prevStock + Number.EPSILON) * 1000) / 1000;
        const unitLabel = lu(adjustModalItem.unit);
        const estSaleTotal = Math.max(
          0,
          Math.round((Math.abs(delta) * (Number(adjustModalItem.sellingPrice) || 0) + Number.EPSILON) * 100) / 100
        );

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
            <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-[#E8EFEC] space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-slate-900 text-base">
                    {t('inventory.adjustTitle')}: {tp(adjustModalItem)}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {lang === 'bn'
                      ? `বর্তমান মজুদ: ${fq(prevStock, adjustModalItem.unit)}`
                      : `Current Stock: ${fq(prevStock, adjustModalItem.unit)}`}
                  </p>
                </div>
                {delta !== 0 && (
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                      delta > 0
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {delta > 0 ? `+${fnum(delta)}` : fnum(delta)} {unitLabel}
                  </span>
                )}
              </div>

              <form onSubmit={handleStockSave} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1.5">
                    {t('inventory.newStockLabel', { unit: unitLabel })}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAdjustQtyChange(Math.max(0, currentInputNum - 1))}
                      className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={adjustQty}
                      onChange={(e) => handleAdjustQtyChange(e.target.value)}
                      className="w-full px-3 py-2 text-center font-bold border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleAdjustQtyChange(currentInputNum + 1)}
                      className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Increase Stock (+delta): Restock Expense Sync */}
                {delta > 0 && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                      <span>
                        {lang === 'bn'
                          ? `স্টক বৃদ্ধি (+${fnum(delta)} ${unitLabel})`
                          : `Restocking (+${fnum(delta)} ${unitLabel})`}
                      </span>
                    </div>

                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={recordPurchaseExpense}
                        onChange={(e) => setRecordPurchaseExpense(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-emerald-300 text-[#10B981] focus:ring-[#10B981]"
                      />
                      <span className="text-xs font-semibold text-slate-700 leading-snug">
                        {lang === 'bn'
                          ? 'ক্যাশ থেকে খরচ হিসেবে যোগ করুন'
                          : 'Record as Purchase Expense'}
                      </span>
                    </label>

                    {recordPurchaseExpense && (
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">
                          {lang === 'bn' ? 'মোট কেনা দাম (৳)' : 'Purchase Cost (৳)'}
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={purchaseCostInput}
                          onChange={(e) => setPurchaseCostInput(e.target.value)}
                          placeholder={lang === 'bn' ? 'যেমন: ৫০০' : 'e.g. 500'}
                          className="w-full px-3 py-2 text-xs font-bold bg-white border border-emerald-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                        />
                        <p className="text-[10px] text-emerald-700 mt-1">
                          {lang === 'bn'
                            ? 'আজকের খরচ ও দিনশেষের ক্যাশ-বক্সে স্বয়ংক্রিয়ভাবে যুক্ত হবে।'
                            : 'Automatically updates Today’s Expenses and Daily Closing cash.'}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Decrease Stock (-delta): 3-Option Quick Choice */}
                {delta < 0 && (
                  <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                    <div className="text-xs font-bold text-amber-900">
                      {lang === 'bn'
                        ? `স্টক কমছে (-${fnum(Math.abs(delta))} ${unitLabel}) — কারণ নির্বাচন করুন:`
                        : `Reducing Stock (-${fnum(Math.abs(delta))} ${unitLabel}) — Select reason:`}
                    </div>

                    <div className="space-y-2">
                      {/* Option 1: Cash Sale (Recommended) */}
                      <button
                        type="button"
                        onClick={() => setDecreaseMode('cash_sale')}
                        className={`w-full text-left p-2.5 rounded-xl border transition flex items-start justify-between gap-2 ${
                          decreaseMode === 'cash_sale'
                            ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-400'
                            : 'bg-white border-slate-200 hover:border-emerald-200'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <Banknote className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                          <div>
                            <div className="text-xs font-bold text-slate-800">
                              {lang === 'bn'
                                ? 'ক্যাশ বিক্রি (প্রস্তাবিত)'
                                : 'Cash Sale (Recommended)'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {lang === 'bn'
                                ? `বিক্রয় হিসেবে ${fc(estSaleTotal)} যোগ হবে`
                                : `Records ${fc(estSaleTotal)} cash sale`}
                            </div>
                          </div>
                        </div>
                        {decreaseMode === 'cash_sale' && (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                      </button>

                      {/* Option 2: Damage or Wastage */}
                      <button
                        type="button"
                        onClick={() => setDecreaseMode('damage')}
                        className={`w-full text-left p-2.5 rounded-xl border transition flex items-start justify-between gap-2 ${
                          decreaseMode === 'damage'
                            ? 'bg-rose-50 border-rose-300 ring-1 ring-rose-300'
                            : 'bg-white border-slate-200 hover:border-rose-200'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-500 mt-0.5 shrink-0" />
                          <div>
                            <div className="text-xs font-bold text-slate-800">
                              {lang === 'bn' ? 'নষ্ট বা ক্ষতি' : 'Damage or Wastage'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {lang === 'bn'
                                ? 'বিক্রয় আয় ছাড়াই শুধু স্টক কমবে'
                                : 'Reduces stock without adding sales revenue'}
                            </div>
                          </div>
                        </div>
                        {decreaseMode === 'damage' && (
                          <Check className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                      </button>

                      {/* Option 3: Count Correction */}
                      <button
                        type="button"
                        onClick={() => setDecreaseMode('correction')}
                        className={`w-full text-left p-2.5 rounded-xl border transition flex items-start justify-between gap-2 ${
                          decreaseMode === 'correction'
                            ? 'bg-slate-100 border-slate-400 ring-1 ring-slate-300'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-800">
                            {lang === 'bn' ? 'ভুল সংশোধন' : 'Count Correction'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {lang === 'bn'
                              ? 'বিক্রি বা ক্যাশ পরিবর্তন না করে স্টক ঠিক করবে'
                              : 'Only updates stock count'}
                          </div>
                        </div>
                        {decreaseMode === 'correction' && (
                          <Check className="w-4 h-4 text-slate-700 shrink-0" />
                        )}
                      </button>
                    </div>

                    {decreaseMode === 'damage' && (
                      <input
                        type="text"
                        value={damageNote}
                        onChange={(e) => setDamageNote(e.target.value)}
                        placeholder={
                          lang === 'bn' ? 'ক্ষতির নোট (ঐচ্ছিক)...' : 'Wastage note (optional)...'
                        }
                        className="w-full px-3 py-1.5 text-xs bg-white border border-rose-200 rounded-xl focus:outline-none focus:border-rose-400"
                      />
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAdjustModalItem(null)}
                    disabled={isAdjustSaving}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    {t('inventory.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={isAdjustSaving}
                    className="px-4 py-2 bg-[#10B981] hover:bg-[#16B381] disabled:opacity-60 text-white rounded-xl text-xs font-bold"
                  >
                    {isAdjustSaving
                      ? lang === 'bn'
                        ? 'সংরক্ষণ হচ্ছে...'
                        : 'Saving...'
                      : t('inventory.updateStock')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Add New Product Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-[#E8EFEC] space-y-4">
            <h4 className="font-bold text-slate-900 text-base">
              {t('inventory.addModalTitle')}
            </h4>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newItemForm.name.trim()) return;
                const stockNum = Math.max(0, parseSafeNum(newItemForm.stock));
                const costNum = Math.max(0, parseSafeNum(newItemForm.costPrice));
                const sellNum = Math.max(0, parseSafeNum(newItemForm.sellingPrice));
                const defaultTotalExp = Math.round((stockNum * costNum + Number.EPSILON) * 100) / 100;
                const expAmt = newItemForm.initialExpenseAmount !== ''
                  ? Math.max(0, parseSafeNum(newItemForm.initialExpenseAmount))
                  : defaultTotalExp;

                onAddItem({
                  ...newItemForm,
                  stock: stockNum,
                  costPrice: costNum,
                  sellingPrice: sellNum,
                  lowStockThreshold: Math.max(0, parseSafeNum(newItemForm.lowStockThreshold)) || 5,
                  recordInitialExpense: Boolean(newItemForm.recordInitialExpense && stockNum > 0),
                  initialExpenseAmount: expAmt,
                });
                setNewItemForm({
                  name: '',
                  nameBn: '',
                  category: 'Grocery',
                  stock: '',
                  unit: 'kg',
                  costPrice: '',
                  sellingPrice: '',
                  lowStockThreshold: '5',
                  recordInitialExpense: false,
                  initialExpenseAmount: '',
                });
                setIsAddModalOpen(false);
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="font-bold text-slate-600 block mb-1">
                    {t('inventory.productNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Miniket Rice"
                    value={newItemForm.name}
                    onChange={(e) => setNewItemForm({ ...newItemForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="font-bold text-slate-600 block mb-1">
                    {lang === 'bn' ? 'ইংরেজি বা বিকল্প নাম (ঐচ্ছিক)' : 'Bangla Name / বাংলা নাম (Optional)'}
                  </label>
                  <input
                    type="text"
                    placeholder={lang === 'bn' ? 'যেমন: Miniket Rice' : 'যেমন: মিনিকেট চাল'}
                    value={newItemForm.nameBn}
                    onChange={(e) => setNewItemForm({ ...newItemForm, nameBn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">
                    {t('inventory.categoryLabel')}
                  </label>
                  <input
                    type="text"
                    value={newItemForm.category}
                    onChange={(e) =>
                      setNewItemForm({ ...newItemForm, category: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">
                    {t('inventory.lowThresholdLabel')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newItemForm.lowStockThreshold}
                    onChange={(e) =>
                      setNewItemForm({ ...newItemForm, lowStockThreshold: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">
                    {t('inventory.stockQtyLabel')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="0"
                    value={newItemForm.stock}
                    onChange={(e) => setNewItemForm({ ...newItemForm, stock: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">
                    {t('inventory.unitLabel')}
                  </label>
                  <select
                    value={newItemForm.unit}
                    onChange={(e) => setNewItemForm({ ...newItemForm, unit: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:border-[#10B981] focus:outline-none"
                  >
                    <option value="kg">kg</option>
                    <option value="L">L</option>
                    <option value="pcs">pcs</option>
                    <option value="packs">packs</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">
                    {t('inventory.buyPriceLabel')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={newItemForm.costPrice}
                    onChange={(e) =>
                      setNewItemForm({ ...newItemForm, costPrice: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">
                    {t('inventory.sellPriceLabel')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="0"
                    value={newItemForm.sellingPrice}
                    onChange={(e) =>
                      setNewItemForm({ ...newItemForm, sellingPrice: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                  />
                </div>

                {/* Optional Initial Stock Purchase Expense Toggle */}
                {parseSafeNum(newItemForm.stock) > 0 && (
                  <div className="col-span-2 p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(newItemForm.recordInitialExpense)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const est = Math.round(
                            (parseSafeNum(newItemForm.stock) * parseSafeNum(newItemForm.costPrice) + Number.EPSILON) * 100
                          ) / 100;
                          setNewItemForm({
                            ...newItemForm,
                            recordInitialExpense: checked,
                            initialExpenseAmount:
                              checked && !newItemForm.initialExpenseAmount && est > 0
                                ? String(est)
                                : newItemForm.initialExpenseAmount,
                          });
                        }}
                        className="mt-0.5 w-4 h-4 rounded border-emerald-300 text-[#10B981] focus:ring-[#10B981]"
                      />
                      <span className="text-xs font-semibold text-slate-700">
                        {lang === 'bn'
                          ? 'আজকের কেনা খরচ হিসেবে যোগ করুন'
                          : 'Record Initial Stock as Expense'}
                      </span>
                    </label>

                    {newItemForm.recordInitialExpense && (
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 block mb-1">
                          {lang === 'bn' ? 'মোট কেনা খরচ (৳)' : 'Total Purchase Cost (৳)'}
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={lang === 'bn' ? 'যেমন: ১২০০' : 'e.g. 1200'}
                          value={newItemForm.initialExpenseAmount}
                          onChange={(e) =>
                            setNewItemForm({ ...newItemForm, initialExpenseAmount: e.target.value })
                          }
                          className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-500"
                >
                  {t('inventory.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#10B981] hover:bg-[#16B381] text-white rounded-xl text-xs font-bold"
                >
                  {t('inventory.saveProduct')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
