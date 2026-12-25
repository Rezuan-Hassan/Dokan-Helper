import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  MessageSquare,
  ChevronDown,
  Mic,
  Square,
  Send,
  Check,
  X,
  CheckCircle2,
  Ban,
  Bot,
  User as UserIcon,
  Store,
  Globe,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { sendAssistantChat, formatTaka } from '../services/dokanApi';
import { calculateCustomerRisk, isValidBdPhone } from '../utils/bakiRisk';
import { calculateTransactionTotals } from '../utils/calculations';
import { detectInventoryIntent } from '../utils/inventoryIntent';
import { useLanguage } from '../i18n/LanguageContext';
import { useShopProfile } from '../context/ShopProfileContext';
import { useSmartVoice } from '../hooks/useSmartVoice';
import CartItemsEditor from './CartItemsEditor';
import ShopHelperLogo from './ShopHelperLogo';

// Lightweight safe Markdown renderer for assistant replies (bold, lists, tables, line breaks)
export function MarkdownMessage({ content = '' }) {
  const lines = String(content).split('\n');
  const elements = [];
  let i = 0;

  const renderInline = (text) => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={idx} className="font-bold text-slate-900">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={idx} className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">{part.slice(1, -1)}</code>;
      }
      return <span key={idx}>{part}</span>;
    });
  };

  while (i < lines.length) {
    const line = lines[i].trimEnd();

    // Markdown Table detection
    if (line.trim().startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const rows = tableLines
        .filter(l => !/^\|[\s:-]+\|$/.test(l.replace(/\|/g, '|').replace(/[^|\s:-]/g, '')))
        .filter((l, idx) => idx !== 1 || !/^[\s|:-]+$/.test(l))
        .map(l => l.split('|').slice(1, -1).map(cell => cell.trim()));

      if (rows.length > 0) {
        const [header, ...body] = rows;
        elements.push(
          <div key={`tbl-${i}`} className="overflow-x-auto my-2 rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  {header.map((h, hi) => (
                    <th key={hi} className="py-1.5 px-2.5 font-bold text-slate-700">{renderInline(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {body.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((c, ci) => (
                      <td key={ci} className="py-1.5 px-2.5 text-slate-600">{renderInline(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(line.trim())) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="list-disc list-inside space-y-1 my-1.5 text-slate-700">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(line.trim())) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      elements.push(
        <ol key={`ol-${i}`} className="list-decimal list-inside space-y-1 my-1.5 text-slate-700">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (line.trim() === '') {
      elements.push(<div key={`sp-${i}`} className="h-1.5" />);
    } else {
      elements.push(
        <p key={`p-${i}`} className="leading-relaxed">
          {renderInline(line)}
        </p>
      );
    }
    i++;
  }

  return <div className="space-y-1 text-xs sm:text-[13px] text-slate-700">{elements}</div>;
}

// Inline HITL Action Confirmation Card inside Assistant Message
export function ActionConfirmationCard({ action, rawPrompt = '', status, onConfirm, onCancel, isSaving, inventoryList = [], bakiList = [], transactions = [] }) {
  const { t, lang } = useLanguage();
  const detectedMode = detectInventoryIntent(rawPrompt) || action?.inventoryMode || (action?.isNewProduct ? 'NEW_PRODUCT' : null);
  const isNewProductMode = detectedMode === 'NEW_PRODUCT';
  const [draft, setDraft] = useState(() => {
    const initialType = detectedMode ? 'restock' : (action?.type || 'sale');
    const rawItems = Array.isArray(action?.items) && action.items.length > 0
      ? action.items
      : [{
          matchedItemId: isNewProductMode ? null : (action?.matchedItemId || null),
          isNewProduct: isNewProductMode,
          item_name: action?.item_name || '',
          quantity: action?.quantity ?? 1,
          unit: action?.unit || 'pcs',
          buy_price: action?.buy_price ?? action?.buyPrice ?? 0,
          sell_price: action?.sell_price ?? action?.sellPrice ?? 0,
          unit_price: action?.quantity > 0 && action?.amount > 0 ? Math.round((action.amount / action.quantity) * 100) / 100 : (action?.amount || 0),
          line_total: action?.amount ?? 0,
        }];

    const calculated = calculateTransactionTotals(
      {
        type: initialType,
        inventoryMode: detectedMode,
        isNewProduct: isNewProductMode,
        items: rawItems,
        total_amount: action?.total_amount ?? action?.amount ?? 0,
        paid_amount: action?.paid_amount ?? (initialType === 'baki_add' ? 0 : undefined),
        due_amount: action?.due_amount ?? 0,
        payment_method: action?.payment_method || (initialType === 'baki_add' ? 'Baki' : 'Cash'),
      },
      inventoryList
    );
    const initialItems = calculated.items;
    const totalAmt = calculated.total_amount;
    const paidAmt = calculated.paid_amount;
    const dueAmt = calculated.due_amount;

    const initialCustName = action?.customer_name || '';
    const matchedCust = bakiList.find(
      (c) =>
        (action?.matchedCustomerId && c.id === action.matchedCustomerId) ||
        (initialCustName && c.customerName && c.customerName.toLowerCase() === initialCustName.trim().toLowerCase())
    );

    return {
      type: initialType,
      inventoryMode: detectedMode,
      isNewProduct: isNewProductMode,
      items: initialItems,
      item_name: action?.item_name || initialItems[0]?.item_name || '',
      matchedItemId: isNewProductMode ? null : (action?.matchedItemId || initialItems[0]?.matchedItemId || null),
      quantity: action?.quantity ?? initialItems[0]?.quantity ?? '',
      unit: action?.unit || initialItems[0]?.unit || 'pcs',
      amount: totalAmt,
      total_amount: totalAmt,
      paid_amount: paidAmt,
      due_amount: dueAmt,
      payment_method: action?.payment_method || 'Cash',
      customer_name: initialCustName,
      customer_phone: action?.customer_phone || matchedCust?.phone || '',
      matchedCustomerId: action?.matchedCustomerId || matchedCust?.id || null,
      supplier: action?.supplier || '',
      logPurchaseExpense: action?.type === 'restock' ? totalAmt > 0 : true,
      note: action?.note || '',
    };
  });

  const isLocked = status === 'saved' || status === 'cancelled' || isSaving;
  const isRestockOrExpense = draft.type === 'restock' || draft.type === 'expense';
  const dueAmount = isRestockOrExpense ? 0 : Math.max(0, (Number(draft.total_amount) || 0) - (Number(draft.paid_amount) || 0));
  const missingRequiredCustomer = !isRestockOrExpense && dueAmount > 0 && (!draft.customer_name || !draft.customer_name.trim() || draft.customer_name.trim().toLowerCase() === 'walk-in customer');
  const missingRequiredBakiInfo = !isRestockOrExpense && dueAmount > 0 && (missingRequiredCustomer || !isValidBdPhone(draft.customer_phone));
  const hasMissingSalePrice =
    (draft.type === 'sale' || draft.type === 'baki_add') &&
    (Number(draft.total_amount) <= 0 ||
      (Array.isArray(draft.items) && draft.items.some((it) => Number(it.line_total) <= 0)));

  const matchedCustomerObj = !isRestockOrExpense
    ? bakiList.find(
        (c) =>
          (draft.matchedCustomerId && c.id === draft.matchedCustomerId) ||
          (draft.customer_name && c.customerName.toLowerCase() === draft.customer_name.trim().toLowerCase())
      )
    : null;
  const customerRisk = matchedCustomerObj ? calculateCustomerRisk(matchedCustomerObj, transactions) : null;
  const showCreditWarning =
    (draft.type === 'sale' || draft.type === 'baki_add' || draft.type === 'baki') &&
    dueAmount > 0 &&
    matchedCustomerObj &&
    customerRisk &&
    (customerRisk.level === 'High Risk' || customerRisk.level === 'Medium Risk' || Number(matchedCustomerObj.totalDue) > 0);

  const typeLabels = {
    sale: t('hitl.typeSale'),
    expense: t('hitl.typeExpense'),
    baki_add: t('hitl.typeDueAdd'),
    baki_payment: t('hitl.typeDuePaid'),
    restock: t('hitl.typeRestock'),
  };

  const handleItemsChange = (nextItems) => {
    const nextTotal = nextItems.reduce((s, it) => s + (Number(it.line_total) || 0), 0);
    setDraft(prev => {
      const nextPaid = prev.type === 'baki_add' ? 0 : Math.min(nextTotal, prev.paid_amount === prev.total_amount ? nextTotal : prev.paid_amount);
      return {
        ...prev,
        items: nextItems,
        item_name: nextItems.map(i => i.item_name).filter(Boolean).join(', '),
        amount: nextTotal,
        total_amount: nextTotal,
        paid_amount: nextPaid,
        due_amount: Math.max(0, nextTotal - nextPaid),
      };
    });
  };

  return (
    <div className={`mt-3 rounded-2xl border p-3.5 space-y-3 transition ${
      status === 'saved'
        ? 'bg-emerald-50/70 border-emerald-200'
        : status === 'cancelled'
        ? 'bg-slate-50 border-slate-200 opacity-75'
        : 'bg-white border-brand-200 shadow-xs'
    }`}>
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2">
          <select
            disabled={isLocked}
            value={draft.type}
            onChange={(e) => {
              const nextType = e.target.value;
              setDraft(prev => ({
                ...prev,
                type: nextType,
                paid_amount: nextType === 'baki_add' ? 0 : prev.total_amount,
                due_amount: nextType === 'baki_add' ? prev.total_amount : 0,
              }));
            }}
            className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-brand-50 text-brand-700 border border-brand-200 focus:outline-none"
          >
            {Object.entries(typeLabels).map(([k, lbl]) => (
              <option key={k} value={k}>{lbl}</option>
            ))}
          </select>
          {draft.type === 'restock' && (
            <span
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${
                draft.isNewProduct
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-sky-50 text-sky-700 border-sky-200'
              }`}
            >
              {draft.isNewProduct
                ? lang === 'bn'
                  ? 'নতুন পণ্য'
                  : 'ADD PRODUCT'
                : lang === 'bn'
                ? 'রিস্টক'
                : 'RESTOCK'}
            </span>
          )}
          <span className="text-xs font-bold text-slate-800">Action Preview</span>
        </div>

        {status === 'saved' && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'মেমোরিতে সেভ হয়েছে ✓' : 'Saved to memory ✓'}
          </span>
        )}
        {status === 'cancelled' && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <Ban className="w-3.5 h-3.5" />
            Cancelled
          </span>
        )}
      </div>

      <CartItemsEditor
        type={draft.type}
        items={draft.items}
        onItemsChange={handleItemsChange}
        totalAmount={draft.total_amount}
        paidAmount={draft.paid_amount}
        onPaidChange={(paid) => setDraft(prev => ({
          ...prev,
          paid_amount: paid,
          due_amount: Math.max(0, (Number(prev.total_amount) || 0) - paid),
        }))}
        onTotalChange={(tot) => setDraft(prev => ({
          ...prev,
          amount: tot,
          total_amount: tot,
          paid_amount: tot,
          due_amount: 0,
        }))}
        paymentMethod={draft.payment_method}
        onPaymentMethodChange={(pm) => setDraft(prev => ({ ...prev, payment_method: pm }))}
        customerName={draft.customer_name}
        onCustomerNameChange={(cn) => {
          const match = bakiList.find(
            (c) => c.customerName && c.customerName.toLowerCase() === String(cn || '').trim().toLowerCase()
          );
          setDraft(prev => ({
            ...prev,
            customer_name: cn,
            matchedCustomerId: match ? match.id : null,
            customer_phone: match?.phone ? match.phone : prev.customer_phone,
          }));
        }}
        customerPhone={draft.customer_phone}
        onCustomerPhoneChange={(cp) => setDraft(prev => ({ ...prev, customer_phone: cp }))}
        supplier={draft.supplier}
        onSupplierChange={(sup) => setDraft(prev => ({ ...prev, supplier: sup }))}
        logPurchaseExpense={draft.logPurchaseExpense}
        onLogPurchaseExpenseChange={(val) => setDraft(prev => ({ ...prev, logPurchaseExpense: val }))}
        disabled={isLocked}
        showItems={draft.type !== 'baki_payment' && draft.type !== 'expense'}
        isNewProduct={Boolean(draft.isNewProduct)}
        customersList={bakiList}
        inventoryList={inventoryList}
      />

      {showCreditWarning && (
        <div
          className={`text-[11px] p-2.5 rounded-xl border flex items-start gap-2 ${
            customerRisk.level === 'High Risk'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-amber-50 border-amber-300 text-amber-900'
          }`}
        >
          <AlertTriangle
            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
              customerRisk.level === 'High Risk' ? 'text-rose-600' : 'text-amber-600'
            }`}
          />
          <div className="leading-snug">
            {t('hitl.creditAlert', {
              level:
                customerRisk.level === 'High Risk'
                  ? t('dues.riskHigh')
                  : customerRisk.level === 'Medium Risk'
                  ? t('dues.riskSlow')
                  : t('dues.riskSafe'),
              name: matchedCustomerObj.customerName,
              existing: formatTaka(matchedCustomerObj.totalDue),
              days: customerRisk.daysPending > 0 ? t('hitl.daysSuffix', { n: customerRisk.daysPending }) : '',
              next: formatTaka((Number(matchedCustomerObj.totalDue) || 0) + dueAmount),
            })}
          </div>
        </div>
      )}

      {status === 'pending' && (
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-semibold transition"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t('assistant.cancel')}</span>
          </button>
          <button
            type="button"
            disabled={isSaving || missingRequiredBakiInfo || hasMissingSalePrice}
            onClick={() => onConfirm({ ...draft, due_amount: dueAmount })}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#10B981] hover:bg-[#16B381] disabled:bg-emerald-300 text-white text-xs font-bold shadow-xs transition"
          >
            {isSaving ? (
              <span className="w-3.5 h-3.5 border-2 border-white/60 border-t-white rounded-full animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>
              {draft.type === 'restock'
                ? t('assistant.confirmInventory')
                : `${t('assistant.confirmSave')} (${formatTaka(draft.total_amount)})`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

export default function SmartAssistantChat({ user, state, onExecuteAction }) {
  const { t, lang } = useLanguage();
  const { profile } = useShopProfile();
  const activeOwnerId = user?.id || 'demo';
  const isAuthedUser = Boolean(user?.id);
  const storageKey = isAuthedUser ? `dokan_chats_${user.id}` : 'dokan_chats_demo';
  const draftKey = isAuthedUser ? `dokan_draft_ai_chat_${user.id}` : 'dokan_draft_ai_chat_demo';

  const readStoredSessions = (key, useSession) => {
    try {
      const store = useSession ? sessionStorage : localStorage;
      const raw = store.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  // Chat sessions strictly scoped per account (authenticated -> localStorage, demo -> sessionStorage)
  const [sessions, setSessions] = useState(() => readStoredSessions(storageKey, !isAuthedUser));
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [shopLogoError, setShopLogoError] = useState(false);

  // Composer draft strictly scoped per account
  const [input, setInput] = useState(() => {
    try {
      return sessionStorage.getItem(draftKey) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    try {
      if (input) {
        sessionStorage.setItem(draftKey, input);
      } else {
        sessionStorage.removeItem(draftKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [input, draftKey]);

  const [isSending, setIsSending] = useState(false);
  const [savingMsgId, setSavingMsgId] = useState(null);
  const [voiceLang, setVoiceLang] = useState('bn-BD');

  const messagesEndRef = useRef(null);
  const activeOwnerIdRef = useRef(activeOwnerId);
  const abortControllerRef = useRef(null);
  const requestSeqRef = useRef(0);

  const activeSession = sessions.find(s => s.id === activeSessionId) || null;
  const messages = activeSession?.messages || [];

  const shopLogoUrl = profile?.logo_url || '';
  const shopDisplayName = String(profile?.shop_name || state?.shopInfo?.name || '').trim();
  const shopInitial = shopDisplayName ? shopDisplayName.charAt(0).toUpperCase() : '';

  useEffect(() => {
    setShopLogoError(false);
  }, [shopLogoUrl]);

  // Full state purge & abort in-flight AI requests whenever account changes (login/logout/switch/demo)
  useEffect(() => {
    activeOwnerIdRef.current = activeOwnerId;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    requestSeqRef.current += 1;
    setIsSending(false);
    setSavingMsgId(null);

    const nextSessions = readStoredSessions(storageKey, !isAuthedUser);
    setSessions(nextSessions);
    setActiveSessionId(nextSessions[0]?.id || null);

    try {
      setInput(sessionStorage.getItem(draftKey) || '');
    } catch {
      setInput('');
    }
  }, [activeOwnerId, storageKey, draftKey, isAuthedUser]);

  // Persist sessions strictly to the active account's store & notify Mini Chat
  const persistSessions = (nextSessions) => {
    setSessions(nextSessions);
    try {
      const store = isAuthedUser ? localStorage : sessionStorage;
      store.setItem(storageKey, JSON.stringify(nextSessions));
      window.dispatchEvent(new CustomEvent('dokan-chats-updated', { detail: { storageKey } }));
    } catch (e) {
      console.warn('Failed to persist chat sessions:', e);
    }
  };

  // Real-time sync when Mini Chat (FloatingAiHelper) writes a new message or thread
  useEffect(() => {
    const onChatsUpdated = (ev) => {
      if (ev?.detail?.storageKey && ev.detail.storageKey !== storageKey) return;
      const latest = readStoredSessions(storageKey, !isAuthedUser);
      setSessions(latest);
      setActiveSessionId((prev) =>
        prev && latest.some((s) => s.id === prev) ? prev : latest[0]?.id || null
      );
    };
    window.addEventListener('dokan-chats-updated', onChatsUpdated);
    return () => window.removeEventListener('dokan-chats-updated', onChatsUpdated);
  }, [storageKey, isAuthedUser]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

  const handleNewChat = () => {
    setActiveSessionId(null);
    setInput('');
  };

  const handleDeleteSession = (e, sessionId) => {
    e.stopPropagation();
    const updated = sessions.filter(s => s.id !== sessionId);
    persistSessions(updated);
    if (activeSessionId === sessionId) {
      setActiveSessionId(updated[0]?.id || null);
    }
  };

  const handleSendMessage = async (textOverride) => {
    const text = (textOverride !== undefined ? textOverride : input).trim();
    if (!text || isSending) return;

    setInput('');
    try {
      sessionStorage.removeItem(draftKey);
    } catch {}
    setIsSending(true);

    const reqOwnerId = activeOwnerIdRef.current;
    const reqSeq = ++requestSeqRef.current;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const userMsg = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    let targetSessionId = activeSessionId;
    let workingSessions = [...sessions];

    if (!targetSessionId) {
      targetSessionId = `chat-${Date.now()}`;
      const newSession = {
        id: targetSessionId,
        title: text.length > 36 ? `${text.slice(0, 36)}...` : text,
        updatedAt: new Date().toISOString(),
        messages: [userMsg],
      };
      workingSessions = [newSession, ...workingSessions];
      setActiveSessionId(targetSessionId);
    } else {
      workingSessions = workingSessions.map(s =>
        s.id === targetSessionId
          ? { ...s, updatedAt: new Date().toISOString(), messages: [...s.messages, userMsg] }
          : s
      );
    }
    persistSessions(workingSessions);

    const historyForApi = (workingSessions.find(s => s.id === targetSessionId)?.messages || []).slice(0, -1).slice(-6);

    try {
      const res = await sendAssistantChat({
        message: text,
        history: historyForApi,
        state,
        shopProfile: profile,
        lang,
        signal: controller.signal,
      });

      // Discard stale response if user switched accounts or started another request
      if (activeOwnerIdRef.current !== reqOwnerId || requestSeqRef.current !== reqSeq) {
        return;
      }

      const fallbackLabel = lang === 'bn' ? 'অফলাইন সহায়ক' : 'Offline Assistant';
      const assistantMsg = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant',
        content: res.reply || 'Done.',
        modelUsed: res.modelUsed || (res.isOfflineFallback ? fallbackLabel : ''),
        provider: res.provider || '',
        mode: res.mode,
        rawPrompt: text,
        proposedAction: res.proposedAction || null,
        actionStatus: res.mode === 'action' && res.proposedAction ? 'pending' : null,
        createdAt: new Date().toISOString(),
      };

      const afterSessions = workingSessions.map(s =>
        s.id === targetSessionId
          ? { ...s, updatedAt: new Date().toISOString(), messages: [...s.messages, assistantMsg] }
          : s
      );
      persistSessions(afterSessions);
    } catch (err) {
      if (err?.name === 'AbortError' || activeOwnerIdRef.current !== reqOwnerId || requestSeqRef.current !== reqSeq) {
        return;
      }
      console.error('AI Assistant chat error:', err);
      const safeErrorText = t('network.timeoutError');
      const errMsg = {
        id: `msg-${Date.now()}-err`,
        role: 'assistant',
        content: safeErrorText,
        modelUsed: lang === 'bn' ? 'অফলাইন সহায়ক' : 'Offline Assistant',
        provider: 'offline',
        mode: 'answer',
        isError: true,
        retryText: text,
        createdAt: new Date().toISOString(),
      };
      const afterSessions = workingSessions.map(s =>
        s.id === targetSessionId
          ? { ...s, updatedAt: new Date().toISOString(), messages: [...s.messages, errMsg] }
          : s
      );
      persistSessions(afterSessions);
    } finally {
      if (activeOwnerIdRef.current === reqOwnerId && requestSeqRef.current === reqSeq) {
        setIsSending(false);
      }
    }
  };

  const handleConfirmAction = async (msgId, editedAction) => {
    setSavingMsgId(msgId);
    const normalizedType = String(editedAction.type || 'sale').trim().toLowerCase();
    const totalAmt = Number(editedAction.total_amount ?? editedAction.amount) || 0;
    const paidAmt = Number(editedAction.paid_amount) || 0;
    const dueAmt = Math.max(0, totalAmt - paidAmt);
    const items = Array.isArray(editedAction.items) ? editedAction.items : [];
    const summaryTitle = items.length > 0
      ? items.map(it => `${it.item_name} (${it.quantity} ${it.unit})`).join(', ')
      : (editedAction.note || editedAction.item_name || normalizedType);

    try {
      await onExecuteAction({
        type: normalizedType,
        inventoryMode: editedAction.inventoryMode || (editedAction.isNewProduct ? 'NEW_PRODUCT' : null),
        isNewProduct: Boolean(editedAction.isNewProduct),
        title: summaryTitle,
        amount: totalAmt,
        total_amount: totalAmt,
        paid_amount: paidAmt,
        due_amount: dueAmt,
        items,
        quantity: items[0]?.quantity ?? null,
        unit: items[0]?.unit || 'pcs',
        itemName: items[0]?.item_name || editedAction.item_name,
        matchedItem: items[0]?.item_name || editedAction.item_name,
        matchedInventoryId: items[0]?.matchedItemId || editedAction.matchedItemId || null,
        customerName: editedAction.customer_name || (normalizedType === 'expense' ? 'Operating Expense' : 'Walk-in Customer'),
        customerPhone: editedAction.customer_phone || '',
        matchedCustomerId: editedAction.matchedCustomerId || null,
        supplier: editedAction.supplier || '',
        logPurchaseExpense: editedAction.logPurchaseExpense !== false,
        paymentMethod: normalizedType === 'restock' || normalizedType === 'expense'
          ? (editedAction.payment_method === 'Split' || editedAction.payment_method === 'Baki' ? 'Cash' : (editedAction.payment_method || 'Cash'))
          : (paidAmt > 0 && dueAmt > 0 ? 'Split' : (dueAmt > 0 && paidAmt === 0 ? 'Baki' : (editedAction.payment_method || 'Cash'))),
      });

      const updated = sessions.map(s =>
        s.id === activeSessionId
          ? {
              ...s,
              messages: s.messages.map(m =>
                m.id === msgId ? { ...m, actionStatus: 'saved', proposedAction: editedAction } : m
              ),
            }
          : s
      );
      persistSessions(updated);
    } catch (err) {
      console.error('Failed to execute chatbot action:', err);
    } finally {
      setSavingMsgId(null);
    }
  };

  const handleCancelAction = (msgId) => {
    const updated = sessions.map(s =>
      s.id === activeSessionId
        ? {
            ...s,
            messages: s.messages.map(m =>
              m.id === msgId ? { ...m, actionStatus: 'cancelled' } : m
            ),
          }
        : s
    );
    persistSessions(updated);
  };

  // Continuous Manual Start/Stop Voice Recognition (bn-BD / en-US)
  const composerRef = useRef(null);

  useEffect(() => {
    setVoiceLang(lang === 'bn' ? 'bn-BD' : 'en-US');
  }, [lang]);

  const {
    isListening,
    isTranscribing,
    recordingLabel,
    voiceError,
    voiceNotice,
    toggleListening,
  } = useSmartVoice({
    currentText: input,
    onTextChange: setInput,
    speechLang: voiceLang,
    onStopFocus: () => composerRef.current?.focus(),
  });

  const handleToggleVoice = (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    toggleListening(e);
  };

  const greetingName = state?.shopInfo?.name || state?.shopInfo?.proprietor || 'Shopkeeper';

  return (
    <div className="relative glass-panel rounded-2xl md:rounded-3xl shadow-glass border border-slate-200/80 bg-white/90 overflow-hidden flex h-[calc(100dvh-5.75rem)] md:h-[calc(100vh-8.5rem)] min-h-[420px] md:min-h-[560px]">
      {/* Mobile History Slide-Over Drawer Overlay (< md only) */}
      {mobileHistoryOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-white shadow-2xl flex flex-col">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">
                {lang === 'bn' ? 'আগের চ্যাট' : 'History'}
              </span>
              <button
                type="button"
                onClick={() => setMobileHistoryOpen(false)}
                aria-label="Close history"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {sessions.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-400">
                  <MessageSquare className="w-6 h-6 mb-2 opacity-40" />
                  <p className="text-xs font-medium">{t('assistant.noHistory')}</p>
                </div>
              ) : (
                sessions.map((session) => {
                  const isSelected = session.id === activeSessionId;
                  return (
                    <div
                      key={session.id}
                      onClick={() => {
                        setActiveSessionId(session.id);
                        setMobileHistoryOpen(false);
                      }}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs cursor-pointer transition ${
                        isSelected
                          ? 'bg-emerald-50 border border-emerald-200 text-[#054437] font-semibold'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className="w-3.5 h-3.5 shrink-0 text-[#10B981]" />
                        <span className="truncate">{session.title}</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(e, session.id)}
                        title="Delete chat"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Left Collapsible Chat History Sidebar (Desktop >= md untouched) */}
      <aside
        className={`${
          isSidebarOpen ? 'w-64 border-r' : 'w-0 overflow-hidden border-r-0'
        } border-slate-200/80 bg-slate-50/70 flex flex-col transition-all duration-200 shrink-0 hidden md:flex`}
      >
        <div className="p-3.5 border-b border-slate-200/70 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-600 px-1">
            {lang === 'bn' ? 'আগের চ্যাট' : 'History'}
          </span>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            title="Collapse sidebar"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {sessions.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-400">
              <MessageSquare className="w-6 h-6 mb-2 opacity-40" />
              <p className="text-xs font-medium">{t('assistant.noHistory')}</p>
            </div>
          ) : (
            sessions.map((session) => {
              const isSelected = session.id === activeSessionId;
              return (
                <div
                  key={session.id}
                  onClick={() => setActiveSessionId(session.id)}
                  className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs cursor-pointer transition ${
                    isSelected
                      ? 'bg-white border border-brand-200 text-slate-900 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-brand-600' : 'text-slate-400'}`} />
                    <span className="truncate">{session.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteSession(e, session.id)}
                    title="Delete chat"
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-lg text-slate-400 hover:text-coral-600 hover:bg-coral-50 transition"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Split-Pane Right Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white/60">
        {/* Top Bar: Clean Shop Helper Title + Single New Chat */}
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200/80 bg-white/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label="Open chat history"
              className="md:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition shrink-0"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
            {!isSidebarOpen && (
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                title="Open chat history"
                className="hidden md:flex p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <ShopHelperLogo size="md" />
              <h2 className="text-sm font-extrabold text-slate-900 tracking-tight truncate">
                {lang === 'bn' ? 'দোকান হেল্পার' : 'Shop Helper'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="flex items-center gap-1 px-2.5 sm:px-3.5 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold shrink-0 whitespace-nowrap transition-all duration-150 active:scale-[0.97]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="sm:hidden">{lang === 'bn' ? 'নতুন' : 'New'}</span>
            <span className="hidden sm:inline">{t('assistant.newChat')}</span>
          </button>
        </div>

        {/* Main Chat Canvas (Matched to Reference Screenshot 1) */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-4">
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#10B981] via-emerald-400 to-teal-200 text-white flex items-center justify-center shadow-[0_0_36px_rgba(16,185,129,0.35)]">
                <Sparkles className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  {lang === 'bn'
                    ? `হ্যালো ${profile?.owner_name || profile?.shop_name || greetingName}! আমি আপনার দোকান হেল্পার।`
                    : t('assistant.greetingTitle')}
                </h2>
                <p className="text-sm text-slate-500">
                  {t('assistant.greetingSub')}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                {[
                  { label: t('assistant.chip1'), prompt: t('assistant.chip1Prompt') },
                  { label: t('assistant.chip2'), prompt: t('assistant.chip2Prompt') },
                  { label: t('assistant.chip3'), prompt: t('assistant.chip3Prompt') },
                  { label: t('assistant.chip4'), prompt: t('assistant.chip4Prompt') },
                ].map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(chip.prompt)}
                    className="px-3.5 py-2 rounded-full bg-white hover:bg-emerald-50 border border-[#E2EBE7] hover:border-emerald-200 text-xs font-semibold text-slate-700 hover:text-[#059669] shadow-2xs transition"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-5">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && <ShopHelperLogo size="md" className="mt-0.5" />}

                    <div
                      className={`max-w-[85%] min-w-0 break-words rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 ${
                        isUser
                          ? 'bg-brand-500 text-white shadow-xs text-xs sm:text-[13px]'
                          : 'bg-white border border-slate-200/90 shadow-2xs w-full'
                      }`}
                    >
                      {!isUser && msg.modelUsed && (
                        <div className="text-[10px] font-bold text-slate-400 mb-1 flex items-center gap-1.5">
                          <span>{msg.modelUsed}</span>
                        </div>
                      )}

                      {isUser ? (
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      ) : (
                        <>
                          <MarkdownMessage content={msg.content} />
                          {msg.isError && msg.retryText && (
                            <button
                              type="button"
                              disabled={isSending}
                              onClick={() => handleSendMessage(msg.retryText)}
                              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#054437] border border-emerald-200 text-xs font-bold transition"
                            >
                              {t('network.tryAgain')}
                            </button>
                          )}
                          {msg.mode === 'action' && msg.proposedAction && (
                            <ActionConfirmationCard
                              action={msg.proposedAction}
                              rawPrompt={msg.rawPrompt || ''}
                              status={msg.actionStatus || 'pending'}
                              isSaving={savingMsgId === msg.id}
                              inventoryList={state?.inventory || []}
                              bakiList={state?.customersBaki || []}
                              transactions={state?.transactions || []}
                              onConfirm={(edited) => handleConfirmAction(msg.id, edited)}
                              onCancel={() => handleCancelAction(msg.id)}
                            />
                          )}
                        </>
                      )}
                    </div>

                    {isUser && (
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-emerald-200 bg-emerald-50 text-[#054437] flex items-center justify-center shrink-0 mt-0.5">
                        {shopLogoUrl && !shopLogoError ? (
                          <img
                            src={shopLogoUrl}
                            alt={shopDisplayName || 'Shop'}
                            onError={() => setShopLogoError(true)}
                            className="w-full h-full object-cover rounded-full"
                          />
                        ) : shopInitial ? (
                          <span className="text-xs font-extrabold text-[#054437]">
                            {shopInitial}
                          </span>
                        ) : (
                          <Store className="w-4 h-4 text-[#059669]" />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {isSending && (
                <div className="flex items-start gap-3">
                  <ShopHelperLogo size="md" />
                  <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                    <span className="w-3.5 h-3.5 border-2 border-brand-300 border-t-brand-600 rounded-full animate-spin" />
                    <span>{t('assistant.thinking')}</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Composer */}
        <div className="p-3 sm:p-4 border-t border-slate-200/80 bg-white/90">
          {voiceNotice && (
            <div className="max-w-3xl mx-auto mb-2 text-xs font-semibold text-[#054437] bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
              {voiceNotice}
            </div>
          )}
          {voiceError && (
            <div className="max-w-3xl mx-auto mb-2 text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
              {voiceError}
            </div>
          )}
          {(isListening || isTranscribing) && (
            <div className="max-w-3xl mx-auto mb-2 flex items-center gap-2 text-xs font-semibold text-[#054437] px-1">
              {isTranscribing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10B981]" />
                  <span>{lang === 'bn' ? 'লেখা হচ্ছে...' : 'Transcribing...'}</span>
                </>
              ) : (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-pulse" />
                  <span>{recordingLabel || (lang === 'bn' ? 'শুনছি... থামাতে ট্যাপ করুন' : 'Listening... tap to stop')}</span>
                </>
              )}
            </div>
          )}
          <div className="max-w-3xl mx-auto rounded-2xl border border-slate-200 bg-white shadow-xs focus-within:border-[#10B981] transition p-2.5 space-y-2">
            <textarea
              ref={composerRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder={t('assistant.composerPh')}
              className="w-full resize-none bg-transparent text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none px-1"
            />

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isTranscribing}
                  onClick={handleToggleVoice}
                  aria-label={isListening ? t('voice.tapToStop') : t('commandBar.micStart')}
                  title={isListening ? t('voice.tapToStop') : t('commandBar.micStart')}
                  className={`p-2 rounded-xl transition flex items-center justify-center disabled:opacity-60 ${
                    isListening
                      ? 'bg-[#10B981] hover:bg-[#059669] text-white shadow-sm animate-pulse'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {isTranscribing ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
                  ) : isListening ? (
                    <Square className="w-4 h-4" fill="currentColor" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={!input.trim() || isSending}
                  onClick={() => handleSendMessage()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#16B381] disabled:bg-slate-200 text-white disabled:text-slate-400 text-xs font-bold transition shadow-xs"
                >
                  <span>{t('assistant.send')}</span>
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
