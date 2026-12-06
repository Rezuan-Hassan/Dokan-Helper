/**
 * Dokan Helper — Local Bangladeshi Unit Converter
 * Normalizes Bangla, Banglish, and English retail units to base inventory units (kg, L, pcs).
 */

const WEIGHT_UNITS = {
  kg: 1,
  kilo: 1,
  kilogram: 1,
  'কেজি': 1,
  powa: 0.25,
  poa: 0.25,
  'পোয়া': 0.25,
  'পোয়া': 0.25,
  'adha kg': 0.5,
  'half kg': 0.5,
  'half kilo': 0.5,
  'আধা কেজি': 0.5,
  g: 0.001,
  gm: 0.001,
  gram: 0.001,
  grams: 0.001,
  'গ্রাম': 0.001,
  bosta: 50,
  sack: 50,
  'বস্তা': 50,
  mon: 40,
  maund: 40,
  'মণ': 40,
  'মন': 40,
};

const VOLUME_UNITS = {
  l: 1,
  liter: 1,
  liters: 1,
  litre: 1,
  litres: 1,
  'লিটার': 1,
  'half liter': 0.5,
  'half litre': 0.5,
  'adha liter': 0.5,
  'আধা লিটার': 0.5,
  ml: 0.001,
  milliliter: 0.001,
  milliliters: 0.001,
  'মিলি': 0.001,
};

const COUNT_UNITS = {
  pcs: 1,
  pc: 1,
  piece: 1,
  pieces: 1,
  ta: 1,
  ti: 1,
  'পিস': 1,
  'টা': 1,
  'টি': 1,
  hali: 4,
  'হালি': 4,
  dozen: 12,
  dozon: 12,
  'ডজন': 12,
  carton: 12,
  'কার্টন': 12,
  pack: 1,
  packs: 1,
  'প্যাকেট': 1,
};

export function getUnitFamily(unit = '') {
  const u = String(unit || '').trim().toLowerCase();
  if (u in WEIGHT_UNITS) return 'weight';
  if (u in VOLUME_UNITS) return 'volume';
  if (u in COUNT_UNITS) return 'count';
  return 'unknown';
}

export function normalizeBaseUnit(unit = '') {
  const u = String(unit || '').trim().toLowerCase();
  if (u in WEIGHT_UNITS) return 'kg';
  if (u in VOLUME_UNITS) return 'L';
  if (u === 'pack' || u === 'packs' || u === 'প্যাকেট') return 'packs';
  if (u in COUNT_UNITS) return 'pcs';
  return unit || 'pcs';
}

/**
 * Converts a quantity from `fromUnit` into `targetBaseUnit` (e.g., kg, L/liters, pcs, packs).
 * Example: convertToBaseUnit(1, 'hali', 'pcs') => 4
 * Example: convertToBaseUnit(1, 'powa', 'kg') => 0.25
 * Example: convertToBaseUnit(500, 'gm', 'kg') => 0.5
 */
export function convertToBaseUnit(qty, fromUnit = '', targetBaseUnit = '') {
  const numericQty = Number(qty);
  if (!Number.isFinite(numericQty) || numericQty <= 0) return 0;

  const from = String(fromUnit || '').trim().toLowerCase();
  const target = String(targetBaseUnit || '').trim().toLowerCase();

  if (!from || from === target) return numericQty;

  const fromFamily = getUnitFamily(from);
  const targetFamily = target ? getUnitFamily(target) : fromFamily;

  // Weight -> kg
  if (fromFamily === 'weight' && (targetFamily === 'weight' || !target)) {
    const kgFactor = WEIGHT_UNITS[from] ?? 1;
    const targetFactor = target && WEIGHT_UNITS[target] ? WEIGHT_UNITS[target] : 1;
    return Number(((numericQty * kgFactor) / targetFactor).toFixed(4));
  }

  // Volume -> L / liters
  if (fromFamily === 'volume' && (targetFamily === 'volume' || !target)) {
    const literFactor = VOLUME_UNITS[from] ?? 1;
    const targetFactor = target && VOLUME_UNITS[target] ? VOLUME_UNITS[target] : 1;
    return Number(((numericQty * literFactor) / targetFactor).toFixed(4));
  }

  // Count -> pcs / packs
  if (fromFamily === 'count' && (targetFamily === 'count' || !target)) {
    const pcsFactor = COUNT_UNITS[from] ?? 1;
    const targetFactor = target && COUNT_UNITS[target] ? COUNT_UNITS[target] : 1;
    return Number(((numericQty * pcsFactor) / targetFactor).toFixed(4));
  }

  return numericQty;
}
