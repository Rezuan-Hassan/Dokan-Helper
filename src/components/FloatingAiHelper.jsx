import React, { useState, useEffect, useRef } from 'react';
import {
  MessageCircle,
  Plus,
  X,
  Send,
  Mic,
  Square,
  Loader2,
  Store,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useShopProfile } from '../context/ShopProfileContext';
import { sendAssistantChat } from '../services/dokanApi';
import { useSmartVoice } from '../hooks/useSmartVoice';
import ShopHelperLogo from './ShopHelperLogo';
import { MarkdownMessage, ActionConfirmationCard } from './SmartAssistantChat';

function readStoredSessions(key, useSession) {
  try {
    const store = useSession ? sessionStorage : localStorage;
    const raw = store.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function FloatingAiHelper({
  currentTab,
  isModalOpen = false,
  user = null,
  state = {},
  onExecuteAction,
}) {
  const { t, lang } = useLanguage();
  const { profile } = useShopProfile();

  const [isOpen, setIsOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [savingMsgId, setSavingMsgId] = useState(null);
  const [shopLogoError, setShopLogoError] = useState(false);

  const activeOwnerId = user?.id || 'demo';
  const isAuthedUser = Boolean(user?.id);
  const storageKey = isAuthedUser ? `dokan_chats_${user.id}` : 'dokan_chats_demo';

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const activeOwnerIdRef = useRef(activeOwnerId);
  const abortControllerRef = useRef(null);
  const requestSeqRef = useRef(0);

  const shopLogoUrl = profile?.logo_url || '';
  const shopDisplayName = String(profile?.shop_name || state?.shopInfo?.name || '').trim();
  const ownerDisplayName = String(
    profile?.owner_name || profile?.shop_name || state?.shopInfo?.name || ''
  ).trim();
  const shopInitial = shopDisplayName ? shopDisplayName.charAt(0).toUpperCase() : '';

  useEffect(() => {
    setShopLogoError(false);
  }, [shopLogoUrl]);

  // Reset & reload scoped sessions whenever account switches
  useEffect(() => {
    activeOwnerIdRef.current = activeOwnerId;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    requestSeqRef.current += 1;
    setIsSending(false);
    setSavingMsgId(null);
    setInput('');

    const next = readStoredSessions(storageKey, !isAuthedUser);
    setSessions(next);
    setActiveSessionId(next[0]?.id || null);
  }, [activeOwnerId, storageKey, isAuthedUser]);

  // Real-time sync when full Shop Helper page updates chats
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

  // Auto-close mini chat if user navigates to full Shop Helper page or opens a full-screen modal
  useEffect(() => {
    if (currentTab === 'ai-assistant' || isModalOpen) {
      setIsOpen(false);
    }
  }, [currentTab, isModalOpen]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const messages = activeSession?.messages || [];

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isSending, isOpen]);

  const persistSessions = (nextSessions) => {
    setSessions(nextSessions);
    try {
      const store = isAuthedUser ? localStorage : sessionStorage;
      store.setItem(storageKey, JSON.stringify(nextSessions));
      window.dispatchEvent(new CustomEvent('dokan-chats-updated', { detail: { storageKey } }));
    } catch {
      // ignore storage quota errors
    }
  };

  const {
    isListening,
    isTranscribing,
    voiceError,
    toggleListening,
  } = useSmartVoice({
    currentText: input,
    onTextChange: setInput,
    speechLang: lang === 'bn' ? 'bn-BD' : 'en-US',
    onStopFocus: () => inputRef.current?.focus(),
  });

  const handleNewChat = () => {
    setActiveSessionId(null);
    setInput('');
    inputRef.current?.focus();
  };

  const handleSendMessage = async (textOverride) => {
    const text = (textOverride !== undefined ? textOverride : input).trim();
    if (!text || isSending) return;

    setInput('');
    setIsSending(true);

    const reqOwnerId = activeOwnerIdRef.current;
    const reqSeq = ++requestSeqRef.current;
    if (abortControllerRef.current) abortControllerRef.current.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const userMsg = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const currentSessions = readStoredSessions(storageKey, !isAuthedUser);
    let targetSessionId = activeSessionId;
    let workingSessions = [...currentSessions];

    if (!targetSessionId || !workingSessions.some((s) => s.id === targetSessionId)) {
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
      workingSessions = workingSessions.map((s) =>
        s.id === targetSessionId
          ? { ...s, updatedAt: new Date().toISOString(), messages: [...s.messages, userMsg] }
          : s
      );
    }
    persistSessions(workingSessions);

    const historyForApi = (
      workingSessions.find((s) => s.id === targetSessionId)?.messages || []
    )
      .slice(0, -1)
      .slice(-6);

    try {
      const res = await sendAssistantChat({
        message: text,
        history: historyForApi,
        state,
        shopProfile: profile,
        lang,
        signal: controller.signal,
      });

      if (activeOwnerIdRef.current !== reqOwnerId || requestSeqRef.current !== reqSeq) return;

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

      const afterSessions = workingSessions.map((s) =>
        s.id === targetSessionId
          ? { ...s, updatedAt: new Date().toISOString(), messages: [...s.messages, assistantMsg] }
          : s
      );
      persistSessions(afterSessions);
    } catch (err) {
      if (
        err?.name === 'AbortError' ||
        activeOwnerIdRef.current !== reqOwnerId ||
        requestSeqRef.current !== reqSeq
      ) {
        return;
      }
      const errMsg = {
        id: `msg-${Date.now()}-err`,
        role: 'assistant',
        content: t('network.timeoutError'),
        modelUsed: lang === 'bn' ? 'অফলাইন সহায়ক' : 'Offline Assistant',
        provider: 'offline',
        mode: 'answer',
        isError: true,
        retryText: text,
        createdAt: new Date().toISOString(),
      };
      const afterSessions = workingSessions.map((s) =>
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
    if (!onExecuteAction) return;
    setSavingMsgId(msgId);
    const normalizedType = String(editedAction.type || 'sale').trim().toLowerCase();
    const totalAmt = Number(editedAction.total_amount ?? editedAction.amount) || 0;
    const paidAmt = Number(editedAction.paid_amount) || 0;
    const dueAmt = Math.max(0, totalAmt - paidAmt);
    const items = Array.isArray(editedAction.items) ? editedAction.items : [];
    const summaryTitle =
      items.length > 0
        ? items.map((it) => `${it.item_name} (${it.quantity} ${it.unit})`).join(', ')
        : editedAction.note || editedAction.item_name || normalizedType;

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
        customerName:
          editedAction.customer_name ||
          (normalizedType === 'expense' ? 'Operating Expense' : 'Walk-in Customer'),
        customerPhone: editedAction.customer_phone || '',
        matchedCustomerId: editedAction.matchedCustomerId || null,
        supplier: editedAction.supplier || '',
        logPurchaseExpense: editedAction.logPurchaseExpense !== false,
        paymentMethod:
          normalizedType === 'restock' || normalizedType === 'expense'
            ? editedAction.payment_method === 'Split' || editedAction.payment_method === 'Baki'
              ? 'Cash'
              : editedAction.payment_method || 'Cash'
            : paidAmt > 0 && dueAmt > 0
            ? 'Split'
            : dueAmt > 0 && paidAmt === 0
            ? 'Baki'
            : editedAction.payment_method || 'Cash',
      });

      const updated = sessions.map((s) =>
        s.id === activeSessionId
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === msgId
                  ? { ...m, actionStatus: 'saved', proposedAction: editedAction }
                  : m
              ),
            }
          : s
      );
      persistSessions(updated);
    } catch (err) {
      console.error('Mini chat action save failed:', err);
    } finally {
      setSavingMsgId(null);
    }
  };

  const handleCancelAction = (msgId) => {
    const updated = sessions.map((s) =>
      s.id === activeSessionId
        ? {
            ...s,
            messages: s.messages.map((m) =>
              m.id === msgId ? { ...m, actionStatus: 'cancelled' } : m
            ),
          }
        : s
    );
    persistSessions(updated);
  };

  // Always hide on Shop Helper page itself or while any modal is open
  if (currentTab === 'ai-assistant' || isModalOpen) return null;

  const shortLabel = lang === 'bn' ? 'সাহায্য?' : 'Ask Helper';

  return (
    <div className="fixed bottom-5 right-4 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end gap-3 print:hidden">
      {/* Compact Floating Mini Chat Window (no history sidebar, synced to Shop Helper History) */}
      {isOpen && (
        <div
          role="dialog"
          aria-label={lang === 'bn' ? 'দোকান হেল্পার মিনি চ্যাট' : 'Shop Helper Mini Chat'}
          className="w-[calc(100vw-2rem)] max-w-[360px] h-[440px] max-h-[65dvh] rounded-2xl shadow-2xl border border-emerald-100 bg-white flex flex-col overflow-hidden animate-fade-in-up"
        >
          {/* Header */}
          <div className="px-3.5 py-2.5 bg-[#054437] text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <ShopHelperLogo size="sm" />
              <div className="min-w-0">
                <div className="text-xs font-extrabold leading-tight truncate">
                  {lang === 'bn' ? 'দোকান হেল্পার' : 'Shop Helper'}
                </div>
                <div className="text-[10px] text-emerald-200/80 leading-tight truncate">
                  {lang === 'bn' ? 'সাথে সাথে সাহায্য নিন' : 'Instant shop assistant'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleNewChat}
                title={t('assistant.newChat')}
                aria-label={t('assistant.newChat')}
                className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/15 transition"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/15 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Body */}
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3 bg-[#F4F7F6]/60">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2.5">
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#10B981] to-teal-300 text-white flex items-center justify-center shadow-sm">
                  <Sparkles className="w-5 h-5" />
                </div>
                <p className="text-xs font-bold text-slate-800 leading-snug">
                  {lang === 'bn'
                    ? `হ্যালো ${ownerDisplayName || 'দোকানদার'}! আমি আপনার দোকান হেল্পার।`
                    : t('assistant.greetingTitle')}
                </p>
                <p className="text-[11px] text-slate-500 leading-snug">
                  {t('assistant.greetingSub')}
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && <ShopHelperLogo size="sm" className="mt-0.5 shrink-0" />}
                    <div
                      className={`max-w-[82%] min-w-0 break-words rounded-2xl px-3 py-2 text-xs ${
                        isUser
                          ? 'bg-[#10B981] text-white'
                          : 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                      }`}
                    >
                      {!isUser && msg.modelUsed && (
                        <div className="text-[9px] font-bold text-slate-400 mb-0.5">
                          {msg.modelUsed}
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
                              className="mt-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#054437] border border-emerald-200 text-[10px] font-bold transition"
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
                      <div className="w-6 h-6 rounded-full overflow-hidden border border-emerald-200 bg-emerald-50 text-[#054437] flex items-center justify-center shrink-0 mt-0.5">
                        {shopLogoUrl && !shopLogoError ? (
                          <img
                            src={shopLogoUrl}
                            alt={shopDisplayName || 'Shop'}
                            onError={() => setShopLogoError(true)}
                            className="w-full h-full object-cover rounded-full"
                          />
                        ) : shopInitial ? (
                          <span className="text-[10px] font-extrabold">{shopInitial}</span>
                        ) : (
                          <Store className="w-3 h-3 text-[#059669]" />
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {isSending && (
              <div className="flex items-start gap-2">
                <ShopHelperLogo size="sm" className="shrink-0" />
                <div className="bg-white border border-slate-200 rounded-2xl px-3 py-2 text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin text-[#10B981]" />
                  <span>{t('assistant.thinking')}</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer Footer */}
          <div className="p-2.5 border-t border-slate-200 bg-white shrink-0 space-y-1.5">
            {voiceError && (
              <div className="text-[10px] text-rose-600 bg-rose-50 border border-rose-200 px-2 py-1 rounded-lg">
                {voiceError}
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={
                  lang === 'bn' ? 'প্রশ্ন বা লেনদেন লিখুন...' : 'Ask or log a sale...'
                }
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#F4F7F6] border border-[#E2EBE7] text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#10B981]"
              />
              <button
                type="button"
                disabled={isTranscribing}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleListening(e);
                }}
                title={isListening ? t('voice.tapToStop') : t('commandBar.micStart')}
                aria-label={isListening ? t('voice.tapToStop') : t('commandBar.micStart')}
                className={`p-2 rounded-xl transition shrink-0 ${
                  isListening
                    ? 'bg-[#10B981] text-white animate-pulse'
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
                aria-label={t('assistant.send')}
                className="p-2 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:bg-slate-200 text-white disabled:text-slate-400 transition shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={t('floatingHelper.ariaLabel')}
        aria-expanded={isOpen}
        title={shortLabel}
        className="group h-12 min-w-12 px-0 sm:px-4 rounded-full bg-[#054437] hover:bg-[#10B981] text-white border border-emerald-400/40 shadow-[0_8px_22px_rgba(5,68,55,0.28)] hover:shadow-md flex items-center justify-center gap-2 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97]"
      >
        {isOpen ? (
          <X className="w-5 h-5 text-emerald-200 group-hover:text-white transition-colors shrink-0" />
        ) : (
          <MessageCircle className="w-5 h-5 text-emerald-300 group-hover:text-white transition-colors shrink-0" />
        )}
        <span className="hidden sm:inline text-xs font-bold tracking-tight whitespace-nowrap">
          {isOpen ? (lang === 'bn' ? 'বন্ধ' : 'Close') : shortLabel}
        </span>
      </button>
    </div>
  );
}
