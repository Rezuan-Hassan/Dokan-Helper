import React from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  Sparkles,
  Package,
  BookOpen,
  Receipt,
  TrendingUp,
  LogOut,
  Settings,
  Download,
  FileText,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { useShopProfile } from '../context/ShopProfileContext';
import BrandLogo from './BrandLogo';

export default function Sidebar({
  currentTab,
  setCurrentTab,
  isMobileOpen,
  setIsMobileOpen,
  onSignOut,
  state,
  canInstallApp = false,
  onInstallApp,
  isDemoMode = false,
}) {
  const { t, lang } = useLanguage();
  const { td, fc, fn } = useLocalize();
  const { profile } = useShopProfile();

  const shopDisplayName = td(profile?.shop_name || state.shopInfo?.name || t('appName'));
  const ownerDisplayName = td(profile?.owner_name || state.shopInfo?.proprietor || t('cloudSynced'));

  const safeInventory = Array.isArray(state?.inventory) ? state.inventory : [];
  const safeCustomers = Array.isArray(state?.customersBaki) ? state.customersBaki : [];
  const safeTrends = Array.isArray(state?.weeklyTrends) ? state.weeklyTrends : [];

  const lowStockCount = safeInventory.filter(
    (i) => i && Number(i.stock || 0) <= Number(i.lowStockThreshold || 0)
  ).length;
  const dueCount = safeCustomers.filter(
    (c) => c && Number(c.totalDue || 0) > 0
  ).length;

  const mainNav = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { id: 'sell', label: t('nav.sellProduct'), icon: ShoppingBag },
    { id: 'ai-assistant', label: t('nav.aiAssistant'), icon: Sparkles },
    { id: 'inventory', label: t('nav.inventory'), icon: Package, count: lowStockCount },
    { id: 'baki', label: t('nav.dues'), icon: BookOpen, count: dueCount },
  ];

  const managementNav = [
    { id: 'transactions', label: t('nav.transactions'), icon: Receipt },
    { id: 'revenue', label: t('nav.revenue'), icon: TrendingUp },
    { id: 'profile', label: t('nav.shopProfile'), icon: Settings },
  ];

  const totalDue = safeCustomers.reduce(
    (sum, c) => sum + (Number(c?.totalDue) || 0),
    0
  );
  const todaySales =
    safeTrends[safeTrends.length - 1]?.sales || 0;

  const renderNavItem = (item) => {
    const Icon = item.icon;
    const isActive = currentTab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => {
          setCurrentTab(item.id);
          setIsMobileOpen(false);
        }}
        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13px] transition-all ${
          isActive
            ? 'bg-[#10B981] text-white font-semibold shadow-sm shadow-black/15'
            : 'text-emerald-100/80 hover:text-white hover:bg-white/10 font-medium'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 ${
              isActive ? 'text-white' : 'text-emerald-200/75'
            }`}
          />
          <span className="truncate">{item.label}</span>
        </div>

            {item.count > 0 && (
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
              isActive
                ? 'bg-white/20 text-white'
                : item.id === 'inventory'
                ? 'bg-rose-500/90 text-white'
                : 'bg-amber-400/90 text-slate-900'
            }`}
          >
            {fn(item.count)}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          onClick={() => setIsMobileOpen(false)}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      {/* Dark Forest Emerald Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-[#054437] text-white border-r border-white/10 flex flex-col justify-between transition-transform duration-300 ease-in-out ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <BrandLogo size="md" />
            <div className="min-w-0">
              <div className="font-bold text-white text-[15px] tracking-tight truncate">
                {t('appName')}
              </div>
              <p className="text-[11px] text-emerald-200/75 truncate">
                {shopDisplayName}
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          <div>
            <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-emerald-200/50">
              {t('sidebar.mainMenu')}
            </div>
            <div className="space-y-1">{mainNav.map(renderNavItem)}</div>
          </div>

          <div>
            <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-emerald-200/50">
              {t('sidebar.management')}
            </div>
            <div className="space-y-1">{managementNav.map(renderNavItem)}</div>
          </div>
        </div>

        {/* Bottom Snapshot & Sign Out */}
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs space-y-1.5">
            <div className="flex justify-between text-emerald-100/75">
              <span>{t('sidebar.todaySales')}</span>
              <span className="font-bold text-emerald-300">{fc(todaySales)}</span>
            </div>
            <div className="flex justify-between text-emerald-100/75">
              <span>{t('sidebar.totalDue')}</span>
              <span className="font-bold text-amber-300">{fc(totalDue)}</span>
            </div>
          </div>

          {canInstallApp && onInstallApp && (
            <button
              type="button"
              onClick={onInstallApp}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold text-white bg-[#10B981] hover:bg-[#16B381] rounded-xl shadow-xs transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('pwa.installApp')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setCurrentTab('docs');
              setIsMobileOpen(false);
            }}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-emerald-200/75 hover:text-white hover:bg-white/5 rounded-xl transition"
          >
            <FileText className="w-3 h-3" />
            <span>{lang === 'bn' ? 'সিস্টেম ডকস' : 'System Docs'}</span>
          </button>

          {onSignOut && (
            <button
              onClick={onSignOut}
              className={`w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-xl transition ${
                isDemoMode
                  ? 'text-emerald-100 hover:text-white bg-[#10B981]/20 hover:bg-[#10B981]/30 border-emerald-400/30'
                  : 'text-emerald-100/80 hover:text-white bg-white/5 hover:bg-rose-500/20 border-white/10'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>
                {isDemoMode
                  ? lang === 'bn'
                    ? 'দোকানদার লগইন'
                    : 'Shopkeeper Login'
                  : t('sidebar.signOut')}
              </span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
