/**
 * Pure AI Baki Risk Score & WhatsApp Reminder Helpers
 * Uses live Supabase customers & transactions data only.
 */

const DAY_MS = 1000 * 60 * 60 * 24;

function parseDateMs(val) {
  if (!val) return null;
  const ms = new Date(val).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function calculateCustomerRisk(customer, transactions = []) {
  if (!customer) {
    return {
      level: 'Safe',
      label: 'Safe',
      daysPending: 0,
      paymentRatio: 1,
      reason: 'No pending dues',
    };
  }

  const totalDue = Math.max(
    0,
    Number(customer.total_due ?? customer.totalDue ?? 0) || 0
  );

  if (totalDue === 0) {
    return {
      level: 'Safe',
      label: 'Safe',
      daysPending: 0,
      paymentRatio: 1,
      reason: 'No pending dues',
    };
  }

  const custId = customer.id ? String(customer.id) : null;
  const custNameLower = String(
    customer.customerName ?? customer.name ?? ''
  )
    .trim()
    .toLowerCase();

  const matchingTxs = (Array.isArray(transactions) ? transactions : []).filter(
    (tx) => {
      const txType = String(tx.type || '').toLowerCase();
      if (
        txType !== 'baki' &&
        txType !== 'baki_add' &&
        txType !== 'baki_payment' &&
        txType !== 'sale'
      ) {
        return false;
      }
      const txCustId = tx.customerId ?? tx.customer_id ?? null;
      if (custId && txCustId && String(txCustId) === custId) return true;
      const txCustName = String(tx.customer ?? tx.customer_name ?? '')
        .trim()
        .toLowerCase();
      return Boolean(custNameLower && txCustName && txCustName === custNameLower);
    }
  );

  let totalBakiTaken = 0;
  let totalBakiPaid = 0;
  let latestActivityMs = null;
  let oldestUnpaidMs = null;

  for (const tx of matchingTxs) {
    const txType = String(tx.type || '').toLowerCase();
    const txMs =
      parseDateMs(tx.createdAt ?? tx.created_at ?? tx.dateKey) ?? null;

    if (txType === 'baki_payment') {
      const paid = Number(tx.amount ?? tx.paidAmount ?? tx.paid_amount ?? 0) || 0;
      totalBakiPaid += paid;
      if (txMs && (!latestActivityMs || txMs > latestActivityMs)) {
        latestActivityMs = txMs;
      }
    } else if (txType === 'baki' || txType === 'baki_add') {
      const due =
        Number(tx.dueAmount ?? tx.due_amount ?? tx.amount ?? 0) || 0;
      totalBakiTaken += due;
      if (txMs && (!latestActivityMs || txMs > latestActivityMs)) {
        latestActivityMs = txMs;
      }
      if (txMs && (!oldestUnpaidMs || txMs < oldestUnpaidMs)) {
        oldestUnpaidMs = txMs;
      }
    } else if (txType === 'sale') {
      const due = Number(tx.dueAmount ?? tx.due_amount ?? 0) || 0;
      if (due > 0) {
        totalBakiTaken += due;
        if (txMs && (!latestActivityMs || txMs > latestActivityMs)) {
          latestActivityMs = txMs;
        }
        if (txMs && (!oldestUnpaidMs || txMs < oldestUnpaidMs)) {
          oldestUnpaidMs = txMs;
        }
      }
    }
  }

  const fallbackMs =
    parseDateMs(customer.updated_at ?? customer.updatedAt) ??
    parseDateMs(customer.created_at ?? customer.createdAt) ??
    parseDateMs(customer.lastTransactionDate);

  const referenceMs = latestActivityMs ?? oldestUnpaidMs ?? fallbackMs;
  const nowMs = Date.now();
  const daysPending = referenceMs
    ? Math.max(0, Math.floor((nowMs - referenceMs) / DAY_MS))
    : 0;

  const paymentRatio =
    totalBakiTaken > 0
      ? Math.min(1, totalBakiPaid / totalBakiTaken)
      : 0;

  const formattedDue = `৳${Math.round(totalDue).toLocaleString('en-IN')}`;
  const dayLabel = daysPending === 1 ? '1 day' : `${daysPending} days`;

  if (
    (totalDue >= 1000 && (daysPending >= 14 || paymentRatio < 0.25)) ||
    (daysPending >= 21 && totalDue > 0)
  ) {
    return {
      level: 'High Risk',
      label: 'High Risk',
      daysPending,
      paymentRatio,
      reason:
        daysPending > 0
          ? `${formattedDue} pending for ${dayLabel}`
          : `${formattedDue} due with low repayment ratio`,
    };
  }

  if (totalDue > 0 && (daysPending >= 7 || totalDue >= 500)) {
    return {
      level: 'Slow Payer',
      label: 'Slow Payer',
      daysPending,
      paymentRatio,
      reason:
        daysPending > 0
          ? `${formattedDue} pending for ${dayLabel}`
          : `${formattedDue} pending`,
    };
  }

  return {
    level: 'Safe',
    label: 'Safe',
    daysPending,
    paymentRatio,
    reason:
      daysPending > 0
        ? `${formattedDue} active (${dayLabel})`
        : `${formattedDue} recent due`,
  };
}

/**
 * Normalizes Bangladeshi mobile numbers to clean 01XXXXXXXXX format for DB storage:
 * - Strips spaces, dashes, parentheses, and leading '+' / '00'
 * - Converts 8801XXXXXXXXX -> 01XXXXXXXXX
 */
export function normalizeBdPhone(phone) {
  if (!phone) return '';
  let digits = String(phone).replace(/[\s\-()+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (/^8801\d{9}$/.test(digits)) {
    return digits.slice(2);
  }
  return digits.replace(/[^\d]/g, '');
}

/**
 * Validates Bangladeshi mobile numbers:
 * Accepts 01XXXXXXXXX (11 digits starting with 01) or 8801XXXXXXXXX / +8801XXXXXXXXX
 */
export function isValidBdPhone(phone) {
  if (!phone) return false;
  const normalized = normalizeBdPhone(phone);
  return /^01\d{9}$/.test(normalized);
}

/**
 * Formats Bangladeshi mobile numbers for wa.me deep links:
 * - Strips spaces, dashes, parentheses, and leading '+'
 * - Converts leading '01...' to '8801...'
 */
export function formatBdPhoneForWhatsApp(phone) {
  const normalized = normalizeBdPhone(phone);
  if (!normalized) return '';
  if (/^01\d{9}$/.test(normalized)) {
    return `88${normalized}`;
  }
  return normalized;
}

export function buildBakiWhatsAppUrl(
  customer,
  shopOrProfile = 'My Dokan',
  overridePhone = '',
  lang = 'bn',
  localizeFn = null
) {
  const rawName = customer?.customerName || customer?.name || (lang === 'bn' ? 'গ্রাহক' : 'Customer');
  const name = localizeFn ? localizeFn(rawName) : rawName;
  const totalDue = Math.round(Number(customer?.totalDue ?? customer?.total_due ?? 0) || 0);
  const isObj = shopOrProfile && typeof shopOrProfile === 'object';
  const rawShopName = isObj ? (shopOrProfile.shop_name || shopOrProfile.name || 'My Dokan') : (shopOrProfile || 'My Dokan');
  const shopName = localizeFn ? localizeFn(rawShopName) : rawShopName;
  const shopPhone = isObj ? (shopOrProfile.phone || '') : '';
  const bkash = isObj ? (shopOrProfile.bkash_number || '') : '';
  const nagad = isObj ? (shopOrProfile.nagad_number || '') : '';

  const toBnDigits = (v) =>
    String(v).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)] || d);

  let message;
  if (lang === 'en') {
    const paymentParts = [];
    if (bkash) paymentParts.push(`bKash: ${bkash}`);
    if (nagad) paymentParts.push(`Nagad: ${nagad}`);
    const paymentLine = paymentParts.length > 0 ? ` You can pay via ${paymentParts.join(', ')}.` : '';
    const contactLine = shopPhone ? ` Contact: ${shopPhone}.` : '';
    message = `Assalamu Alaikum ${name}, this is ${shopName}. Your total outstanding due is ৳${totalDue.toLocaleString('en-IN')}. Please clear it at your convenience.${paymentLine}${contactLine} Thank you!`;
  } else {
    const paymentParts = [];
    if (bkash) paymentParts.push(`বিকাশ: ${toBnDigits(bkash)}`);
    if (nagad) paymentParts.push(`নগদ: ${toBnDigits(nagad)}`);
    const paymentLine = paymentParts.length > 0 ? ` পেমেন্ট করতে পারেন (${paymentParts.join(', ')})।` : '';
    const contactLine = shopPhone ? ` যোগাযোগ: ${toBnDigits(shopPhone)}।` : '';
    message = `আসসালামু আলাইকুম ${name} ভাই, ${shopName} থেকে বলছি। আপনার মোট বাকি ৳${toBnDigits(totalDue.toLocaleString('en-IN'))} টাকা। সুবিধামতো পরিশোধ করে দিলে উপকৃত হবো।${paymentLine}${contactLine} ধন্যবাদ!`;
  }

  const formattedPhone = formatBdPhoneForWhatsApp(overridePhone || customer?.phone || '');
  const encoded = encodeURIComponent(message);
  return formattedPhone
    ? `https://wa.me/${formattedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
