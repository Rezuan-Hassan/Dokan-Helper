import React, { useState } from 'react';
import {
  Store,
  Mail,
  Lock,
  User,
  Phone,
  ArrowRight,
  FileText,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Globe
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useLanguage } from '../i18n/LanguageContext';

export default function AuthView({ onAuthSuccess, onOpenDocs }) {
  const { lang, setLang, t } = useLanguage();
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!isSupabaseConfigured || !supabase) {
      setError('Supabase environment variables (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY) are not configured.');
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
          // Insert shop record into public.shops (only valid schema columns)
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

  return (
    <div className="min-h-screen bg-[#F4F7F6] flex flex-col items-center justify-center p-4 sm:p-6 font-sans relative">
      {/* Top-Right Language Toggle */}
      <div className="fixed top-4 right-4 z-20">
        <div className="inline-flex items-center bg-[#054437] border border-white/15 rounded-full p-0.5 text-[11px] font-bold shadow-sm">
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

      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center p-1.5 rounded-2xl bg-[#054437] border border-emerald-800 shadow-sm">
            <img
              src="/logo.jpeg"
              alt={t('appName')}
              className="w-12 h-12 rounded-xl object-cover"
            />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {t('appName')}
          </h1>
          <p className="text-xs text-slate-500">
            {t('auth.tagline')}
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white rounded-3xl p-6 sm:p-7 shadow-glass border border-[#E8EFEC] space-y-5">
          {/* Mode Toggle */}
          <div className="grid grid-cols-2 bg-[#F4F7F6] p-1 rounded-2xl text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setNotice('');
              }}
              className={`py-2 rounded-xl transition ${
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
              className={`py-2 rounded-xl transition ${
                mode === 'signup'
                  ? 'bg-white text-[#054437] shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('auth.signUp')}
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-2xl bg-coral-50 border border-coral-200 text-xs text-coral-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('auth.shopName')} <span className="text-coral-500">*</span>
                  </label>
                  <div className="relative">
                    <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      placeholder={t('auth.shopNamePh')}
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:outline-none focus:border-[#10B981]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('auth.ownerName')} <span className="text-coral-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      placeholder={t('auth.ownerNamePh')}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:outline-none focus:border-[#10B981]"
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
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:outline-none focus:border-[#10B981]"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block font-bold text-slate-600 mb-1">
                {t('auth.email')} <span className="text-coral-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  placeholder={t('auth.emailPh')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:outline-none focus:border-[#10B981]"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">
                {t('auth.password')} <span className="text-coral-500">*</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:outline-none focus:border-[#10B981]"
                />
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

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              Supabase Cloud + AI Ready
            </span>
            {onOpenDocs && (
              <button
                type="button"
                onClick={onOpenDocs}
                className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-brand-700 transition"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{t('auth.viewDocs')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
