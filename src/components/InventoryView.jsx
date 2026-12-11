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
} from 'lucide-react';
import { exportInventoryCsv } from '../services/dokanApi';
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

  const handleStockSave = (e) => {
    e.preventDefault();
    if (!adjustModalItem) return;
    onUpdateStock(adjustModalItem.id, Number(adjustQty));
    setAdjustModalItem(null);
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
                          onClick={() => {
                            setAdjustModalItem(item);
                            setAdjustQty(item.stock);
                          }}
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

      {/* Quick Adjust Modal */}
      {adjustModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-[#E8EFEC] space-y-4">
            <h4 className="font-bold text-slate-900 text-sm">
              {t('inventory.adjustTitle')}: {tp(adjustModalItem)}
            </h4>

            <form onSubmit={handleStockSave} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1.5">
                  {t('inventory.newStockLabel', { unit: lu(adjustModalItem.unit) })}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustQty(Math.max(0, Number(adjustQty) - 1))}
                    className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    className="w-full px-3 py-2 text-center font-bold border border-slate-200 rounded-xl focus:border-[#10B981] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setAdjustQty(Number(adjustQty) + 1)}
                    className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustModalItem(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  {t('inventory.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#10B981] hover:bg-[#16B381] text-white rounded-xl text-xs font-bold"
                >
                  {t('inventory.updateStock')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
                onAddItem({
                  ...newItemForm,
                  stock: Number(newItemForm.stock) || 0,
                  costPrice: Number(newItemForm.costPrice) || 0,
                  sellingPrice: Number(newItemForm.sellingPrice) || 0,
                  lowStockThreshold: Number(newItemForm.lowStockThreshold) || 5,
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
