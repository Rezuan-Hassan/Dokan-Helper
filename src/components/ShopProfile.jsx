import React, { useState, useEffect, useRef } from 'react';
import {
  Store,
  Upload,
  Trash2,
  Save,
  Lock,
  Mail,
  Phone,
  MapPin,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useShopProfile } from '../context/ShopProfileContext';
import { useLanguage } from '../i18n/LanguageContext';
import { isValidBdPhone, normalizeBdPhone } from '../utils/bakiRisk';
import BrandLogo from './BrandLogo';

const SHOP_CATEGORIES = [
  'Grocery',
  'Pharmacy',
  'Electronics',
  'Clothing',
  'Hardware',
  'Restaurant',
  'Cosmetics',
  'Other',
];

export default function ShopProfile({ user, onNotify }) {
  const { profile, loadingProfile, saveProfile, uploadLogo } = useShopProfile();
  const { t, lang } = useLanguage();
  const fileInputRef = useRef(null);

  const [form, setForm] = useState({
    shop_name: '',
    owner_name: '',
    shop_type: 'Grocery',
    phone: '',
    personal_whatsapp: '',
    address: '',
    bkash_number: '',
    nagad_number: '',
    memo_footer: '',
    logo_url: '',
  });

  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [formError, setFormError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Account & Security (Change Password)
  const [showPasswordBox, setShowPasswordBox] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState({ type: '', text: '' });

  useEffect(() => {
    if (profile) {
      setForm({
        shop_name: profile.shop_name || '',
        owner_name: profile.owner_name || '',
        shop_type: profile.shop_type || 'Grocery',
        phone: profile.phone || '',
        personal_whatsapp: profile.personal_whatsapp || '',
        address: profile.address || '',
        bkash_number: profile.bkash_number || '',
        nagad_number: profile.nagad_number || '',
        memo_footer: profile.memo_footer || '',
        logo_url: profile.logo_url || '',
      });
    }
  }, [profile]);

  const handleLogoFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    setIsUploadingLogo(true);
    setFormError('');
    try {
      const url = await uploadLogo(file);
      setForm((prev) => ({ ...prev, logo_url: url }));
      onNotify?.(t('profile.logoUpdatedToast'), 'info');
    } catch (err) {
      setFormError(err.message || 'Logo upload failed.');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.shop_name.trim() || !form.owner_name.trim()) {
      setFormError(t('profile.requiredError'));
      return;
    }

    if (form.phone.trim() && !isValidBdPhone(form.phone)) {
      setFormError(t('profile.invalidPhone'));
      return;
    }

    if (form.personal_whatsapp.trim() && !isValidBdPhone(form.personal_whatsapp)) {
      setFormError(t('profile.invalidPhone'));
      return;
    }

    setIsSaving(true);
    try {
      await saveProfile({
        shop_name: form.shop_name.trim(),
        owner_name: form.owner_name.trim(),
        shop_type: form.shop_type || 'Grocery',
        phone: form.phone.trim() ? normalizeBdPhone(form.phone) : '',
        personal_whatsapp: form.personal_whatsapp.trim() ? normalizeBdPhone(form.personal_whatsapp) : '',
        address: form.address.trim(),
        bkash_number: form.bkash_number.trim() ? normalizeBdPhone(form.bkash_number) : '',
        nagad_number: form.nagad_number.trim() ? normalizeBdPhone(form.nagad_number) : '',
        memo_footer: form.memo_footer.trim(),
        logo_url: form.logo_url || '',
      });
      onNotify?.(t('profile.savedToast'), 'success');
    } catch (err) {
      setFormError(err.message || 'Failed to save shop profile.');
      onNotify?.(err.message || 'Failed to save shop profile.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordUpdate = async (e) => {
    e.preventDefault();
    setPasswordMsg({ type: '', text: '' });
    if (newPassword.length < 6) {
      setPasswordMsg({ type: 'error', text: t('profile.passwordShort') });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'error', text: t('profile.passwordMismatch') });
      return;
    }
    setPasswordLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg({ type: 'success', text: t('profile.passwordUpdatedToast') });
      onNotify?.(t('profile.passwordUpdatedToast'), 'success');
    } catch (err) {
      setPasswordMsg({ type: 'error', text: err.message || 'Password update failed.' });
    } finally {
      setPasswordLoading(false);
    }
  };

  const phoneInvalid = Boolean(form.phone.trim() && !isValidBdPhone(form.phone));
  const personalWaInvalid = Boolean(
    form.personal_whatsapp.trim() && !isValidBdPhone(form.personal_whatsapp)
  );

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
          {t('profile.title')}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">{t('profile.subtitle')}</p>
      </div>

      {loadingProfile && !profile ? (
        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-12 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-[#10B981] animate-spin" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Card 1 (Branding & Live Preview) + Card 3 (Account & Security) */}
          <div className="lg:col-span-5 space-y-5">
            {/* Card 1: Shop Branding & Live Preview */}
            <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t('profile.brandingTitle')}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {t('profile.brandingSub')}
                </p>
              </div>

              {/* Logo Uploader */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleLogoFile(f);
                }}
                className={`p-4 rounded-2xl border-2 border-dashed flex flex-col sm:flex-row items-center gap-4 transition ${
                  isDragging
                    ? 'border-[#10B981] bg-emerald-50/60'
                    : 'border-[#E2EBE7] bg-[#F8FAF9]'
                }`}
              >
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="relative w-20 h-20 rounded-full overflow-hidden border-2 border-emerald-200 bg-white flex items-center justify-center cursor-pointer shrink-0 shadow-xs group"
                >
                  {form.logo_url ? (
                    <img
                      src={form.logo_url}
                      alt={form.shop_name || t('appName')}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <BrandLogo size="lg" className="w-full h-full rounded-full" />
                  )}
                  {isUploadingLogo && (
                    <div className="absolute inset-0 bg-slate-900/40 flex items-center justify-center">
                      <Loader2 className="w-5 h-5 text-white animate-spin" />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    disabled={isUploadingLogo}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold shadow-xs transition"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isUploadingLogo
                        ? t('profile.uploadingLogo')
                        : form.logo_url
                        ? t('profile.changeLogo')
                        : t('profile.uploadLogo')}
                    </span>
                  </button>

                  {form.logo_url && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, logo_url: '' }))}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-[#E2EBE7] text-xs font-semibold transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('profile.removeLogo')}</span>
                    </button>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleLogoFile(f);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Live Mini Digital Cash Memo Preview */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t('profile.livePreviewLabel')}
                </div>
                <div className="rounded-2xl border border-dashed border-slate-300 bg-[#FBFDFC] p-4 text-center space-y-1.5">
                  <div className="flex justify-center">
                    {form.logo_url ? (
                      <img
                        src={form.logo_url}
                        alt="Logo preview"
                        className="w-10 h-10 rounded-full object-cover border border-emerald-200"
                      />
                    ) : (
                      <BrandLogo size="sm" />
                    )}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {form.shop_name.trim() || t('appName')}
                  </div>
                  <div className="text-[11px] font-semibold text-[#059669]">
                    {t(`profile.categories.${form.shop_type || 'Grocery'}`)}
                  </div>
                  {form.address.trim() && (
                    <div className="text-[11px] text-slate-500">{form.address}</div>
                  )}
                  {form.phone.trim() && (
                    <div className="text-[11px] font-mono text-slate-600">{form.phone}</div>
                  )}
                  {(form.bkash_number.trim() || form.nagad_number.trim()) && (
                    <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-[10px] font-semibold text-slate-600">
                      {form.bkash_number.trim() && (
                        <span className="px-2 py-0.5 rounded-full bg-pink-50 text-pink-700 border border-pink-200">
                          bKash: {form.bkash_number}
                        </span>
                      )}
                      {form.nagad_number.trim() && (
                        <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
                          Nagad: {form.nagad_number}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="pt-2 border-t border-dashed border-slate-200 text-[10px] text-slate-400 italic">
                    {form.memo_footer.trim() || t('memo.poweredBy')}
                  </div>
                </div>
              </div>
            </div>

            {/* Card 3: Account & Security (Compact) */}
            <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#10B981]" />
                  <span>{t('profile.securityTitle')}</span>
                </h3>
              </div>

              <div className="p-3 rounded-xl bg-[#F8FAF9] border border-[#E2EBE7] flex items-center gap-2.5 text-xs">
                <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {t('profile.emailLabel')}
                  </div>
                  <div className="font-semibold text-slate-800 truncate">
                    {user?.email || '—'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPasswordBox((v) => !v)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#E2EBE7] hover:bg-[#F8FAF9] text-xs font-semibold text-slate-700 transition"
              >
                <span>{t('profile.changePasswordBtn')}</span>
                {showPasswordBox ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showPasswordBox && (
                <form onSubmit={handlePasswordUpdate} className="space-y-2.5 pt-1 text-xs">
                  {passwordMsg.text && (
                    <div
                      className={`p-2.5 rounded-xl border flex items-center gap-2 ${
                        passwordMsg.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      {passwordMsg.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{passwordMsg.text}</span>
                    </div>
                  )}
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder={t('profile.newPasswordLabel')}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder={t('profile.confirmPasswordLabel')}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={passwordLoading}
                    className="w-full py-2 px-3 rounded-xl bg-[#054437] hover:bg-[#064E3B] text-white font-bold transition disabled:opacity-50"
                  >
                    {passwordLoading ? t('profile.saving') : t('profile.updatePasswordBtn')}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Right Column: Card 2 (Editable Shop Information Form) */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8EFEC] p-5 sm:p-6 shadow-glass">
            <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Store className="w-4 h-4 text-[#10B981]" />
              <span>{t('profile.infoTitle')}</span>
            </h3>

            {formError && (
              <div className="mb-4 flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('profile.shopNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={t('profile.shopNamePh')}
                    value={form.shop_name}
                    onChange={(e) => setForm({ ...form, shop_name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('profile.ownerNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={t('profile.ownerNamePh')}
                    value={form.owner_name}
                    onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('profile.shopTypeLabel')}
                  </label>
                  <select
                    value={form.shop_type}
                    onChange={(e) => setForm({ ...form, shop_type: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:outline-none"
                  >
                    {SHOP_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {t(`profile.categories.${cat}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {lang === 'bn' ? 'দোকানের হোয়াটসঅ্যাপ নাম্বার' : 'Shop WhatsApp Number'}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      placeholder={t('profile.phonePh')}
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border bg-[#F8FAF9] focus:bg-white focus:outline-none ${
                        phoneInvalid
                          ? 'border-rose-400 focus:border-rose-500'
                          : 'border-[#E2EBE7] focus:border-[#10B981]'
                      }`}
                    />
                  </div>
                  {phoneInvalid && (
                    <p className="text-[11px] text-rose-600 mt-1">
                      {t('profile.invalidPhone')}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-600 mb-1">
                    {lang === 'bn'
                      ? 'মালিকের পার্সোনাল হোয়াটসঅ্যাপ নাম্বার (ঐচ্ছিক)'
                      : 'Owner Personal WhatsApp Number (Optional)'}
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      placeholder={t('profile.phonePh')}
                      value={form.personal_whatsapp}
                      onChange={(e) =>
                        setForm({ ...form, personal_whatsapp: e.target.value })
                      }
                      className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border bg-[#F8FAF9] focus:bg-white focus:outline-none ${
                        personalWaInvalid
                          ? 'border-rose-400 focus:border-rose-500'
                          : 'border-[#E2EBE7] focus:border-[#10B981]'
                      }`}
                    />
                  </div>
                  {personalWaInvalid ? (
                    <p className="text-[11px] text-rose-600 mt-1">
                      {t('profile.invalidPhone')}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-1">
                      {lang === 'bn'
                        ? 'ব্যক্তিগত নোট বা ব্যাকআপের জন্য; ফাঁকা রাখলে দোকানের নাম্বারই ব্যবহৃত হবে'
                        : 'For personal notes or backups; uses Shop WhatsApp if left blank'}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  {t('profile.addressLabel')}
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder={t('profile.addressPh')}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('profile.bkashLabel')}
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      placeholder={t('profile.phonePh')}
                      value={form.bkash_number}
                      onChange={(e) => setForm({ ...form, bkash_number: e.target.value })}
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    {t('profile.nagadLabel')}
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      placeholder={t('profile.phonePh')}
                      value={form.nagad_number}
                      onChange={(e) => setForm({ ...form, nagad_number: e.target.value })}
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  {t('profile.memoFooterLabel')}
                </label>
                <input
                  type="text"
                  placeholder={t('profile.memoFooterPh')}
                  value={form.memo_footer}
                  onChange={(e) => setForm({ ...form, memo_footer: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={isSaving || phoneInvalid}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#16B381] disabled:opacity-50 text-white text-xs font-bold shadow-xs transition"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t('profile.saving')}</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{t('profile.saveChanges')}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
