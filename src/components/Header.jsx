import React, { useState, useEffect } from 'react';
import { Menu, Bell, Cloud, CloudOff, LogOut, Globe, Store, Settings, ChevronDown, Download, RotateCcw, BookOpen, ExternalLink } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { useShopProfile } from '../context/ShopProfileContext';

export default function Header({
  setIsMobileOpen,
  onSignOut,
  shopInfo,
  userEmail,
  syncStatus = 'synced',
  inventory = [],
  customers = [],
  onNavigateTab,
  canInstallApp = false,
  onInstallApp,
  isDemoMode = false,
  onGoMainSite,
  onResetDemo,
  onOpenDocs,
  onOpenLogin,
  lastSavedAt = 0,
}) {
  const { lang, setLang, t } = useLanguage();
  const { td, fn, fd } = useLocalize();
  const { profile } = useShopProfile();
  const [now, setNow] = useState(() => new Date());
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!lastSavedAt) return undefined;
    setJustSaved(true);
    const id = setTimeout(() => setJustSaved(false), 1500);
    return () => clearTimeout(id);
  }, [lastSavedAt]);

  const emailPrefix = userEmail ? String(userEmail).split('@')[0] : '';
  const shopName = td(profile?.shop_name || shopInfo?.name || t('header.storeManager'));
  const ownerName = td(profile?.owner_name || shopInfo?.proprietor || emailPrefix || t('header.storeManager'));
  const greetingName = isDemoMode ? shopName : (ownerName || shopName);
  const hour = now.getHours();
  const greetingPrefix =
    lang === 'bn'
      ? hour < 12
        ? 'শুভ সকাল'
        : hour < 17
        ? 'শুভ দুপুর'
        : 'শুভ সন্ধ্যা'
      : hour < 12
      ? 'Good Morning'
      : hour < 17
      ? 'Good Afternoon'
      : 'Good Evening';
  const greetingText = greetingName ? `${greetingPrefix}, ${greetingName}` : greetingPrefix;
  const isSynced = syncStatus === 'synced';

  const safeInventory = Array.isArray(inventory) ? inventory : [];
  const safeCustomers = Array.isArray(customers) ? customers : [];
  const lowStockCount = safeInventory.filter((i) => i && Number(i.stock || 0) <= Number(i.lowStockThreshold || 0)).length;
  const dueCount = safeCustomers.filter((c) => c && Number(c.totalDue || 0) > 0).length;
  const totalAlerts = lowStockCount + dueCount;

  const dateStr = fd(now, { short: true });
  const timeStr = fn(
    now.toLocaleTimeString(lang === 'bn' ? 'bn-BD' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  return (
    <header className="sticky top-0 z-30 bg-[#054437] text-white border-b border-white/10 px-2.5 sm:px-4 lg:px-7 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
      {/* Left: Mobile Menu + Greeting + Cloud Sync */}
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
        <button
          onClick={() => setIsMobileOpen(true)}
          className="lg:hidden p-2 rounded-xl text-emerald-100 hover:text-white hover:bg-white/10 transition shrink-0"
          aria-label={t('header.openMenu')}
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-xs sm:text-base font-bold text-white tracking-tight truncate">
            {greetingText}
          </h1>
          <span
            className={`sm:hidden w-2 h-2 rounded-full shrink-0 ${
              isSynced ? 'bg-emerald-400' : 'bg-amber-300'
            } ${justSaved ? 'animate-saved-pulse' : ''}`}
            aria-label={isSynced ? t('syncedWithCloud') : t('offlineCache')}
          />
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border transition-all duration-200 ${
              isSynced
                ? 'text-emerald-200 bg-white/10 border-white/15'
                : 'text-amber-200 bg-amber-500/20 border-amber-300/30'
            }`}
          >
            {isSynced ? (
              <span
                className={`w-2 h-2 rounded-full bg-emerald-400 shrink-0 ${
                  justSaved ? 'animate-saved-pulse' : ''
                }`}
              />
            ) : (
              <CloudOff className="w-3 h-3 text-amber-300" />
            )}
            <span>{isSynced ? t('syncedWithCloud') : t('offlineCache')}</span>
          </span>
        </div>
      </div>

      {/* Center: Live Date & Time */}
      <div className="hidden md:flex items-center gap-2 text-xs font-medium text-emerald-100/90 bg-white/5 border border-white/10 px-3.5 py-1.5 rounded-full">
        <span>{dateStr}</span>
        <span className="text-emerald-300/60">•</span>
        <span className="font-mono font-semibold text-white">{timeStr}</span>
      </div>

      {/* Right: Demo Controls / Language Toggle / Install / Alerts / Profile */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {isDemoMode && (
          <>
            {onOpenDocs && (
              <button
                type="button"
                onClick={onOpenDocs}
                title="System Architecture Docs"
                className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-100 border border-white/15 text-[11px] font-semibold transition"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Docs</span>
              </button>
            )}
            {onResetDemo && (
              <button
                type="button"
                onClick={onResetDemo}
                title={lang === 'bn' ? 'ডেমো রিসেট' : 'Reset Demo'}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-100 border border-white/15 text-[11px] font-semibold transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{lang === 'bn' ? 'রিসেট' : 'Reset Demo'}</span>
              </button>
            )}
            {onGoMainSite && (
              <button
                type="button"
                onClick={onGoMainSite}
                className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-[#054437] text-[11px] sm:text-xs font-bold shadow-xs transition shrink-0"
              >
                <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#10B981] shrink-0" />
                <span>{lang === 'bn' ? 'মূল ওয়েবসাইট' : 'Main Site'}</span>
              </button>
            )}
          </>
        )}
        {canInstallApp && onInstallApp && (
          <button
            type="button"
            onClick={onInstallApp}
            className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#10B981] hover:bg-[#16B381] text-white text-[11px] font-bold shadow-xs transition"
            title={t('pwa.installApp')}
          >
            <Download className="w-3 h-3" />
            <span>{t('pwa.installApp')}</span>
          </button>
        )}

        {/* EN | বাংলা Segmented Pill */}
        <div
          className="inline-flex items-center bg-[#032E25] border border-white/15 rounded-full p-0.5 text-[11px] font-bold"
          role="group"
          aria-label="Language toggle"
        >
          <button
            type="button"
            onClick={() => setLang('en')}
            className={`px-2.5 py-1 rounded-full transition flex items-center gap-1 ${
              lang === 'en'
                ? 'bg-[#10B981] text-white shadow-xs'
                : 'text-emerald-100/75 hover:text-white'
            }`}
          >
            <Globe className="w-3 h-3 hidden sm:inline" />
            <span>EN</span>
          </button>
          <button
            type="button"
            onClick={() => setLang('bn')}
            className={`px-2.5 py-1 rounded-full transition ${
              lang === 'bn'
                ? 'bg-[#10B981] text-white shadow-xs'
                : 'text-emerald-100/75 hover:text-white'
            }`}
          >
            বাংলা
          </button>
        </div>

        {/* Notification Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setAlertsOpen((o) => !o)}
            className="relative p-2 rounded-xl text-emerald-100 hover:text-white hover:bg-white/10 transition"
            title={t('header.alerts')}
          >
            <Bell className="w-4 h-4" />
            {totalAlerts > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-[#054437]" />
            )}
          </button>

          {alertsOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white text-slate-800 rounded-2xl shadow-xl border border-slate-200 p-3 space-y-2 z-50">
              <div className="text-xs font-bold text-slate-700 border-b border-slate-100 pb-1.5">
                {t('header.alerts')}
              </div>
              {totalAlerts === 0 ? (
                <p className="text-xs text-slate-500 py-1">{t('header.noAlerts')}</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {lowStockCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAlertsOpen(false);
                        onNavigateTab?.('inventory');
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold transition"
                    >
                      {t('header.lowStockAlertCount', { count: fn(lowStockCount) })}
                    </button>
                  )}
                  {dueCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAlertsOpen(false);
                        onNavigateTab?.('baki');
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-xl bg-amber-50 text-amber-800 hover:bg-amber-100 font-semibold transition"
                    >
                      {t('header.dueAlertCount', { count: fn(dueCount) })}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Shop / User Profile Badge (Clickable -> Shop Profile + Sign Out) */}
        <div className="relative pl-2 border-l border-white/15">
          <button
            type="button"
            onClick={() => setProfileMenuOpen((o) => !o)}
            className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-white/10 transition"
          >
            {profile?.logo_url ? (
              <img
                src={profile.logo_url}
                alt={shopName}
                className="w-8 h-8 rounded-full object-cover border border-emerald-400/60 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#10B981]/25 border border-emerald-400/50 text-emerald-200 flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
            )}
            <div className="hidden sm:block text-left leading-tight">
              <div className="text-xs font-bold text-white max-w-[130px] truncate">
                {ownerName}
              </div>
              <div className="text-[10px] text-emerald-200/80 max-w-[130px] truncate">
                {shopName}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-emerald-200/70 hidden sm:block" />
          </button>

          {profileMenuOpen && (
            <div className="absolute right-0 mt-2 w-52 bg-white text-slate-800 rounded-2xl shadow-xl border border-slate-200 p-1.5 z-50 text-xs">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onNavigateTab?.('profile');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-emerald-50 hover:text-[#059669] font-semibold transition"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>{t('nav.shopProfile')}</span>
              </button>
              {(onOpenDocs || onNavigateTab) && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    if (onOpenDocs) onOpenDocs();
                    else onNavigateTab?.('docs');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-emerald-50 hover:text-[#059669] font-semibold transition"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'সিস্টেম ডক্স' : 'System Docs'}</span>
                </button>
              )}
              {isDemoMode && onResetDemo && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onResetDemo();
                  }}
                  className="sm:hidden w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-amber-50 text-amber-700 font-semibold transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'ডেমো রিসেট' : 'Reset Demo'}</span>
                </button>
              )}
              {isDemoMode && onOpenLogin ? (
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onOpenLogin();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-emerald-50 text-[#054437] font-bold transition"
                >
                  <LogOut className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>{lang === 'bn' ? 'দোকানদার লগইন' : 'Shopkeeper Login'}</span>
                </button>
              ) : (
                onSignOut && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-rose-50 text-rose-600 font-semibold transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('sidebar.signOut')}</span>
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {onSignOut && (
          <button
            onClick={onSignOut}
            title={t('sidebar.signOut')}
            className="lg:hidden p-2 rounded-xl text-emerald-100 hover:text-white hover:bg-white/10 transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
}
