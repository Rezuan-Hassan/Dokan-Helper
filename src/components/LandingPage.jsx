import React, { useState } from 'react';
import {
  Mic,
  Camera,
  MessageCircle,
  ClipboardCheck,
  ArrowRight,
  Globe,
  Download,
  Check,
  Sparkles,
  Menu,
  X,
  Store,
  ShieldCheck,
  Smartphone,
  Cloud,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function LandingPage({
  onOpenAuth,
  onOpenDocs,
  onOpenDemo,
  canInstallApp = false,
  onInstallApp,
}) {
  const { lang, setLang, t } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [infoModal, setInfoModal] = useState(null); // 'privacy' | 'terms' | 'support' | null

  const scrollToSection = (id) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const navLinks = [
    { id: 'features', label: t('landing.navFeatures') },
    { id: 'pricing', label: t('landing.navPricing') },
    { id: 'how-it-works', label: t('landing.navHowItWorks') },
    { id: 'about', label: t('landing.navAbout') },
  ];

  const pricingTiers = [
    {
      name: t('landing.tier1Name'),
      price: t('landing.tier1Price'),
      period: t('landing.tier1Period'),
      badge: t('landing.tier1Badge'),
      featured: false,
      features: [
        t('landing.tier1F1'),
        t('landing.tier1F2'),
        t('landing.tier1F3'),
        t('landing.tier1F4'),
        t('landing.tier1F5'),
      ],
      cta: t('landing.tier1Cta'),
    },
    {
      name: t('landing.tier2Name'),
      price: t('landing.tier2Price'),
      period: t('landing.tier2Period'),
      badge: t('landing.tier2Badge'),
      featured: true,
      features: [
        t('landing.tier2F1'),
        t('landing.tier2F2'),
        t('landing.tier2F3'),
        t('landing.tier2F4'),
        t('landing.tier2F5'),
      ],
      cta: t('landing.tier2Cta'),
    },
    {
      name: t('landing.tier3Name'),
      price: t('landing.tier3Price'),
      period: t('landing.tier3Period'),
      badge: t('landing.tier3Badge'),
      featured: false,
      features: [
        t('landing.tier3F1'),
        t('landing.tier3F2'),
        t('landing.tier3F3'),
        t('landing.tier3F4'),
      ],
      cta: t('landing.tier3Cta'),
    },
  ];

  const headlineFontStyle =
    lang === 'en'
      ? { fontFamily: "'Playfair Display', Georgia, serif" }
      : undefined;

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-slate-800 font-sans overflow-x-hidden flex flex-col relative">
      {/* Subtle Ambient Mint Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-emerald-200/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-28 right-0 w-[28rem] h-[28rem] rounded-full bg-teal-200/30 blur-3xl"
      />

      {/* Sticky Glassmorphic Top Navbar */}
      <header className="sticky top-3 z-40 px-3 sm:px-6 pt-3">
        <div className="max-w-6xl mx-auto bg-white/90 backdrop-blur-md border border-emerald-100/90 rounded-2xl shadow-sm px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3">
          {/* Left: Real App Logo + Name */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
            <img
              src="/logo.png"
              alt={t('appName')}
              className="w-8 h-8 rounded-xl object-contain bg-[#054437] p-0.5 shrink-0"
            />
            <span className="font-extrabold text-sm sm:text-base text-[#054437] tracking-tight truncate">
              {t('appName')}
            </span>
          </button>

          {/* Center: Smooth-Scroll Nav Links (Desktop) */}
          <nav className="hidden lg:flex items-center gap-6 text-xs font-semibold text-slate-600">
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="hover:text-[#054437] transition"
              >
                {link.label}
              </button>
            ))}
          </nav>

          {/* Right: Language Toggle + Auth CTAs */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center bg-[#F4F7F6] border border-emerald-100 rounded-full p-0.5 text-[11px] font-bold"
              role="group"
              aria-label="Language toggle"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-full transition flex items-center gap-1 ${
                  lang === 'en'
                    ? 'bg-[#054437] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#054437]'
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
                    ? 'bg-[#054437] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#054437]'
                }`}
              >
                বাংলা
              </button>
            </div>

            {canInstallApp && onInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                title={t('landing.installApp')}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#054437] border border-emerald-200 text-xs font-bold transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{t('landing.installApp')}</span>
              </button>
            )}

            {onOpenDemo && (
              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-[#054437] border border-emerald-200 text-xs font-bold transition shadow-2xs"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
                <span>{lang === 'bn' ? 'লাইভ ডেমো' : 'Live Demo'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hidden sm:inline-flex px-3.5 py-1.5 rounded-xl border border-slate-200 hover:border-emerald-300 bg-white text-slate-700 hover:text-[#054437] text-xs font-bold transition"
            >
              {t('landing.signIn')}
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="hidden sm:inline-flex px-4 py-1.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold shadow-xs transition"
            >
              {t('landing.getStartedBtn')}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-emerald-50 hover:text-[#054437] transition"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden max-w-6xl mx-auto mt-2 bg-white/95 backdrop-blur-md border border-emerald-100 rounded-2xl shadow-lg p-4 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {navLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => scrollToSection(link.id)}
                  className="text-left px-3 py-2 rounded-xl bg-[#F7FAF8] hover:bg-emerald-50 text-xs font-bold text-[#054437]"
                >
                  {link.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              {onOpenDemo && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenDemo();
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#054437] flex items-center justify-center gap-1"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>{lang === 'bn' ? 'লাইভ ডেমো' : 'Live Demo'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('login');
                }}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                {t('landing.signIn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('signup');
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#10B981] text-white text-xs font-bold"
              >
                {t('landing.getStartedBtn')}
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 relative z-10">
        {/* HERO SECTION (Asymmetric 2-Column Layout) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-16 sm:pt-14 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-100/80 border border-emerald-200/90 text-[#054437] text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>{t('landing.badge')}</span>
              </div>

              <h1
                style={headlineFontStyle}
                className="text-3xl sm:text-5xl font-extrabold text-[#054437] tracking-tight leading-[1.15]"
              >
                {t('landing.headline')}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                {t('landing.subtitle')}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-6 py-3 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-bold flex items-center gap-2 shadow-sm transition min-h-[44px]"
                >
                  <span>{t('landing.startFreeBtn')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-5 py-3 rounded-xl bg-white/90 hover:bg-white text-[#054437] border border-emerald-200/80 text-sm font-bold shadow-2xs transition min-h-[44px]"
                >
                  {t('landing.signInBtn')}
                </button>
              </div>

              {/* Trust Strip */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-semibold text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  {t('landing.trust1')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  {t('landing.trust2')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  {t('landing.trust3')}
                </span>
              </div>
            </div>

            {/* Right: 3 Overlapping Liquid-Glass Preview Cards */}
            <div className="lg:col-span-6 relative">
              <div className="space-y-4 lg:space-y-0 lg:min-h-[430px] relative">
                {/* 1. Top-Right Voice Bar Card */}
                <div className="lg:absolute lg:top-0 lg:right-0 lg:w-72 z-20 bg-white/95 backdrop-blur-md border border-emerald-100 rounded-2xl p-3.5 shadow-md space-y-2">
                  <div className="flex items-start gap-2.5">
                    <span className="w-7 h-7 rounded-full bg-emerald-100 text-[#054437] flex items-center justify-center shrink-0">
                      <Mic className="w-3.5 h-3.5" />
                    </span>
                    <p className="text-xs font-bold text-[#054437] leading-snug">
                      {t('landing.voiceQuote')}
                    </p>
                  </div>
                  {/* Clean CSS Waveform */}
                  <div className="flex items-center justify-center gap-1 h-5 px-2">
                    {[35, 65, 90, 50, 80, 100, 60, 85, 45, 75, 55, 40].map((h, idx) => (
                      <span
                        key={idx}
                        className="w-1 rounded-full bg-[#10B981]/75"
                        style={{ height: `${h}%` }}
                      />
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400 text-center truncate">
                    {t('landing.voiceSub')}
                  </p>
                </div>

                {/* 2. Center Digital Cash Memo Card */}
                <div className="lg:absolute lg:top-16 lg:left-2 lg:w-80 z-10 bg-white/95 backdrop-blur-md border border-emerald-100 rounded-2xl p-4 shadow-md space-y-3">
                  <div className="text-xs font-extrabold text-[#054437] border-b border-slate-100 pb-2">
                    {t('landing.memoHeader')}
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-slate-700">
                      <span>
                        {t('landing.memoItem1')} ({t('landing.memoItem1Qty')})
                      </span>
                      <span className="font-bold text-slate-900">{t('landing.memoItem1Price')}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-700">
                      <span>
                        {t('landing.memoItem2')} ({t('landing.memoItem2Qty')})
                      </span>
                      <span className="font-bold text-slate-900">{t('landing.memoItem2Price')}</span>
                    </div>
                  </div>

                  <div className="border-t border-dashed border-slate-200 pt-2 space-y-1 text-xs">
                    <div className="flex items-center justify-between text-slate-500">
                      <span>{t('landing.memoSubtotal')}</span>
                      <span>{t('landing.memoSubtotalAmt')}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-500">
                      <span>{t('landing.memoDiscount')}</span>
                      <span>{t('landing.memoDiscountAmt')}</span>
                    </div>
                    <div className="flex items-center justify-between font-extrabold text-sm text-[#054437] pt-1">
                      <span>{t('landing.memoTotal')}</span>
                      <span>{t('landing.memoTotalAmt')}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="px-2.5 py-1 rounded-full bg-[#10B981] text-white text-[10px] font-bold">
                      {t('landing.stockUpdated')}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-[#054437] border border-emerald-200 text-[10px] font-bold">
                      {t('landing.waReceiptReady')}
                    </span>
                  </div>
                </div>

                {/* 3. Bottom-Right Daily Profit Summary Card */}
                <div className="lg:absolute lg:bottom-0 lg:right-4 lg:w-64 z-20 bg-white/95 backdrop-blur-md border border-emerald-100 rounded-2xl p-4 shadow-lg space-y-2">
                  <div className="text-[11px] font-bold text-slate-500">
                    {t('landing.profitTitle')}
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-extrabold text-[#054437]">
                      {t('landing.profitAmount')}
                    </span>
                    <span className="text-[11px] font-bold text-[#10B981]">
                      {t('landing.profitDelta')}
                    </span>
                  </div>
                  {/* Crisp Minimal SVG Sparkline */}
                  <svg
                    viewBox="0 0 180 48"
                    className="w-full h-11 overflow-visible"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="landingSparkGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M4 40 C 32 36, 48 22, 74 26 C 102 30, 122 14, 176 8 L 176 48 L 4 48 Z"
                      fill="url(#landingSparkGrad)"
                    />
                    <path
                      d="M4 40 C 32 36, 48 22, 74 26 C 102 30, 122 14, 176 8"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <circle cx="176" cy="8" r="3.5" fill="#054437" />
                  </svg>
                  <div className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#054437] text-[10px] font-bold">
                    {t('landing.cashBoxMatched')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FEATURES SECTION (2x2 Bento Grid with Real Micro-Widgets) */}
        <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 scroll-mt-24">
          <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
            <h2
              style={headlineFontStyle}
              className="text-2xl sm:text-3xl font-extrabold text-[#054437] tracking-tight"
            >
              {t('landing.featuresTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">{t('landing.featuresSubtitle')}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Card 1: Voice Billing */}
            <div className="bg-white/90 backdrop-blur-md border border-emerald-100/80 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#054437] flex items-center justify-center">
                  <Mic className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#054437]">{t('landing.cap1Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.cap1Desc')}</p>
              </div>
              <div className="w-full sm:w-48 rounded-xl bg-[#F7FAF8] border border-emerald-100 p-3 space-y-2 shrink-0">
                <div className="text-[11px] font-bold text-[#054437] bg-white rounded-lg px-2.5 py-1.5 border border-slate-100">
                  {t('landing.voiceMiniQuote')}
                </div>
                <div className="flex flex-wrap gap-1">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#054437] text-[10px] font-bold">
                    {t('landing.voiceMiniPill1')}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#054437] text-[10px] font-bold">
                    {t('landing.voiceMiniPill2')}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 2: Handwritten Khata Scan */}
            <div className="bg-white/90 backdrop-blur-md border border-emerald-100/80 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#054437] flex items-center justify-center">
                  <Camera className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#054437]">{t('landing.cap2Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.cap2Desc')}</p>
              </div>
              <div className="w-full sm:w-48 rounded-xl bg-[#F7FAF8] border border-emerald-100 p-3 space-y-2 shrink-0 relative overflow-hidden">
                <div className="h-1 w-full bg-gradient-to-r from-transparent via-[#10B981] to-transparent rounded-full" />
                <div className="text-[11px] font-semibold text-slate-700 bg-white rounded-lg px-2.5 py-1 border border-slate-100">
                  {t('landing.scanExtracted1')}
                </div>
                <div className="text-[11px] font-semibold text-slate-700 bg-white rounded-lg px-2.5 py-1 border border-slate-100">
                  {t('landing.scanExtracted2')}
                </div>
              </div>
            </div>

            {/* Card 3: WhatsApp Cash Memo & Dues */}
            <div className="bg-white/90 backdrop-blur-md border border-emerald-100/80 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#054437] flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#054437]">{t('landing.cap3Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.cap3Desc')}</p>
              </div>
              <div className="w-full sm:w-48 rounded-xl bg-[#F7FAF8] border border-emerald-100 p-3 space-y-2 shrink-0">
                <div>
                  <div className="text-xs font-bold text-slate-800">{t('landing.dueMiniName')}</div>
                  <div className="text-[11px] font-semibold text-amber-700">
                    {t('landing.dueMiniAmount')}
                  </div>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-emerald-100 text-[#054437] text-[10px] font-bold text-center">
                  {t('landing.dueMiniBtn')}
                </div>
              </div>
            </div>

            {/* Card 4: Daily Cash Box Closing */}
            <div className="bg-white/90 backdrop-blur-md border border-emerald-100/80 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#054437] flex items-center justify-center">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#054437]">{t('landing.cap4Title')}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{t('landing.cap4Desc')}</p>
              </div>
              <div className="w-full sm:w-48 rounded-xl bg-[#F7FAF8] border border-emerald-100 p-3 space-y-1.5 shrink-0 text-[11px]">
                <div className="flex justify-between text-slate-600">
                  <span>{t('landing.closingMiniExpected')}</span>
                  <span className="font-bold text-slate-900">
                    {t('landing.closingMiniExpectedVal')}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{t('landing.closingMiniCounted')}</span>
                  <span className="font-bold text-slate-900">
                    {t('landing.closingMiniCountedVal')}
                  </span>
                </div>
                <div className="mt-1 px-2 py-1 rounded-lg bg-emerald-100 text-[#054437] text-[10px] font-bold text-center">
                  {t('landing.closingMiniMatched')}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS SECTION (3-Step Horizontal Hairline Stepper) */}
        <section id="how-it-works" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 scroll-mt-24">
          <h2
            style={headlineFontStyle}
            className="text-2xl sm:text-3xl font-extrabold text-[#054437] text-center mb-10"
          >
            {t('landing.stepsTitle')}
          </h2>

          <div className="relative">
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-4 left-[16%] right-[16%] border-t border-dashed border-emerald-300"
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
              {[
                { code: t('landing.step1Code'), desc: t('landing.step1Desc') },
                { code: t('landing.step2Code'), desc: t('landing.step2Desc') },
                { code: t('landing.step3Code'), desc: t('landing.step3Desc') },
              ].map((step, idx) => (
                <div key={idx} className="text-center space-y-2.5 px-3">
                  <div className="w-8 h-8 rounded-full bg-white border-2 border-[#10B981] mx-auto flex items-center justify-center shadow-2xs">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                  </div>
                  <h3 className="text-sm font-extrabold text-[#054437]">{step.code}</h3>
                  <p className="text-xs text-slate-600 max-w-xs mx-auto leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* STATIC PRICING SECTION (Zero Payment Gateway) */}
        <section id="pricing" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 scroll-mt-24">
          <div className="text-center max-w-xl mx-auto mb-10 space-y-2">
            <h2
              style={headlineFontStyle}
              className="text-2xl sm:text-3xl font-extrabold text-[#054437] tracking-tight"
            >
              {t('landing.pricingTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">{t('landing.pricingSubtitle')}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {pricingTiers.map((tier, idx) => (
              <div
                key={idx}
                className={`rounded-2xl p-6 flex flex-col justify-between space-y-6 bg-white/90 backdrop-blur-md transition ${
                  tier.featured
                    ? 'border-2 border-[#10B981] shadow-md'
                    : 'border border-emerald-100/80 shadow-sm'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-extrabold text-[#054437]">{tier.name}</h3>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                        tier.featured
                          ? 'bg-[#10B981] text-white'
                          : 'bg-emerald-50 text-[#054437] border border-emerald-200'
                      }`}
                    >
                      {tier.badge}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold text-[#054437]">{tier.price}</span>
                    <span className="text-xs font-semibold text-slate-500">{tier.period}</span>
                  </div>

                  <ul className="space-y-2.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                    {tier.features.map((feat, fIdx) => (
                      <li key={fIdx} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition min-h-[42px] ${
                    tier.featured
                      ? 'bg-[#10B981] hover:bg-[#059669] text-white shadow-xs'
                      : 'bg-[#F4F7F6] hover:bg-emerald-100 text-[#054437] border border-emerald-200/80'
                  }`}
                >
                  {tier.cta}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* ABOUT SECTION */}
        <section id="about" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 scroll-mt-24">
          <div className="bg-white/90 backdrop-blur-md border border-emerald-100/80 rounded-3xl p-6 sm:p-10 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#10B981]">
                <Store className="w-4 h-4" />
                <span>{t('appName')}</span>
              </div>
              <h2
                style={headlineFontStyle}
                className="text-2xl sm:text-3xl font-extrabold text-[#054437] tracking-tight"
              >
                {t('landing.aboutTitle')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {t('landing.aboutP1')}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {t('landing.aboutP2')}
              </p>
            </div>

            <div className="lg:col-span-5 grid grid-cols-1 gap-3">
              {[
                { icon: Globe, text: t('landing.fact1') },
                { icon: Smartphone, text: t('landing.fact2') },
                { icon: Cloud, text: t('landing.fact3') },
              ].map((fact, idx) => {
                const Icon = fact.icon;
                return (
                  <div
                    key={idx}
                    className="flex items-center gap-3 rounded-2xl bg-[#F7FAF8] border border-emerald-100 p-3.5"
                  >
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-[#054437] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-[#054437]">{fact.text}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* DEEP FOREST EMERALD BOTTOM CTA BANNER */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
          <div className="bg-gradient-to-br from-[#054437] to-[#063B2F] rounded-3xl p-8 sm:p-12 text-center text-white shadow-xl space-y-5 relative overflow-hidden">
            <h2
              style={headlineFontStyle}
              className="text-2xl sm:text-4xl font-extrabold tracking-tight"
            >
              {t('landing.ctaTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100/85 max-w-xl mx-auto">
              {t('landing.ctaSubtitle')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="px-6 py-3 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-sm font-bold shadow-sm transition min-h-[44px]"
              >
                {t('landing.ctaPrimary')}
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-sm font-bold transition min-h-[44px]"
              >
                {t('landing.ctaSecondary')}
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Footer (Zero Dead Links) */}
      <footer className="bg-white/80 border-t border-emerald-100 py-5 relative z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-bold text-[#054437]">
            <img
              src="/logo.png"
              alt={t('appName')}
              className="w-6 h-6 rounded-lg object-contain bg-[#054437] p-0.5"
            />
            <span>{t('appName')}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <span>{t('landing.copyright')}</span>
            {onOpenDocs && (
              <button
                type="button"
                onClick={onOpenDocs}
                className="hover:text-[#054437] font-semibold transition"
              >
                {lang === 'bn' ? 'আর্কিটেকচার / ডকস' : 'Architecture / Docs'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setInfoModal('privacy')}
              className="hover:text-[#054437] font-semibold transition"
            >
              {t('landing.privacyLink')}
            </button>
            <button
              type="button"
              onClick={() => setInfoModal('terms')}
              className="hover:text-[#054437] font-semibold transition"
            >
              {t('landing.termsLink')}
            </button>
            <button
              type="button"
              onClick={() => setInfoModal('support')}
              className="hover:text-[#054437] font-semibold transition"
            >
              {t('landing.supportLink')}
            </button>
          </div>
        </div>
      </footer>

      {/* Lightweight Info Modal (Privacy / Terms / Support) */}
      {infoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-emerald-100 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#054437]">
                <ShieldCheck className="w-5 h-5 text-[#10B981]" />
                <h3 className="text-base font-bold">
                  {infoModal === 'privacy'
                    ? t('landing.privacyTitle')
                    : infoModal === 'terms'
                    ? t('landing.termsTitle')
                    : t('landing.supportTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {infoModal === 'privacy'
                ? t('landing.privacyBody')
                : infoModal === 'terms'
                ? t('landing.termsBody')
                : t('landing.supportBody')}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="px-4 py-2 rounded-xl bg-[#054437] hover:bg-[#065747] text-white text-xs font-bold transition"
              >
                {t('landing.closeModal')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
