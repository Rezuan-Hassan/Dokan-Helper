import React, { useState, useEffect, useRef } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import CommandBar from './components/CommandBar';
import HitlConfirmationModal from './components/HitlConfirmationModal';
import BulkPhotoImporter from './components/BulkPhotoImporter';
import CashMemoModal from './components/CashMemoModal';
import DashboardView from './components/DashboardView';
import InventoryView from './components/InventoryView';
import BakiView from './components/BakiView';
import TransactionsView from './components/TransactionsView';
import RevenueView from './components/RevenueView';
import SmartAssistantChat from './components/SmartAssistantChat';
import LandingPage from './components/LandingPage';
import DocsView from './components/DocsView';
import AuthView from './components/AuthView';
import Toast from './components/Toast';
import FloatingAiHelper from './components/FloatingAiHelper';
import ShopProfile from './components/ShopProfile';
import SellProduct from './components/SellProduct';
import ErrorBoundary from './components/ErrorBoundary';
import { useLanguage } from './i18n/LanguageContext';
import { useLocalize } from './context/DynamicTranslationContext';
import { ShopProfileProvider } from './context/ShopProfileContext';
import { usePwaInstall } from './hooks/usePwaInstall';
import BrandLogo from './components/BrandLogo';

import { supabase, isSupabaseConfigured } from './lib/supabase';
import { loadDemoState, resetDemoState } from './services/demoData';
import {
  createEmptyDokanState,
  fetchDokanState,
  clearCachedDokanState,
  parseVoiceOrTextCommand,
  scanReceiptWithGemini,
  confirmTransaction,
  importBulkRows,
  markBakiPaid,
  collectDuePayment,
  updateCustomerPhone,
  deleteCustomerDue,
  updateInventoryStock,
  adjustInventoryStock,
  deleteTransactionWithRollback,
  addInventoryItem,
  formatTaka
} from './services/dokanApi';

