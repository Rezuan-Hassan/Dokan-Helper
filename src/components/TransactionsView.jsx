import React, { useState } from 'react';
import {
  Search,
  Download,
  Calendar,
  FileText,
  TrendingUp,
  TrendingDown,
  Receipt,
  Trash2,
} from 'lucide-react';
import { exportTransactionsCsv } from '../services/dokanApi';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { getTransactionIconMeta, CustomerAvatar } from '../utils/productIconMapper';

export default function TransactionsView({ state, onViewCashMemo, onDeleteTransaction }) {
  const { t, lang } = useLanguage();
  const { td, fc, fn, fd, lpm } = useLocalize();
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [confirmDeleteTx, setConfirmDeleteTx] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const transactions = state.transactions || [];

  const filteredList = transactions.filter((tx) => {
    const matchesSearch =
      !search.trim() ||
      tx.description.toLowerCase().includes(search.toLowerCase()) ||
      String(td(tx.description) || '').toLowerCase().includes(search.toLowerCase()) ||
      (tx.customer && tx.customer.toLowerCase().includes(search.toLowerCase())) ||
      (tx.customer && String(td(tx.customer) || '').toLowerCase().includes(search.toLowerCase())) ||
      (tx.paymentMethod && tx.paymentMethod.toLowerCase().includes(search.toLowerCase()));

    const matchesType = filterType === 'all' || tx.type === filterType;
    const matchesPayment =
      paymentFilter === 'all' || tx.paymentMethod === paymentFilter;
    const matchesDate = !dateFilter || tx.dateKey === dateFilter;

    return matchesSearch && matchesType && matchesPayment && matchesDate;
  });

  const totalSalesRecorded = transactions
    .filter((tx) => tx.type === 'sale')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalExpensesRecorded = transactions
    .filter((tx) => tx.type === 'expense')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const typeLabels = {
    all: t('transactions.allTypes'),
    sale: t('transactions.typeSale'),
    expense: t('transactions.typeExpense'),
    baki: t('transactions.typeDue'),
  };

  const getPaymentPill = (method) => {
    const m = String(method || 'Cash');
    if (m === 'Cash') return 'bg-emerald-100 text-emerald-700';
    if (m === 'bKash' || m === 'Nagad') return 'bg-sky-100 text-sky-700';
    if (m === 'Split') return 'bg-violet-100 text-violet-700';
    return 'bg-amber-100 text-amber-800';
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            {t('transactions.title')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {t('transactions.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportTransactionsCsv(filteredList)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold shadow-xs transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('transactions.exportCsv')}</span>
        </button>
      </div>

      {/* 3 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 shadow-glass flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">
              {t('dashboard.todaySales')}
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {fc(totalSalesRecorded)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 shadow-glass flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">
              {t('dashboard.todayExpenses')}
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {fc(totalExpensesRecorded)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 shadow-glass flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">
              {t('transactions.title')}
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {fn(transactions.length)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-full bg-sky-100 text-sky-600 flex items-center justify-center">
            <Receipt className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Table Card (Matched to Reference Screenshot 5) */}
      <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('transactions.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl bg-[#F8FAF9] border border-[#E2EBE7] focus:bg-white focus:outline-none focus:border-[#10B981]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Type Filter Pills */}
            <div className="flex items-center gap-1 bg-[#F4F7F6] p-1 rounded-xl text-xs font-semibold">
              {['all', 'sale', 'expense', 'baki'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterType(key)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    filterType === key
                      ? 'bg-white text-[#054437] shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {typeLabels[key]}
                </button>
              ))}
            </div>

            {/* Payment Filter */}
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="text-xs font-semibold bg-[#F8FAF9] border border-[#E2EBE7] rounded-xl px-3 py-2 focus:outline-none focus:border-[#10B981]"
            >
              <option value="all">{t('transactions.allPayments')}</option>
              <option value="Cash">Cash</option>
              <option value="bKash">bKash</option>
              <option value="Nagad">Nagad</option>
              <option value="Split">Split</option>
              <option value="Baki">Credit / Due</option>
            </select>

            {/* Date Picker Pill */}
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="pl-8 pr-2.5 py-1.5 text-xs font-semibold bg-[#F8FAF9] border border-[#E2EBE7] rounded-xl focus:outline-none focus:border-[#10B981]"
              />
            </div>
          </div>
        </div>

        {/* Ledger Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">{t('transactions.colDate')}</th>
                <th className="py-2.5 px-3">{t('transactions.colType')}</th>
                <th className="py-2.5 px-3">{t('transactions.colDetails')}</th>
                <th className="py-2.5 px-3">{t('transactions.colCustomer')}</th>
                <th className="py-2.5 px-3">{t('transactions.colPayment')}</th>
                <th className="py-2.5 px-3 text-right">{t('transactions.colAmount')}</th>
                <th className="py-2.5 px-3 text-right">{t('transactions.colMemo')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-slate-400">
                    {t('transactions.empty')}
                  </td>
                </tr>
              ) : (
                filteredList.map((tx) => {
                  const { Icon: TxIcon, badgeClass } = getTransactionIconMeta(tx);
                  return (
                  <tr key={tx.id} className="hover:bg-[#F8FAF9] transition">
                    <td className="py-3 px-3 text-slate-400 text-[11px] whitespace-nowrap">
                      {tx.createdAt ? fd(tx.createdAt, { includeTime: true }) : fn(tx.timestamp)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                          tx.type === 'sale'
                            ? 'bg-emerald-100 text-emerald-700'
                            : tx.type === 'expense'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {tx.type === 'sale'
                          ? t('transactions.badgeSale')
                          : tx.type === 'expense'
                          ? t('transactions.badgeExpense')
                          : tx.type === 'baki_payment'
                          ? t('transactions.badgePayment')
                          : t('transactions.badgeDue')}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${badgeClass}`}>
                          <TxIcon className="w-3.5 h-3.5" />
                        </div>
                        <div className="font-semibold text-slate-800">{td(tx.itemName || tx.description)}</div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 font-medium">
                      {tx.customer && tx.customer !== 'Walk-in Customer' ? (
                        <div className="flex items-center gap-2">
                          <CustomerAvatar name={tx.customer} size="sm" />
                          <span>{td(tx.customer)}</span>
                        </div>
                      ) : (
                        <span>{tx.customer ? td(tx.customer) : (lang === 'bn' ? 'নগদ কাস্টমার' : '—')}</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${getPaymentPill(
                          tx.paymentMethod
                        )}`}
                      >
                        {lpm(tx.paymentMethod)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          tx.type === 'sale'
                            ? 'text-emerald-700'
                            : tx.type === 'expense'
                            ? 'text-rose-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {tx.type === 'expense' ? '-' : '+'}
                        {fc(tx.amount)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {(tx.type === 'sale' ||
                          tx.type === 'baki' ||
                          tx.type === 'baki_payment') &&
                        onViewCashMemo ? (
                          <button
                            type="button"
                            onClick={() => onViewCashMemo(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold transition"
                          >
                            <FileText className="w-3 h-3" />
                            <span>{t('transactions.memoBtn')}</span>
                          </button>
                        ) : (
                          <span className="text-slate-300 text-[11px]">—</span>
                        )}
                        {onDeleteTransaction && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTx(tx)}
                            title={lang === 'bn' ? 'লেনদেন মুছুন' : 'Delete transaction'}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal with Rollback Info */}
      {confirmDeleteTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-[#E8EFEC] space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  {lang === 'bn' ? 'লেনদেন মুছে ফেলবেন?' : 'Delete Transaction?'}
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  {td(confirmDeleteTx.itemName || confirmDeleteTx.description)} ·{' '}
                  <span className="font-bold text-slate-700">{fc(confirmDeleteTx.amount)}</span>
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
              {confirmDeleteTx.type === 'expense'
                ? lang === 'bn'
                  ? 'এই খরচের হিসাব মুছে যাবে এবং আজকের খরচ ও ক্যাশ-বক্স আপডেট হবে।'
                  : 'This expense entry will be removed and Today’s Expenses & Cash Box will update.'
                : confirmDeleteTx.type === 'baki_payment' ||
                  confirmDeleteTx.category === 'Baki Settlement'
                ? lang === 'bn'
                  ? 'এই বাকি আদায় মুছলে গ্রাহকের বকেয়া হিসাবে টাকাটি পুনরায় যোগ হয়ে যাবে।'
                  : 'Deleting this due collection will restore the collected amount back to the customer’s due balance.'
                : lang === 'bn'
                ? 'এই বিক্রয় মুছলে বিক্রিত পণ্যের স্টক পুনরায় ইনভেন্টরিতে যোগ হবে এবং কোনো বাকি থাকলে তা গ্রাহকের বকেয়া থেকে বাদ যাবে।'
                : 'Deleting this sale will restore sold quantities back to inventory and subtract any unpaid due from the customer’s balance.'}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteTx(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  if (!onDeleteTransaction || isDeleting) return;
                  setIsDeleting(true);
                  try {
                    await onDeleteTransaction(confirmDeleteTx.id);
                    setConfirmDeleteTx(null);
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition"
              >
                {isDeleting
                  ? lang === 'bn'
                    ? 'মুছে ফেলা হচ্ছে...'
                    : 'Deleting...'
                  : lang === 'bn'
                  ? 'মুছে ফেলুন'
                  : 'Delete & Sync'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
