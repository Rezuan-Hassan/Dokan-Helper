import React, { useState } from 'react';
import { X, Printer, MessageCircle, Copy, Download, Loader2 } from 'lucide-react';
import { buildWhatsAppUrl, normalizeBDPhone } from '../utils/whatsapp';
import { hydrateTransactionForDisplay, round2 } from '../utils/calculations';
import { downloadMemoAsPng, printCashMemo } from '../utils/memoExport';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { useShopProfile } from '../context/ShopProfileContext';
import BrandLogo from './BrandLogo';

export default function CashMemoModal({
  isOpen,
  transaction,
  shopInfo,
  customers = [],
  inventory = [],
  onClose,
  onCopied,
  onSaveCustomerPhone,
}) {
  const { t, lang } = useLanguage();
  const { td, tp, fc, fq, fp, fn, fd, lpm } = useLocalize();
  const { profile } = useShopProfile();
  const [isDownloading, setIsDownloading] = useState(false);
  const [showPhonePrompt, setShowPhonePrompt] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [savePhoneChecked, setSavePhoneChecked] = useState(true);
  if (!isOpen || !transaction) return null;

  const shopName = td(profile?.shop_name || shopInfo?.name || t('appName'));
  const shopPhone = fp(profile?.phone || shopInfo?.contact || '');
  const shopAddress = td(profile?.address || '');
  const shopLogoUrl = profile?.logo_url || '';
  const bkashNumber = fp(profile?.bkash_number || '');
  const nagadNumber = fp(profile?.nagad_number || '');
  const memoFooter = td(profile?.memo_footer || '');
  const memoId = fn(String(transaction.id || '').slice(0, 8).toUpperCase() || 'MEMO');
  const dateTime = transaction.createdAt
    ? fd(transaction.createdAt, { includeTime: true })
    : fn(transaction.timestamp || '');
  const customerName = td(transaction.customer || (lang === 'bn' ? 'নগদ কাস্টমার' : 'Walk-in Customer'));

  const matchedCustomer = customers.find(
    (c) =>
      (transaction.customerId && c.id === transaction.customerId) ||
      (transaction.customer &&
        c.customerName &&
        c.customerName.trim().toLowerCase() === String(transaction.customer).trim().toLowerCase()) ||
      (customerName &&
        c.customerName &&
        c.customerName.toLowerCase() === customerName.toLowerCase())
  );

  const customerAddress = td(transaction.address || matchedCustomer?.address || '');

  const hydrated = hydrateTransactionForDisplay(transaction, inventory);
  const lineItems =
    hydrated.items.length > 0
      ? hydrated.items.map((it) => {
          const qtyNum = Number(it.quantity ?? 1) || 1;
          const totalNum = Number(it.line_total ?? 0) || 0;
          const rateNum = Number(it.unit_price ?? it.unit_sell_price ?? (qtyNum > 0 ? round2(totalNum / qtyNum) : 0)) || 0;
          return {
            name: tp(it) || (lang === 'bn' ? 'পণ্য' : 'Item'),
            qty: fq(qtyNum, it.unit || 'pcs'),
            rate: fc(rateNum),
            total: totalNum,
          };
        })
      : [
          {
            name: td(
              transaction.itemName ||
                transaction.description ||
                (transaction.type === 'baki_payment'
                  ? (lang === 'bn' ? 'বাকি আদায়' : 'Baki Payment')
                  : (lang === 'bn' ? 'পণ্য' : 'Item'))
            ),
            qty: transaction.quantity
              ? fq(transaction.quantity, transaction.unit || 'pcs')
              : fn(1),
            rate: fc(hydrated.totalBill),
            total: hydrated.totalBill,
          },
        ];

  const totalBill = hydrated.totalBill;
  const discountAmt = round2(transaction.discount || 0);
  const subtotalAmt = round2(totalBill + discountAmt);
  const paidAmt = hydrated.paidAmt;
  const dueAmt = hydrated.dueAmt;
  const customerPhone = fp(transaction.customerPhone || matchedCustomer?.phone || '');

  let stampText = t('memo.stampPaid');
  let stampClasses = 'border-emerald-600 text-emerald-700 bg-emerald-50';
  if (dueAmt > 0 && paidAmt > 0) {
    stampText = t('memo.stampPartial');
    stampClasses = 'border-amber-600 text-amber-700 bg-amber-50';
  } else if (dueAmt > 0 && paidAmt === 0) {
    stampText = t('memo.stampDue');
    stampClasses = 'border-rose-600 text-rose-700 bg-rose-50';
  }

  const toBnDigits = (v) =>
    String(v ?? '').replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)] || d);

  const formatBnDate = () => {
    try {
      const dt = transaction.createdAt ? new Date(transaction.createdAt) : new Date();
      if (Number.isNaN(dt.getTime())) return toBnDigits(transaction.timestamp || '');
      return toBnDigits(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Dhaka',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }).format(dt)
      );
    } catch {
      return toBnDigits(transaction.timestamp || '');
    }
  };

  // ALWAYS generate WhatsApp Cash Memo strictly in Bangla (even when UI is in English)
  const buildBanglaWhatsAppMemo = () => {
    const waShopName = profile?.shop_name || shopInfo?.name || 'দোকান হেল্পার';
    const waCustomerName =
      transaction.customer &&
      String(transaction.customer).trim().toLowerCase() !== 'walk-in customer'
        ? transaction.customer
        : 'নগদ ক্রেতা';
    const waAddress = transaction.address || matchedCustomer?.address || '';
    const waDate = formatBnDate();
    const waItems =
      hydrated.items.length > 0
        ? hydrated.items.map((it) => {
            const qtyNum = Number(it.quantity ?? 1) || 1;
            const totalNum = Math.round(Number(it.line_total ?? 0) || 0);
            const itemName = it.name_bn || it.item_name || it.name || 'পণ্য';
            return `• ${itemName} × ${toBnDigits(qtyNum)} = ৳${toBnDigits(totalNum.toLocaleString('en-IN'))}`;
          })
        : [
            `• ${transaction.itemName || transaction.description || 'পণ্য'} × ${toBnDigits(
              transaction.quantity || 1
            )} = ৳${toBnDigits(Math.round(totalBill).toLocaleString('en-IN'))}`,
          ];

    const lines = [
      `🧾 *ক্যাশ মেমো — ${waShopName}*`,
      `📅 তারিখ: ${waDate}`,
      `👤 ক্রেতা: ${waCustomerName}`,
      waAddress ? `📍 ${waAddress}` : null,
      `────────────────`,
      ...waItems,
      `────────────────`,
      `💰 মোট বিল: ৳${toBnDigits(Math.round(totalBill).toLocaleString('en-IN'))}`,
      `✅ জমা: ৳${toBnDigits(Math.round(paidAmt).toLocaleString('en-IN'))}`,
      dueAmt > 0
        ? `📌 বাকি: ৳${toBnDigits(Math.round(dueAmt).toLocaleString('en-IN'))}`
        : null,
      profile?.bkash_number ? `বিকাশ: ${toBnDigits(profile.bkash_number)}` : null,
      profile?.nagad_number ? `নগদ: ${toBnDigits(profile.nagad_number)}` : null,
      ``,
      `ধন্যবাদ, আবার আসবেন!`,
    ];

    return lines.filter((line) => line !== null).join('\n');
  };

  const buildPlainTextMemo = () => buildBanglaWhatsAppMemo();

  const buildExportPayload = () => {
    const summaryRows = [];
    if (discountAmt > 0) {
      summaryRows.push({ label: t('memo.subtotal'), value: fc(subtotalAmt) });
      summaryRows.push({ label: t('memo.discount'), value: `-${fc(discountAmt)}`, color: '#E11D48' });
    }
    summaryRows.push({ label: t('memo.totalBill'), value: fc(totalBill), bold: true });
    summaryRows.push({
      label: t('memo.paid', { method: lpm(transaction.paymentMethod || 'Cash') }),
      value: fc(paidAmt),
      color: '#047857',
    });
    summaryRows.push({
      label: t('memo.remainingDue'),
      value: fc(dueAmt),
      color: dueAmt > 0 ? '#E11D48' : '#475569',
    });

    return {
      memoId: t('memo.memoNo', { id: memoId }),
      shopName,
      shopAddress,
      shopPhone,
      shopLogoUrl,
      dateTime,
      customerLabel: t('memo.customer'),
      customerName,
      customerAddress,
      customerPhone,
      stampText,
      stampType: dueAmt > 0 && paidAmt > 0 ? 'partial' : dueAmt > 0 ? 'due' : 'paid',
      headers: {
        item: t('memo.colItem'),
        qty: t('memo.colQty'),
        rate: t('memo.colRate'),
        total: t('memo.colTotal'),
      },
      lineItems: lineItems.map((it) => ({
        name: it.name,
        qty: it.qty,
        rate: it.rate,
        totalStr: fc(it.total),
      })),
      summaryRows,
      bkashLine: bkashNumber ? `${lang === 'bn' ? 'বিকাশ' : 'bKash'}: ${bkashNumber}` : '',
      nagadLine: nagadNumber ? `${lang === 'bn' ? 'নগদ' : 'Nagad'}: ${nagadNumber}` : '',
      footerText: memoFooter,
      poweredBy: t('memo.poweredBy'),
    };
  };

  const handlePrint = () => {
    printCashMemo(buildExportPayload());
  };

  const openWhatsAppWithPhone = (rawPhone) => {
    const text = buildPlainTextMemo();
    const url = buildWhatsAppUrl(rawPhone, text);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleShareWhatsApp = () => {
    const knownPhone = transaction.customerPhone || matchedCustomer?.phone || '';
    if (normalizeBDPhone(knownPhone)) {
      openWhatsAppWithPhone(knownPhone);
    } else {
      setPhoneDraft('');
      setShowPhonePrompt(true);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextMemo());
      onCopied?.(t('memo.copiedToast'));
    } catch {
      onCopied?.('Could not copy memo text.');
    }
  };

  const handleDownloadPng = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadMemoAsPng(buildExportPayload());
      onCopied?.(t('memo.downloadedToast'));
    } catch {
      onCopied?.('Could not download memo image.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 print:bg-white print:p-0 print:static">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[90dvh] overflow-y-auto print:max-h-none print:overflow-visible print:shadow-none print:border-0 print:rounded-none print:max-w-none">
        {/* Top Modal Controls (hidden on print) */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 print:hidden">
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            {t('memo.title')}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable Thermal Receipt Area */}
        <div id="cash-memo-print-area" className="p-6 space-y-4 font-sans text-slate-800">
          {/* Shop Header */}
          <div className="text-center border-b border-dashed border-slate-300 pb-4">
            <div className="inline-flex items-center justify-center mb-2">
              {shopLogoUrl ? (
                <img
                  src={shopLogoUrl}
                  alt={shopName}
                  className="w-11 h-11 rounded-full object-cover border border-emerald-200"
                />
              ) : (
                <BrandLogo size="md" className="print:hidden" />
              )}
            </div>
            <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
              {shopName}
            </h2>
            {shopAddress && (
              <p className="text-[11px] text-slate-500 mt-0.5">{shopAddress}</p>
            )}
            {shopPhone && (
              <p className="text-xs text-slate-500 mt-0.5">{shopPhone}</p>
            )}
            <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-slate-500 font-mono">
              <span>{t('memo.memoNo', { id: memoId })}</span>
              <span>•</span>
              <span>{dateTime}</span>
            </div>
          </div>

          {/* Customer & Status Stamp */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t('memo.customer')}
              </div>
              <div className="font-bold text-slate-800">{customerName}</div>
              {customerAddress && (
                <div className="text-[11px] text-slate-500">{customerAddress}</div>
              )}
              {customerPhone && (
                <div className="text-[11px] text-slate-500">{customerPhone}</div>
              )}
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg border-2 font-extrabold text-[11px] tracking-wider uppercase ${stampClasses}`}
            >
              {stampText}
            </span>
          </div>

          {/* Itemized Table */}
          <div className="border-t border-b border-dashed border-slate-300 py-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[10px] font-bold uppercase text-slate-400 border-b border-slate-100">
                  <th className="pb-1.5 text-left">{t('memo.colItem')}</th>
                  <th className="pb-1.5 text-center">{t('memo.colQty')}</th>
                  <th className="pb-1.5 text-right">{t('memo.colRate')}</th>
                  <th className="pb-1.5 text-right">{t('memo.colTotal')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItems.map((it, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 font-medium text-slate-800 pr-2">{it.name}</td>
                    <td className="py-1.5 text-center text-slate-600 whitespace-nowrap">{it.qty}</td>
                    <td className="py-1.5 text-right text-slate-500 whitespace-nowrap">{it.rate}</td>
                    <td className="py-1.5 text-right font-bold text-slate-800 whitespace-nowrap">
                      {fc(it.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Payment Summary */}
          <div className="space-y-1.5 text-xs">
            {discountAmt > 0 && (
              <>
                <div className="flex items-center justify-between text-slate-500">
                  <span>{t('memo.subtotal')}</span>
                  <span className="font-semibold text-slate-700">{fc(subtotalAmt)}</span>
                </div>
                <div className="flex items-center justify-between text-rose-600">
                  <span>{t('memo.discount')}</span>
                  <span className="font-semibold">-{fc(discountAmt)}</span>
                </div>
              </>
            )}
            <div className="flex items-center justify-between text-slate-600">
              <span>{t('memo.totalBill')}</span>
              <span className="font-bold text-slate-900 text-sm">{fc(totalBill)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>{t('memo.paid', { method: lpm(transaction.paymentMethod || 'Cash') })}</span>
              <span className="font-semibold text-emerald-700">{fc(paidAmt)}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
              <span className="font-semibold text-slate-700">{t('memo.remainingDue')}</span>
              <span className={`font-extrabold ${dueAmt > 0 ? 'text-rose-600' : 'text-slate-600'}`}>
                {fc(dueAmt)}
              </span>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-dashed border-slate-300 text-center space-y-1">
            {(bkashNumber || nagadNumber) && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] font-semibold text-slate-600">
                {bkashNumber && <span>{lang === 'bn' ? 'বিকাশ' : 'bKash'}: {bkashNumber}</span>}
                {nagadNumber && <span>{lang === 'bn' ? 'নগদ' : 'Nagad'}: {nagadNumber}</span>}
              </div>
            )}
            {memoFooter && (
              <p className="text-[11px] font-medium text-slate-600">{memoFooter}</p>
            )}
            <p className="text-[10px] font-semibold text-slate-400">
              {t('memo.poweredBy')}
            </p>
          </div>
        </div>

        {/* Missing Customer Phone Inline Prompt */}
        {showPhonePrompt && (
          <div className="print:hidden mx-4 mb-2 p-3.5 rounded-2xl bg-emerald-50/90 border border-emerald-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#054437]">
                {lang === 'bn'
                  ? 'কাস্টমারের WhatsApp নাম্বার দিন'
                  : 'Enter Customer WhatsApp Number'}
              </span>
              <button
                type="button"
                onClick={() => setShowPhonePrompt(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="tel"
              value={phoneDraft}
              onChange={(e) => setPhoneDraft(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl focus:outline-none focus:border-[#10B981]"
            />
            {matchedCustomer?.id && onSaveCustomerPhone && (
              <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={savePhoneChecked}
                  onChange={(e) => setSavePhoneChecked(e.target.checked)}
                  className="rounded border-emerald-300 text-[#10B981]"
                />
                <span>
                  {lang === 'bn'
                    ? 'ভবিষ্যতের জন্য কাস্টমারের প্রোফাইলে সেভ করুন'
                    : 'Save to customer record for next time'}
                </span>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!normalizeBDPhone(phoneDraft)}
                onClick={async () => {
                  if (matchedCustomer?.id && savePhoneChecked && onSaveCustomerPhone) {
                    await onSaveCustomerPhone(matchedCustomer.id, phoneDraft);
                  }
                  setShowPhonePrompt(false);
                  openWhatsAppWithPhone(phoneDraft);
                }}
                className="flex-1 py-2 px-3 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-40 text-white text-xs font-bold transition"
              >
                {lang === 'bn' ? 'WhatsApp-এ পাঠান' : 'Send on WhatsApp'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPhonePrompt(false);
                  openWhatsAppWithPhone('');
                }}
                className="py-2 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
              >
                {lang === 'bn' ? 'এড়িয়ে যান ও WhatsApp-এ বাছুন' : 'Skip & Pick in WhatsApp'}
              </button>
            </div>
          </div>
        )}

        {/* Action Buttons (hidden on print) */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2 print:hidden">
          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDownloadPng}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#054437] hover:bg-[#065747] disabled:opacity-60 text-white text-xs font-bold transition min-h-[40px]"
          >
            {isDownloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{isDownloading ? t('memo.downloading') : t('memo.downloadPng')}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold transition min-h-[40px]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('memo.printPdf')}</span>
          </button>
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold shadow-xs transition min-h-[40px]"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{t('memo.whatsapp')}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyText}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition min-h-[40px]"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{t('memo.copyText')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
