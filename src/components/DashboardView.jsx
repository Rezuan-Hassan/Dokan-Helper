import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  BookOpen,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
  Package,
  CreditCard,
  Banknote,
  Smartphone,
  Store,
  X,
  ClipboardCheck,
  MessageCircle,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { useShopProfile } from '../context/ShopProfileContext';
import {
  buildWhatsAppUrl,
  normalizeBDPhone,
  resolveShopWhatsApp,
} from '../utils/whatsapp';
import { ProductBadgeIcon, getTransactionIconMeta } from '../utils/productIconMapper';
import { getBDDateString } from '../utils/bdDate';
import AnimatedAmount from './AnimatedAmount';
import { hydrateTransactionForDisplay, round2 } from '../utils/calculations';
import DailyClosingModal from './DailyClosingModal';

function CustomTooltip({ active, payload, label }) {
  const { fc } = useLocalize();
  if (active && payload && payload.length) {
    return (
      <div className="p-3 bg-white border border-[#E8EFEC] rounded-2xl shadow-lg text-xs space-y-1.5 min-w-[130px]">
        <div className="font-bold text-slate-700 pb-1 border-b border-slate-100">{label}</div>
        {payload.map((entry, index) => (
          <div key={index} className="flex items-center justify-between gap-3">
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

export default function DashboardView({
  state,
  onNavigateTab,
  onQuickCheckout,
  onNotify,
}) {
  const { t, lang } = useLanguage();
  const { td, tp, fc, fq, fn, fnum, fd, lu, lc } = useLocalize();
  const { profile, loadingProfile } = useShopProfile();
  const [chartType, setChartType] = useState('area');
  const [productSearch, setProductSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [cart, setCart] = useState([]);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [isClosingOpen, setIsClosingOpen] = useState(false);

  const safeInventory = Array.isArray(state?.inventory) ? state.inventory : [];
  const safeCustomers = Array.isArray(state?.customersBaki) ? state.customersBaki : [];
  const safeTransactions = Array.isArray(state?.transactions) ? state.transactions : [];
  const safeTrends = Array.isArray(state?.weeklyTrends) ? state.weeklyTrends : [];

  const todayKey = new Date().toISOString().split('T')[0];
  const todayTxs = safeTransactions.filter((tx) => tx && tx.dateKey === todayKey);
  const todayTrend = safeTrends[safeTrends.length - 1] || {
    sales: 0,
    expenses: 0,
  };
  const todaySales = round2(todayTrend?.sales || 0);
  const todayExpenses = round2(todayTrend?.expenses || 0);
  const todayItemProfit = round2(
    todayTxs
      .filter((tx) => tx && (tx.type === 'sale' || tx.type === 'baki'))
      .reduce((sum, tx) => sum + hydrateTransactionForDisplay(tx, safeInventory).profit, 0)
  );
  const todayOperatingExpenses = round2(
    todayTxs
      .filter((tx) => tx && tx.type === 'expense' && tx.category !== 'Inventory Restock')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0)
  );
  const todayNetProfit =
    todayItemProfit > 0
      ? round2(todayItemProfit - todayOperatingExpenses)
      : round2(todaySales - todayExpenses);
  const marginPct = todaySales > 0 ? Math.round((todayNetProfit / todaySales) * 100) : 0;
  const totalBaki = safeCustomers.reduce(
    (sum, c) => sum + (Number(c?.totalDue) || 0),
    0
  );
  const pendingCustomersCount = safeCustomers.filter(
    (c) => Number(c?.totalDue || 0) > 0
  ).length;

  const chartData = useMemo(() => {
    const DAY_BN = {
      Mon: 'সোম', Tue: 'মঙ্গল', Wed: 'বুধ', Thu: 'বৃহঃ', Fri: 'শুক্র', Sat: 'শনি', Sun: 'রবি',
    };
    if (safeTrends.length > 0) {
      return safeTrends.map((d, i) => {
        const rawDay = d?.day || `D${i + 1}`;
        const dayLabel = lang === 'bn' ? (DAY_BN[rawDay] || fn(rawDay)) : rawDay;
        return {
          day: dayLabel,
          sales: Number.isFinite(Number(d?.sales)) ? Number(d.sales) : 0,
          expenses: Number.isFinite(Number(d?.expenses)) ? Number(d.expenses) : 0,
        };
      });
    }
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => ({
      day: lang === 'bn' ? DAY_BN[day] : day,
      sales: 0,
      expenses: 0,
    }));
  }, [safeTrends, lang, fn]);

  // Live Top Products from real transactions (zero dummy data)
  const topProducts = useMemo(() => {
    const map = new Map();
    for (const tx of state.transactions || []) {
      if (tx.type !== 'sale' && tx.type !== 'baki') continue;
      if (Array.isArray(tx.items) && tx.items.length > 0) {
        for (const it of tx.items) {
          const name = it.item_name || it.name;
          if (!name) continue;
          const prev = map.get(name) || { name, qty: 0, unit: it.unit || 'pcs', revenue: 0 };
          prev.qty += Number(it.quantity) || 1;
          prev.revenue += Number(it.line_total ?? it.total) || 0;
          map.set(name, prev);
        }
      } else if (tx.itemName) {
        const prev = map.get(tx.itemName) || {
          name: tx.itemName,
          qty: 0,
          unit: tx.unit || 'pcs',
          revenue: 0,
        };
        prev.qty += Number(tx.quantity) || 1;
        prev.revenue += Number(tx.amount) || 0;
        map.set(tx.itemName, prev);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 4);
  }, [state.transactions]);

  // Low stock / critical alerts from live inventory
  const inventoryAlerts = useMemo(() => {
    return (state.inventory || [])
      .filter((i) => i.stock <= i.lowStockThreshold)
      .sort((a, b) => a.stock - b.stock)
      .slice(0, 4);
  }, [state.inventory]);

  // Quick Sale Right Panel (live inventory)
  const categories = useMemo(() => {
    const cats = new Set((state.inventory || []).map((i) => i.category).filter(Boolean));
    return ['All', ...Array.from(cats).slice(0, 5)];
  }, [state.inventory]);

  const filteredProducts = useMemo(() => {
    return (state.inventory || [])
      .filter((item) => {
        const matchesCat =
          selectedCategory === 'All' || item.category === selectedCategory;
        const matchesSearch =
          !productSearch.trim() ||
          item.name.toLowerCase().includes(productSearch.toLowerCase()) ||
          String(item.nameEn || '').toLowerCase().includes(productSearch.toLowerCase()) ||
          String(item.nameBn || '').toLowerCase().includes(productSearch.toLowerCase()) ||
          String(tp(item) || '').toLowerCase().includes(productSearch.toLowerCase());
        return matchesCat && matchesSearch;
      })
      .slice(0, 8);
  }, [state.inventory, selectedCategory, productSearch, tp]);

  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.matchedItemId === item.id);
      if (existing) {
        return prev.map((c) =>
          c.matchedItemId === item.id
            ? {
                ...c,
                quantity: c.quantity + 1,
                line_total: Math.round((c.quantity + 1) * c.unit_price),
              }
            : c
        );
      }
      const price = Number(item.sellingPrice) || Number(item.costPrice) || 0;
      return [
        ...prev,
        {
          matchedItemId: item.id,
          item_name: item.name,
          quantity: 1,
          unit: item.unit || 'pcs',
          buy_price: Number(item.costPrice) || 0,
          sell_price: price,
          unit_price: price,
          line_total: price,
        },
      ];
    });
  };

  const updateCartQty = (id, delta) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.matchedItemId !== id) return c;
          const nextQty = Math.max(0, c.quantity + delta);
          return {
            ...c,
            quantity: nextQty,
            line_total: Math.round(nextQty * c.unit_price),
          };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  const cartSubtotal = cart.reduce((s, c) => s + (Number(c.line_total) || 0), 0);

  const handleCheckout = () => {
    if (cart.length === 0 || !onQuickCheckout) return;
    onQuickCheckout({
      rawPrompt: cart.map((c) => `${c.quantity} ${c.unit} ${c.item_name}`).join(', '),
      provider: 'Quick Sale POS',
      source: 'Quick Sale POS',
      parsed: {
        type: 'sale',
        title: cart.map((c) => `${c.item_name} (${c.quantity} ${c.unit})`).join(', '),
        amount: cartSubtotal,
        total_amount: cartSubtotal,
        paid_amount: cartSubtotal,
        due_amount: 0,
        items: cart,
        paymentMethod: 'Cash',
        customerName: 'Walk-in Customer',
        confidence: 100,
      },
    });
    setCart([]);
  };

  const ownerNameVal = profile?.owner_name || state.shopInfo?.proprietor || '';
  const ownerGreeting = ownerNameVal ? `, ${td(ownerNameVal)}` : '';
  const showSetupBanner = !loadingProfile && profile && !profile.shop_name?.trim() && !bannerDismissed;

  const kpiCards = [
    {
      label: t('dashboard.todaySales'),
      value: <AnimatedAmount value={todaySales} />,
      sub: todaySales > 0 ? t('dashboard.salesSub') : t('dashboard.noSalesSub'),
      icon: TrendingUp,
      circleBg: 'bg-emerald-100 text-emerald-600',
      subColor: 'text-emerald-600',
    },
    {
      label: t('dashboard.todayExpenses'),
      value: fc(todayExpenses),
      sub: todayExpenses > 0 ? t('dashboard.expensesSub') : t('dashboard.noExpensesSub'),
      icon: TrendingDown,
      circleBg: 'bg-sky-100 text-sky-600',
      subColor: 'text-slate-500',
    },
    {
      label: t('dashboard.netProfit'),
      value: fc(todayNetProfit),
      sub: todayNetProfit > 0 ? t('dashboard.profitMargin') : t('dashboard.noProfitYet'),
      icon: Wallet,
      circleBg: 'bg-violet-100 text-violet-600',
      subColor: todayNetProfit > 0 ? 'text-emerald-600' : 'text-slate-500',
    },
    {
      label: t('dashboard.totalDue'),
      value: <AnimatedAmount value={totalBaki} />,
      sub:
        pendingCustomersCount > 0
          ? t('dashboard.pendingCustomers', { count: fn(pendingCustomersCount) })
          : t('dashboard.allCleared'),
      icon: BookOpen,
      circleBg: 'bg-amber-100 text-amber-600',
      subColor: pendingCustomersCount > 0 ? 'text-amber-600' : 'text-emerald-600',
    },
  ];

  const pastelCircles = [
    'bg-emerald-50 text-emerald-600',
    'bg-sky-50 text-sky-600',
    'bg-violet-50 text-violet-600',
    'bg-amber-50 text-amber-600',
  ];

  return (
    <div className="space-y-5">
      {/* Gentle Profile Setup Banner when shop_name is empty */}
      {showSetupBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() => onNavigateTab('profile')}
            className="flex items-center gap-2.5 text-left text-emerald-900 font-medium hover:text-[#059669] transition"
          >
            <Store className="w-4 h-4 text-[#10B981] shrink-0" />
            <span>{t('profile.setupBannerText')}</span>
            <span className="font-bold underline shrink-0">{t('profile.setupBannerCta')}</span>
          </button>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            className="p-1 text-emerald-700/70 hover:text-emerald-900 rounded-lg"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Page Title + Daily Closing Trigger (single greeting lives in Header) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            {t('dashboard.title')}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const shopName = td(profile?.shop_name || state?.shopInfo?.name || t('appName'));
              const todayBd = getBDDateString(new Date());
              const todayDisplay = lang === 'bn' ? fn(todayBd) : todayBd;
              const lowList = inventoryAlerts
                .slice(0, 5)
                .map((it) => `• ${tp(it)} (${fq(it.stock, it.unit)})`)
                .join('\n');
              const msg =
                lang === 'bn'
                  ? [
                      `📊 *${shopName}* — আজকের সারসংক্ষেপ (${todayDisplay})`,
                      `• মোট বিক্রি: ${fc(todaySales)}`,
                      `• মোট খরচ: ${fc(todayExpenses)}`,
                      `• নিট লাভ: ${fc(todayNetProfit)}`,
                      `• মোট বাকি: ${fc(totalBaki)}`,
                      lowList ? `\n⚠️ কম স্টক:\n${lowList}` : '',
                    ]
                      .filter(Boolean)
                      .join('\n')
                  : [
                      `📊 *${shopName}* — Daily Summary (${todayDisplay})`,
                      `• Today's Sales: ${fc(todaySales)}`,
                      `• Today's Expenses: ${fc(todayExpenses)}`,
                      `• Net Profit: ${fc(todayNetProfit)}`,
                      `• Total Dues: ${fc(totalBaki)}`,
                      lowList ? `\n⚠️ Low Stock:\n${lowList}` : '',
                    ]
                      .filter(Boolean)
                      .join('\n');

              const target = resolveShopWhatsApp(profile, state?.shopInfo);
              if (!normalizeBDPhone(target)) {
                onNotify?.(
                  lang === 'bn'
                    ? 'প্রোফাইলে দোকানের WhatsApp নাম্বার সেট করলে সরাসরি সেখানেই রিপোর্ট যাবে'
                    : 'Set your Shop WhatsApp number in Profile to send reports directly.',
                  'info'
                );
              }
              window.open(buildWhatsAppUrl(target, msg), '_blank', 'noopener,noreferrer');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#054437] border border-emerald-200 text-xs font-bold transition min-h-[40px]"
          >
            <MessageCircle className="w-4 h-4 text-[#10B981]" />
            <span>{lang === 'bn' ? 'হোয়াটসঅ্যাপ সারসংক্ষেপ' : 'WhatsApp Summary'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsClosingOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#054437] hover:bg-[#065747] text-white text-xs font-bold shadow-xs transition min-h-[40px]"
          >
            <ClipboardCheck className="w-4 h-4 text-[#10B981]" />
            <span>{t('closing.btnLabel')}</span>
          </button>
        </div>
      </div>

      {/* Main Workspace + Right Quick Sale Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left/Center Main Column */}
        <div className="xl:col-span-8 space-y-5">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {kpiCards.map((kpi, idx) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-[#E8EFEC] p-3 sm:p-4 min-w-0 shadow-glass hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] transition-all duration-200 animate-fade-in-up"
                >
                  <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                    <span className="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">{kpi.label}</span>
                    <div
                      className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 ${kpi.circleBg}`}
                    >
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <div className="mt-2 text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight tabular-nums truncate">
                    {kpi.value}
                  </div>
                  <div className={`text-[10px] sm:text-[11px] font-semibold mt-1 truncate ${kpi.subColor}`}>
                    {kpi.sub}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Middle Row: Sales Overview Chart + Top Products */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Sales Overview */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h3 className="font-bold text-slate-900 text-sm">
                  {t('dashboard.salesOverview')}
                </h3>
                <div className="inline-flex items-center bg-[#F4F7F6] p-0.5 rounded-xl text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setChartType('area')}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      chartType === 'area'
                        ? 'bg-[#10B981] text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t('dashboard.chartArea')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartType('bar')}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      chartType === 'bar'
                        ? 'bg-[#10B981] text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t('dashboard.chartBar')}
                  </button>
                </div>
              </div>

              <div className="h-56 w-full" style={{ width: '100%', height: 224, minWidth: 0 }}>
                <ResponsiveContainer width="100%" height={224} minWidth={0} debounce={50}>
                  {chartType === 'area' ? (
                    <AreaChart
                      data={chartData}
                      margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="dashSalesGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="dashExpGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.18} />
                          <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2F0" />
                      <XAxis
                        dataKey="day"
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        tickFormatter={(val) => fn(val)}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<CustomTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="sales"
                        name={t('dashboard.salesLabel')}
                        stroke="#10B981"
                        strokeWidth={2.5}
                        fillOpacity={1}
                        fill="url(#dashSalesGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="expenses"
                        name={t('dashboard.expensesLabel')}
                        stroke="#0EA5E9"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#dashExpGrad)"
                      />
                    </AreaChart>
                  ) : (
                    <BarChart
                      data={chartData}
                      margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2F0" />
                      <XAxis
                        dataKey="day"
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        tickFormatter={(val) => fn(val)}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<CustomTooltip />} />
                      <Bar
                        dataKey="sales"
                        name={t('dashboard.salesLabel')}
                        fill="#10B981"
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="expenses"
                        name={t('dashboard.expensesLabel')}
                        fill="#0EA5E9"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top Products */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-slate-900 text-sm">
                  {t('dashboard.topProducts')}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('inventory')}
                  className="text-xs font-semibold text-[#10B981] hover:text-[#059669]"
                >
                  {t('dashboard.viewAll')}
                </button>
              </div>

              {topProducts.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-center text-xs text-slate-400 py-8">
                  {t('dashboard.noTopProducts')}
                </div>
              ) : (
                <div className="space-y-3">
                  {topProducts.map((prod) => (
                    <div
                      key={prod.name}
                      className="flex items-center justify-between gap-3 py-1.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductBadgeIcon name={prod.name} size="md" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 truncate">
                            {tp(prod.name)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {t('dashboard.unitsSold', { qty: fnum(prod.qty), unit: lu(prod.unit) })}
                          </div>
                        </div>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 shrink-0">
                        {fc(prod.revenue)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Row: Recent Transactions + Inventory Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Recent Transactions */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-slate-900 text-sm">
                  {t('dashboard.recentTransactions')}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('transactions')}
                  className="text-xs font-semibold text-[#10B981] hover:text-[#059669]"
                >
                  {t('dashboard.viewAll')}
                </button>
              </div>

              {(state.transactions || []).length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {t('dashboard.noTransactions')}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {state.transactions.slice(0, 5).map((tx) => {
                    const isDue = tx.type === 'baki' || (tx.dueAmount && tx.dueAmount > 0);
                    const { Icon: TxIcon, badgeClass } = getTransactionIconMeta(tx);
                    return (
                      <div
                        key={tx.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${badgeClass}`}
                          >
                            <TxIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-800 truncate">
                              {td(tx.itemName || tx.description)}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {tx.customer ? td(tx.customer) : t('hitl.customerNamePhOpt')} • {tx.createdAt ? fd(tx.createdAt, { short: true }) : fn(tx.timestamp)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-xs font-extrabold text-slate-900">
                            {tx.type === 'expense' ? '-' : ''}
                            {fc(tx.amount)}
                          </div>
                          <span
                            className={`inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isDue
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {isDue ? t('dashboard.unpaid') : t('dashboard.completed')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inventory Alerts */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-slate-900 text-sm">
                  {t('dashboard.inventoryAlerts')}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('inventory')}
                  className="text-xs font-semibold text-[#10B981] hover:text-[#059669]"
                >
                  {t('dashboard.manageInventory')}
                </button>
              </div>

              {inventoryAlerts.length === 0 ? (
                <div className="py-10 text-center text-xs text-emerald-700 bg-emerald-50/50 rounded-xl border border-emerald-100">
                  {t('dashboard.allStockHealthy')}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {inventoryAlerts.map((item) => {
                    const isCritical =
                      item.stock === 0 || item.stock <= item.lowStockThreshold / 2;
                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 ${
                          isCritical
                            ? 'bg-rose-50/90 border-rose-200'
                            : 'bg-amber-50/90 border-amber-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                              isCritical
                                ? 'bg-rose-100 text-rose-600'
                                : 'bg-amber-100 text-amber-600'
                            }`}
                          >
                            <AlertTriangle className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {tp(item)}
                            </div>
                            <div
                              className={`text-[11px] font-semibold ${
                                isCritical ? 'text-rose-700' : 'text-amber-700'
                              }`}
                            >
                              {isCritical
                                ? t('dashboard.criticalLeft', {
                                    qty: fnum(item.stock),
                                    unit: lu(item.unit),
                                  })
                                : t('dashboard.lowLeft', {
                                    qty: fnum(item.stock),
                                    unit: lu(item.unit),
                                  })}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onNavigateTab('inventory')}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white shrink-0 transition ${
                            isCritical
                              ? 'bg-rose-600 hover:bg-rose-700'
                              : 'bg-amber-500 hover:bg-amber-600'
                          }`}
                        >
                          {isCritical
                            ? t('dashboard.reorderNow')
                            : t('dashboard.reorder')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Quick Sale & POS Cart Panel (from Reference Screenshot 2) */}
        <div className="xl:col-span-4 bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm">
              {t('dashboard.quickSale')}
            </h3>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-[11px] font-semibold text-rose-600 hover:text-rose-700"
              >
                {t('dashboard.clearCart')}
              </button>
            )}
          </div>

          {/* Search Products */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder={t('dashboard.searchProducts')}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:outline-none text-xs"
            />
          </div>

          {/* Category Pills */}
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                  selectedCategory === cat
                    ? 'bg-[#10B981] text-white'
                    : 'bg-[#F4F7F6] text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                }`}
              >
                {cat === 'All' ? t('dashboard.allCategories') : lc(cat)}
              </button>
            ))}
          </div>

          {/* Quick Add Product Grid */}
          {filteredProducts.length > 0 && (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-2 max-h-60 sm:max-h-44 overflow-y-auto pr-1">
                  {filteredProducts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => addToCart(item)}
                  className="text-left p-3 min-h-[68px] rounded-xl border border-[#E8EFEC] hover:border-[#10B981] hover:bg-emerald-50/40 hover:-translate-y-0.5 hover:shadow-sm active:scale-[0.97] transition-all duration-150 group flex items-start gap-2.5"
                >
                  <ProductBadgeIcon name={item.name} category={item.category} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-800 line-clamp-2 sm:truncate group-hover:text-emerald-800 leading-snug">
                      {tp(item)}
                    </div>
                    <div className="flex items-center justify-between gap-1 mt-1 text-[11px]">
                      <span className="font-bold text-[#10B981] tabular-nums">
                        {fc(item.sellingPrice || item.costPrice)}
                      </span>
                      <span className="text-slate-400 shrink-0 tabular-nums">
                        {fnum(item.stock)} {lu(item.unit)}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Cart Items */}
          <div className="border-t border-slate-100 pt-3 space-y-2.5">
            <div className="text-xs font-bold text-slate-700">
              {t('dashboard.cartItems', { count: fn(cart.length) })}
            </div>

            {cart.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 bg-[#F8FAF9] rounded-xl border border-dashed border-[#E2EBE7] px-3">
                {t('dashboard.cartEmpty')}
              </div>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {cart.map((c) => (
                  <div
                    key={c.matchedItemId}
                    className="p-2.5 rounded-xl bg-[#F8FAF9] border border-[#E8EFEC] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ProductBadgeIcon name={c.item_name} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 truncate">
                          {tp(c)}
                        </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.matchedItemId, -1)}
                          className="w-5 h-5 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold text-slate-800 min-w-[24px] text-center">
                          {fn(c.quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.matchedItemId, 1)}
                          className="w-5 h-5 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-extrabold text-slate-900">
                        {fc(c.line_total)}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(c.matchedItemId, -c.quantity)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cart Footer */}
          <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between text-slate-500">
              <span>{t('dashboard.subtotal')}</span>
              <span className="font-semibold text-slate-800">{fc(cartSubtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-sm font-extrabold text-slate-900">
              <span>{t('dashboard.total')}</span>
              <span>{fc(cartSubtotal)}</span>
            </div>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={handleCheckout}
              className="w-full mt-2 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#16B381] disabled:opacity-40 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>{t('dashboard.proceedCheckout')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Daily Closing & Cash Box Reconciliation Modal */}
      <DailyClosingModal
        isOpen={isClosingOpen}
        onClose={() => setIsClosingOpen(false)}
        state={state}
        onNotify={onNotify}
      />
    </div>
  );
}
