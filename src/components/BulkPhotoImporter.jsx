import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  Upload,
  Camera,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Plus,
  Loader2,
  FileSpreadsheet,
  Users,
  Package,
  ShoppingBag,
  RotateCcw,
} from 'lucide-react';
import { compressImageFile } from '../utils/imageCompress';
import { scanBulkDocument } from '../services/dokanApi';
import { useLanguage } from '../i18n/LanguageContext';
import { ProductBadgeIcon, CustomerAvatar } from '../utils/productIconMapper';

const MODE_OPTIONS = [
  { id: 'auto', labelKey: 'bulk.modeAuto', icon: Sparkles, descKey: 'bulk.modeAutoDesc' },
  { id: 'baki_khata', labelKey: 'bulk.modeDue', icon: Users, descKey: 'bulk.modeDueDesc' },
  { id: 'wholesale_memo', labelKey: 'bulk.modeMemo', icon: Package, descKey: 'bulk.modeMemoDesc' },
  { id: 'sales_sheet', labelKey: 'bulk.modeSales', icon: ShoppingBag, descKey: 'bulk.modeSalesDesc' },
];

function createEmptyRow(mode) {
  const uid = `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  if (mode === 'baki_khata') {
    return {
      _uid: uid,
      _checked: true,
      customer_name: '',
      phone: '',
      due_amount: 0,
      note: '',
      confidence: 'high',
    };
  }
  if (mode === 'sales_sheet') {
    return {
      _uid: uid,
      _checked: true,
      item_name: '',
      quantity: 1,
      unit: 'pcs',
      amount: 0,
      paid_status: 'paid',
      customer_name: '',
      confidence: 'high',
    };
  }
  return {
    _uid: uid,
    _checked: true,
    item_name: '',
    quantity: 1,
    unit: 'pcs',
    buy_price: 0,
    sell_price: 0,
    line_total: 0,
    confidence: 'high',
  };
}

export default function BulkPhotoImporter({
  isOpen,
  initialMode = 'auto',
  existingItems = [],
  existingCustomers = [],
  onClose,
  onApproveImport,
  isDemoMode = false,
}) {
  const { t, lang } = useLanguage();
  const [step, setStep] = useState('upload'); // 'upload' | 'scanning' | 'review'
  const [scanMode, setScanMode] = useState(initialMode || 'auto');
  const [detectedMode, setDetectedMode] = useState('wholesale_memo');
  const [previewUrl, setPreviewUrl] = useState('');
  const [summary, setSummary] = useState('');
  const [rows, setRows] = useState([]);
  const [logRestockExpense, setLogRestockExpense] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setStep('upload');
      setScanMode(initialMode || 'auto');
      setPreviewUrl('');
      setSummary('');
      setRows([]);
      setLogRestockExpense(true);
      setIsImporting(false);
      setErrorMsg('');
    }
  }, [isOpen, initialMode]);

  const activeMode = detectedMode || (scanMode !== 'auto' ? scanMode : 'wholesale_memo');

  const selectedRows = useMemo(() => rows.filter((r) => r._checked), [rows]);

  const totalTaka = useMemo(() => {
    return selectedRows.reduce((acc, r) => {
      if (activeMode === 'baki_khata') return acc + (Number(r.due_amount) || 0);
      if (activeMode === 'sales_sheet') return acc + (Number(r.amount) || 0);
      const lineTotal = Number(r.line_total) || (Number(r.quantity) || 0) * (Number(r.buy_price) || 0);
      return acc + lineTotal;
    }, 0);
  }, [selectedRows, activeMode]);

  if (!isOpen) return null;

  const processFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (JPG, PNG, WebP).');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorMsg(
        lang === 'bn'
          ? 'খাতা স্ক্যান করতে ইন্টারনেট প্রয়োজন — অফলাইনে ভয়েস বা টাইপ করে এন্ট্রি দিন'
          : 'Internet is required to scan photos — use voice or text entry while offline.'
      );
      return;
    }

    setErrorMsg('');
    setStep('scanning');

    try {
      const compressed = await compressImageFile(file, { maxWidth: 1600, maxHeight: 1600, quality: 0.88 });
      setPreviewUrl(compressed.dataUrl);

      const result = await scanBulkDocument({
        image: compressed.dataUrl,
        mimeType: compressed.mimeType,
        scanMode,
        existingItems,
        existingCustomers,
      });

      const mode = result.detectedMode || (scanMode !== 'auto' ? scanMode : 'wholesale_memo');
      setDetectedMode(mode);
      setSummary(result.summary || '');

      const mappedRows = (result.rows || []).map((row, idx) => {
        const qty = Number(row.quantity) || 0;
        const bp = Number(row.buy_price) || 0;
        const up = Number(row.unit_price) || 0;
        let lineTotal = Number(row.line_total) || 0;
        let derivedBuyPrice = bp;
        let saleAmt = Number(row.amount) || 0;

        if (mode === 'wholesale_memo') {
          if (lineTotal <= 0 && qty > 0 && bp > 0) {
            lineTotal = Math.round(qty * bp * 100) / 100;
          } else if (derivedBuyPrice <= 0 && qty > 0 && lineTotal > 0) {
            derivedBuyPrice = Math.round((lineTotal / qty) * 100) / 100;
          }
        } else if (mode === 'sales_sheet') {
          if (saleAmt <= 0 && qty > 0 && up > 0) {
            saleAmt = Math.round(qty * up * 100) / 100;
          }
        }

        return {
          ...row,
          buy_price: derivedBuyPrice,
          line_total: lineTotal,
          amount: saleAmt || row.amount,
          _uid: `scan_${Date.now()}_${idx}`,
          _checked: row.confidence !== 'low',
        };
      });

      setRows(mappedRows);
      setStep('review');
    } catch (err) {
      console.error('Bulk scan error:', err);
      setErrorMsg(err.message || 'Could not scan photo. Please try a clearer image.');
      setStep('upload');
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const handleTrySampleKhata = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 520;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Lined notebook paper background
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#DCE6F2';
    ctx.lineWidth = 1.5;
    for (let y = 80; y < 500; y += 44) {
      ctx.beginPath();
      ctx.moveTo(30, y);
      ctx.lineTo(690, y);
      ctx.stroke();
    }
    // Red margin line
    ctx.strokeStyle = '#F29B9B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(90, 20);
    ctx.lineTo(90, 500);
    ctx.stroke();

    // Khata header & rows
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('বাকি খাতা — বিসমিল্লাহ স্টোর', 115, 60);

    ctx.font = '22px sans-serif';
    const sampleLines = [
      '১. মোঃ রহিম মিয়া (01712345678) — ৪৫০ টাকা',
      '২. সালমা বেগম (01819876543) — ৩২০ টাকা',
      '৩. করিম শেখ (01723456789) — ২৫০ টাকা',
      '৪. জামাল উদ্দিন — ১৮০ টাকা (চাল ও ডাল)',
    ];
    sampleLines.forEach((line, idx) => {
      ctx.fillText(line, 115, 118 + idx * 64);
    });

    canvas.toBlob(
      (blob) => {
        if (blob) {
          const sampleFile = new File([blob], 'sample-baki-khata.jpg', {
            type: 'image/jpeg',
          });
          processFile(sampleFile);
        }
      },
      'image/jpeg',
      0.9
    );
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const updateRow = (uid, field, value) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row._uid !== uid) return row;
        const updated = { ...row, [field]: value };
        if (activeMode === 'wholesale_memo') {
          const q = Number(updated.quantity) || 0;
          const bp = Number(updated.buy_price) || 0;
          const lt = Number(updated.line_total) || 0;
          if (field === 'quantity' || field === 'buy_price') {
            updated.line_total = Math.round(q * bp * 100) / 100;
          } else if (field === 'line_total' && q > 0 && lt >= 0) {
            updated.buy_price = Math.round((lt / q) * 100) / 100;
          }
        } else if (activeMode === 'sales_sheet') {
          if (field === 'quantity' || field === 'unit_price') {
            const q = Number(updated.quantity) || 0;
            const up = Number(updated.unit_price) || 0;
            if (up > 0) {
              updated.amount = Math.round(q * up * 100) / 100;
            }
          }
        }
        return updated;
      })
    );
  };

  const toggleRow = (uid) => {
    setRows((prev) =>
      prev.map((r) => (r._uid === uid ? { ...r, _checked: !r._checked } : r))
    );
  };

  const toggleAll = (checked) => {
    setRows((prev) => prev.map((r) => ({ ...r, _checked: checked })));
  };

  const removeRow = (uid) => {
    setRows((prev) => prev.filter((r) => r._uid !== uid));
  };

  const addEmptyRow = () => {
    setRows((prev) => [...prev, createEmptyRow(activeMode)]);
  };

  const handleApprove = async () => {
    if (selectedRows.length === 0 || isImporting) return;
    setIsImporting(true);
    setErrorMsg('');
    try {
      await onApproveImport({
        mode: activeMode,
        rows: selectedRows,
        logRestockExpense,
      });
      onClose();
    } catch (err) {
      console.error('Bulk import error:', err);
      setErrorMsg(err.message || 'Failed to import selected rows.');
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88dvh] md:max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-emerald-50/80 via-white to-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {t('bulk.title')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('bulk.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* STEP 1: UPLOAD & MODE SELECTOR */}
          {step === 'upload' && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  {t('bulk.step1Label')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {MODE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = scanMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScanMode(opt.id)}
                        className={`text-left p-3 rounded-2xl border transition ${
                          active
                            ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
                            : 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <Icon className={`w-4 h-4 ${active ? 'text-emerald-600' : 'text-slate-500'}`} />
                          <span className={`text-xs font-bold ${active ? 'text-emerald-900' : 'text-slate-800'}`}>
                            {t(opt.labelKey)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug">{t(opt.descKey)}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  {t('bulk.step2Label')}
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-3xl p-8 text-center transition ${
                    isDragging
                      ? 'border-emerald-500 bg-emerald-50/70'
                      : 'border-slate-300 bg-slate-50/60 hover:border-emerald-400'
                  }`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-3">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    {t('bulk.dropText')}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 mb-5">
                    {t('bulk.dropSub')}
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-sm font-semibold shadow-sm transition"
                    >
                      <Upload className="w-4 h-4" />
                      {t('bulk.choosePhoto')}
                    </button>
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-sm font-semibold transition"
                    >
                      <Camera className="w-4 h-4 text-[#10B981]" />
                      {t('bulk.useCamera')}
                    </button>
                    {isDemoMode && (
                      <button
                        type="button"
                        onClick={handleTrySampleKhata}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#054437] border border-emerald-200 text-sm font-bold transition"
                      >
                        <Sparkles className="w-4 h-4 text-[#10B981]" />
                        <span>Try Sample Khata Note</span>
                      </button>
                    )}
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: SCANNING */}
          {step === 'scanning' && (
            <div className="py-10 flex flex-col items-center justify-center text-center space-y-4">
              {previewUrl && (
                <div className="w-40 h-40 rounded-2xl overflow-hidden border border-slate-200 shadow-md relative">
                  <img
                    src={previewUrl}
                    alt="Uploaded document preview"
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-emerald-900/20 flex items-center justify-center">
                    <Loader2 className="w-8 h-8 text-white animate-spin" />
                  </div>
                </div>
              )}
              {!previewUrl && <Loader2 className="w-10 h-10 text-emerald-600 animate-spin" />}
              <div>
                <p className="text-base font-bold text-slate-900">
                  {t('bulk.scanningTitle')}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {t('bulk.scanningSub')}
                </p>
              </div>
            </div>
          )}

          {/* STEP 3: EDITABLE HITL REVIEW TABLE */}
          {step === 'review' && (
            <div className="space-y-4">
              {/* Top Review Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-3">
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Scanned thumbnail"
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t(MODE_OPTIONS.find((m) => m.id === activeMode)?.labelKey || 'bulk.modeMemo')}
                      </span>
                      <span className="text-xs text-slate-500">
                        {t('bulk.rowsDetected', { count: rows.length })}
                      </span>
                    </div>
                    {summary && <p className="text-xs text-slate-600 mt-1">{summary}</p>}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('upload')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t('bulk.rescan')}
                  </button>
                  <button
                    type="button"
                    onClick={addEmptyRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('bulk.addRow')}
                  </button>
                </div>
              </div>

              {activeMode === 'wholesale_memo' && (
                <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logRestockExpense}
                    onChange={(e) => setLogRestockExpense(e.target.checked)}
                    className="rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="font-medium">
                    {t('bulk.logRestockCheck')}
                  </span>
                </label>
              )}

              {/* Editable Table */}
              {rows.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50">
                  <p className="text-sm font-medium text-slate-600">
                    {t('bulk.noRows')}
                  </p>
                  <button
                    type="button"
                    onClick={addEmptyRow}
                    className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#10B981] text-white text-xs font-semibold hover:bg-[#16B381] transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('bulk.addManualRow')}
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="p-2.5 w-9 text-center">
                          <input
                            type="checkbox"
                            checked={rows.length > 0 && selectedRows.length === rows.length}
                            onChange={(e) => toggleAll(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                        </th>
                        {activeMode === 'baki_khata' && (
                          <>
                            <th className="p-2.5">Customer Name</th>
                            <th className="p-2.5">Phone</th>
                            <th className="p-2.5 w-28">Due (৳)</th>
                            <th className="p-2.5">Note</th>
                          </>
                        )}
                        {activeMode === 'wholesale_memo' && (
                          <>
                            <th className="p-2.5">Item Name</th>
                            <th className="p-2.5 w-20">Qty</th>
                            <th className="p-2.5 w-20">Unit</th>
                            <th className="p-2.5 w-24">Buy (৳)</th>
                            <th className="p-2.5 w-24">Sell (৳)</th>
                            <th className="p-2.5 w-24">Total (৳)</th>
                          </>
                        )}
                        {activeMode === 'sales_sheet' && (
                          <>
                            <th className="p-2.5">Item Name</th>
                            <th className="p-2.5 w-20">Qty</th>
                            <th className="p-2.5 w-20">Unit</th>
                            <th className="p-2.5 w-24">Amount (৳)</th>
                            <th className="p-2.5 w-24">Status</th>
                            <th className="p-2.5">Customer</th>
                          </>
                        )}
                        <th className="p-2.5 w-16 text-center">Status</th>
                        <th className="p-2.5 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row) => {
                        const isLow = row.confidence === 'low';
                        return (
                          <tr
                            key={row._uid}
                            className={`${
                              row._checked ? 'bg-white' : 'bg-slate-50/70 opacity-60'
                            } hover:bg-emerald-50/30 transition`}
                          >
                            <td className="p-2 text-center">
                              <input
                                type="checkbox"
                                checked={Boolean(row._checked)}
                                onChange={() => toggleRow(row._uid)}
                                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                              />
                            </td>

                            {activeMode === 'baki_khata' && (
                              <>
                                <td className="p-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <CustomerAvatar name={row.customer_name} size="sm" />
                                    <input
                                      type="text"
                                      value={row.customer_name || ''}
                                      onChange={(e) => updateRow(row._uid, 'customer_name', e.target.value)}
                                      placeholder="Customer name"
                                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                    />
                                  </div>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.phone || ''}
                                    onChange={(e) => updateRow(row._uid, 'phone', e.target.value)}
                                    placeholder="Optional"
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    value={row.due_amount ?? 0}
                                    onChange={(e) => updateRow(row._uid, 'due_amount', Number(e.target.value))}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none font-semibold"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.note || ''}
                                    onChange={(e) => updateRow(row._uid, 'note', e.target.value)}
                                    placeholder="Note"
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                              </>
                            )}

                            {activeMode === 'wholesale_memo' && (
                              <>
                                <td className="p-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <ProductBadgeIcon name={row.item_name} size="sm" />
                                    <input
                                      type="text"
                                      value={row.item_name || ''}
                                      onChange={(e) => updateRow(row._uid, 'item_name', e.target.value)}
                                      placeholder="Item name"
                                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                    />
                                  </div>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={row.quantity ?? 1}
                                    onChange={(e) => updateRow(row._uid, 'quantity', Number(e.target.value))}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.unit || 'pcs'}
                                    onChange={(e) => updateRow(row._uid, 'unit', e.target.value)}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={row.buy_price ?? 0}
                                    onChange={(e) => updateRow(row._uid, 'buy_price', Number(e.target.value))}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={row.sell_price ?? 0}
                                    onChange={(e) => updateRow(row._uid, 'sell_price', Number(e.target.value))}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={row.line_total ?? 0}
                                    onChange={(e) => updateRow(row._uid, 'line_total', Number(e.target.value))}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none font-semibold"
                                  />
                                </td>
                              </>
                            )}

                            {activeMode === 'sales_sheet' && (
                              <>
                                <td className="p-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <ProductBadgeIcon name={row.item_name} size="sm" />
                                    <input
                                      type="text"
                                      value={row.item_name || ''}
                                      onChange={(e) => updateRow(row._uid, 'item_name', e.target.value)}
                                      placeholder="Item name"
                                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                    />
                                  </div>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={row.quantity ?? 1}
                                    onChange={(e) => updateRow(row._uid, 'quantity', Number(e.target.value))}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.unit || 'pcs'}
                                    onChange={(e) => updateRow(row._uid, 'unit', e.target.value)}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={row.amount ?? 0}
                                    onChange={(e) => updateRow(row._uid, 'amount', Number(e.target.value))}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none font-semibold"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <select
                                    value={row.paid_status || 'paid'}
                                    onChange={(e) => updateRow(row._uid, 'paid_status', e.target.value)}
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none bg-white"
                                  >
                                    <option value="paid">Paid</option>
                                    <option value="baki">Baki</option>
                                  </select>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.customer_name || ''}
                                    onChange={(e) => updateRow(row._uid, 'customer_name', e.target.value)}
                                    placeholder="Walk-in"
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 focus:border-emerald-500 outline-none"
                                  />
                                </td>
                              </>
                            )}

                            <td className="p-2 text-center">
                              {isLow ? (
                                <span
                                  title="Handwriting was unclear — please verify"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold"
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  Check
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                  OK
                                </span>
                              )}
                            </td>

                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeRow(row._uid)}
                                title="Delete row"
                                className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {step === 'review' && (
          <div className="px-5 py-4 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-slate-600">
              {t('bulk.selectedSummary', {
                count: selectedRows.length,
                total: `৳${Math.round(totalTaka).toLocaleString()}`,
              })}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isImporting}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-100 transition"
              >
                {t('bulk.cancel')}
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={selectedRows.length === 0 || isImporting}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#10B981] hover:bg-[#16B381] disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('bulk.importing')}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {t('bulk.approveImport')}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
