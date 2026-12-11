/**
 * High-DPI PNG Receipt Renderer for Bangla & English Digital Cash Memos.
 * Uses native HTML5 Canvas + document.fonts.ready so Bengali conjuncts (যুক্তবর্ণ)
 * render crisply without external font/CORS failures.
 */

function loadCorsSafeImage(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawDashedLine(ctx, x1, x2, y) {
  ctx.save();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

export async function downloadMemoAsPng({
  memoId,
  shopName,
  shopAddress,
  shopPhone,
  shopLogoUrl,
  dateTime,
  customerLabel,
  customerName,
  customerPhone,
  stampText,
  stampType = 'paid', // 'paid' | 'partial' | 'due'
  headers = { item: 'Item', qty: 'Qty', rate: 'Rate', total: 'Total' },
  lineItems = [],
  summaryRows = [],
  bkashLine = '',
  nagadLine = '',
  footerText = '',
  poweredBy = '',
}) {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue even if font readiness rejects
    }
  }

  const logoImg = await loadCorsSafeImage(shopLogoUrl);

  const width = 420;
  const pad = 24;
  const contentWidth = width - pad * 2;
  const scale = 2; // High-DPI 2x export
  const fontFamily = "'Hind Siliguri', 'Noto Sans Bengali', 'Inter', system-ui, sans-serif";

  // Pre-calculate dynamic height
  const headerBlockH = (logoImg ? 56 : 0) + 28 + (shopAddress ? 18 : 0) + (shopPhone ? 18 : 0) + 24;
  const customerBlockH = 54 + (customerPhone ? 16 : 0);
  const itemsBlockH = 36 + Math.max(1, lineItems.length) * 28 + 14;
  const summaryBlockH = summaryRows.length * 24 + 20;
  const footerBlockH = 24 + (bkashLine || nagadLine ? 18 : 0) + (footerText ? 18 : 0) + 24;
  const height = pad + headerBlockH + customerBlockH + itemsBlockH + summaryBlockH + footerBlockH + pad;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  // Crisp white card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top emerald accent bar
  ctx.fillStyle = '#054437';
  ctx.fillRect(0, 0, width, 6);

  let y = pad + 8;

  // Shop Logo
  if (logoImg) {
    const logoSize = 44;
    const lx = (width - logoSize) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx + logoSize / 2, y + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(logoImg, lx, y, logoSize, logoSize);
    ctx.restore();
    y += logoSize + 10;
  }

  // Shop Name
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 18px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(shopName || ''), width / 2, y);
  y += 20;

  if (shopAddress) {
    ctx.fillStyle = '#64748B';
    ctx.font = `500 11px ${fontFamily}`;
    ctx.fillText(String(shopAddress), width / 2, y);
    y += 16;
  }
  if (shopPhone) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 11.5px ${fontFamily}`;
    ctx.fillText(String(shopPhone), width / 2, y);
    y += 16;
  }

  ctx.fillStyle = '#64748B';
  ctx.font = `600 11px ${fontFamily}`;
  ctx.fillText(`${memoId}  •  ${dateTime}`, width / 2, y + 4);
  y += 18;

  drawDashedLine(ctx, pad, width - pad, y);
  y += 18;

  // Customer Info & Stamp
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `700 10px ${fontFamily}`;
  ctx.fillText(String(customerLabel || '').toUpperCase(), pad, y);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 13px ${fontFamily}`;
  ctx.fillText(String(customerName || ''), pad, y + 16);

  if (customerPhone) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 11px ${fontFamily}`;
    ctx.fillText(String(customerPhone), pad, y + 32);
  }

  // Stamp Pill
  const stampColors =
    stampType === 'due'
      ? { bg: '#FFF1F2', border: '#E11D48', text: '#BE123C' }
      : stampType === 'partial'
      ? { bg: '#FFFBEB', border: '#D97706', text: '#B45309' }
      : { bg: '#ECFDF5', border: '#10B981', text: '#047857' };

  ctx.font = `700 11px ${fontFamily}`;
  const stampW = Math.max(70, ctx.measureText(String(stampText || '')).width + 20);
  const stampX = width - pad - stampW;
  const stampY = y - 4;
  ctx.fillStyle = stampColors.bg;
  ctx.strokeStyle = stampColors.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(stampX, stampY, stampW, 24, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = stampColors.text;
  ctx.textAlign = 'center';
  ctx.fillText(String(stampText || ''), stampX + stampW / 2, stampY + 16);

  y += customerPhone ? 46 : 34;
  drawDashedLine(ctx, pad, width - pad, y);
  y += 18;

  // Table Headers
  const colItemX = pad;
  const colQtyX = pad + contentWidth * 0.56;
  const colRateX = pad + contentWidth * 0.77;
  const colTotalX = width - pad;

  ctx.fillStyle = '#64748B';
  ctx.font = `700 10.5px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.fillText(String(headers.item), colItemX, y);
  ctx.textAlign = 'center';
  ctx.fillText(String(headers.qty), colQtyX, y);
  ctx.textAlign = 'right';
  ctx.fillText(String(headers.rate), colRateX, y);
  ctx.fillText(String(headers.total), colTotalX, y);
  y += 10;

  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.stroke();
  y += 18;

  // Table Rows
  for (const it of lineItems) {
    ctx.fillStyle = '#1E293B';
    ctx.font = `600 12px ${fontFamily}`;
    ctx.textAlign = 'left';
    const rawName = String(it.name || '');
    const truncated = rawName.length > 22 ? `${rawName.slice(0, 21)}…` : rawName;
    ctx.fillText(truncated, colItemX, y);

    ctx.fillStyle = '#475569';
    ctx.font = `500 11.5px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(it.qty || ''), colQtyX, y);

    ctx.textAlign = 'right';
    ctx.fillText(String(it.rate || ''), colRateX, y);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 12px ${fontFamily}`;
    ctx.fillText(String(it.totalStr || ''), colTotalX, y);
    y += 26;
  }

  y += 4;
  drawDashedLine(ctx, pad, width - pad, y);
  y += 20;

  // Summary Rows
  for (const row of summaryRows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = row.bold ? '#054437' : '#475569';
    ctx.font = `${row.bold ? 700 : 600} ${row.bold ? 13.5 : 12}px ${fontFamily}`;
    ctx.fillText(String(row.label), pad, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = row.color || (row.bold ? '#054437' : '#0F172A');
    ctx.font = `700 ${row.bold ? 14.5 : 12.5}px ${fontFamily}`;
    ctx.fillText(String(row.value), width - pad, y);
    y += 22;
  }

  y += 4;
  drawDashedLine(ctx, pad, width - pad, y);
  y += 20;

  // Footer
  ctx.textAlign = 'center';
  if (bkashLine || nagadLine) {
    ctx.fillStyle = '#475569';
    ctx.font = `600 11px ${fontFamily}`;
    ctx.fillText([bkashLine, nagadLine].filter(Boolean).join('   •   '), width / 2, y);
    y += 18;
  }
  if (footerText) {
    ctx.fillStyle = '#334155';
    ctx.font = `600 11.5px ${fontFamily}`;
    ctx.fillText(String(footerText), width / 2, y);
    y += 18;
  }
  if (poweredBy) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = `600 10px ${fontFamily}`;
    ctx.fillText(String(poweredBy), width / 2, y);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `dokan-cash-memo-${String(memoId || 'receipt').replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
