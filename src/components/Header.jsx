import React from 'react';
import { Menu, LogOut, Calendar, Cloud, CloudOff } from 'lucide-react';

export default function Header({ 
  currentTab, 
  setIsMobileOpen, 
  onSignOut, 
  shopInfo,
  syncStatus = 'synced'
}) {
  const tabTitles = {
    'dashboard': 'Overview',
    'ai-assistant': 'Command Center',
    'inventory': 'Inventory',
    'baki': 'Customer Dues (Baki)',
    'transactions': 'Transactions Ledger',
    'revenue': 'Revenue Analytics',
    'docs': 'Technical Docs & Architecture',
  };

  const title = tabTitles[currentTab] || 'Dokan Helper';
  const shopName = shopInfo?.name || 'My Dokan';
  const isSynced = syncStatus === 'synced';

  const dateStr = new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  });

  return (
    <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-slate-200/80 px-4 lg:px-8 py-3.5 flex items-center justify-between gap-4">
      {/* Left: Mobile Toggle + Title */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setIsMobileOpen(true)}
          className="lg:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5">
          <h1 className="text-base lg:text-lg font-bold text-slate-800 tracking-tight">
            {title}
          </h1>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
              isSynced
                ? 'text-emerald-700 bg-emerald-50 border-emerald-200/80'
                : 'text-amber-700 bg-amber-50 border-amber-200/80'
            }`}
          >
            {isSynced ? (
              <Cloud className="w-3 h-3 text-emerald-600" />
            ) : (
              <CloudOff className="w-3 h-3 text-amber-600" />
            )}
            <span>{isSynced ? 'Synced with Cloud' : 'Offline Cache'}</span>
          </span>
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-3">
        <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 rounded-xl">
          <Calendar className="w-3.5 h-3.5 text-brand-600" />
          <span>{dateStr}</span>
        </div>

        <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
          <img 
            src="/logo.jpeg" 
            alt="Logo" 
            className="w-7 h-7 rounded-full object-cover border border-brand-300 shadow-xs" 
          />
          <div className="hidden md:block text-left text-xs">
            <div className="font-semibold text-slate-800 leading-tight max-w-[140px] truncate">{shopName}</div>
          </div>
        </div>

        {onSignOut && (
          <button
            onClick={onSignOut}
            title="Sign out"
            className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-coral-700 bg-slate-100 hover:bg-coral-50 px-2.5 py-1.5 rounded-xl transition border border-slate-200/60"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        )}
      </div>
    </header>
  );
}
