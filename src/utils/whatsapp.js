/**
 * Centralized Bangladeshi WhatsApp URL Builder & Recipient Resolvers
 */

const BN_DIGIT_MAP = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

/**
 * Normalizes Bangladeshi mobile numbers for WhatsApp `wa.me` links:
 * - Converts Bangla digits (০-৯) to ASCII (0-9)
 * - Strips spaces, dashes, parentheses, and '+'
 * - Converts 11-digit `01XXXXXXXXX` -> `8801XXXXXXXXX`
 * - Keeps 13-digit `8801XXXXXXXXX` as is
 * - Returns `null` if empty or invalid
 */
export function normalizeBDPhone(rawPhone) {
  if (!rawPhone) return null;
  const ascii = String(rawPhone).replace(/[০-৯]/g, (d) => BN_DIGIT_MAP[d] || d);
  const digits = ascii.replace(/[\s\-()+]/g, '').replace(/\D/g, '');
  if (!digits) return null;

  if (/^01\d{9}$/.test(digits)) {
    return `88${digits}`;
  }
  if (/^8801\d{9}$/.test(digits)) {
    return digits;
  }
  return null;
}

/**
 * Builds a safe WhatsApp deep link (`https://wa.me/...`).
 * Never produces `wa.me/undefined`; falls back to WhatsApp contact picker when phone is invalid/missing.
 */
export function buildWhatsAppUrl(rawPhone, message = '') {
  const normalized = normalizeBDPhone(rawPhone);
  const encoded = encodeURIComponent(String(message || ''));
  return normalized
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

/**
 * Resolves the Shop's primary WhatsApp number for shop reports (Daily Closing, Insights, Low-Stock).
 */
export function resolveShopWhatsApp(profile, shopInfo) {
  return profile?.phone || shopInfo?.contact || '';
}

/**
 * Resolves the Owner's Personal WhatsApp number for personal notes/backups,
 * falling back to the Shop WhatsApp number if no separate personal number is saved.
 */
export function resolvePersonalWhatsApp(profile, shopInfo) {
  return profile?.personal_whatsapp || profile?.phone || shopInfo?.contact || '';
}
