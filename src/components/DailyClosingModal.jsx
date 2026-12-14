import React, { useState, useMemo } from 'react';
import {
  X,
  ClipboardCheck,
  Calendar,
  Wallet,
  TrendingUp,
  TrendingDown,
  Smartphone,
  BookOpen,
  Banknote,
  MessageCircle,
  Copy,
  Check,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { useShopProfile } from '../context/ShopProfileContext';
import {
  buildWhatsAppUrl,
  normalizeBDPhone,
  resolveShopWhatsApp,
  resolvePersonalWhatsApp,
} from '../utils/whatsapp';
import { normalizeBengaliNumerals } from '../services/dokanApi';
import { hydrateTransactionForDisplay, round2 } from '../utils/calculations';

function getTodayDhakaKey() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().split('T')[0];
  }
}

function getTxDateKey(tx) {
  if (tx?.dateKey) return tx.dateKey;
  if (tx?.createdAt) {
    try {
      return new Date(tx.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
    } catch {
      return String(tx.createdAt).slice(0, 10);
    }
  }
  return '';
}

function isBakiSettlement(tx) {
  return (
    tx?.type === 'baki_payment' ||
    tx?.category === 'Baki Settlement' ||
    String(tx?.itemName || '').toLowerCase() === 'baki payment' ||
    String(tx?.itemName || '').toLowerCase() === 'baki settlement' ||
    String(tx?.note || '').startsWith('Baki Payment:') ||
    String(tx?.note || '').startsWith('Baki Cleared:')
  );
}

function isDigitalPaymentMethod(pm = '') {
  const lower = String(pm || '').toLowerCase();
  return (
    lower.includes('bkash') ||
    lower.includes('nagad') ||
    lower.includes('rocket') ||
    lower.includes('card') ||
    lower.includes('digital')
  );
}

export default function DailyClosingModal({
  isOpen,
  onClose,
  state,
  onNotify,
}) {
  const { t, lang } = useLanguage();
  const { td, fc, fn, fd } = useLocalize();
  const { profile } = useShopProfile();

  const [selectedDate, setSelectedDate] = useState(() => getTodayDhakaKey());
  const [countedCashInput, setCountedCashInput] = useState('');
  const [copied, setCopied] = useState(false);

  const safeTransactions = useMemo(
    () => (Array.isArray(state?.transactions) ? state.transactions.filter(Boolean) : []),
    [state?.transactions]
  );
  const safeInventory = useMemo(
    () => (Array.isArray(state?.inventory) ? state.inventory.filter(Boolean) : []),
    [state?.inventory]
  );

  const summary = useMemo(() => {
    const dayTxs = safeTransactions.filter((tx) => getTxDateKey(tx) === selectedDate);

    let totalSales = 0;
    let salesCount = 0;
    let cashSales = 0;
    let cashDueCollected = 0;
    let digitalPayments = 0;
    let newDuesGiven = 0;
    let shopExpenses = 0;
    let cashExpenses = 0;
    let salesProfit = 0;
    let operatingExpenses = 0;

    for (const tx of dayTxs) {
      const pm = String(tx.paymentMethod || tx.payment_method || 'Cash');
      const isDigital = isDigitalPaymentMethod(pm);

      if (isBakiSettlement(tx)) {
        const amt = round2(tx.paidAmount ?? tx.amount ?? 0);
        if (isDigital) {
          digitalPayments = round2(digitalPayments + amt);
        } else {
          cashDueCollected = round2(cashDueCollected + amt);
        }
        continue;
      }

      if (tx.type === 'sale' || tx.type === 'baki') {
        const hydrated = hydrateTransactionForDisplay(tx, safeInventory);
        totalSales = round2(totalSales + hydrated.totalBill);
        salesCount += 1;
        salesProfit = round2(salesProfit + hydrated.profit);
        newDuesGiven = round2(newDuesGiven + hydrated.dueAmt);

        if (isDigital) {
          digitalPayments = round2(digitalPayments + hydrated.paidAmt);
        } else {
          cashSales = round2(cashSales + hydrated.paidAmt);
        }
      } else if (tx.type === 'expense') {
        const expAmt = round2(tx.amount || 0);
        shopExpenses = round2(shopExpenses + expAmt);
        if (!isDigital) {
          cashExpenses = round2(cashExpenses + expAmt);
        }
        if (tx.category !== 'Inventory Restock') {
          operatingExpenses = round2(operatingExpenses + expAmt);
        }
      }
    }

    const expectedCash = round2(cashSales + cashDueCollected - cashExpenses);
    const netProfit =
      salesProfit > 0
        ? round2(salesProfit - operatingExpenses)
        : round2(totalSales - shopExpenses);

    return {
      totalSales,
      salesCount,
      cashSales,
      cashDueCollected,
      digitalPayments,
      newDuesGiven,
      shopExpenses,
      expectedCash,
      netProfit,
    };
  }, [safeTransactions, safeInventory, selectedDate]);

  if (!isOpen) return null;

  const hasCountedInput = countedCashInput.trim() !== '';
  const parsedCounted = round2(
    Number(normalizeBengaliNumerals(countedCashInput.trim()))
  );
  const validCounted = hasCountedInput && Number.isFinite(parsedCounted) && parsedCounted >= 0;
  const cashDiff = validCounted ? round2(parsedCounted - summary.expectedCash) : 0;

  const shopName = td(profile?.shop_name || state?.shopInfo?.name || t('appName'));
  const dateDisplay = fd(`${selectedDate}T00:00:00`, { short: false });

  const buildReportText = () => {
    if (lang === 'bn') {
      return [
        `📊 *${shopName}* — দিনশেষের হিসাব`,
        `তারিখ: ${dateDisplay}`,
        `----------------------------`,
        `• মোট বিক্রি (${fn(summary.salesCount)}টি বিল): ${fc(summary.totalSales)}`,
        `• নগদ বিক্রি: ${fc(summary.cashSales)}`,
        `• নগদ বাকি আদায়: ${fc(summary.cashDueCollected)}`,
        `• বিকাশ / নগদ মোবাইল: ${fc(summary.digitalPayments)}`,
        `• নতুন বাকি দেওয়া হয়েছে: ${fc(summary.newDuesGiven)}`,
        `• দোকান খরচ: ${fc(summary.shopExpenses)}`,
        `----------------------------`,
        `💰 *ক্যাশ বক্সে নগদ থাকার কথা:* ${fc(summary.expectedCash)}`,
        `📈 *আনুমানিক নিট লাভ:* ${fc(summary.netProfit)}`,
        validCounted
          ? `🧾 হাতে গনা নগদ: ${fc(parsedCounted)} (${
              cashDiff === 0
                ? 'হিসাব মিলেছে ✓'
                : cashDiff < 0
                ? `${fc(Math.abs(cashDiff))} কম`
                : `${fc(cashDiff)} বেশি`
            })`
          : null,
        ``,
        t('memo.poweredBy'),
      ]
        .filter((l) => l !== null)
        .join('\n');
    }

    return [
      `📊 *${shopName}* — Daily Closing Report`,
      `Date: ${dateDisplay}`,
      `----------------------------`,
      `• Total Sales (${summary.salesCount} bills): ${fc(summary.totalSales)}`,
      `• Cash from Sales: ${fc(summary.cashSales)}`,
      `• Cash Due Collected: ${fc(summary.cashDueCollected)}`,
      `• bKash / Nagad / Digital: ${fc(summary.digitalPayments)}`,
      `• New Dues Given: ${fc(summary.newDuesGiven)}`,
      `• Shop Expenses: ${fc(summary.shopExpenses)}`,
      `----------------------------`,
      `💰 *Expected Cash in Box:* ${fc(summary.expectedCash)}`,
      `📈 *Estimated Net Profit:* ${fc(summary.netProfit)}`,
      validCounted
        ? `🧾 Counted Cash: ${fc(parsedCounted)} (${
            cashDiff === 0
              ? 'Matched ✓'
              : cashDiff < 0
              ? `Short by ${fc(Math.abs(cashDiff))}`
              : `Extra ${fc(cashDiff)}`
          })`
        : null,
      ``,
      t('memo.poweredBy'),
    ]
      .filter((l) => l !== null)
      .join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildReportText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShareWhatsApp = (targetType = 'shop') => {
    const rawTarget =
      targetType === 'personal'
        ? resolvePersonalWhatsApp(profile, state?.shopInfo)
        : resolveShopWhatsApp(profile, state?.shopInfo);

    if (!normalizeBDPhone(rawTarget)) {
      onNotify?.(
        lang === 'bn'
          ? 'প্রোফাইলে দোকানের WhatsApp নাম্বার সেট করলে সরাসরি সেখানেই রিপোর্ট যাবে'
          : 'Set your Shop WhatsApp number in Profile to send reports directly.',
        'info'
      );
    }

    const url = buildWhatsAppUrl(rawTarget, buildReportText());
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#054437] flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#054437]">{t('closing.title')}</h3>
              <p className="text-[11px] text-slate-500">{t('closing.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Date Picker */}
        <div className="flex items-center justify-between gap-2 bg-[#F4F7F6] border border-[#E2EBE7] rounded-2xl px-3.5 py-2.5">
          <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#10B981]" />
            <span>{t('closing.selectDate')}</span>
          </label>
          <input
            type="date"
            value={selectedDate}
            max={getTodayDhakaKey()}
            onChange={(e) => setSelectedDate(e.target.value || getTodayDhakaKey())}
            className="px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#10B981]"
          />
        </div>

        {/* Breakdown Grid */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] p-3">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('closing.totalSales')}</span>
            </div>
            <div className="text-base font-extrabold text-slate-900 mt-1">
              {fc(summary.totalSales)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              {t('closing.billsCount', { count: fn(summary.salesCount) })}
            </div>
          </div>

          <div className="rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] p-3">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <Banknote className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('closing.cashSales')}</span>
            </div>
            <div className="text-base font-extrabold text-slate-900 mt-1">
              {fc(summary.cashSales)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] p-3">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('closing.cashDueCollected')}</span>
            </div>
            <div className="text-base font-extrabold text-[#059669] mt-1">
              {fc(summary.cashDueCollected)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] p-3">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5 text-sky-600" />
              <span>{t('closing.digitalPayments')}</span>
            </div>
            <div className="text-base font-extrabold text-sky-700 mt-1">
              {fc(summary.digitalPayments)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] p-3">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5 text-amber-600" />
              <span>{t('closing.newDuesGiven')}</span>
            </div>
            <div className="text-base font-extrabold text-amber-700 mt-1">
              {fc(summary.newDuesGiven)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#F4F7F6] border border-[#E2EBE7] p-3">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5 text-rose-600" />
              <span>{t('closing.shopExpenses')}</span>
            </div>
            <div className="text-base font-extrabold text-rose-600 mt-1">
              {fc(summary.shopExpenses)}
            </div>
          </div>
        </div>

        {/* Highlighted Expected Cash in Cash Box */}
        <div className="rounded-2xl bg-gradient-to-br from-[#054437] to-[#065747] text-white p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-100">
              {t('closing.expectedCashTitle')}
            </span>
            <span className="text-xl font-extrabold text-emerald-300">
              {fc(summary.expectedCash)}
            </span>
          </div>
          <p className="text-[10px] text-emerald-200/80">
            {t('closing.expectedCashFormula')}
          </p>
        </div>

        {/* Estimated Net Profit */}
        <div
          className={`rounded-2xl px-4 py-3 border flex items-center justify-between gap-2 ${
            summary.netProfit >= 0
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-rose-50 border-rose-200'
          }`}
        >
          <div>
            <div
              className={`text-xs font-bold ${
                summary.netProfit >= 0 ? 'text-[#054437]' : 'text-rose-800'
              }`}
            >
              {t('closing.netProfitTitle')}
            </div>
            <div className="text-[10px] text-slate-500">{t('closing.netProfitFormula')}</div>
          </div>
          <div
            className={`text-lg font-extrabold ${
              summary.netProfit >= 0 ? 'text-[#059669]' : 'text-rose-600'
            }`}
          >
            {fc(summary.netProfit)}
          </div>
        </div>

        {/* Interactive Count Your Cash Box */}
        <div className="rounded-2xl border border-[#E2EBE7] bg-slate-50/70 p-3.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700">
              {t('closing.countBoxLabel')}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={countedCashInput}
              onChange={(e) => setCountedCashInput(e.target.value)}
              placeholder={t('closing.countBoxPh')}
              className="w-full sm:w-36 text-right py-1.5 px-3 rounded-xl bg-white border border-emerald-300 text-sm font-extrabold text-[#054437] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
            />
          </div>

          {validCounted && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-between border ${
                cashDiff === 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : cashDiff < 0
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-sky-50 border-sky-200 text-sky-800'
              }`}
            >
              <span>
                {cashDiff === 0
                  ? t('closing.matchedPill')
                  : cashDiff < 0
                  ? t('closing.shortPill', { amount: fc(Math.abs(cashDiff)) })
                  : t('closing.extraPill', { amount: fc(cashDiff) })}
              </span>
            </div>
          )}
        </div>

        {/* 1-Click Share & Copy */}
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleShareWhatsApp('shop')}
              className="py-2.5 px-3 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs min-h-[42px]"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">{t('closing.sendWaReportBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="py-2.5 px-3 rounded-xl bg-[#054437] hover:bg-[#065747] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition min-h-[42px]"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 shrink-0 text-emerald-300" />
                  <span>{t('closing.copiedBtn')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t('closing.copyReportBtn')}</span>
                </>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleShareWhatsApp('personal')}
            className="w-full py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#054437] border border-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
          >
            <MessageCircle className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
            <span>
              {lang === 'bn'
                ? 'মালিকের পার্সোনাল হোয়াটসঅ্যাপে পাঠান'
                : 'Send to Personal WhatsApp'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
