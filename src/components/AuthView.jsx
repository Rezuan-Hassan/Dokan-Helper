import React, { useState } from 'react';
import {
  Store,
  Mail,
  Lock,
  User,
  Phone,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Globe,
  Mic,
  Camera,
  MessageCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useLanguage } from '../i18n/LanguageContext';
import BrandLogo from './BrandLogo';

export default function AuthView({ onAuthSuccess, initialMode = 'login', onBack, onTryDemo }) {
  const { lang, setLang, t } = useLanguage();
  const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'login'); // 'login' | 'signup'
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!isSupabaseConfigured || !supabase) {
      setError('Cloud connection is not configured yet. Please contact support.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        if (onAuthSuccess && data?.user) {
          onAuthSuccess(data.user);
        }
      } else {
        if (!shopName.trim() || !ownerName.trim()) {
          throw new Error('Please enter both your Shop Name and Owner Name.');
        }

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              shop_name: shopName.trim(),
              owner_name: ownerName.trim(),
              phone: phone.trim() || null,
            },
          },
        });
        if (signUpErr) throw signUpErr;

        if (data?.user && data?.session) {
          const { error: shopErr } = await supabase.from('shops').upsert({
            id: data.user.id,
            shop_name: shopName.trim(),
            owner_name: ownerName.trim(),
            phone: phone.trim() || null,
          });
          if (shopErr) {
            console.warn('Could not immediately insert public.shops row:', shopErr.message);
          }
          if (onAuthSuccess) {
            onAuthSuccess(data.user);
          }
        } else if (data?.user) {
          setNotice('Account created! Please check your email inbox to confirm your account, then sign in.');
          setMode('login');
        }
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const highlights = [
    { icon: Mic, text: t('auth.highlight1') },
    { icon: Camera, text: t('auth.highlight2') },
    { icon: MessageCircle, text: t('auth.highlight3') },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7F6] grid grid-cols-1 lg:grid-cols-12 font-sans">
      {/* Left Brand Panel (Deep Emerald Gradient on Desktop) */}
      <aside className="hidden lg:flex lg:col-span-5 bg-gradient-to-br from-[#054437] via-[#064E3B] to-[#032E25] text-white p-10 xl:p-14 flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#10B981]/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-emerald-400/10 blur-3xl pointer-events-none" />

        {/* Brand Logo */}
        <div className="relative z-10 flex items-center gap-3">
          <BrandLogo size="lg" />
          <div>
            <div className="text-lg font-extrabold tracking-tight text-white">
              {t('appName')}
            </div>
            <div className="text-xs text-emerald-200/80">{t('cloudSynced')}</div>
          </div>
        </div>

        {/* Hero Tagline & 3 Minimalist Highlights */}
        <div className="relative z-10 space-y-8 my-auto py-8">
          <div className="space-y-3">
            <h1 className="text-3xl xl:text-4xl font-extrabold tracking-tight leading-tight text-white">
              {t('auth.heroTagline')}
            </h1>
            <p className="text-sm text-emerald-100/80 leading-relaxed max-w-md">
              {t('auth.tagline')}
            </p>
          </div>

          <div className="space-y-3 max-w-sm">
            {highlights.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={idx}
                  className="flex items-center gap-3.5 px-4 py-3 rounded-2xl bg-white/10 border border-white/10 backdrop-blur-xs"
                >
                  <div className="w-8 h-8 rounded-xl bg-[#10B981]/25 text-[#10B981] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-emerald-300" />
                  </div>
                  <span className="text-xs font-semibold text-white/95">
                    {item.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Subtle Footer */}
        <div className="relative z-10 flex items-center justify-between text-xs text-emerald-200/70">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
            <span>{t('cloudSynced')} • {t('appName')}</span>
          </span>
        </div>
      </aside>

      {/* Right Auth Panel */}
      <main className="lg:col-span-7 flex flex-col items-center justify-center p-5 sm:p-8 relative">
        {/* Top-Right Language Toggle + Back to Landing */}
        <div className="w-full max-w-md flex items-center justify-between mb-5 gap-2">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E2EBE7] hover:bg-emerald-50 text-[#054437] text-xs font-bold transition shadow-2xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t('landing.backToHome')}</span>
              </button>
            )}
            {/* Mobile Brand Pill */}
            <div className="flex lg:hidden items-center gap-2">
              <BrandLogo size="sm" />
              <span className="font-extrabold text-slate-900 text-base">{t('appName')}</span>
            </div>
          </div>

          <div
            className="inline-flex items-center bg-[#054437] border border-white/15 rounded-full p-0.5 text-[11px] font-bold shadow-xs"
            role="group"
            aria-label="Language toggle"
          >
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 rounded-full transition flex items-center gap-1 ${
                lang === 'en' ? 'bg-[#10B981] text-white' : 'text-emerald-100/80 hover:text-white'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>EN</span>
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`px-2.5 py-1 rounded-full transition ${
                lang === 'bn' ? 'bg-[#10B981] text-white' : 'text-emerald-100/80 hover:text-white'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>

        {/* Crisp White Auth Card */}
        <div className="w-full max-w-md bg-white rounded-2xl p-6 sm:p-8 shadow-glass border border-[#E8EFEC] space-y-5">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
              {t('auth.welcomeTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {t('auth.welcomeSubtitle')}
            </p>
          </div>

          {/* Login / Create Account Tabs */}
          <div className="grid grid-cols-2 bg-[#F4F7F6] p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setNotice('');
              }}
              className={`py-2 rounded-lg transition ${
                mode === 'login'
                  ? 'bg-white text-[#054437] shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('auth.signIn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
                setNotice('');
              }}
              className={`py-2 rounded-lg transition ${
                mode === 'signup'
                  ? 'bg-white text-[#054437] shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('auth.signUp')}
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('auth.shopName')} <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      placeholder={t('auth.shopNamePh')}
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F8FAF9] focus:bg-white border border-[#E2EBE7] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#10B981] transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('auth.ownerName')} <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      placeholder={t('auth.ownerNamePh')}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F8FAF9] focus:bg-white border border-[#E2EBE7] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#10B981] transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('auth.phone')}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      placeholder={t('auth.phonePh')}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F8FAF9] focus:bg-white border border-[#E2EBE7] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#10B981] transition"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block font-bold text-slate-600 mb-1">
                {t('auth.email')} <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  placeholder={t('auth.emailPh')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F8FAF9] focus:bg-white border border-[#E2EBE7] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#10B981] transition"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">
                {t('auth.password')} <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#F8FAF9] focus:bg-white border border-[#E2EBE7] focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#10B981] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#16B381] disabled:bg-emerald-300 text-white font-bold text-xs shadow-sm transition"
            >
              {loading ? (
                <span className="w-4 h-4 border-2 border-white/60 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>{mode === 'login' ? t('auth.signInBtn') : t('auth.signUpBtn')}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Subtle Return to Landing Page or Live Demo */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-[#054437] transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'মূল ওয়েবসাইট' : 'Main Website'}</span>
              </button>
            )}
            {onTryDemo && (
              <button
                type="button"
                onClick={onTryDemo}
                className="inline-flex items-center gap-1 text-[#059669] hover:text-[#054437] transition ml-auto"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {lang === 'bn' ? 'লাইভ ডেমো দেখুন (লগইন ছাড়া)' : 'Try Live Demo (No Login)'}
                </span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
