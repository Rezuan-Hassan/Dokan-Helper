import { normalizeBdPhone } from './bakiRisk';
import { toLocalizedDigits } from './localize';

const IGNORED_CUSTOMER_NAMES = new Set([
  '',
  'walk-in customer',
  'নগদ কাস্টমার',
  'operating expense',
  'wholesale supplier',
  'customer',
  'unknown',
]);

/**
 * Silently builds a deduplicated in-memory customer directory from dues + transactions.
 */
export function buildCustomerDirectory(duesCustomers = [], transactions = []) {
  const byKey = new Map();

  const upsert = ({ id, name, phone, address, previousDue }) => {
    const cleanName = String(name || '').trim();
    if (!cleanName || IGNORED_CUSTOMER_NAMES.has(cleanName.toLowerCase())) return;

    const cleanPhone = String(phone || '').trim();
    const cleanAddr = String(address || '').trim();
    const normPhone = cleanPhone ? normalizeBdPhone(toLocalizedDigits(cleanPhone, 'en')) : '';
    const key = normPhone && normPhone.length >= 6
      ? `p:${normPhone}:${cleanName.toLowerCase()}:${cleanAddr.toLowerCase()}`
      : `n:${cleanName.toLowerCase()}:${cleanAddr.toLowerCase()}`;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        id: id || key,
        name: cleanName,
        phone: normPhone || cleanPhone,
        address: String(address || '').trim(),
        previousDue: Math.max(0, Number(previousDue) || 0),
      });
    } else {
      byKey.set(key, {
        id: existing.id || id || key,
        name: cleanName || existing.name,
        phone: existing.phone || normPhone || cleanPhone,
        address: existing.address || String(address || '').trim(),
        previousDue: Math.max(existing.previousDue, Number(previousDue) || 0),
      });
    }
  };

  if (Array.isArray(duesCustomers)) {
    duesCustomers.forEach((c) => {
      if (!c) return;
      upsert({
        id: c.id,
        name: c.customerName ?? c.name,
        phone: c.phone ?? c.customer_phone,
        address: c.address ?? c.itemsNote,
        previousDue: Number(c.totalDue ?? c.total_due ?? 0) || 0,
      });
    });
  }

  if (Array.isArray(transactions)) {
    transactions.slice(0, 100).forEach((tx) => {
      if (!tx) return;
      upsert({
        id: tx.customerId,
        name: tx.customer ?? tx.customerName ?? tx.customer_name,
        phone: tx.customerPhone ?? tx.customer_phone,
        address: tx.note,
        previousDue: 0,
      });
    });
  }

  return Array.from(byKey.values());
}

/**
 * Matches typed name or phone digits (EN or BN) against the directory.
 * Returns [] when query is empty so no list is ever shown upfront.
 */
export function findMatchingCustomers(query, directory = [], localizeFn = null, limit = 5) {
  const rawQuery = String(query || '').trim();
  if (!rawQuery || !Array.isArray(directory) || directory.length === 0) {
    return [];
  }

  const qLower = rawQuery.toLowerCase();
  const qDigits = toLocalizedDigits(rawQuery, 'en').replace(/[^\d]/g, '');

  const scored = [];
  for (const cust of directory) {
    const rawNameLower = String(cust.name || '').toLowerCase();
    const locNameLower = localizeFn ? String(localizeFn(cust.name) || '').toLowerCase() : '';
    const phoneDigits = toLocalizedDigits(String(cust.phone || ''), 'en').replace(/[^\d]/g, '');

    let score = 0;
    if (rawNameLower.startsWith(qLower) || locNameLower.startsWith(qLower)) {
      score = 3;
    } else if (rawNameLower.includes(qLower) || (locNameLower && locNameLower.includes(qLower))) {
      score = 2;
    } else if (qDigits.length >= 2 && phoneDigits) {
      if (phoneDigits.startsWith(qDigits)) score = 3;
      else if (phoneDigits.includes(qDigits)) score = 1;
    }

    if (score > 0) {
      scored.push({ cust, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || b.cust.previousDue - a.cust.previousDue);
  return scored.slice(0, limit).map((s) => s.cust);
}
