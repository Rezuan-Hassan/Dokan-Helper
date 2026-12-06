import React from 'react';
import { X, Printer, MessageCircle, Copy } from 'lucide-react';
import { formatTaka } from '../services/dokanApi';
import { formatBdPhoneForWhatsApp } from '../utils/bakiRisk';
import { useLanguage } from '../i18n/LanguageContext';
import { useShopProfile } from '../context/ShopProfileContext';
import BrandLogo from './BrandLogo';

export default function CashMemoModal({
  isOpen,
  transaction,
  shopInfo,
  customers = [],
  onClose,
  onCopied,
}) {
  const { t } = useLanguage();
  const { profile } = useShopProfile();
  if (!isOpen || !transaction) return null;

  const shopName = profile?.shop_name || shopInfo?.name || t('appName');
  const shopPhone = profile?.phone || shopInfo?.contact || '';
  const shopAddress = profile?.address || '';
  const shopLogoUrl = profile?.logo_url || '';
  const bkashNumber = profile?.bkash_number || '';
  const nagadNumber = profile?.nagad_number || '';
  const memoFooter = profile?.memo_footer || '';
  const memoId = String(transaction.id || '').slice(0, 8).toUpperCase() || 'MEMO';
  const dateTime =
    transaction.timestamp ||
    (transaction.createdAt
      ? new Date(transaction.createdAt).toLocaleString('en-GB')
      : '');
  const customerName = transaction.customer || 'Walk-in Customer';

  const matchedCustomer = customers.find(
    (c) =>
      (transaction.customerId && c.id === transaction.customerId) ||
      (customerName &&
        c.customerName &&
        c.customerName.toLowerCase() === customerName.toLowerCase())
  );

  const lineItems =
    Array.isArray(transaction.items) && transaction.items.length > 0
      ? transaction.items.map((it) => ({
          name: it.item_name || it.name || 'Item',
          qty: `${it.quantity ?? 1} ${it.unit || ''}`.trim(),
          total: Number(it.line_total ?? it.total ?? 0) || 0,
        }))
      : [
          {
            name:
              transaction.itemName ||
              transaction.description ||
              (transaction.type === 'baki_payment' ? 'Baki Payment' : 'Item'),
            qty: transaction.quantity
              ? `${transaction.quantity} ${transaction.unit || ''}`.trim()
              : '1',
            total: Number(transaction.amount) || 0,
          },
        ];

  const totalBill = Number(transaction.amount) || 0;
  const isBakiType = transaction.type === 'baki' || transaction.type === 'baki_add';
  const paidAmt =
    transaction.paidAmount !== null && transaction.paidAmount !== undefined
      ? Number(transaction.paidAmount)
      : isBakiType
      ? 0
      : totalBill;
  const dueAmt =
    transaction.dueAmount !== null && transaction.dueAmount !== undefined
      ? Number(transaction.dueAmount)
      : Math.max(0, totalBill - paidAmt);

  let stampText = t('memo.stampPaid');
  let stampClasses = 'border-emerald-600 text-emerald-700 bg-emerald-50';
  if (dueAmt > 0 && paidAmt > 0) {
    stampText = t('memo.stampPartial');
    stampClasses = 'border-amber-600 text-amber-700 bg-amber-50';
  } else if (dueAmt > 0 && paidAmt === 0) {
    stampText = t('memo.stampDue');
    stampClasses = 'border-rose-600 text-rose-700 bg-rose-50';
  }

  const buildPlainTextMemo = () => {
    const itemLines = lineItems
      .map((it, idx) => `${idx + 1}. ${it.name} (${it.qty}) — ৳${Math.round(it.total)}`)
      .join('\n');
    return [
      `🧾 *${shopName}* — ${t('memo.title')}`,
      shopAddress ? shopAddress : null,
      shopPhone ? `Tel: ${shopPhone}` : null,
      `Memo #${memoId} | ${dateTime}`,
      `${t('memo.customer')}: ${customerName}`,
      `----------------------------`,
      itemLines,
      `----------------------------`,
      `${t('memo.totalBill')}: ৳${Math.round(totalBill)}`,
      `${t('memo.paid', { method: transaction.paymentMethod || 'Cash' })}: ৳${Math.round(paidAmt)}`,
      `${t('memo.remainingDue')}: ৳${Math.round(dueAmt)}`,
      `Status: ${stampText}`,
      bkashNumber ? `bKash: ${bkashNumber}` : null,
      nagadNumber ? `Nagad: ${nagadNumber}` : null,
      ``,
      memoFooter || t('memo.poweredBy'),
    ]
      .filter((line) => line !== null)
      .join('\n');
  };

  const handlePrint = () => {
    window.print();
  };

  const handleShareWhatsApp = () => {
    const text = buildPlainTextMemo();
    const encoded = encodeURIComponent(text);
    const phone = formatBdPhoneForWhatsApp(matchedCustomer?.phone || '');
    const url = phone
      ? `https://wa.me/${phone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextMemo());
      onCopied?.(t('memo.copiedToast'));
    } catch {
      onCopied?.('Could not copy memo text.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 print:bg-white print:p-0 print:static">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden print:shadow-none print:border-0 print:rounded-none print:max-w-none">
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
                  <th className="pb-1.5 text-right">{t('memo.colTotal')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItems.map((it, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 font-medium text-slate-800 pr-2">{it.name}</td>
                    <td className="py-1.5 text-center text-slate-600 whitespace-nowrap">{it.qty}</td>
                    <td className="py-1.5 text-right font-bold text-slate-800 whitespace-nowrap">
                      {formatTaka(it.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Payment Summary */}
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span>{t('memo.totalBill')}</span>
              <span className="font-bold text-slate-900 text-sm">{formatTaka(totalBill)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>{t('memo.paid', { method: transaction.paymentMethod || 'Cash' })}</span>
              <span className="font-semibold text-emerald-700">{formatTaka(paidAmt)}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
              <span className="font-semibold text-slate-700">{t('memo.remainingDue')}</span>
              <span className={`font-extrabold ${dueAmt > 0 ? 'text-rose-600' : 'text-slate-600'}`}>
                {formatTaka(dueAmt)}
              </span>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-dashed border-slate-300 text-center space-y-1">
            {(bkashNumber || nagadNumber) && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] font-semibold text-slate-600">
                {bkashNumber && <span>bKash: {bkashNumber}</span>}
                {nagadNumber && <span>Nagad: {nagadNumber}</span>}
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

        {/* Action Buttons (hidden on print) */}
        <div className="px-5 py-4 bg-slate-50 border-t border-slate-100 grid grid-cols-3 gap-2 print:hidden">
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('memo.printPdf')}</span>
          </button>
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold shadow-xs transition"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{t('memo.whatsapp')}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyText}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#054437] hover:bg-[#064E3B] text-white text-xs font-bold transition"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{t('memo.copyText')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
