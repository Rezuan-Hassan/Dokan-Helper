import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  Wallet,
  TrendingDown,
  DollarSign,
  Download,
  CreditCard,
  BarChart3
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';
import { exportToCsvWithBom } from '../services/dokanApi';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { hydrateTransactionForDisplay, round2 } from '../utils/calculations';

function CustomTooltip({ active, payload, label }) {
  const { fc } = useLocalize();
  if (active && payload && payload.length) {
    return (
      <div className="p-3 bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-2xl shadow-xl text-xs space-y-1.5 min-w-[140px]">
        <div className="font-bold text-slate-700 pb-1 border-b border-slate-100">{label}</div>
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 font-medium" style={{ color: entry.color }}>
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
              {entry.name}:
            </span>
            <span className="font-bold text-slate-800">{fc(entry.value)}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

export default function RevenueView({ state }) {
  const { t, lang } = useLanguage();
  const { td, fc, fn, fnum, fd, lu, lpm } = useLocalize();
  const [timeframe, setTimeframe] = useState('7d'); // 'today' | '7d' | 'month' | 'all'
  const [chartType, setChartType] = useState('area');

  const allTransactions = state?.transactions || [];

  // Filter transactions strictly by selected timeframe
  const filteredTransactions = useMemo(() => {
    const now = new Date();
    const todayKey = now.toISOString().split('T')[0];

    if (timeframe === 'today') {
      return allTransactions.filter(tx => tx.dateKey === todayKey);
    }
    if (timeframe === '7d') {
      const cutoff = new Date(now);
      cutoff.setDate(now.getDate() - 6);
      const cutoffKey = cutoff.toISOString().split('T')[0];
      return allTransactions.filter(tx => (tx.dateKey || '') >= cutoffKey);
    }
    if (timeframe === 'month') {
      const monthPrefix = todayKey.slice(0, 7); // YYYY-MM
      return allTransactions.filter(tx => (tx.dateKey || '').startsWith(monthPrefix));
    }
    return allTransactions;
  }, [allTransactions, timeframe]);

  // Helper to distinguish Baki settlement inflows from direct sales
  const isBakiSettlement = (tx) =>
    tx.category === 'Baki Settlement' ||
    (tx.itemName || '').toLowerCase() === 'baki payment' ||
    (tx.note || '').startsWith('Baki Payment:') ||
    (tx.note || '').startsWith('Baki Cleared:');

  // 4 Live KPI Metrics
  const metrics = useMemo(() => {
    let grossRevenue = 0;
    let collectedMoney = 0;
    let totalCosts = 0;
    let grossProfit = 0;
    let operatingExpenses = 0;

    for (const tx of filteredTransactions) {
      const amt = round2(tx.amount || 0);
      if (tx.type === 'sale' || tx.type === 'baki') {
        const hydrated = hydrateTransactionForDisplay(tx, state?.inventory || []);
        if (!isBakiSettlement(tx)) {
          grossRevenue = round2(grossRevenue + hydrated.totalBill);
          grossProfit = round2(grossProfit + hydrated.profit);
        }
        collectedMoney = round2(collectedMoney + hydrated.paidAmt);
      } else if (tx.type === 'expense') {
        totalCosts = round2(totalCosts + amt);
        if (tx.category !== 'Inventory Restock') {
          operatingExpenses = round2(operatingExpenses + amt);
        }
      }
    }

    const netProfit =
      grossProfit > 0
        ? round2(grossProfit - operatingExpenses)
        : round2(grossRevenue - totalCosts);
    const profitMargin = grossRevenue > 0 ? Math.round((netProfit / grossRevenue) * 100) : 0;

    return { grossRevenue, collectedMoney, totalCosts, netProfit, profitMargin };
  }, [filteredTransactions, state?.inventory]);

  // Revenue vs. Costs Chart Data grouped by date
  const trendData = useMemo(() => {
    if (filteredTransactions.length === 0) return [];
    const byDate = new Map();

    for (const tx of filteredTransactions) {
      const key = tx.dateKey || 'Unknown';
      if (!byDate.has(key)) {
        const label = key !== 'Unknown'
          ? fd(`${key}T00:00:00`, { short: true })
          : (lang === 'bn' ? 'অজানা' : 'Unknown');
        byDate.set(key, { dateKey: key, label, revenue: 0, costs: 0 });
      }
      const bucket = byDate.get(key);
      const amt = Number(tx.amount) || 0;
      if ((tx.type === 'sale' && !isBakiSettlement(tx)) || tx.type === 'baki') {
        bucket.revenue += amt;
      } else if (tx.type === 'expense') {
        bucket.costs += amt;
      }
    }

    return Array.from(byDate.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }, [filteredTransactions, fd, lang]);

  // Payment Method Breakdown (Cash, bKash, Nagad, Baki / Credit)
  const paymentBreakdown = useMemo(() => {
    const totals = {
      Cash: 0,
      bKash: 0,
      Nagad: 0,
      'Baki / Credit': 0,
    };

    for (const tx of filteredTransactions) {
      if (tx.type === 'sale' || tx.type === 'baki') {
        const amt = Number(tx.amount) || 0;
        const pm = tx.paymentMethod || (tx.type === 'baki' ? 'Baki / Credit' : 'Cash');
        const hasSplitFields = tx.paidAmount !== null && tx.paidAmount !== undefined;
        const paid = hasSplitFields
          ? Number(tx.paidAmount) || 0
          : (tx.type === 'sale' && pm !== 'Baki / Credit' && pm !== 'Baki' ? amt : 0);
        const due = tx.dueAmount !== null && tx.dueAmount !== undefined
          ? Number(tx.dueAmount) || 0
          : (tx.type === 'baki' || pm === 'Baki / Credit' || pm === 'Baki' ? amt : 0);

        if (due > 0) {
          totals['Baki / Credit'] += due;
        }
        if (paid > 0) {
          if (pm === 'bKash') totals.bKash += paid;
          else if (pm === 'Nagad') totals.Nagad += paid;
          else totals.Cash += paid;
        }
      }
    }

    const grandTotal = Object.values(totals).reduce((s, v) => s + v, 0);
    return [
      { method: 'Cash', amount: totals.Cash, pct: grandTotal > 0 ? Math.round((totals.Cash / grandTotal) * 100) : 0, barClass: 'bg-brand-500' },
      { method: 'bKash', amount: totals.bKash, pct: grandTotal > 0 ? Math.round((totals.bKash / grandTotal) * 100) : 0, barClass: 'bg-pink-500' },
      { method: 'Nagad', amount: totals.Nagad, pct: grandTotal > 0 ? Math.round((totals.Nagad / grandTotal) * 100) : 0, barClass: 'bg-orange-500' },
      { method: 'Baki / Credit', amount: totals['Baki / Credit'], pct: grandTotal > 0 ? Math.round((totals['Baki / Credit'] / grandTotal) * 100) : 0, barClass: 'bg-amber-500' },
    ];
  }, [filteredTransactions]);

  // Top Revenue Items Table (expands multi-item JSONB carts)
  const topItems = useMemo(() => {
    const itemMap = new Map();
    for (const tx of filteredTransactions) {
      if ((tx.type === 'sale' && !isBakiSettlement(tx)) || tx.type === 'baki') {
        if (Array.isArray(tx.items) && tx.items.length > 0) {
          for (const line of tx.items) {
            const name = (line.item_name || 'Item').trim();
            if (!itemMap.has(name)) {
              itemMap.set(name, { name, unitsSold: 0, unit: line.unit || '', totalRevenue: 0 });
            }
            const entry = itemMap.get(name);
            entry.unitsSold += Number(line.quantity) || 1;
            if (!entry.unit && line.unit) entry.unit = line.unit;
            entry.totalRevenue += Number(line.line_total) || 0;
          }
        } else {
          const name = (tx.itemName || tx.description || 'Retail Sale').trim();
          if (!itemMap.has(name)) {
            itemMap.set(name, { name, unitsSold: 0, unit: tx.unit || '', totalRevenue: 0 });
          }
          const entry = itemMap.get(name);
          entry.unitsSold += Number(tx.quantity) || 1;
          if (!entry.unit && tx.unit) entry.unit = tx.unit;
          entry.totalRevenue += Number(tx.amount) || 0;
        }
      }
    }
    return Array.from(itemMap.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
  }, [filteredTransactions]);

  const handleExportRevenueCsv = () => {
    const headers = 'Date,Type,Item Name,Quantity,Unit,Payment Method,Customer,Amount (BDT)\n';
    const rows = filteredTransactions.map(t => {
      const item = (t.itemName || t.description || '').replace(/"/g, '""');
      const cust = (t.customer || '').replace(/"/g, '""');
      return `"${t.dateKey || ''}","${t.type}","${item}","${t.quantity ?? ''}","${t.unit || ''}","${t.paymentMethod || 'Cash'}","${cust}","${t.amount}"`;
    }).join('\n');
    exportToCsvWithBom(`dokan-helper-revenue-${timeframe}.csv`, headers + rows);
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            {t('revenue.title')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{t('revenue.subtitle')}</p>
        </div>

        <button
          type="button"
          onClick={handleExportRevenueCsv}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold shadow-xs transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('transactions.exportCsv')}</span>
        </button>
      </div>

      {/* Timeframe Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E8EFEC] p-3 shadow-glass flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-[#F4F7F6] p-1 rounded-xl text-xs font-semibold w-full sm:w-auto overflow-x-auto">
          {[
            { id: 'today', label: t('revenue.rangeToday') },
            { id: '7d', label: t('revenue.range7d') },
            { id: 'month', label: t('revenue.range30d') },
            { id: 'all', label: t('revenue.rangeAll') },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTimeframe(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap transition ${
                timeframe === tab.id
                  ? 'bg-white text-[#054437] shadow-xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 shadow-glass">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">{t('revenue.totalRevenue')}</span>
            <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{fc(metrics.grossRevenue)}</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 shadow-glass">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">{t('revenue.grossProfit')}</span>
            <div className="w-9 h-9 rounded-full bg-sky-100 text-sky-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-[#059669] mt-2">{fc(metrics.collectedMoney)}</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 shadow-glass">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">{t('revenue.totalExpenses')}</span>
            <div className="w-9 h-9 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-2">{fc(metrics.totalCosts)}</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 shadow-glass">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">{t('revenue.netProfit')}</span>
            <div className="w-9 h-9 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className={`text-2xl font-extrabold ${metrics.netProfit >= 0 ? 'text-[#059669]' : 'text-rose-600'}`}>
              {fc(metrics.netProfit)}
            </span>
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
              metrics.netProfit >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
            }`}>
              {fn(metrics.profitMargin)}%
            </span>
          </div>
        </div>
      </div>

      {/* Chart + Payment Method Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="font-bold text-slate-900 text-sm">{t('revenue.trendTitle')}</h3>
            <div className="flex items-center bg-[#F4F7F6] p-1 rounded-xl text-xs font-medium">
              <button
                type="button"
                onClick={() => setChartType('area')}
                className={`px-2.5 py-0.5 rounded-lg transition ${chartType === 'area' ? 'bg-[#10B981] text-white shadow-xs font-semibold' : 'text-slate-500'}`}
              >
                {t('dashboard.chartArea')}
              </button>
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`px-2.5 py-0.5 rounded-lg transition ${chartType === 'bar' ? 'bg-[#10B981] text-white shadow-xs font-semibold' : 'text-slate-500'}`}
              >
                {t('dashboard.chartBar')}
              </button>
            </div>
          </div>

          {trendData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400">
              <BarChart3 className="w-8 h-8 mb-2 opacity-40" />
              <p className="text-xs font-medium">{t('revenue.noData')}</p>
            </div>
          ) : (
            <div className="w-full h-64" style={{ width: '100%', height: 256, minWidth: 0 }}>
              <ResponsiveContainer width="100%" height={256} minWidth={0} debounce={50}>
                {chartType === 'area' ? (
                  <AreaChart data={trendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#FB7185" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#FB7185" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                    <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} tickLine={false} />
                    <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(val) => `৳${fn(val)}`} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area type="monotone" dataKey="revenue" name={t('dashboard.salesLabel')} stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#revGrad)" />
                    <Area type="monotone" dataKey="costs" name={t('dashboard.expensesLabel')} stroke="#FB7185" strokeWidth={1.5} fillOpacity={1} fill="url(#costGrad)" />
                  </AreaChart>
                ) : (
                  <BarChart data={trendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                    <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} tickLine={false} />
                    <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} tickFormatter={(val) => `৳${fn(val)}`} />
                    <Tooltip content={<CustomTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="revenue" name={t('dashboard.salesLabel')} fill="#10B981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="costs" name={t('dashboard.expensesLabel')} fill="#FB7185" radius={[4, 4, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Payment Method Breakdown */}
        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-4">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#10B981]" />
            <h3 className="font-bold text-slate-900 text-sm">{t('revenue.paymentSplit')}</h3>
          </div>

          <div className="space-y-3">
            {paymentBreakdown.map((pm) => (
              <div key={pm.method} className="p-3 rounded-xl bg-[#F8FAF9] border border-[#E8EFEC] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">{lpm(pm.method)}</span>
                  <span className="font-extrabold text-slate-900">{fc(pm.amount)}</span>
                </div>
                <div className="w-full h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${pm.barClass} transition-all duration-300`}
                    style={{ width: `${pm.pct}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-400 text-right">{fn(pm.pct)}%</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Revenue Items Table */}
      <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-sm">{t('revenue.topSelling')}</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">{t('revenue.colRank')}</th>
                <th className="py-2.5 px-3">{t('revenue.colProduct')}</th>
                <th className="py-2.5 px-3">{t('revenue.colUnits')}</th>
                <th className="py-2.5 px-3 text-right">{t('revenue.colRevenue')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {topItems.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-xs text-slate-400">
                    {t('revenue.noData')}
                  </td>
                </tr>
              ) : (
                topItems.map((item, idx) => (
                  <tr key={item.name} className="hover:bg-slate-50/60 transition">
                    <td className="py-2.5 px-3 font-bold text-slate-400">{fn(idx + 1)}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">{td(item.name)}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {fnum(item.unitsSold)} {lu(item.unit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-extrabold text-brand-700">
                      {fc(item.totalRevenue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
