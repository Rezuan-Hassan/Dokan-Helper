import React, { useState, useEffect } from 'react';
import {
  X,
  Banknote,
  CheckCircle2,
  AlertCircle,
  Loader2,
  MessageCircle,
  User,
  Phone,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { useShopProfile } from '../context/ShopProfileContext';
import { normalizeBengaliNumerals } from '../services/dokanApi';
import { round2 } from '../utils/calculations';
import { isValidBdPhone } from '../utils/bakiRisk';
import { buildWhatsAppUrl, normalizeBDPhone } from '../utils/whatsapp';

export default function CollectDueModal({
  customer,
  shopInfo,
  onClose,
  onConfirmCollect,
}) {
  const { t, lang } = useLanguage();
  const { td, fc, fp, fd, lpm } = useLocalize();
  const { profile } = useShopProfile();

  const currentDue = round2(Math.max(0, Number(customer?.totalDue || 0)));

  const [amountInput, setAmountInput] = useState(() =>
    currentDue > 0 ? String(currentDue) : ''
  );
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [waPhoneInput, setWaPhoneInput] = useState('');

  useEffect(() => {
    if (customer) {
      const due = round2(Math.max(0, Number(customer.totalDue || 0)));
      setAmountInput(due > 0 ? String(due) : '');
      setPaymentMethod('Cash');
      setNote('');
      setErrorMsg('');
      setReceipt(null);
    }
  }, [customer]);

  if (!customer) return null;

  const parsedAmount = round2(
    Number(normalizeBengaliNumerals(String(amountInput || '').trim()))
  );
  const isValidAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= currentDue + 0.001;
  const effectiveAmount = isValidAmount ? Math.min(parsedAmount, currentDue) : 0;
  const remainingPreview = round2(Math.max(0, currentDue - effectiveAmount));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');

    if (!isValidAmount) {
      setErrorMsg(t('dues.invalidAmountErr'));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onConfirmCollect({
        customerId: customer.id,
        amount: effectiveAmount,
        paymentMethod,
        note: note.trim(),
      });
      setReceipt({
        customerName: customer.customerName,
        customerPhone: customer.phone || '',
        paidAmount: res?.paidAmount ?? effectiveAmount,
        remainingDue: res?.remainingDue ?? remainingPreview,
        paymentMethod,
        date: new Date(),
      });
    } catch (err) {
      setErrorMsg(err?.message || t('dues.invalidAmountErr'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // ALWAYS send WhatsApp due receipt strictly in Bangla
  const handleSendWhatsAppReceipt = (overridePhone = null) => {
    if (!receipt) return;
    const toBnDigits = (v) =>
      String(v ?? '').replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)] || d);
    const fmtBnTk = (v) =>
      `৳${toBnDigits(Math.round(Number(v) || 0).toLocaleString('en-IN'))}`;
    const bnShopName = profile?.shop_name || shopInfo?.name || 'দোকান হেল্পার';
    const bnCustName = receipt.customerName || 'সম্মানিত গ্রাহক';
    const bnDate = toBnDigits(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(receipt.date instanceof Date ? receipt.date : new Date(receipt.date || Date.now()))
    );
    const methodBn =
      receipt.paymentMethod === 'bKash'
        ? 'বিকাশ'
        : receipt.paymentMethod === 'Nagad'
        ? 'নগদ মোবাইল'
        : 'নগদ';

    const message = [
      `🧾 *${bnShopName}* — বাকি আদায়ের রসিদ`,
      `তারিখ: ${bnDate}`,
      `গ্রাহক: ${bnCustName}`,
      `----------------------------`,
      `আজকের জমা: ${fmtBnTk(receipt.paidAmount)} (${methodBn})`,
      receipt.remainingDue > 0
        ? `অবশিষ্ট বাকি: ${fmtBnTk(receipt.remainingDue)}`
        : `অবস্থা: বাকি সম্পূর্ণ পরিশোধিত ✅`,
      ``,
      `ধন্যবাদ!`,
    ].join('\n');

    const targetPhone =
      overridePhone !== null ? overridePhone : receipt.customerPhone || customer.phone || '';
    const url = buildWhatsAppUrl(targetPhone, message);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const hasValidPhone = isValidBdPhone(receipt?.customerPhone || customer.phone || '');

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-[#054437] flex items-center justify-center shrink-0">
              <Banknote className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-[#054437]">
              {t('dues.collectTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {receipt ? (
          /* Post-Collection Success View */
          <div className="space-y-4">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-center space-y-2">
              <div className="w-11 h-11 rounded-full bg-[#10B981] text-white flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-[#054437]">
                {t('dues.collectSuccessTitle')}
              </h4>
              <p className="text-xs font-semibold text-slate-700">
                {td(receipt.customerName)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">{t('dues.paidTodayLabel')}</span>
                <span className="font-extrabold text-[#054437]">
                  {fc(receipt.paidAmount)} ({lpm(receipt.paymentMethod)})
                </span>
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-slate-200">
                <span className="text-slate-600">{t('dues.updatedDueLabel')}</span>
                <span
                  className={`font-extrabold ${
                    receipt.remainingDue > 0 ? 'text-amber-700' : 'text-[#10B981]'
                  }`}
                >
                  {receipt.remainingDue > 0
                    ? fc(receipt.remainingDue)
                    : t('dues.paidInFullLabel')}
                </span>
              </div>
            </div>

            {!hasValidPhone && (
              <div className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-2 text-left">
                <label className="block text-[11px] font-bold text-[#054437]">
                  {lang === 'bn'
                    ? 'রসিদ পাঠাতে কাস্টমারের WhatsApp নাম্বার দিন'
                    : 'Enter Customer WhatsApp Number for Receipt'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={waPhoneInput}
                    onChange={(e) => setWaPhoneInput(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="flex-1 px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl focus:outline-none focus:border-[#10B981]"
                  />
                  <button
                    type="button"
                    disabled={!normalizeBDPhone(waPhoneInput)}
                    onClick={() => handleSendWhatsAppReceipt(waPhoneInput)}
                    className="px-3 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-40 text-white text-xs font-bold transition shrink-0"
                  >
                    {lang === 'bn' ? 'পাঠান' : 'Send'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleSendWhatsAppReceipt('')}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline"
                >
                  {lang === 'bn'
                    ? 'নাম্বার ছাড়াই WhatsApp-এ কন্টাক্ট বাছুন →'
                    : 'Skip & Pick contact in WhatsApp →'}
                </button>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              {hasValidPhone && (
                <button
                  type="button"
                  onClick={() => handleSendWhatsAppReceipt()}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs min-h-[42px]"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t('dues.sendWaReceiptBtn')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#054437] hover:bg-[#065747] text-white text-xs font-bold transition min-h-[42px]"
              >
                {t('dues.doneBtn')}
              </button>
            </div>
          </div>
        ) : (
          /* Collection Form */
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Customer Summary Card */}
            <div className="rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-800 flex items-center gap-1.5 truncate">
                  <User className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                  <span className="truncate">{td(customer.customerName)}</span>
                </div>
                {customer.address && (
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {td(customer.address)}
                  </div>
                )}
                {customer.phone && (
                  <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{fp(customer.phone)}</span>
                  </div>
                )}
              </div>
              <div className="text-right shrink-0">
                <div className="text-[11px] font-semibold text-slate-500">
                  {t('dues.currentDueLabel')}
                </div>
                <div className="text-base font-extrabold text-amber-800">
                  {fc(currentDue)}
                </div>
              </div>
            </div>

            {/* Amount Received Input + Quick Pills */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">
                {t('dues.amountReceivedLabel')}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setErrorMsg('');
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-300 text-base font-extrabold text-[#054437] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAmountInput(String(currentDue));
                    setErrorMsg('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-bold transition"
                >
                  {t('dues.fullDuePill')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAmountInput(String(round2(currentDue / 2)));
                    setErrorMsg('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                >
                  {t('dues.halfDuePill')}
                </button>
              </div>
            </div>

            {/* Payment Method */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">
                {t('dues.paymentMethodLabel')}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {['Cash', 'bKash', 'Nagad'].map((method) => {
                  const active = paymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition ${
                        active
                          ? 'bg-[#054437] text-white border-[#054437]'
                          : 'bg-white text-slate-600 border-[#E2EBE7] hover:border-emerald-300'
                      }`}
                    >
                      {lpm(method)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Note */}
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                {t('dues.noteOptionalLabel')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('dues.noteOptionalPh')}
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F6] border border-[#E2EBE7] text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#10B981]"
              />
            </div>

            {/* Live Balance Preview */}
            {isValidAmount && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between border ${
                  remainingPreview > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span>
                  {remainingPreview > 0
                    ? t('dues.remainingAfterPreview')
                    : t('dues.fullyClearedPreview')}
                </span>
                {remainingPreview > 0 && (
                  <span className="text-sm font-extrabold text-amber-800">
                    {fc(remainingPreview)}
                  </span>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                {t('dues.cancel')}
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !isValidAmount}
                className="px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs min-h-[40px]"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('dues.collectingBtn')}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t('dues.confirmCollectBtn')}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