export default function App() {
  const { t, lang } = useLanguage();
  const { registerTexts, registerProducts } = useLocalize();
  const {
    canShowInstall,
    showIosGuide,
    setShowIosGuide,
    promptInstall,
  } = usePwaInstall();
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState('synced');

  const [state, setState] = useState(() => {
    if (typeof window !== 'undefined') {
      return loadDemoState();
    }
    return createEmptyDokanState();
  });
  const [currentTab, setCurrentTab] = useState(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/docs') {
      return 'docs';
    }
    return 'dashboard';
  });
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState(0);
  const toastTimerRef = useRef(null);
  const [guestView, setGuestView] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname;
      if (p === '/welcome') return 'landing';
      if (p === '/login') return 'login';
    }
    return 'demo';
  }); // 'demo' | 'landing' | 'login' | 'signup'
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // AI & Confirmation Modals
  const [isProcessingCommand, setIsProcessingCommand] = useState(false);
  const [parsedHitlData, setParsedHitlData] = useState(null);
  const [isHitlModalOpen, setIsHitlModalOpen] = useState(false);

  // Bulk Photo Importer Modal
  const [isBulkImporterOpen, setIsBulkImporterOpen] = useState(false);
  const [bulkImporterMode, setBulkImporterMode] = useState('auto');

  // Shareable Digital Cash Memo Modal
  const [cashMemoTx, setCashMemoTx] = useState(null);

  const navigateGuestRoute = (nextView, tabOverride = null) => {
    setGuestView(nextView);
    setCurrentTab(tabOverride || 'dashboard');
    if (typeof window !== 'undefined') {
      const pathMap = {
        landing: '/welcome',
        login: '/login',
        signup: '/login',
        demo: '/',
      };
      const targetPath = pathMap[nextView] || '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    }
  };

  const handleTabChange = (tabId) => {
    setCurrentTab(tabId);
    if (!user && tabId !== 'docs') {
      setGuestView('demo');
    }
    if (typeof window !== 'undefined') {
      const targetPath = tabId === 'docs' ? '/docs' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      const p = window.location.pathname;
      if (p === '/docs') {
        setCurrentTab('docs');
      } else if (p === '/welcome') {
        setCurrentTab('dashboard');
        setGuestView('landing');
      } else if (p === '/login') {
        setCurrentTab('dashboard');
        setGuestView('login');
      } else {
        setCurrentTab('dashboard');
        setGuestView('demo');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const activeUserIdRef = useRef(null);
  const loadedForUserIdRef = useRef(null);

  // Initialize Supabase Auth Session & Listener (resilient to tab-resume TOKEN_REFRESHED)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      const initialUser = session?.user || null;
      activeUserIdRef.current = initialUser?.id || null;
      setUser(initialUser);
      setAuthLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const nextUser = session?.user || null;
      const nextId = nextUser?.id || null;

      // Never unmount or clear data on background token refreshes or duplicate SIGNED_IN for same user
      if (
        event === 'TOKEN_REFRESHED' ||
        ((event === 'SIGNED_IN' || event === 'USER_UPDATED') &&
          nextId &&
          activeUserIdRef.current === nextId)
      ) {
        return;
      }

      activeUserIdRef.current = nextId;
      setUser(nextUser);

      // Immediately purge transient modals/data on any account change (logout, login, switch)
      setParsedHitlData(null);
      setIsHitlModalOpen(false);
      setCashMemoTx(null);
      setIsBulkImporterOpen(false);
      setToast(null);

      if (event === 'SIGNED_OUT' || (!nextUser && event !== 'INITIAL_SESSION')) {
        loadedForUserIdRef.current = null;
        setState(loadDemoState());
      } else if (nextId && loadedForUserIdRef.current && loadedForUserIdRef.current !== nextId) {
        loadedForUserIdRef.current = null;
        setState(createEmptyDokanState());
      }
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  // Fetch user's live shop data strictly when user.id changes (never on tab refocus)
  const currentUserId = user?.id || null;
  useEffect(() => {
    if (!currentUserId) {
      setState(loadDemoState());
      return;
    }
    if (typeof window !== 'undefined' && (window.location.pathname === '/login' || window.location.pathname === '/welcome')) {
      window.history.replaceState(null, '', '/');
    }
    let mounted = true;
    const isInitialLoadForUser = loadedForUserIdRef.current !== currentUserId;
    if (isInitialLoadForUser) {
      setDataLoading(true);
    }
    fetchDokanState(user)
      .then(({ state: loadedState, syncStatus: status }) => {
        if (!mounted) return;
        loadedForUserIdRef.current = currentUserId;
        setState(loadedState);
        setSyncStatus(status);
      })
      .finally(() => {
        if (mounted && isInitialLoadForUser) setDataLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [currentUserId]);

  // Pre-warm Layer 2 AI batch translation for all dynamic shop records when data or language changes
  useEffect(() => {
    const personTexts = [];
    const productTexts = [];
    if (state?.shopInfo?.name) personTexts.push(state.shopInfo.name);
    if (state?.shopInfo?.proprietor) personTexts.push(state.shopInfo.proprietor);
    (state?.inventory || []).forEach((item) => {
      if (item?.name) productTexts.push(item.name);
      if (item?.category) personTexts.push(item.category);
    });
    (state?.customersBaki || []).forEach((cust) => {
      if (cust?.customerName) personTexts.push(cust.customerName);
      if (cust?.address) personTexts.push(cust.address);
      if (cust?.itemsNote) personTexts.push(cust.itemsNote);
    });
    (state?.transactions || []).slice(0, 60).forEach((tx) => {
      if (tx?.itemName) productTexts.push(tx.itemName);
      if (tx?.description) personTexts.push(tx.description);
      if (tx?.customer) personTexts.push(tx.customer);
      if (Array.isArray(tx?.items)) {
        tx.items.forEach((it) => {
          if (it?.item_name) productTexts.push(it.item_name);
        });
      }
    });
    if (productTexts.length > 0) {
      registerProducts(productTexts);
    }
    if (personTexts.length > 0) {
      registerTexts(personTexts);
    }
  }, [state, lang, registerTexts, registerProducts]);

  const showToast = (message, type = 'success', extra = {}) => {
    setToast({ message, type, ...extra });
    if (type === 'success') {
      setLastSavedAt(Date.now());
    }
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 2200);
  };

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    clearCachedDokanState(user?.id);
    setParsedHitlData(null);
    setIsHitlModalOpen(false);
    setCashMemoTx(null);
    setIsBulkImporterOpen(false);
    setUser(null);
    setState(loadDemoState());
    navigateGuestRoute('landing');
    showToast(t('toast.signedOut'), 'info');
  };

  const handleResetDemo = () => {
    const fresh = resetDemoState();
    setState(fresh);
    showToast(
      lang === 'bn' ? 'ডেমো দোকান রিসেট করা হয়েছে' : 'Demo store reset to initial state',
      'info'
    );
  };

  const handleCommandSubmit = async (queryText) => {
    setIsProcessingCommand(true);
    try {
      const result = await parseVoiceOrTextCommand(queryText, state);
      setParsedHitlData(result);
      setIsHitlModalOpen(true);
    } catch (err) {
      console.error(err);
      showToast('Could not parse command. Please check input.', 'error');
    } finally {
      setIsProcessingCommand(false);
    }
  };

  const handleUploadReceiptImage = async (base64Data, mimeType) => {
    setIsProcessingCommand(true);
    try {
      showToast(lang === 'bn' ? 'মেমো স্ক্যান হচ্ছে...' : 'Scanning memo with AI Vision...', 'info');
      const scanRes = await scanReceiptWithGemini(base64Data, mimeType);
      const scannedItems = (Array.isArray(scanRes.lineItems) ? scanRes.lineItems : []).map((it) => {
        const qty = Number(it.quantity ?? it.qty) || 1;
        const unitPrice = Number(it.unitPrice) || 0;
        const lineTotal = Number(it.total) > 0 ? Number(it.total) : Math.round(qty * unitPrice * 100) / 100;
        return {
          matchedItemId: null,
          item_name: it.name || 'Item',
          quantity: qty,
          unit: it.unit || 'pcs',
          buy_price: 0,
          sell_price: unitPrice,
          unit_price: unitPrice,
          line_total: lineTotal,
        };
      });
      const primaryItem = scannedItems[0];
      const summaryItemsStr = scannedItems
        .map((it) => `${it.item_name} (${it.quantity} ${it.unit})`)
        .join(', ');
      const dynamicSummary = summaryItemsStr
        ? `${lang === 'bn' ? 'মেমো স্ক্যান' : 'Memo Scan'}: ${summaryItemsStr}`
        : (lang === 'bn' ? 'মেমো স্ক্যান' : 'Memo Scan');
      const totalAmt = Number(scanRes.totalAmount) || 0;
      const paidAmt =
        scanRes.paidAmount !== undefined && scanRes.paidAmount !== null
          ? Number(scanRes.paidAmount)
          : totalAmt;
      const dueAmt =
        scanRes.dueAmount !== undefined && scanRes.dueAmount !== null
          ? Number(scanRes.dueAmount)
          : Math.max(0, totalAmt - paidAmt);

      setParsedHitlData({
        rawPrompt: dynamicSummary,
        provider: scanRes.provider || scanRes.source || 'Gemini 3.5 Flash-Lite',
        source: scanRes.source || 'Gemini 3.5 Flash-Lite',
        parsed: {
          isReceiptScan: true,
          type: scanRes.transactionType || 'sale',
          title: dynamicSummary,
          items: scannedItems,
          amount: totalAmt,
          total_amount: totalAmt,
          paid_amount: paidAmt,
          due_amount: dueAmt,
          quantity: primaryItem?.quantity ?? null,
          unit: primaryItem?.unit || 'pcs',
          matchedItem: primaryItem?.item_name || null,
          customerName: scanRes.customerName || (scanRes.transactionType === 'expense' ? scanRes.vendor || 'Supplier' : ''),
          category: scanRes.category || (scanRes.transactionType === 'expense' ? 'Inventory Restock' : 'Counter Sales'),
          paymentMethod: dueAmt > 0 && paidAmt > 0 ? 'Split' : (dueAmt > 0 && paidAmt === 0 ? 'Baki' : 'Cash'),
          confidence: scanRes.confidence || 99,
          reasoning: scanRes.note || dynamicSummary,
        }
      });
      setIsHitlModalOpen(true);
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Failed to process receipt image', 'error');
    } finally {
      setIsProcessingCommand(false);
    }
  };

  const handleTriggerReceiptScan = (mode = 'auto') => {
    setBulkImporterMode(mode || 'auto');
    setIsBulkImporterOpen(true);
  };

  const handleApproveBulkImport = async ({ mode, rows, logRestockExpense }) => {
    const res = await importBulkRows({ mode, rows, logRestockExpense }, state, user?.id);
    setState({ ...res.state });
    setSyncStatus('synced');
    showToast(t('toast.importedRows', { count: res.importedCount }), 'success');
  };

  const handleConfirmHitl = async (finalTxData) => {
    try {
      const res = await confirmTransaction(finalTxData, state, user?.id);
      setState({ ...res.state });
      setSyncStatus('synced');
      setIsHitlModalOpen(false);
      setParsedHitlData(null);
      const memoExtra =
        res.transaction && ['sale', 'baki', 'baki_payment'].includes(res.transaction.type)
          ? { actionLabel: t('toast.viewCashMemo'), onAction: () => setCashMemoTx(res.transaction) }
          : {};
      showToast(res.message, 'success', memoExtra);
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Failed to commit transaction to Supabase', 'error');
    }
  };

  const handleMarkPaid = async (bakiId) => {
    try {
      const res = await markBakiPaid(bakiId, state, user?.id);
      setState({ ...res.state });
      setSyncStatus('synced');
      showToast(res.message, 'success');
    } catch (err) {
      console.error(err);
      showToast('Error processing payment', 'error');
    }
  };

  const handleCollectDue = async (collectData) => {
    const res = await collectDuePayment(collectData, state, user?.id);
    setState({ ...res.state });
    setSyncStatus('synced');
    showToast(res.message, 'success');
    return res;
  };

  const handleUpdateCustomerPhone = async (customerId, phone) => {
    try {
      const freshState = await updateCustomerPhone(customerId, phone, user?.id, state);
      setState({ ...freshState });
      setSyncStatus('synced');
      showToast(t('toast.phoneUpdated'), 'success');
    } catch (err) {
      console.error(err);
      showToast('Failed to update phone number', 'error');
    }
  };

  const handleDeleteDue = async (customerId) => {
    try {
      const freshState = await deleteCustomerDue(customerId, user?.id, state);
      setState({ ...freshState });
      setSyncStatus('synced');
      showToast(lang === 'bn' ? 'বাকি মুছে ফেলা হয়েছে' : 'Due deleted', 'success');
    } catch (err) {
      console.error(err);
      showToast(lang === 'bn' ? 'বাকি মুছতে সমস্যা হয়েছে' : 'Failed to delete due', 'error');
    }
  };

  const handleUpdateStock = async (itemOrId, newStockCount, options = null) => {
    try {
      const freshState =
        options && typeof itemOrId === 'object' && itemOrId?.id
          ? await adjustInventoryStock(itemOrId, newStockCount, options, user?.id, state)
          : await updateInventoryStock(
              typeof itemOrId === 'object' ? itemOrId?.id : itemOrId,
              newStockCount,
              user?.id,
              state
            );
      setState({ ...freshState });
      setSyncStatus('synced');
      if (options?.delta > 0 && options?.recordExpense && Number(options?.purchaseCost) > 0) {
        showToast(
          lang === 'bn'
            ? 'স্টক ও ক্রয় খরচ উভয়ই আপডেট হয়েছে'
            : 'Stock updated and purchase expense recorded',
          'success'
        );
      } else if (options?.delta < 0 && options?.decreaseMode === 'cash_sale') {
        showToast(
          lang === 'bn'
            ? 'স্টক কমেছে ও ক্যাশ বিক্রি যুক্ত হয়েছে'
            : 'Stock reduced and cash sale recorded',
          'success'
        );
      } else if (options?.priceChanged) {
        showToast(
          lang === 'bn'
            ? 'স্টক ও দাম আপডেট হয়েছে'
            : 'Stock and price updated',
          'success'
        );
      } else {
        showToast(t('toast.stockUpdated'));
      }
    } catch (err) {
      console.error(err);
      showToast('Failed to update stock', 'error');
    }
  };

  const handleDeleteTransaction = async (txId) => {
    try {
      const res = await deleteTransactionWithRollback(txId, state, user?.id);
      if (res?.state) {
        setState({ ...res.state });
      }
      setSyncStatus('synced');
      showToast(
        lang === 'bn'
          ? 'লেনদেন মুছে ফেলা হয়েছে ও হিসাব সমন্বয় হয়েছে'
          : 'Transaction deleted and ledger synchronized',
        'success'
      );
    } catch (err) {
      console.error(err);
      showToast(
        lang === 'bn' ? 'লেনদেন মুছতে সমস্যা হয়েছে' : 'Failed to delete transaction',
        'error'
      );
    }
  };

  const handleAddInventoryItem = async (itemData) => {
    try {
      const freshState = await addInventoryItem(itemData, user?.id, state);
      setState({ ...freshState });
      setSyncStatus('synced');
      showToast(t('toast.productAdded', { name: itemData.name }));
    } catch (err) {
      console.error(err);
      showToast('Failed to add product', 'error');
    }
  };

  const handleAddNewBaki = async (newBakiData) => {
    try {
      const res = await confirmTransaction(newBakiData, state, user?.id);
      setState({ ...res.state });
      setSyncStatus('synced');
      showToast(`Recorded due of ${formatTaka(newBakiData.amount)} for ${newBakiData.customerName}`, 'info');
    } catch (err) {
      console.error(err);
      showToast('Failed to record due', 'error');
    }
  };

  // PUBLIC & AUTHENTICATED ROUTE: /docs is always accessible
  if (currentTab === 'docs') {
    return (
      <div className="min-h-screen bg-[#F4F7F6] text-slate-800 font-sans p-4 sm:p-6 lg:p-8">
        <DocsView
          state={user ? state : null}
          user={user}
          onNavigateTab={(tab) => handleTabChange(tab)}
        />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </div>
    );
  }

  // Loading session check
  if (authLoading) {
    return (
      <div className="min-h-screen bg-cream-100 flex flex-col items-center justify-center p-4 font-sans">
        <div className="w-8 h-8 border-3 border-brand-200 border-t-brand-600 rounded-full animate-spin mb-3" />
        <p className="text-xs font-medium text-slate-500">{t('cloudSynced')}...</p>
      </div>
    );
  }

  // GUEST ROUTES (/welcome -> Landing Page, /login -> AuthView, / -> Direct Demo Mode)
  const isDemoMode = !user;
  if (isDemoMode && guestView === 'landing') {
    return (
      <LandingPage
        onOpenAuth={(mode) => navigateGuestRoute(mode === 'signup' ? 'signup' : 'login')}
        onOpenDocs={() => handleTabChange('docs')}
        onOpenDemo={() => navigateGuestRoute('demo')}
        canInstallApp={canShowInstall}
        onInstallApp={async () => {
          const outcome = await promptInstall();
          if (outcome === 'accepted') {
            showToast(t('pwa.installedToast'), 'success');
          }
        }}
      />
    );
  }

  if (isDemoMode && (guestView === 'login' || guestView === 'signup')) {
    return (
      <AuthView
        initialMode={guestView}
        onBack={() => navigateGuestRoute('landing')}
        onTryDemo={() => navigateGuestRoute('demo')}
        onAuthSuccess={(authedUser) => {
          setUser(authedUser);
          navigateGuestRoute('demo');
        }}
      />
    );
  }

  return (
    <ShopProfileProvider user={user} isDemoMode={isDemoMode}>
      <div className="min-h-screen bg-[#F4F7F6] text-slate-800 flex font-sans overflow-x-hidden">
        {/* Sidebar */}
        <Sidebar
          currentTab={currentTab}
          setCurrentTab={handleTabChange}
          isMobileOpen={isMobileOpen}
          setIsMobileOpen={setIsMobileOpen}
          isDemoMode={isDemoMode}
          onSignOut={isDemoMode ? () => navigateGuestRoute('login') : handleSignOut}
          state={state}
          canInstallApp={canShowInstall}
          onInstallApp={async () => {
            const outcome = await promptInstall();
            if (outcome === 'accepted') {
              showToast(t('pwa.installedToast'), 'success');
            }
          }}
        />

        {/* Main App Content Area */}
        <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
          {/* Header */}
          <Header
            currentTab={currentTab}
            setIsMobileOpen={setIsMobileOpen}
            onSignOut={isDemoMode ? null : handleSignOut}
            shopInfo={state.shopInfo}
            userEmail={user?.email}
            syncStatus={syncStatus}
            inventory={state.inventory}
            customers={state.customersBaki}
            onNavigateTab={handleTabChange}
            isDemoMode={isDemoMode}
            onGoMainSite={() => navigateGuestRoute('landing')}
            onResetDemo={handleResetDemo}
            onOpenDocs={() => handleTabChange('docs')}
            onOpenLogin={() => navigateGuestRoute('login')}
            lastSavedAt={lastSavedAt}
            canInstallApp={canShowInstall}
            onInstallApp={async () => {
              const outcome = await promptInstall();
              if (outcome === 'accepted') {
                showToast(t('pwa.installedToast'), 'success');
              }
            }}
          />

        {/* Offline Banner (only shown when disconnected) */}
        {!isOnline && (
          <div className="bg-amber-500 text-white text-xs font-semibold px-4 py-2 text-center shadow-xs">
            {t('network.offlineBanner')}
          </div>
        )}

        {/* Content Container (generous mobile bottom clearance so floating helper never blocks Quick Sell tiles) */}
        <main className="flex-1 p-3 pb-28 sm:p-6 sm:pb-24 lg:p-8 lg:pb-24 space-y-5 sm:space-y-6 max-w-7xl w-full min-w-0 mx-auto overflow-x-hidden">
          {/* AI Command Bar (shown only on Home/Dashboard, Inventory, and Dues — hidden on Shop Helper, Sell POS, History & Summary) */}
          {currentTab !== 'ai-assistant' &&
            currentTab !== 'sell' &&
            currentTab !== 'transactions' &&
            currentTab !== 'revenue' && (
            <section>
              <CommandBar
                onCommandSubmit={handleCommandSubmit}
                onTriggerReceiptScan={handleTriggerReceiptScan}
                onUploadReceiptImage={handleUploadReceiptImage}
                isProcessing={isProcessingCommand}
                isDemoMode={isDemoMode}
                userId={user?.id || null}
              />
            </section>
          )}

          {dataLoading ? (
            <div className="glass-panel rounded-3xl p-12 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-7 h-7 border-3 border-brand-200 border-t-brand-600 rounded-full animate-spin" />
              <p className="text-xs font-medium text-slate-500">{t('cloudSynced')}...</p>
            </div>
          ) : (
            <ErrorBoundary resetKeys={[currentTab, lang]}>
              {currentTab === 'dashboard' && (
                <DashboardView
                  state={state}
                  onNavigateTab={handleTabChange}
                  onNotify={showToast}
                  onQuickCheckout={(checkoutData) => {
                    setParsedHitlData(checkoutData);
                    setIsHitlModalOpen(true);
                  }}
                />
              )}

              {currentTab === 'sell' && (
                <SellProduct
                  state={state}
                  user={user}
                  onStateUpdated={(nextState) => {
                    setState({ ...nextState });
                    setSyncStatus('synced');
                  }}
                  onViewCashMemo={(tx) => setCashMemoTx(tx)}
                  onNotify={showToast}
                />
              )}

              {currentTab === 'ai-assistant' && (
                <SmartAssistantChat
                  user={user}
                  state={state}
                  onExecuteAction={async (txData) => {
                    const res = await confirmTransaction(txData, state, user?.id);
                    setState({ ...res.state });
                    setSyncStatus('synced');
                    const memoExtra =
                      res.transaction && ['sale', 'baki', 'baki_payment'].includes(res.transaction.type)
                        ? { actionLabel: t('toast.viewCashMemo'), onAction: () => setCashMemoTx(res.transaction) }
                        : {};
                    showToast(res.message, 'success', memoExtra);
                  }}
                />
              )}

              {currentTab === 'inventory' && (
                <InventoryView
                  state={state}
                  onUpdateStock={handleUpdateStock}
                  onAddItem={handleAddInventoryItem}
                  onOpenBulkImporter={handleTriggerReceiptScan}
                />
              )}

              {currentTab === 'baki' && (
                <BakiView
                  state={state}
                  onMarkPaid={handleMarkPaid}
                  onCollectDue={handleCollectDue}
                  onAddNewBaki={handleAddNewBaki}
                  onOpenBulkImporter={handleTriggerReceiptScan}
                  onUpdatePhone={handleUpdateCustomerPhone}
                  onDeleteDue={handleDeleteDue}
                />
              )}

              {currentTab === 'transactions' && (
                <TransactionsView
                  state={state}
                  onViewCashMemo={(tx) => setCashMemoTx(tx)}
                  onDeleteTransaction={handleDeleteTransaction}
                />
              )}

              {currentTab === 'revenue' && (
                <RevenueView
                  state={state}
                />
              )}

              {currentTab === 'profile' && (
                <ShopProfile
                  user={user}
                  onNotify={showToast}
                />
              )}
            </ErrorBoundary>
          )}
        </main>
      </div>

      {/* Human-in-the-Loop Confirmation Modal */}
      <HitlConfirmationModal
        isOpen={isHitlModalOpen}
        onClose={() => setIsHitlModalOpen(false)}
        parsedResult={parsedHitlData}
        onConfirm={handleConfirmHitl}
        inventoryList={state.inventory}
        bakiList={state.customersBaki}
        transactions={state.transactions}
      />

      {/* Shareable Digital Cash Memo Modal */}
      <CashMemoModal
        isOpen={Boolean(cashMemoTx)}
        transaction={cashMemoTx}
        shopInfo={state.shopInfo}
        customers={state.customersBaki}
        inventory={state.inventory}
        onClose={() => setCashMemoTx(null)}
        onCopied={(msg) => showToast(msg, 'success')}
        onSaveCustomerPhone={handleUpdateCustomerPhone}
      />

      {/* Bulk Photo Importer Modal */}
      <BulkPhotoImporter
        isOpen={isBulkImporterOpen}
        initialMode={bulkImporterMode}
        existingItems={(state.inventory || []).map((i) => i.name).filter(Boolean)}
        existingCustomers={(state.customersBaki || []).map((c) => c.customerName).filter(Boolean)}
        onClose={() => setIsBulkImporterOpen(false)}
        onApproveImport={handleApproveBulkImport}
        isDemoMode={isDemoMode}
      />

      {/* Floating Bottom-Right In-Page Mini Chat Helper (synced to Shop Helper history; hidden on Shop Helper page or when any modal is open) */}
      <FloatingAiHelper
        currentTab={currentTab}
        isModalOpen={isHitlModalOpen || isBulkImporterOpen || Boolean(cashMemoTx) || showIosGuide}
        user={user}
        state={state}
        onExecuteAction={async (txData) => {
          const res = await confirmTransaction(txData, state, user?.id);
          setState({ ...res.state });
          setSyncStatus('synced');
          const memoExtra =
            res.transaction && ['sale', 'baki', 'baki_payment'].includes(res.transaction.type)
              ? { actionLabel: t('toast.viewCashMemo'), onAction: () => setCashMemoTx(res.transaction) }
              : {};
          showToast(res.message, 'success', memoExtra);
        }}
      />

      {/* iOS Safari Add-to-Home-Screen 2-Step Guide Modal */}
      {showIosGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8EFEC] p-6 max-w-sm w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <BrandLogo size="md" />
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {t('pwa.iosTitle')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('pwa.iosSubtitle')}
                </p>
              </div>
            </div>
            <div className="space-y-2 text-xs text-slate-700 bg-[#F8FAF9] border border-[#E2EBE7] rounded-xl p-3.5">
              <p className="font-semibold">{t('pwa.iosStep1')}</p>
              <p className="font-semibold">{t('pwa.iosStep2')}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold transition"
            >
              {t('pwa.iosDone')}
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
    </ShopProfileProvider>
  );
}
