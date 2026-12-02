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
import { formatTaka, exportToCsvWithBom } from '../services/dokanApi';

function CustomTooltip({ active, payload, label }) {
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
            <span className="font-bold text-slate-800">{formatTaka(entry.value)}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

export default function RevenueView({ state }) {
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

    for (const tx of filteredTransactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'sale' || tx.type === 'baki') {
        if (!isBakiSettlement(tx)) {
          grossRevenue += amt;
        }
        const hasSplitPaid = tx.paidAmount !== null && tx.paidAmount !== undefined && Number(tx.paidAmount) > 0;
        const collected = hasSplitPaid
          ? Number(tx.paidAmount)
          : (tx.type === 'sale' && tx.paymentMethod !== 'Baki / Credit' && tx.paymentMethod !== 'Baki' ? amt : 0);
        collectedMoney += collected;
      } else if (tx.type === 'expense') {
        totalCosts += amt;
      }
    }

    const netProfit = grossRevenue - totalCosts;
    const profitMargin = grossRevenue > 0 ? Math.round((netProfit / grossRevenue) * 100) : 0;

    return { grossRevenue, collectedMoney, totalCosts, netProfit, profitMargin };
  }, [filteredTransactions]);

  // Revenue vs. Costs Chart Data grouped by date
  const trendData = useMemo(() => {
    if (filteredTransactions.length === 0) return [];
    const byDate = new Map();

    for (const tx of filteredTransactions) {
      const key = tx.dateKey || 'Unknown';
      if (!byDate.has(key)) {
        const label = key !== 'Unknown'
          ? new Date(`${key}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : 'Unknown';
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
  }, [filteredTransactions]);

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
    <div className="space-y-6">
      {/* Timeframe Filter Bar + Export CSV */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5 shadow-glass flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl text-xs font-semibold w-full sm:w-auto overflow-x-auto">
          {[
            { id: 'today', label: 'Today' },
            { id: '7d', label: '7 Days' },
            { id: 'month', label: 'This Month' },
            { id: 'all', label: 'All Time' },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTimeframe(tab.id)}
              className={`px-3.5 py-1.5 rounded-xl whitespace-nowrap transition ${
                timeframe === tab.id
                  ? 'bg-white text-brand-700 shadow-xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleExportRevenueCsv}
          className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-xs transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Revenue CSV</span>
        </button>
      </div>

      {/* 4 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Gross Revenue</span>
            <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 border border-brand-200/80 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{formatTaka(metrics.grossRevenue)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Completed cash &amp; credit sales</div>
        </div>

        <div className="glass-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Collected Cash / Digital</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/80 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-brand-700 mt-2">{formatTaka(metrics.collectedMoney)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Cash, bKash, Nagad &amp; Baki collected</div>
        </div>

        <div className="glass-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Costs &amp; Expenses</span>
            <div className="w-8 h-8 rounded-xl bg-coral-50 text-coral-600 border border-coral-200/80 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-coral-600 mt-2">{formatTaka(metrics.totalCosts)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Operating expenses &amp; stock restocks</div>
        </div>

        <div className="glass-card rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Net Profit &amp; Margin</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className={`text-2xl font-extrabold ${metrics.netProfit >= 0 ? 'text-brand-700' : 'text-coral-600'}`}>
              {formatTaka(metrics.netProfit)}
            </span>
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
              metrics.netProfit >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-coral-50 text-coral-700'
            }`}>
              {metrics.profitMargin}% margin
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Gross revenue minus total costs</div>
        </div>
      </div>

      {/* Chart + Payment Method Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-panel rounded-3xl p-5 lg:p-6 shadow-glass">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-bold text-slate-800 text-sm">Revenue vs. Costs Trend</h3>
              <p className="text-xs text-slate-400">Grouped by transaction date</p>
            </div>
            <div className="flex items-center bg-slate-100/90 p-1 rounded-xl text-xs font-medium">
              <button
                type="button"
                onClick={() => setChartType('area')}
                className={`px-2.5 py-0.5 rounded-lg transition ${chartType === 'area' ? 'bg-white text-slate-800 shadow-xs font-semibold' : 'text-slate-500'}`}
              >
                Area
              </button>
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`px-2.5 py-0.5 rounded-lg transition ${chartType === 'bar' ? 'bg-white text-slate-800 shadow-xs font-semibold' : 'text-slate-500'}`}
              >
                Bar
              </button>
            </div>
          </div>

          {trendData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400">
              <BarChart3 className="w-8 h-8 mb-2 opacity-40" />
              <p className="text-xs font-medium">No revenue or cost records for this timeframe</p>
            </div>
          ) : (
            <div className="w-full h-64">
              <ResponsiveContainer width="100%" height="100%">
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
                    <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(val) => `৳${val}`} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#revGrad)" />
                    <Area type="monotone" dataKey="costs" name="Costs" stroke="#FB7185" strokeWidth={1.5} fillOpacity={1} fill="url(#costGrad)" />
                  </AreaChart>
                ) : (
                  <BarChart data={trendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                    <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} tickLine={false} />
                    <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} tickFormatter={(val) => `৳${val}`} />
                    <Tooltip content={<CustomTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="revenue" name="Revenue" fill="#10B981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="costs" name="Costs" fill="#FB7185" radius={[4, 4, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Payment Method Breakdown */}
        <div className="glass-panel rounded-3xl p-5 shadow-glass space-y-4">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-brand-600" />
            <h3 className="font-bold text-slate-800 text-sm">Payment Breakdown</h3>
          </div>

          <div className="space-y-3">
            {paymentBreakdown.map((pm) => (
              <div key={pm.method} className="p-3 rounded-2xl bg-white border border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">{pm.method}</span>
                  <span className="font-extrabold text-slate-900">{formatTaka(pm.amount)}</span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${pm.barClass} transition-all duration-300`}
                    style={{ width: `${pm.pct}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-400 text-right">{pm.pct}% of sales volume</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Revenue Items Table */}
      <div className="glass-panel rounded-3xl p-5 lg:p-6 shadow-glass space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-800 text-sm">Top Revenue Items</h3>
            <p className="text-xs text-slate-400">Ranked by total sales revenue in the selected timeframe</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">Item Name</th>
                <th className="py-2.5 px-3">Units Sold</th>
                <th className="py-2.5 px-3 text-right">Total Revenue (৳)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {topItems.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-xs text-slate-400">
                    No sales items recorded yet for this timeframe
                  </td>
                </tr>
              ) : (
                topItems.map((item, idx) => (
                  <tr key={item.name} className="hover:bg-slate-50/60 transition">
                    <td className="py-2.5 px-3 font-bold text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">{item.name}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {item.unitsSold} {item.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-extrabold text-brand-700">
                      {formatTaka(item.totalRevenue)}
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
