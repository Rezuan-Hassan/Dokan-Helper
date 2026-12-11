import React from 'react';
import {
  Mic,
  Camera,
  ShoppingBag,
  ClipboardCheck,
  ArrowRight,
  Globe,
  Download,
  CheckCircle2,
  TrendingUp,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import BrandLogo from './BrandLogo';

export default function LandingPage({
  onOpenAuth,
  canInstallApp = false,
  onInstallApp,
}) {
  const { lang, setLang, t } = useLanguage();

  const capabilities = [
    {
      icon: Mic,
      title: t('landing.cap1Title'),
      desc: t('landing.cap1Desc'),
      iconBg: 'bg-emerald-100 text-[#054437]',
    },
    {
      icon: Camera,
      title: t('landing.cap2Title'),
      desc: t('landing.cap2Desc'),
      iconBg: 'bg-sky-100 text-sky-700',
    },
    {
      icon: ShoppingBag,
      title: t('landing.cap3Title'),
      desc: t('landing.cap3Desc'),
      iconBg: 'bg-amber-100 text-amber-700',
    },
    {
      icon: ClipboardCheck,
      title: t('landing.cap4Title'),
      desc: t('landing.cap4Desc'),
      iconBg: 'bg-violet-100 text-violet-700',
    },
  ];

  const steps = [
    { num: t('landing.step1Num'), text: t('landing.step1') },
    { num: t('landing.step2Num'), text: t('landing.step2') },
    { num: t('landing.step3Num'), text: t('landing.step3') },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7F6] text-slate-800 font-sans overflow-x-hidden flex flex-col">
      {/* Minimal Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-[#054437]/95 backdrop-blur-md text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="sm" />
            <span className="font-bold text-sm sm:text-base tracking-tight truncate">
              {t('appName')}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* EN | বাংলা Toggle */}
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
                    ? 'bg-[#10B981] text-white'
                    : 'text-emerald-100/80 hover:text-white'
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
                    ? 'bg-[#10B981] text-white'
                    : 'text-emerald-100/80 hover:text-white'
                }`}
              >
                বাংলা
              </button>
            </div>

            {canInstallApp && onInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition"
              >
                <Download className="w-3.5 h-3.5 text-emerald-300" />
                <span>{t('landing.installApp')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-3.5 py-1.5 rounded-full bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold shadow-xs transition min-h-[34px]"
            >
              {t('landing.signIn')}
            </button>
          </div>
        </div>
      </header>

      {/* Main Landing Content */}
      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-12 sm:pt-14 sm:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-100/80 border border-emerald-200 text-[#054437] text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>{t('landing.badge')}</span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-extrabold text-[#054437] tracking-tight leading-snug sm:leading-tight">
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
                  <span>{t('landing.getStartedBtn')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-5 py-3 rounded-xl bg-white hover:bg-emerald-50 text-[#054437] border border-[#E2EBE7] text-sm font-bold transition min-h-[44px]"
                >
                  {t('landing.signInBtn')}
                </button>
              </div>
            </div>

            {/* Right Sleek Live-Style Product Preview Card */}
            <div className="lg:col-span-6">
              <div className="bg-gradient-to-br from-[#054437] to-[#064E3B] rounded-3xl p-4 sm:p-6 shadow-xl border border-emerald-900/20 space-y-4">
                {/* Voice Input Bubble */}
                <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
                    <span className="flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5" />
                      {t('landing.voiceLabel')}
                    </span>
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-white leading-relaxed">
                    {t('landing.voiceBubble')}
                  </p>
                </div>

                {/* Structured Bill Card */}
                <div className="bg-white rounded-2xl p-4 shadow-lg space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <span className="text-xs font-extrabold text-[#054437]">
                      {t('landing.billTitle')}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {t('landing.customerLabel')}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between text-slate-700">
                      <span className="font-semibold">
                        {t('landing.item1')}{' '}
                        <span className="text-slate-400 font-normal">({t('landing.item1Qty')})</span>
                      </span>
                      <span className="font-bold text-slate-900">{t('landing.item1Price')}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-700">
                      <span className="font-semibold">
                        {t('landing.item2')}{' '}
                        <span className="text-slate-400 font-normal">({t('landing.item2Qty')})</span>
                      </span>
                      <span className="font-bold text-slate-900">{t('landing.item2Price')}</span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-600">
                      {t('landing.totalLabel')}
                    </span>
                    <span className="text-base font-extrabold text-[#054437]">
                      {t('landing.totalAmount')}
                    </span>
                  </div>

                  {/* Status Badges */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      {t('landing.stockUpdated')}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 text-[11px] font-bold border border-sky-200">
                      <MessageCircle className="w-3 h-3" />
                      {t('landing.waMemo')}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold border border-amber-200">
                      <TrendingUp className="w-3 h-3" />
                      {t('landing.dailyProfit')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4 Core Capability Cards */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {capabilities.map((cap, idx) => {
              const Icon = cap.icon;
              return (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-3"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${cap.iconBg}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-[#054437]">{cap.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{cap.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Compact 3-Step How It Works Strip */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 sm:p-6 shadow-glass">
            <h2 className="text-sm sm:text-base font-extrabold text-[#054437] text-center mb-5">
              {t('landing.stepsTitle')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {steps.map((step, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-3 rounded-xl bg-[#F4F7F6] border border-[#E2EBE7] p-3.5"
                >
                  <span className="w-8 h-8 rounded-full bg-[#10B981] text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                    {step.num}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    {step.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="bg-white border-t border-[#E8EFEC] py-5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-bold text-[#054437]">
            <BrandLogo size="sm" />
            <span>{t('appName')}</span>
          </div>
          <span className="text-center">{t('landing.footerTagline')}</span>
          <span className="font-medium">{t('landing.copyright')}</span>
        </div>
      </footer>
    </div>
  );
}
