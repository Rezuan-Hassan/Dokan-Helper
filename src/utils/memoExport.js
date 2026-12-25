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
  customerAddress,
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
  const customerBlockH = 54 + (customerAddress ? 16 : 0) + (customerPhone ? 16 : 0);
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

  let custOffset = 32;
  if (customerAddress) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 11px ${fontFamily}`;
    ctx.fillText(String(customerAddress), pad, y + custOffset);
    custOffset += 16;
  }

  if (customerPhone) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 11px ${fontFamily}`;
    ctx.fillText(String(customerPhone), pad, y + custOffset);
    custOffset += 16;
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

  y += Math.max(34, custOffset + 2);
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

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Clean self-contained printable Cash Memo window with proper Bengali/English Unicode rendering.
 * Never uses raw jsPDF.text() so Bengali conjuncts (যুক্তবর্ণ) render sharply.
 */
export function printCashMemo({
  memoId,
  shopName,
  shopAddress,
  shopPhone,
  shopLogoUrl,
  dateTime,
  customerLabel = 'Customer',
  customerName,
  customerAddress,
  customerPhone,
  stampText,
  stampType = 'paid', // 'paid' | 'partial' | 'due'
  headers = { item: 'Item', qty: 'Qty', rate: 'Rate', total: 'Amount' },
  lineItems = [],
  summaryRows = [],
  bkashLine = '',
  nagadLine = '',
  footerText = '',
  poweredBy = '',
}) {
  if (typeof window === 'undefined') return false;
  const printWin = window.open('', '_blank', 'width=460,height=720');
  if (!printWin) {
    // Fallback if browser blocked popups
    window.print();
    return false;
  }

  const stampBg = stampType === 'due' ? '#FFF1F2' : stampType === 'partial' ? '#FFFBEB' : '#ECFDF5';
  const stampBorder = stampType === 'due' ? '#E11D48' : stampType === 'partial' ? '#D97706' : '#059669';
  const stampColor = stampType === 'due' ? '#BE123C' : stampType === 'partial' ? '#B45309' : '#047857';

  const rowsHtml = lineItems
    .map(
      (it) => `
      <tr>
        <td class="col-item">${escapeHtml(it.name)}</td>
        <td class="col-qty">${escapeHtml(it.qty)}</td>
        <td class="col-rate">${escapeHtml(it.rate)}</td>
        <td class="col-total">${escapeHtml(it.totalStr)}</td>
      </tr>`
    )
    .join('');

  const summaryHtml = summaryRows
    .map(
      (row) => `
      <div class="sum-row ${row.bold ? 'sum-bold' : ''}">
        <span>${escapeHtml(row.label)}</span>
        <span style="color:${escapeHtml(row.color || (row.bold ? '#054437' : '#0F172A'))}">${escapeHtml(row.value)}</span>
      </div>`
    )
    .join('');

  const paymentsHtml = [bkashLine, nagadLine].filter(Boolean).map(escapeHtml).join(' &nbsp;•&nbsp; ');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(shopName)} — ${escapeHtml(memoId)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #0F172A;
      font-family: 'Hind Siliguri', 'Noto Sans Bengali', 'Inter', system-ui, sans-serif;
    }
    .receipt {
      width: 100%;
      max-width: 380px;
      margin: 0 auto;
      border: 1px solid #CBD5E1;
      border-radius: 12px;
      overflow: hidden;
      background: #FFFFFF;
    }
    .top-bar {
      height: 6px;
      background: #054437;
    }
    .body {
      padding: 20px;
    }
    .header {
      text-align: center;
      padding-bottom: 14px;
      border-bottom: 1px dashed #CBD5E1;
    }
    .logo {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      object-fit: cover;
      border: 1px solid #A7F3D0;
      margin-bottom: 8px;
    }
    .shop-name {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      color: #054437;
      line-height: 1.3;
    }
    .meta {
      margin: 2px 0 0;
      font-size: 12px;
      color: #475569;
    }
    .memo-meta {
      margin-top: 8px;
      font-size: 11px;
      color: #64748B;
      font-weight: 600;
    }
    .cust-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 0;
      border-bottom: 1px dashed #CBD5E1;
    }
    .cust-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748B;
      letter-spacing: 0.04em;
    }
    .cust-name {
      font-size: 14px;
      font-weight: 700;
      color: #0F172A;
      margin-top: 2px;
    }
    .cust-sub {
      font-size: 11.5px;
      color: #475569;
      margin-top: 1px;
    }
    .stamp {
      padding: 4px 10px;
      border-radius: 6px;
      border: 1.5px solid ${stampBorder};
      background: ${stampBg};
      color: ${stampColor};
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 12px;
    }
    thead th {
      padding: 6px 4px;
      border-bottom: 1px solid #CBD5E1;
      font-size: 10.5px;
      font-weight: 700;
      color: #475569;
      text-transform: uppercase;
    }
    tbody td {
      padding: 8px 4px;
      border-bottom: 1px solid #F1F5F9;
      vertical-align: top;
      line-height: 1.35;
    }
    .col-item { text-align: left; font-weight: 600; color: #1E293B; }
    .col-qty { text-align: center; white-space: nowrap; color: #475569; }
    .col-rate { text-align: right; white-space: nowrap; color: #475569; }
    .col-total { text-align: right; white-space: nowrap; font-weight: 700; color: #0F172A; }
    .summary {
      border-top: 1px dashed #CBD5E1;
      padding-top: 12px;
    }
    .sum-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12.5px;
      font-weight: 600;
      color: #334155;
      padding: 3px 0;
    }
    .sum-bold {
      font-size: 14.5px;
      font-weight: 700;
      color: #054437;
      padding: 5px 0;
    }
    .footer {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px dashed #CBD5E1;
      text-align: center;
      font-size: 11px;
      color: #64748B;
      line-height: 1.5;
    }
    .footer strong {
      color: #334155;
    }
    @media print {
      .receipt {
        border: none;
        border-radius: 0;
        max-width: 100%;
      }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="top-bar"></div>
    <div class="body">
      <div class="header">
        ${shopLogoUrl ? `<img class="logo" src="${escapeHtml(shopLogoUrl)}" alt="" />` : ''}
        <h1 class="shop-name">${escapeHtml(shopName)}</h1>
        ${shopAddress ? `<p class="meta">${escapeHtml(shopAddress)}</p>` : ''}
        ${shopPhone ? `<p class="meta">${escapeHtml(shopPhone)}</p>` : ''}
        <div class="memo-meta">${escapeHtml(memoId)} &nbsp;•&nbsp; ${escapeHtml(dateTime)}</div>
      </div>

      <div class="cust-row">
        <div>
          <div class="cust-label">${escapeHtml(customerLabel)}</div>
          <div class="cust-name">${escapeHtml(customerName)}</div>
          ${customerAddress ? `<div class="cust-sub">${escapeHtml(customerAddress)}</div>` : ''}
          ${customerPhone ? `<div class="cust-sub">${escapeHtml(customerPhone)}</div>` : ''}
        </div>
        <span class="stamp">${escapeHtml(stampText)}</span>
      </div>

      <table>
        <thead>
          <tr>
            <th class="col-item">${escapeHtml(headers.item)}</th>
            <th class="col-qty">${escapeHtml(headers.qty)}</th>
            <th class="col-rate">${escapeHtml(headers.rate)}</th>
            <th class="col-total">${escapeHtml(headers.total)}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="summary">
        ${summaryHtml}
      </div>

      <div class="footer">
        ${paymentsHtml ? `<div><strong>${paymentsHtml}</strong></div>` : ''}
        ${footerText ? `<div><strong>${escapeHtml(footerText)}</strong></div>` : ''}
        ${poweredBy ? `<div style="margin-top:4px;font-size:10px;color:#94A3B8;">${escapeHtml(poweredBy)}</div>` : ''}
      </div>
    </div>
  </div>
  <script>
    (async function () {
      try {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
      } catch (e) {}
      setTimeout(function () {
        window.focus();
        window.print();
      }, 250);
    })();
  </script>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  return true;
}
