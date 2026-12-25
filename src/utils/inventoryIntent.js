/**
 * Deterministic keyword-based intent detector separating
 * NEW PRODUCT creation vs. RESTOCK of existing inventory.
 *
 * Priority: NEW_PRODUCT keywords always win over RESTOCK if both appear.
 */

export const NEW_PRODUCT_KEYWORDS = [
  'add to inventory',
  'add product',
  'add new',
  'new product',
  'create product',
  'ইনভেন্টরিতে অ্যাড',
  'ইনভেন্টরিতে যোগ',
  'পণ্য যোগ',
  'প্রোডাক্ট যোগ',
  'নতুন পণ্য',
  'নতুন প্রোডাক্ট',
];

export const RESTOCK_KEYWORDS = [
  'restock',
  're-stock',
  'increase stock',
  'add stock',
  'update stock',
  'রিস্টক',
  'স্টক বাড়াও',
  'স্টক বাড়াও',
  'স্টক বাড়ান',
  'স্টক বাড়ান',
  'স্টক যোগ',
  'স্টক আপডেট',
  'মাল তুলেছি',
  'মাল আনছি',
];

/**
 * Returns 'NEW_PRODUCT' | 'RESTOCK' | null from raw user text.
 */
export function detectInventoryIntent(rawText = '') {
  const lower = String(rawText || '').trim().toLowerCase();
  if (!lower) return null;

  if (NEW_PRODUCT_KEYWORDS.some((kw) => lower.includes(kw))) {
    return 'NEW_PRODUCT';
  }
  if (RESTOCK_KEYWORDS.some((kw) => lower.includes(kw))) {
    return 'RESTOCK';
  }
  return null;
}
