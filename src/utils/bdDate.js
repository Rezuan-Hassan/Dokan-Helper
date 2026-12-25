/**
 * Strict Bangladesh Timezone (Asia/Dhaka, UTC+6) Date Utilities.
 * Prevents UTC midnight date-shift bugs across AI queries, summaries, and ledgers.
 */

const BD_TZ = 'Asia/Dhaka';

/**
 * Converts any Date / ISO string / timestamp into exact `YYYY-MM-DD` in `Asia/Dhaka`.
 */
export function getBDDateString(input = new Date()) {
  const dateObj = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dateObj.getTime())) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: BD_TZ }).format(new Date());
  }
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: BD_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dateObj);
  } catch {
    return dateObj.toISOString().split('T')[0];
  }
}

/**
 * Returns `YYYY-MM-DD` shifted by `daysOffset` (negative for past days) in `Asia/Dhaka`.
 */
export function getBDDateOffset(daysOffset = 0) {
  const base = new Date();
  base.setTime(base.getTime() + daysOffset * 24 * 60 * 60 * 1000);
  return getBDDateString(base);
}

/**
 * Returns readable weekday name (e.g. "Friday") in `Asia/Dhaka` for a Date or `YYYY-MM-DD`.
 */
export function getBDDayName(input = new Date(), locale = 'en-US') {
  const d =
    typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
      ? new Date(`${input}T12:00:00+06:00`)
      : input instanceof Date
      ? input
      : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: BD_TZ,
      weekday: 'long',
    }).format(d);
  } catch {
    return '';
  }
}

/**
 * Returns exact ground-truth Bangladesh calendar anchors for AI prompts.
 */
export function getBDDateAnchors() {
  const today = getBDDateString(new Date());
  const todayDay = getBDDayName(today, 'en-US');
  const yesterday = getBDDateOffset(-1);
  const yesterdayDay = getBDDayName(yesterday, 'en-US');
  const twoDaysAgo = getBDDateOffset(-2);
  const twoDaysAgoDay = getBDDayName(twoDaysAgo, 'en-US');
  return {
    timezone: BD_TZ,
    today,
    todayDay,
    yesterday,
    yesterdayDay,
    twoDaysAgo,
    twoDaysAgoDay,
  };
}

/**
 * Converts a transaction record's timestamp reliably into its `Asia/Dhaka` `YYYY-MM-DD` key.
 */
export function getTxBDDateKey(tx) {
  if (tx?.createdAt || tx?.created_at) {
    return getBDDateString(tx.createdAt || tx.created_at);
  }
  if (tx?.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(String(tx.dateKey))) {
    return String(tx.dateKey);
  }
  return '';
}

/**
 * Builds a compact daily totals summary map (`date -> { sales, expenses, dueCollected, count }`)
 * covering the past `daysCount` days in `Asia/Dhaka`.
 */
export function buildBDDailyTotals(transactions = [], daysCount = 30) {
  const cutoffDate = getBDDateOffset(-(daysCount - 1));
  const map = {};

  for (const tx of Array.isArray(transactions) ? transactions : []) {
    if (!tx) continue;
    const dateKey = getTxBDDateKey(tx);
    if (!dateKey || dateKey < cutoffDate) continue;

    if (!map[dateKey]) {
      map[dateKey] = { sales: 0, expenses: 0, dueCollected: 0, bakiGiven: 0, count: 0 };
    }

    const amt = Math.max(0, Number(tx.amount) || 0);
    const isSettlement =
      tx.type === 'baki_payment' ||
      tx.category === 'Baki Settlement' ||
      String(tx.itemName || '').toLowerCase() === 'baki payment' ||
      String(tx.itemName || '').toLowerCase() === 'baki settlement';

    if (isSettlement) {
      map[dateKey].dueCollected = Math.round((map[dateKey].dueCollected + amt) * 100) / 100;
    } else if (tx.type === 'expense') {
      map[dateKey].expenses = Math.round((map[dateKey].expenses + amt) * 100) / 100;
    } else if (tx.type === 'baki') {
      map[dateKey].bakiGiven = Math.round((map[dateKey].bakiGiven + amt) * 100) / 100;
      map[dateKey].sales = Math.round((map[dateKey].sales + amt) * 100) / 100;
    } else if (tx.type === 'sale') {
      map[dateKey].sales = Math.round((map[dateKey].sales + amt) * 100) / 100;
    }
    map[dateKey].count += 1;
  }

  return map;
}
