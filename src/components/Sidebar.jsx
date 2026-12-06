import React from 'react';
import {
  LayoutDashboard,
  Sparkles,
  Package,
  BookOpen,
  Receipt,
  TrendingUp,
  LogOut,
  FileText,
  HelpCircle,
} from 'lucide-react';
import { formatTaka } from '../services/dokanApi';
import { useLanguage } from '../i18n/LanguageContext';

export default function Sidebar({
  currentTab,
  setCurrentTab,
  isMobileOpen,
  setIsMobileOpen,
  onSignOut,
  state,
}) {
  const { t } = useLanguage();

  const lowStockCount = (state.inventory || []).filter(
    (i) => i.stock <= i.lowStockThreshold
  ).length;
  const dueCount = (state.customersBaki || []).filter(
    (c) => c.totalDue > 0
  ).length;

  const mainNav = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { id: 'ai-assistant', label: t('nav.aiAssistant'), icon: Sparkles },
    { id: 'inventory', label: t('nav.inventory'), icon: Package, count: lowStockCount },
    { id: 'baki', label: t('nav.dues'), icon: BookOpen, count: dueCount },
  ];

  const managementNav = [
    { id: 'transactions', label: t('nav.transactions'), icon: Receipt },
    { id: 'revenue', label: t('nav.revenue'), icon: TrendingUp },
    { id: 'docs', label: t('nav.docs'), icon: FileText },
  ];

  const totalDue = (state.customersBaki || []).reduce(
    (sum, c) => sum + (c.totalDue || 0),
    0
  );
  const todaySales =
    state.weeklyTrends?.[state.weeklyTrends.length - 1]?.sales || 0;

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
            {item.count}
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
            <img
              src="/logo.jpeg"
              alt={t('appName')}
              className="w-9 h-9 rounded-xl object-cover shadow-sm border border-white/20 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-bold text-white text-[15px] tracking-tight truncate">
                {state.shopInfo?.name || t('appName')}
              </div>
              <p className="text-[11px] text-emerald-200/75 truncate">
                {state.shopInfo?.proprietor || t('cloudSynced')}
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

        {/* Bottom Need Help Card & Snapshot */}
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs space-y-1.5">
            <div className="flex justify-between text-emerald-100/75">
              <span>{t('sidebar.todaySales')}</span>
              <span className="font-bold text-emerald-300">{formatTaka(todaySales)}</span>
            </div>
            <div className="flex justify-between text-emerald-100/75">
              <span>{t('sidebar.totalDue')}</span>
              <span className="font-bold text-amber-300">{formatTaka(totalDue)}</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#075847] border border-white/10 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <HelpCircle className="w-4 h-4 text-emerald-300" />
              <span>{t('sidebar.needHelp')}</span>
            </div>
            <p className="text-[11px] text-emerald-100/75 leading-relaxed">
              {t('sidebar.needHelpDesc')}
            </p>
            <button
              type="button"
              onClick={() => {
                setCurrentTab('ai-assistant');
                setIsMobileOpen(false);
              }}
              className="w-full py-2 px-3 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold transition shadow-sm"
            >
              {t('sidebar.askAiBtn')}
            </button>
          </div>

          {onSignOut && (
            <button
              onClick={onSignOut}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-100/80 hover:text-white bg-white/5 hover:bg-rose-500/20 border border-white/10 rounded-xl transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('sidebar.signOut')}</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
