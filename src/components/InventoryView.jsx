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
  const [adjustPrice, setAdjustPrice] = useState(0);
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
    const startPrice = Math.max(0, Number(item.sellingPrice ?? item.sell_price ?? 0) || 0);
    setAdjustModalItem(item);
    setAdjustQty(startStock);
    setAdjustPrice(startPrice);
  };

  const handleAdjustQtyChange = (nextRaw) => {
    if (!adjustModalItem) return;
    const clamped = Math.max(0, parseSafeNum(nextRaw));
    setAdjustQty(clamped);
  };

  const handleAdjustPriceChange = (nextRaw) => {
    if (!adjustModalItem) return;
    const clamped = Math.max(0, Math.round((parseSafeNum(nextRaw) + Number.EPSILON) * 100) / 100);
    setAdjustPrice(clamped);
  };

  const handleStockSave = async (e) => {
    e.preventDefault();
    if (!adjustModalItem || isAdjustSaving) return;
    const targetStock = Math.max(0, parseSafeNum(adjustQty));
    const targetPrice = Math.max(0, Math.round((parseSafeNum(adjustPrice) + Number.EPSILON) * 100) / 100);
    const prevStock = Math.max(0, Number(adjustModalItem.stock) || 0);
    const prevPrice = Math.max(0, Number(adjustModalItem.sellingPrice ?? adjustModalItem.sell_price ?? 0) || 0);
    const delta = Math.round((targetStock - prevStock + Number.EPSILON) * 1000) / 1000;

    setIsAdjustSaving(true);
    try {
      await onUpdateStock(adjustModalItem, targetStock, {
        delta,
        newPrice: targetPrice,
        priceChanged: Math.abs(targetPrice - prevPrice) > 0.001,
        recordExpense: false,
        purchaseCost: 0,
        decreaseMode: 'correction',
        note: '',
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

      {/* Clean 2-Control Product Adjust Modal (Stock + Unit Price) */}
      {adjustModalItem && (() => {
        const prevStock = Math.max(0, Number(adjustModalItem.stock) || 0);
        const prevPrice = Math.max(0, Number(adjustModalItem.sellingPrice ?? adjustModalItem.sell_price ?? 0) || 0);
        const currentInputNum = Math.max(0, parseSafeNum(adjustQty));
        const currentPriceNum = Math.max(0, parseSafeNum(adjustPrice));
        const delta = Math.round((currentInputNum - prevStock + Number.EPSILON) * 1000) / 1000;
        const priceDiff = Math.round((currentPriceNum - prevPrice + Number.EPSILON) * 100) / 100;
        const unitLabel = lu(adjustModalItem.unit);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
            <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl border border-[#E8EFEC] space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-bold text-slate-900 text-base truncate">
                    {tp(adjustModalItem)}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {lang === 'bn' ? 'স্টক ও দাম পরিবর্তন করুন' : 'Adjust stock & unit price'}
                  </p>
                </div>
              </div>

              <form onSubmit={handleStockSave} className="space-y-4">
                {/* 1. Stock Adjustment */}
                <div className="p-3.5 rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">
                      {lang === 'bn' ? 'স্টক পরিবর্তন' : 'Stock Adjustment'}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {lang === 'bn' ? 'বর্তমান:' : 'Current:'} {fq(prevStock, adjustModalItem.unit)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAdjustQtyChange(Math.max(0, currentInputNum - 1))}
                      aria-label="Decrease stock"
                      className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={adjustQty}
                      onChange={(e) => handleAdjustQtyChange(e.target.value)}
                      className="w-full px-3 py-2 text-center font-extrabold text-sm bg-white border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleAdjustQtyChange(currentInputNum + 1)}
                      aria-label="Increase stock"
                      className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {delta !== 0 && (
                    <div className={`text-[11px] font-bold text-center ${delta > 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {delta > 0 ? `+${fnum(delta)}` : fnum(delta)} {unitLabel}
                    </div>
                  )}
                </div>

                {/* 2. Unit Price Adjustment */}
                <div className="p-3.5 rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">
                      {lang === 'bn' ? 'দাম পরিবর্তন (৳)' : 'Unit Price (৳)'}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {lang === 'bn' ? 'বর্তমান:' : 'Current:'} {fc(prevPrice)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAdjustPriceChange(Math.max(0, currentPriceNum - 1))}
                      aria-label="Decrease price"
                      className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={adjustPrice}
                      onChange={(e) => handleAdjustPriceChange(e.target.value)}
                      className="w-full px-3 py-2 text-center font-extrabold text-sm text-[#054437] bg-white border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleAdjustPriceChange(currentPriceNum + 1)}
                      aria-label="Increase price"
                      className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center justify-center gap-1.5">
                    {[-10, -5, 5, 10].map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => handleAdjustPriceChange(Math.max(0, currentPriceNum + step))}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                          step < 0
                            ? 'bg-white border-rose-200 text-rose-600 hover:bg-rose-50'
                            : 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {step > 0 ? `+${fnum(step)}` : fnum(step)}
                      </button>
                    ))}
                  </div>
                  {priceDiff !== 0 && (
                    <div className={`text-[11px] font-bold text-center ${priceDiff > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {priceDiff > 0 ? `+${fc(priceDiff)}` : fc(priceDiff)}
                    </div>
                  )}
                </div>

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
                    className="px-5 py-2 bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-xs transition"
                  >
                    {isAdjustSaving
                      ? lang === 'bn'
                        ? 'সংরক্ষণ হচ্ছে...'
                        : 'Saving...'
                      : lang === 'bn'
                      ? 'সংরক্ষণ করুন'
                      : 'Save'}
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
