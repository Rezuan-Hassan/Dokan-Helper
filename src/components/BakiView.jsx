import React, { useState } from 'react';
import { 
  BookOpen, 
  CheckCircle, 
  Phone, 
  Send, 
  UserPlus, 
  Calendar, 
  AlertCircle,
  Clock,
  MapPin,
  Search,
  Camera,
  MessageCircle,
  Pencil,
  Check,
  X,
  ShieldAlert,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import { calculateCustomerRisk, buildBakiWhatsAppUrl, isValidBdPhone } from '../utils/bakiRisk';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';
import { useShopProfile } from '../context/ShopProfileContext';
import { CustomerAvatar } from '../utils/productIconMapper';
import CustomerSuggestDropdown from './CustomerSuggestDropdown';
import CollectDueModal from './CollectDueModal';
import { buildCustomerDirectory, findMatchingCustomers } from '../utils/customerMatch';

export default function BakiView({ state, onMarkPaid, onCollectDue, onAddNewBaki, onSendSms, onOpenBulkImporter, onUpdatePhone, onDeleteDue }) {
  const { t, lang } = useLanguage();
  const { td, fc, fp, fn, fd } = useLocalize();
  const { profile } = useShopProfile();
  const [editingPhoneId, setEditingPhoneId] = useState(null);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [waPromptId, setWaPromptId] = useState(null);
  const [waPhoneDraft, setWaPhoneDraft] = useState('');
  const [filter, setFilter] = useState('unpaid'); // 'all', 'unpaid', 'paid'
  const [search, setSearch] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [confirmDeleteCust, setConfirmDeleteCust] = useState(null);
  const [isDeletingDue, setIsDeletingDue] = useState(false);
  const [newBakiForm, setNewBakiForm] = useState({
    customerName: '',
    address: '',
    phone: '',
    amount: '',
    itemsNote: ''
  });
  const [bakiSuggestField, setBakiSuggestField] = useState(null); // 'name' | 'phone' | null
  const [bakiSuggestIdx, setBakiSuggestIdx] = useState(-1);
  const [bakiJustSelected, setBakiJustSelected] = useState(false);
  const [collectingCustomer, setCollectingCustomer] = useState(null);

  const bakiDirectory = React.useMemo(
    () => buildCustomerDirectory(state.customersBaki || [], state.transactions || []),
    [state.customersBaki, state.transactions]
  );

  const totalOutstanding = state.customersBaki
    .filter(c => c.status !== 'paid')
    .reduce((sum, c) => sum + (c.totalDue || 0), 0);

  const filteredCustomers = state.customersBaki.filter(c => {
    const matchesFilter = filter === 'all' 
      ? true 
      : filter === 'unpaid' 
      ? c.status !== 'paid' && c.totalDue > 0
      : c.status === 'paid' || c.totalDue === 0;

    const matchesSearch =
      c.customerName.toLowerCase().includes(search.toLowerCase()) ||
      String(td(c.customerName) || '').toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search) ||
      (c.itemsNote && c.itemsNote.toLowerCase().includes(search.toLowerCase()));

    return matchesFilter && matchesSearch;
  });

  const isManualBakiValid =
    newBakiForm.customerName.trim().length > 0 &&
    isValidBdPhone(newBakiForm.phone) &&
    Number(newBakiForm.amount) > 0;

  const handleCreateBaki = (e) => {
    e.preventDefault();
    if (!isManualBakiValid) return;
    onAddNewBaki({
      type: 'baki',
      title: `Baki: ${newBakiForm.itemsNote || 'Groceries'}`,
      amount: Number(newBakiForm.amount),
      customerName: newBakiForm.customerName.trim(),
      address: newBakiForm.address.trim(),
      customerPhone: newBakiForm.phone.trim(),
      phone: newBakiForm.phone.trim(),
      paymentMethod: 'Baki / Credit'
    });
    setNewBakiForm({ customerName: '', address: '', phone: '', amount: '', itemsNote: '' });
    setIsAddModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            {t('dues.title')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{t('dues.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenBulkImporter && (
            <button
              onClick={() => onOpenBulkImporter('baki_khata')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs transition"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{t('dues.importKhata')}</span>
            </button>
          )}
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white font-bold text-xs shadow-xs transition"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t('dues.recordDueBtn')}</span>
          </button>
        </div>
      </div>

      {/* Top Summary Strip (Matched to Reference Screenshot 3) */}
      <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass grid grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
        <div className="sm:pr-4">
          <div className="text-xs font-semibold text-slate-500">{t('dues.totalOutstanding')}</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{fc(totalOutstanding)}</div>
        </div>
        <div className="pt-3 sm:pt-0 sm:px-4">
          <div className="text-xs font-semibold text-slate-500">{t('dues.pendingAccounts')}</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">
            {fn(state.customersBaki.filter(c => c.totalDue > 0).length)}
          </div>
        </div>
        <div className="pt-3 lg:pt-0 sm:px-4">
          <div className="text-xs font-semibold text-slate-500">{t('dues.highRiskCount')}</div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">
            {fn(state.customersBaki.filter(c => c.totalDue > 0 && calculateCustomerRisk(c, state.transactions || []).level === 'High Risk').length)}
          </div>
        </div>
        <div className="pt-3 lg:pt-0 sm:pl-4">
          <div className="text-xs font-semibold text-slate-500">{t('dues.clearedCount')}</div>
          <div className="text-2xl font-extrabold text-[#10B981] mt-1">
            {fn(state.customersBaki.filter(c => c.totalDue === 0).length)}
          </div>
        </div>
      </div>

      {/* Filter and List Container */}
      <div className="bg-white rounded-2xl border border-[#E8EFEC] p-5 shadow-glass space-y-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('dues.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl text-xs bg-[#F8FAF9] border border-[#E2EBE7] focus:bg-white focus:outline-none focus:border-[#10B981]"
            />
          </div>

          <div className="flex items-center gap-1 bg-[#F4F7F6] p-1 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setFilter('unpaid')}
              className={`px-3 py-1 rounded-lg transition ${
                filter === 'unpaid' ? 'bg-white text-[#054437] shadow-xs' : 'text-slate-500'
              }`}
            >
              {t('dues.filterUnpaid', { count: fn(state.customersBaki.filter(c => c.totalDue > 0).length) })}
            </button>
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-lg transition ${
                filter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              {t('dues.filterAll', { count: fn(state.customersBaki.length) })}
            </button>
            <button
              onClick={() => setFilter('paid')}
              className={`px-3 py-1 rounded-lg transition ${
                filter === 'paid' ? 'bg-white text-[#059669] shadow-xs' : 'text-slate-500'
              }`}
            >
              {t('dues.filterPaid')}
            </button>
          </div>
        </div>

        {/* Customer Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {filteredCustomers.length === 0 ? (
            <div className="col-span-full py-12 text-center text-xs text-slate-400">
              {t('dues.empty')}
            </div>
          ) : (
            filteredCustomers.map(cust => {
            const isCleared = cust.totalDue === 0 || cust.status === 'paid';
            const risk = calculateCustomerRisk(cust, state.transactions || []);
            const shopContextForWa = profile?.shop_name
              ? profile
              : { shop_name: state.shopInfo?.name || 'Dokan Helper', phone: state.shopInfo?.contact || '' };
            const riskBadgeStyles =
              risk.level === 'High Risk'
                ? 'bg-rose-100 text-rose-800 border-rose-200'
                : risk.level === 'Medium Risk' || risk.level === 'Slow Payer'
                ? 'bg-amber-100 text-amber-800 border-amber-200'
                : 'bg-emerald-100 text-emerald-700 border-emerald-200';
            return (
              <div
                key={cust.id}
                className={`p-4 rounded-2xl border transition-all ${
                  isCleared 
                    ? 'bg-brand-50/40 border-brand-200/80' 
                    : risk.level === 'High Risk'
                    ? 'bg-white/95 border-rose-200 shadow-sm hover:border-rose-300'
                    : 'bg-white/90 border-slate-200/90 shadow-sm hover:border-amber-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <CustomerAvatar name={cust.customerName} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-800 text-sm">{td(cust.customerName)}</span>
                      {isCleared ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" /> {t('dues.clearedBadge')}
                        </span>
                      ) : (
                        <span
                          title={risk.reason}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${riskBadgeStyles}`}
                        >
                          {risk.level === 'High Risk' ? (
                            <AlertCircle className="w-3 h-3" />
                          ) : risk.level === 'Medium Risk' || risk.level === 'Slow Payer' ? (
                            <ShieldAlert className="w-3 h-3" />
                          ) : (
                            <ShieldCheck className="w-3 h-3" />
                          )}
                          {risk.level === 'High Risk'
                            ? lang === 'bn' ? 'উচ্চ ঝুঁকি' : 'High Risk'
                            : risk.level === 'Medium Risk' || risk.level === 'Slow Payer'
                            ? lang === 'bn' ? 'মাঝারি ঝুঁকি' : 'Medium Risk'
                            : lang === 'bn' ? 'সাধারণ ঝুঁকি' : 'Normal Risk'}
                        </span>
                      )}
                    </div>
                    {!isCleared && risk.reason && (
                      <div className="text-[11px] text-slate-500 mt-0.5">{fn(risk.reason)}</div>
                    )}
                    {cust.customerNameBn && (
                      <div className="text-[11px] text-slate-400">{cust.customerNameBn}</div>
                    )}
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-1.5">
                      <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                      {editingPhoneId === cust.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="tel"
                            value={phoneDraft}
                            onChange={(e) => setPhoneDraft(e.target.value)}
                            placeholder="017XXXXXXXX"
                            className="px-2 py-0.5 text-xs rounded-lg border border-emerald-400 focus:outline-none w-32 bg-white text-slate-800"
                          />
                          <button
                            type="button"
                            disabled={savingPhone}
                            onClick={async () => {
                              if (!onUpdatePhone) return;
                              setSavingPhone(true);
                              try {
                                await onUpdatePhone(cust.id, phoneDraft);
                                setEditingPhoneId(null);
                              } finally {
                                setSavingPhone(false);
                              }
                            }}
                            title="Save phone"
                            className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPhoneId(null)}
                            title="Cancel"
                            className="p-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className={cust.phone ? 'text-slate-600 font-medium' : 'text-slate-400 italic'}>
                            {cust.phone ? fp(cust.phone) : t('dues.noPhoneSaved')}
                          </span>
                          {onUpdatePhone && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPhoneId(cust.id);
                                setPhoneDraft(cust.phone || '');
                              }}
                              title={t('dues.editPhone')}
                              className="p-1 rounded-md text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {cust.address && (
                      <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        <span>{td(cust.address)}</span>
                      </div>
                    )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xs text-slate-400 font-semibold">{t('dues.totalDueLabel')}</div>
                    <div className={`text-lg font-extrabold ${isCleared ? 'text-[#10B981]' : 'text-amber-800'}`}>
                      {fc(cust.totalDue)}
                    </div>
                  </div>
                </div>

                {/* Inline WhatsApp Phone Prompt when phone is missing */}
                {waPromptId === cust.id && !isCleared && (
                  <div className="mt-3 p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-2">
                    <div className="text-[11px] font-semibold text-emerald-900">
                      {t('dues.addPhonePrompt')}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="tel"
                        value={waPhoneDraft}
                        onChange={(e) => setWaPhoneDraft(e.target.value)}
                        placeholder="017XXXXXXXX"
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-emerald-300 bg-white focus:outline-none w-36"
                      />
                      {onUpdatePhone && (
                        <button
                          type="button"
                          disabled={!waPhoneDraft.trim() || savingPhone}
                          onClick={async () => {
                            setSavingPhone(true);
                            try {
                              await onUpdatePhone(cust.id, waPhoneDraft);
                              const url = buildBakiWhatsAppUrl(cust, shopContextForWa, waPhoneDraft, lang, td);
                              window.open(url, '_blank', 'noopener,noreferrer');
                              setWaPromptId(null);
                            } finally {
                              setSavingPhone(false);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold transition"
                        >
                          {t('dues.saveAndOpenWa')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const url = buildBakiWhatsAppUrl(cust, shopContextForWa, '', lang, td);
                          window.open(url, '_blank', 'noopener,noreferrer');
                          setWaPromptId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-[11px] font-semibold transition"
                      >
                        {t('dues.pickInWa')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setWaPromptId(null)}
                        className="p-1 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Items note */}
                {cust.itemsNote && (
                  <div className="mt-3 p-2 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600">
                    <span className="font-semibold text-slate-700">{t('dues.recentItems')} </span>
                    <span>{td(cust.itemsNote)}</span>
                  </div>
                )}

                {/* Bottom Actions */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {t('dues.lastActivity', { date: cust.lastTransactionDate ? fd(cust.lastTransactionDate, { short: true }) : (lang === 'bn' ? 'নেই' : 'N/A') })}
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isCleared && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (cust.phone && cust.phone.trim()) {
                              const url = buildBakiWhatsAppUrl(cust, shopContextForWa, '', lang, td);
                              window.open(url, '_blank', 'noopener,noreferrer');
                            } else {
                              setWaPhoneDraft('');
                              setWaPromptId(waPromptId === cust.id ? null : cust.id);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-700 transition flex items-center gap-1"
                          title="Send 1-click Bangla Baki reminder on WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{t('dues.remindWhatsapp')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendSms(cust)}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition flex items-center gap-1"
                        >
                          <Send className="w-3 h-3 text-slate-500" />
                          <span>{t('dues.smsBtn')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onCollectDue ? setCollectingCustomer(cust) : onMarkPaid?.(cust.id)
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-[11px] font-bold shadow-xs transition flex items-center gap-1 active:scale-95"
                        >
                          <CheckCircle className="w-3 h-3" />
                          <span>{t('dues.collectPaymentBtn')}</span>
                        </button>
                      </>
                    )}
                    {onDeleteDue && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCust(cust)}
                        title={lang === 'bn' ? 'বাকি মুছুন' : 'Delete due'}
                        aria-label={lang === 'bn' ? 'বাকি মুছুন' : 'Delete due'}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
          )}
        </div>
      </div>

      {/* Add New Baki Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="font-bold text-slate-900 text-base">{t('dues.modalTitle')}</h3>
            <p className="text-xs text-slate-500">
              {t('dues.modalSubtitle')}
            </p>

            <form onSubmit={handleCreateBaki} className="space-y-3">
              {(() => {
                const q =
                  bakiSuggestField === 'name'
                    ? newBakiForm.customerName
                    : bakiSuggestField === 'phone'
                    ? newBakiForm.phone
                    : '';
                const matches =
                  bakiSuggestField && !bakiJustSelected
                    ? findMatchingCustomers(q, bakiDirectory, td, 5)
                    : [];

                const selectBakiCustomer = (cust) => {
                  setNewBakiForm((prev) => ({
                    ...prev,
                    customerName: cust.name || prev.customerName,
                    phone: cust.phone || prev.phone,
                  }));
                  setBakiJustSelected(true);
                  setBakiSuggestField(null);
                  setBakiSuggestIdx(-1);
                };

                const handleBakiKeyDown = (e) => {
                  if (matches.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setBakiSuggestIdx((p) => (p < matches.length - 1 ? p + 1 : 0));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setBakiSuggestIdx((p) => (p > 0 ? p - 1 : matches.length - 1));
                  } else if (e.key === 'Enter' && bakiSuggestIdx >= 0) {
                    e.preventDefault();
                    selectBakiCustomer(matches[bakiSuggestIdx]);
                  } else if (e.key === 'Escape') {
                    setBakiSuggestField(null);
                    setBakiSuggestIdx(-1);
                  }
                };

                return (
                  <>
                    <div className="relative">
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        {t('dues.customerNameLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        autoComplete="off"
                        placeholder={t('dues.customerNamePh')}
                        value={newBakiForm.customerName}
                        onFocus={() => setBakiSuggestField('name')}
                        onBlur={() => setBakiSuggestField(null)}
                        onKeyDown={handleBakiKeyDown}
                        onChange={(e) => {
                          setBakiJustSelected(false);
                          setBakiSuggestField('name');
                          setBakiSuggestIdx(-1);
                          setNewBakiForm((prev) => ({ ...prev, customerName: e.target.value }));
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#10B981]"
                      />
                      <CustomerSuggestDropdown
                        isOpen={bakiSuggestField === 'name'}
                        matches={matches}
                        activeIndex={bakiSuggestIdx}
                        onSelect={selectBakiCustomer}
                      />
                    </div>

                    <div className="relative">
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        {t('dues.whatsappLabel')}
                      </label>
                      <input
                        type="tel"
                        required
                        autoComplete="off"
                        placeholder={t('dues.whatsappPh')}
                        value={newBakiForm.phone}
                        onFocus={() => setBakiSuggestField('phone')}
                        onBlur={() => setBakiSuggestField(null)}
                        onKeyDown={handleBakiKeyDown}
                        onChange={(e) => {
                          setBakiJustSelected(false);
                          setBakiSuggestField('phone');
                          setBakiSuggestIdx(-1);
                          setNewBakiForm((prev) => ({ ...prev, phone: e.target.value }));
                        }}
                        className={`w-full px-3 py-2 text-xs border rounded-xl focus:outline-none ${
                          newBakiForm.phone && !isValidBdPhone(newBakiForm.phone)
                            ? 'border-rose-400 focus:border-rose-500 bg-rose-50/40'
                            : 'border-slate-200 focus:border-[#10B981]'
                        }`}
                      />
                      <CustomerSuggestDropdown
                        isOpen={bakiSuggestField === 'phone'}
                        matches={matches}
                        activeIndex={bakiSuggestIdx}
                        onSelect={selectBakiCustomer}
                      />
                      {newBakiForm.phone && !isValidBdPhone(newBakiForm.phone) && (
                        <p className="text-[11px] text-rose-600 mt-1">
                          {t('dues.invalidPhone')}
                        </p>
                      )}
                    </div>
                  </>
                );
              })()}

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('dues.dueAmountLabel')}</label>
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="500"
                  value={newBakiForm.amount}
                  onChange={(e) => setNewBakiForm({ ...newBakiForm, amount: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-bold text-slate-800 border border-slate-200 rounded-xl focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {lang === 'bn' ? 'পিতার নাম / ঠিকানা (ঐচ্ছিক)' : "Father's Name / Address (Optional)"}
                </label>
                <input
                  type="text"
                  placeholder={lang === 'bn' ? 'যেমন: পিতা: করিম, বাজার রোড' : 'e.g., S/O Karim, Bazar Road'}
                  value={newBakiForm.address}
                  onChange={(e) => setNewBakiForm({ ...newBakiForm, address: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('dues.itemsNoteLabel')}</label>
                <input
                  type="text"
                  placeholder={t('dues.itemsNotePh')}
                  value={newBakiForm.itemsNote}
                  onChange={(e) => setNewBakiForm({ ...newBakiForm, itemsNote: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-2 text-xs font-semibold text-slate-500"
                >
                  {t('dues.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!isManualBakiValid}
                  className="px-4 py-2 bg-[#10B981] hover:bg-[#16B381] disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition"
                >
                  {t('dues.saveDueBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Delete Due Confirmation Modal */}
      {confirmDeleteCust && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-[#E8EFEC] space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  {lang === 'bn'
                    ? `${td(confirmDeleteCust.customerName)}-এর বাকির হিসাব মুছে ফেলবেন?`
                    : `Delete due record for ${confirmDeleteCust.customerName}?`}
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  {fc(confirmDeleteCust.totalDue)}
                  {confirmDeleteCust.address ? ` · ${td(confirmDeleteCust.address)}` : ''}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingDue}
                onClick={() => setConfirmDeleteCust(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isDeletingDue}
                onClick={async () => {
                  if (!onDeleteDue || isDeletingDue) return;
                  setIsDeletingDue(true);
                  try {
                    await onDeleteDue(confirmDeleteCust.id);
                    setConfirmDeleteCust(null);
                  } finally {
                    setIsDeletingDue(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition"
              >
                {isDeletingDue
                  ? lang === 'bn' ? 'মুছছে...' : 'Deleting...'
                  : lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collect Due Payment Modal */}
      {collectingCustomer && (
        <CollectDueModal
          customer={collectingCustomer}
          shopInfo={state.shopInfo}
          onClose={() => setCollectingCustomer(null)}
          onConfirmCollect={onCollectDue}
        />
      )}
    </div>
  );
}
