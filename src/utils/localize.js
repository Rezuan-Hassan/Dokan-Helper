import { round2 } from './calculations';

const EN_TO_BN_DIGITS = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

const BN_TO_EN_DIGITS = {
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

export function toLocalizedDigits(input, lang = 'en') {
  if (input === null || input === undefined) return '';
  const str = String(input);
  if (lang === 'bn') {
    return str.replace(/[0-9]/g, (d) => EN_TO_BN_DIGITS[d] || d);
  }
  return str.replace(/[০-৯]/g, (d) => BN_TO_EN_DIGITS[d] || d);
}

export function formatNumber(amount, lang = 'en', maxDecimals = 2) {
  const n = round2(amount);
  const hasDecimals = Math.abs(n - Math.round(n)) > 0.001;
  const formatted = n.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? Math.min(2, maxDecimals) : 0,
    maximumFractionDigits: maxDecimals,
  });
  return toLocalizedDigits(formatted, lang);
}

export function formatCurrency(amount, lang = 'en') {
  return `৳${formatNumber(amount, lang, 2)}`;
}

export function formatPhoneDisplay(phone, lang = 'en') {
  if (!phone) return '';
  return toLocalizedDigits(String(phone).trim(), lang);
}

const BN_MONTHS_FULL = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const BN_MONTHS_SHORT = [
  'জানু',
  'ফেব',
  'মার্চ',
  'এপ্রি',
  'মে',
  'জুন',
  'জুলা',
  'আগ',
  'সেপ্ট',
  'অক্টো',
  'নভে',
  'ডিসে',
];

const EN_MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const BN_WEEKDAYS_SHORT = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const EN_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatDateDisplay(dateInput, lang = 'en', options = {}) {
  if (!dateInput) return '';
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    return toLocalizedDigits(String(dateInput), lang);
  }

  const { includeTime = false, short = false, weekdayOnly = false } = options;

  if (weekdayOnly) {
    return lang === 'bn' ? BN_WEEKDAYS_SHORT[d.getDay()] : EN_WEEKDAYS_SHORT[d.getDay()];
  }

  const day = d.getDate();
  const monthIdx = d.getMonth();
  const year = d.getFullYear();

  if (lang === 'bn') {
    const monthName = short ? BN_MONTHS_SHORT[monthIdx] : BN_MONTHS_FULL[monthIdx];
    let out = `${toLocalizedDigits(day, 'bn')} ${monthName} ${toLocalizedDigits(year, 'bn')}`;
    if (includeTime) {
      const hours24 = d.getHours();
      const minutes = String(d.getMinutes()).padStart(2, '0');
      const period = hours24 < 12 ? 'পূর্বাহ্ণ' : 'অপরাহ্ণ';
      const hours12 = hours24 % 12 || 12;
      out += `, ${toLocalizedDigits(hours12, 'bn')}:${toLocalizedDigits(minutes, 'bn')} ${period}`;
    }
    return out;
  }

  const monthName = EN_MONTHS_SHORT[monthIdx];
  let out = `${day} ${monthName} ${year}`;
  if (includeTime) {
    const hours24 = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const period = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 || 12;
    out += `, ${hours12}:${minutes} ${period}`;
  }
  return out;
}

// ============================================================================
// BIDIRECTIONAL UNIT, CATEGORY, PAYMENT METHOD & STATUS MAPS
// ============================================================================

const UNIT_MAP = {
  kg: { en: 'kg', bn: 'কেজি' },
  kilo: { en: 'kg', bn: 'কেজি' },
  kilogram: { en: 'kg', bn: 'কেজি' },
  g: { en: 'g', bn: 'গ্রাম' },
  gm: { en: 'gm', bn: 'গ্রাম' },
  gram: { en: 'gram', bn: 'গ্রাম' },
  grams: { en: 'grams', bn: 'গ্রাম' },
  l: { en: 'L', bn: 'লিটার' },
  liter: { en: 'liter', bn: 'লিটার' },
  liters: { en: 'liters', bn: 'লিটার' },
  litre: { en: 'litre', bn: 'লিটার' },
  ml: { en: 'ml', bn: 'মিলি' },
  pc: { en: 'pc', bn: 'পিস' },
  pcs: { en: 'pcs', bn: 'পিস' },
  piece: { en: 'piece', bn: 'পিস' },
  pieces: { en: 'pieces', bn: 'পিস' },
  pack: { en: 'pack', bn: 'প্যাকেট' },
  packet: { en: 'packet', bn: 'প্যাকেট' },
  pkt: { en: 'pkt', bn: 'প্যাকেট' },
  box: { en: 'box', bn: 'বক্স' },
  bottle: { en: 'bottle', bn: 'বোতল' },
  dozen: { en: 'dozen', bn: 'ডজন' },
  doz: { en: 'dozen', bn: 'ডজন' },
  hali: { en: 'hali', bn: 'হালি' },
  mon: { en: 'mon', bn: 'মণ' },
  bag: { en: 'bag', bn: 'বস্তা' },
  carton: { en: 'carton', bn: 'কার্টন' },
  jar: { en: 'jar', bn: 'জার' },
  can: { en: 'can', bn: 'ক্যান' },
  sachet: { en: 'sachet', bn: 'স্যাশে' },
  bar: { en: 'bar', bn: 'বার' },
  // Bangla reverse keys
  'কেজি': { en: 'kg', bn: 'কেজি' },
  'গ্রাম': { en: 'gm', bn: 'গ্রাম' },
  'লিটার': { en: 'liter', bn: 'লিটার' },
  'মিলি': { en: 'ml', bn: 'মিলি' },
  'পিস': { en: 'pcs', bn: 'পিস' },
  'টি': { en: 'pcs', bn: 'টি' },
  'প্যাকেট': { en: 'packet', bn: 'প্যাকেট' },
  'বক্স': { en: 'box', bn: 'বক্স' },
  'বোতল': { en: 'bottle', bn: 'বোতল' },
  'ডজন': { en: 'dozen', bn: 'ডজন' },
  'হালি': { en: 'hali', bn: 'হালি' },
  'মণ': { en: 'mon', bn: 'মণ' },
  'বস্তা': { en: 'bag', bn: 'বস্তা' },
  'কার্টন': { en: 'carton', bn: 'কার্টন' },
};

export function localizeUnit(unit = 'pcs', lang = 'en') {
  const raw = String(unit || '').trim();
  if (!raw) return lang === 'bn' ? 'পিস' : 'pcs';
  const entry = UNIT_MAP[raw.toLowerCase()] || UNIT_MAP[raw];
  if (entry) return entry[lang] || raw;
  return raw;
}

export function formatQuantity(qty, unit = 'pcs', lang = 'en') {
  const numStr = formatNumber(qty, lang, 2);
  const unitStr = localizeUnit(unit, lang);
  return `${numStr} ${unitStr}`.trim();
}

const CATEGORY_MAP = {
  grocery: { en: 'Grocery', bn: 'মুদি সামগ্রী' },
  groceries: { en: 'Grocery', bn: 'মুদি সামগ্রী' },
  'grains & rice': { en: 'Grains & Rice', bn: 'চাল ও শস্য' },
  'rice & grains': { en: 'Grains & Rice', bn: 'চাল ও শস্য' },
  'oil & liquid': { en: 'Oil & Liquid', bn: 'তেল ও তরল' },
  'oil & ghee': { en: 'Oil & Liquid', bn: 'তেল ও ঘি' },
  'dairy & eggs': { en: 'Dairy & Eggs', bn: 'দুধ ও ডিম' },
  'tea & coffee': { en: 'Tea & Coffee', bn: 'চা ও কফি' },
  vegetables: { en: 'Vegetables', bn: 'শাকসবজি' },
  snacks: { en: 'Snacks', bn: 'বিস্কুট ও নাশতা' },
  'snacks & biscuits': { en: 'Snacks', bn: 'বিস্কুট ও নাশতা' },
  toiletries: { en: 'Toiletries', bn: 'সাবান ও প্রসাধনী' },
  'personal care': { en: 'Toiletries', bn: 'সাবান ও প্রসাধনী' },
  beverages: { en: 'Beverages', bn: 'পানীয়' },
  drinks: { en: 'Beverages', bn: 'পানীয়' },
  spices: { en: 'Spices', bn: 'মসলা' },
  utility: { en: 'Utility', bn: 'ইউটিলিটি বিল' },
  rent: { en: 'Rent', bn: 'দোকান ভাড়া' },
  salary: { en: 'Salary', bn: 'বেতন' },
  transport: { en: 'Transport', bn: 'পরিবহন' },
  other: { en: 'Other', bn: 'অন্যান্য' },
  'general retail': { en: 'General Retail', bn: 'সাধারণ খুচরা দোকান' },
  'supermarket / mini mart': { en: 'Supermarket / Mini Mart', bn: 'সুপারশপ / মিনি মার্ট' },
  'pharmacy / medical': { en: 'Pharmacy / Medical', bn: 'ফার্মেসি / মেডিকেল' },
  'electronics & mobile': { en: 'Electronics & Mobile', bn: 'ইলেকট্রনিক্স ও মোবাইল' },
  'clothing & fashion': { en: 'Clothing & Fashion', bn: 'পোশাক ও ফ্যাশন' },
  'hardware & sanitary': { en: 'Hardware & Sanitary', bn: 'হার্ডওয়্যার ও স্যানিটারি' },
  // Bangla reverse keys
  'মুদি সামগ্রী': { en: 'Grocery', bn: 'মুদি সামগ্রী' },
  'চাল ও শস্য': { en: 'Grains & Rice', bn: 'চাল ও শস্য' },
  'তেল ও তরল': { en: 'Oil & Liquid', bn: 'তেল ও তরল' },
  'তেল ও ঘি': { en: 'Oil & Liquid', bn: 'তেল ও ঘি' },
  'দুধ ও ডিম': { en: 'Dairy & Eggs', bn: 'দুধ ও ডিম' },
  'চা ও কফি': { en: 'Tea & Coffee', bn: 'চা ও কফি' },
  'শাকসবজি': { en: 'Vegetables', bn: 'শাকসবজি' },
  'বিস্কুট ও নাশতা': { en: 'Snacks', bn: 'বিস্কুট ও নাশতা' },
  'সাবান ও প্রসাধনী': { en: 'Toiletries', bn: 'সাবান ও প্রসাধনী' },
  'পানীয়': { en: 'Beverages', bn: 'পানীয়' },
  'পানীয়': { en: 'Beverages', bn: 'পানীয়' },
  'মসলা': { en: 'Spices', bn: 'মসলা' },
  'অন্যান্য': { en: 'Other', bn: 'অন্যান্য' },
};

export function localizeCategory(cat = 'Grocery', lang = 'en') {
  const raw = String(cat || '').trim();
  if (!raw) return lang === 'bn' ? 'মুদি সামগ্রী' : 'Grocery';
  const entry = CATEGORY_MAP[raw.toLowerCase()] || CATEGORY_MAP[raw];
  if (entry) return entry[lang] || raw;
  return raw;
}

const PAYMENT_METHOD_MAP = {
  cash: { en: 'Cash', bn: 'নগদ' },
  bkash: { en: 'bKash', bn: 'বিকাশ' },
  nagad: { en: 'Nagad', bn: 'নগদ (মোবাইল)' },
  rocket: { en: 'Rocket', bn: 'রকেট' },
  card: { en: 'Card', bn: 'কার্ড' },
  credit: { en: 'Due', bn: 'বাকি' },
  due: { en: 'Due', bn: 'বাকি' },
  baki: { en: 'Due', bn: 'বাকি' },
  partial: { en: 'Partial', bn: 'আংশিক বাকি' },
  // Bangla reverse
  'নগদ': { en: 'Cash', bn: 'নগদ' },
  'বিকাশ': { en: 'bKash', bn: 'বিকাশ' },
  'নগদ (মোবাইল)': { en: 'Nagad', bn: 'নগদ (মোবাইল)' },
  'রকেট': { en: 'Rocket', bn: 'রকেট' },
  'কার্ড': { en: 'Card', bn: 'কার্ড' },
  'বাকি': { en: 'Due', bn: 'বাকি' },
  'আংশিক বাকি': { en: 'Partial', bn: 'আংশিক বাকি' },
};

export function localizePaymentMethod(method = 'Cash', lang = 'en') {
  const raw = String(method || '').trim();
  if (!raw) return lang === 'bn' ? 'নগদ' : 'Cash';
  const entry = PAYMENT_METHOD_MAP[raw.toLowerCase()] || PAYMENT_METHOD_MAP[raw];
  if (entry) return entry[lang] || raw;
  return raw;
}

const STATUS_MAP = {
  'in stock': { en: 'In Stock', bn: 'স্টকে আছে' },
  'low stock': { en: 'Low Stock', bn: 'কম স্টক' },
  critical: { en: 'Critical', bn: 'জরুরি স্টক' },
  'out of stock': { en: 'Out of Stock', bn: 'স্টক শেষ' },
  paid: { en: 'Paid', bn: 'পরিশোধিত' },
  due: { en: 'Due', bn: 'বাকি' },
  partial: { en: 'Partial', bn: 'আংশিক বাকি' },
  'low risk': { en: 'Low Risk', bn: 'কম ঝুঁকি' },
  'medium risk': { en: 'Medium Risk', bn: 'মাঝারি ঝুঁকি' },
  'high risk': { en: 'High Risk', bn: 'উচ্চ ঝুঁকি' },
  sale: { en: 'Sale', bn: 'বিক্রি' },
  restock: { en: 'Restock', bn: 'স্টক যোগ' },
  expense: { en: 'Expense', bn: 'খরচ' },
  baki_add: { en: 'Credit Due', bn: 'বাকি বিক্রি' },
  baki_payment: { en: 'Due Collected', bn: 'বাকি আদায়' },
  completed: { en: 'Completed', bn: 'সম্পন্ন' },
  pending: { en: 'Pending', bn: 'অপেক্ষমাণ' },
};

export function localizeStatus(status = '', lang = 'en') {
  const raw = String(status || '').trim();
  if (!raw) return '';
  const entry = STATUS_MAP[raw.toLowerCase()] || STATUS_MAP[raw];
  if (entry) return entry[lang] || raw;
  return raw;
}

// ============================================================================
// LAYER 1: INSTANT BUILT-IN EN <-> BN DICTIONARY FOR PRODUCTS, EXPENSES & NAMES
// ============================================================================

const PHRASE_EN_TO_BN = {
  // Rice & Grains
  'wheat': 'গম',
  'miniket rice': 'মিনিকেট চাল',
  'najirshail rice': 'নাজিরশাইল চাল',
  'nazirshail rice': 'নাজিরশাইল চাল',
  'chinigura rice': 'চিনিগুঁড়া চাল',
  'basmati rice': 'বাসমতী চাল',
  'atarop rice': 'আতপ চাল',
  'atop rice': 'আতপ চাল',
  'rice': 'চাল',
  'atta': 'আটা',
  'wheat flour': 'আটা',
  'flour': 'ময়দা',
  'moida': 'ময়দা',
  'maida': 'ময়দা',
  'suji': 'সুজি',
  'semolina': 'সুজি',
  'puffed rice': 'মুড়ি',
  'flattened rice': 'চিড়া',
  'chira': 'চিড়া',
  'vermicelli': 'সেমাই',
  'shemai': 'সেমাই',
  'pasta': 'পাস্তা',
  // Lentils & Pulses
  'red lentils': 'মসুর ডাল',
  'mosur dal': 'মসুর ডাল',
  'masoor dal': 'মসুর ডাল',
  'mug dal': 'মুগ ডাল',
  'mung dal': 'মুগ ডাল',
  'moong dal': 'মুগ ডাল',
  'boot dal': 'ছোলা',
  'chickpeas': 'ছোলা',
  'khesari dal': 'খেসারি ডাল',
  'anchor dal': 'অ্যাংকর ডাল',
  'chola dal': 'ছোলার ডাল',
  'lentils': 'ডাল',
  'dal': 'ডাল',
  // Oil & Ghee
  'rupchanda soybean oil': 'রূপচাঁদা সয়াবিন তেল',
  'teer soybean oil': 'তীর সয়াবিন তেল',
  'fresh soybean oil': 'ফ্রেশ সয়াবিন তেল',
  'soybean oil': 'সয়াবিন তেল',
  'mustard oil': 'সরিষার তেল',
  'pran mustard oil': 'প্রাণ সরিষার তেল',
  'radhuni mustard oil': 'রাঁধুনি সরিষার তেল',
  'palm oil': 'পাম তেল',
  'cooking oil': 'রান্নার তেল',
  'oil': 'তেল',
  'ghee': 'ঘি',
  // Essentials & Spices
  'sugar': 'চিনি',
  'brown sugar': 'লাল চিনি',
  'jaggery': 'গুড়',
  'gur': 'গুড়',
  'salt': 'লবণ',
  'aci pure salt': 'এসিআই পিওর লবণ',
  'mollah salt': 'মোল্লা লবণ',
  'turmeric powder': 'হলুদ গুঁড়া',
  'turmeric': 'হলুদ',
  'chili powder': 'মরিচ গুঁড়া',
  'green chili': 'কাঁচা মরিচ',
  'chili': 'মরিচ',
  'cumin': 'জিরা',
  'coriander': 'ধনিয়া',
  'garam masala': 'গরম মসলা',
  'onion': 'পেঁয়াজ',
  'garlic': 'রসুন',
  'ginger': 'আদা',
  'potato': 'আলু',
  'tomato': 'টমেটো',
  // Dairy & Eggs
  'farm eggs': 'ফার্মের ডিম',
  'duck eggs': 'হাঁসের ডিম',
  'eggs': 'ডিম',
  'egg': 'ডিম',
  'pran liquid milk': 'প্রাণ তরল দুধ',
  'aarong milk': 'আড়ং দুধ',
  'milk vita': 'মিল্ক ভিটা',
  'powder milk': 'গুঁড়া দুধ',
  'condensed milk': 'কনডেন্সড মিল্ক',
  'dano milk': 'ডানো দুধ',
  'marks milk': 'মার্কস দুধ',
  'liquid milk': 'তরল দুধ',
  'milk': 'দুধ',
  'butter': 'মাখন',
  'yogurt': 'দই',
  // Tea, Coffee & Beverages
  'ispahani tea': 'ইস্পাহানি চা',
  'taaza tea': 'তাজা চা',
  'finlay tea': 'ফিনলে চা',
  'tea leaf': 'চা পাতা',
  'tea': 'চা',
  'coffee': 'কফি',
  'nescafe': 'নেসক্যাফে',
  'coca cola': 'কোকা-কোলা',
  'pepsi': 'পেপসি',
  'sprite': 'স্প্রাইট',
  'mojo': 'মোজো',
  'mineral water': 'মিনারেল ওয়াটার',
  'mum water': 'মাম পানি',
  'water': 'পানি',
  'juice': 'জুস',
  // Snacks & Bakery
  'olympic energy biscuit': 'অলিম্পিক এনার্জি বিস্কুট',
  'energy plus biscuit': 'এনার্জি প্লাস বিস্কুট',
  'biscuit': 'বিস্কুট',
  'biscuits': 'বিস্কুট',
  'maggi noodles': 'ম্যাগি নুডলস',
  'noodles': 'নুডলস',
  'bread': 'পাউরুটি',
  'cake': 'কেক',
  'chips': 'চিপস',
  'chocolate': 'চকলেট',
  'chanachur': 'চানাচুর',
  'muri': 'মুড়ি',
  // Toiletries & Cleaning
  'lux soap': 'লাক্স সাবান',
  'lifebuoy soap': 'লাইফবয় সাবান',
  'savlon soap': 'স্যাভলন সাবান',
  'dettol soap': 'ডেটল সাবান',
  'wheel soap': 'হুইল সাবান',
  'soap': 'সাবান',
  'wheel detergent': 'হুইল ডিটারজেন্ট',
  'surf excel': 'সার্ফ এক্সেল',
  'rin': 'রিন',
  'washing powder': 'ওয়াশিং পাউডার',
  'detergent': 'ডিটারজেন্ট',
  'sunsilk shampoo': 'সানসিল্ক শ্যাম্পু',
  'shampoo': 'শ্যাম্পু',
  'pepsodent': 'পেপসোডেন্ট',
  'closeup': 'ক্লোজআপ',
  'toothpaste': 'টুথপেস্ট',
  'tissue': 'টিস্যু',
  'mosquito coil': 'মশার কয়েল',
  'matchbox': 'দিয়াশলাই',
  // Expenses
  'electricity bill': 'বিদ্যুৎ বিল',
  'electric bill': 'বিদ্যুৎ বিল',
  'shop rent': 'দোকান ভাড়া',
  'rent': 'ভাড়া',
  'delivery transport cost': 'ডেলিভারি পরিবহন খরচ',
  'transport cost': 'পরিবহন খরচ',
  'van rent': 'ভ্যান ভাড়া',
  'staff salary': 'কর্মচারীর বেতন',
  'internet bill': 'ইন্টারনেট বিল',
  'gas bill': 'গ্যাস বিল',
  'water bill': 'পানির বিল',
  'tea & snacks': 'চা-নাশতা খরচ',
  'shop maintenance': 'দোকান মেরামত খরচ',
  'packaging bags': 'প্যাকেজিং ব্যাগ',
  // Common Bangladeshi Customer & Shop Names
  'karim mia': 'করিম মিয়া',
  'rahim uddin': 'রহিম উদ্দিন',
  'kamal hossain': 'কামাল হোসেন',
  'jamal uddin': 'জামাল উদ্দিন',
  'abdul karim': 'আব্দুল করিম',
  'abdul rahim': 'আব্দুল রহিম',
  'rafiqul islam': 'রফিকুল ইসলাম',
  'rakibul islam': 'রকিবুল ইসলাম',
  'tariqul islam': 'তরিকুল ইসলাম',
  'nazrul islam': 'নজরুল ইসলাম',
  'solaiman hossain': 'সোলাইমান হোসেন',
  'bismillah store': 'বিসমিল্লাহ স্টোর',
  'mayer doa store': 'মায়ের দোয়া স্টোর',
  'allah ভরসা store': 'আল্লাহ ভরসা স্টোর',
  'dokan helper': 'দোকান হেল্পার',
  'shopkeeper': 'দোকানদার',
  'walk-in customer': 'নগদ কাস্টমার',
};

const WORD_EN_TO_BN = {
  // Brands & Modifiers
  'miniket': 'মিনিকেট',
  'najirshail': 'নাজিরশাইল',
  'rupchanda': 'রূপচাঁদা',
  'ispahani': 'ইস্পাহানি',
  'olympic': 'অলিম্পিক',
  'pran': 'প্রাণ',
  'fresh': 'ফ্রেশ',
  'teer': 'তীর',
  'aci': 'এসিআই',
  'radhuni': 'রাঁধুনি',
  'aarong': 'আড়ং',
  'lux': 'লাক্স',
  'lifebuoy': 'লাইফবয়',
  'dettol': 'ডেটল',
  'savlon': 'স্যাভলন',
  'wheel': 'হুইল',
  'maggi': 'ম্যাগি',
  'sunsilk': 'সানসিল্ক',
  'premium': 'প্রিমিয়াম',
  'special': 'স্পেশাল',
  'pure': 'পিওর',
  'deshi': 'দেশি',
  'local': 'দেশি',
  'farm': 'ফার্মের',
  'red': 'লাল',
  'white': 'সাদা',
  'green': 'সবুজ',
  'black': 'কালো',
  'big': 'বড়',
  'small': 'ছোট',
  'mini': 'মিনি',
  'family': 'ফ্যামিলি',
  'energy': 'এনার্জি',
  'liquid': 'তরল',
  'powder': 'গুঁড়া',
  'store': 'স্টোর',
  'mart': 'মার্ট',
  'enterprise': 'এন্টারপ্রাইজ',
  'traders': 'ট্রেডার্স',
  'general': 'জেনারেল',
  'grocery': 'মুদি',
  'bill': 'বিল',
  'cost': 'খরচ',
  'expense': 'খরচ',
  'delivery': 'ডেলিভারি',
  'transport': 'পরিবহন',
  // Common Bangladeshi name parts
  'md': 'মোঃ',
  'md.': 'মোঃ',
  'mohammad': 'মোহাম্মদ',
  'abdul': 'আব্দুল',
  'karim': 'করিম',
  'rahim': 'রহিম',
  'kamal': 'কামাল',
  'jamal': 'জামাল',
  'rafiq': 'রফিক',
  'rakib': 'রাকিব',
  'shakib': 'সাকিব',
  'sakib': 'সাকিব',
  'hasan': 'হাসান',
  'hossain': 'হোসেন',
  'rahman': 'রহমান',
  'islam': 'ইসলাম',
  'uddin': 'উদ্দিন',
  'ahmed': 'আহমেদ',
  'ahmad': 'আহমদ',
  'alam': 'আলম',
  'mia': 'মিয়া',
  'miah': 'মিয়া',
  'ali': 'আলী',
  'khan': 'খান',
  'chowdhury': 'চৌধুরী',
  'begum': 'বেগম',
  'akter': 'আক্তার',
  'khatun': 'খাতুন',
  'bibi': 'বিবি',
  'faruk': 'ফারুক',
  'tarek': 'তারেক',
  'sumon': 'সুমন',
  'masud': 'মাসুদ',
  'mamun': 'মামুন',
  'sohel': 'সোহেল',
  'rubel': 'রুবেল',
  'liton': 'লিটন',
  'babul': 'বাবুল',
  'abul': 'আবুল',
  'habib': 'হাবিব',
  'saiful': 'সাইফুল',
  'monir': 'মনির',
  'nasir': 'নাসির',
  'jasim': 'জসিম',
  'selim': 'সেলিম',
  'salam': 'সালাম',
  'kalam': 'কালাম',
  'rezuan': 'রেজুয়ান',
  'hassan': 'হাসান',
};

// Build reverse BN -> EN maps from PHRASE_EN_TO_BN + WORD_EN_TO_BN
const PHRASE_BN_TO_EN = {};
for (const [en, bn] of Object.entries(PHRASE_EN_TO_BN)) {
  if (!PHRASE_BN_TO_EN[bn]) {
    PHRASE_BN_TO_EN[bn] = en.replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

const WORD_BN_TO_EN = {};
for (const [en, bn] of Object.entries(WORD_EN_TO_BN)) {
  if (!WORD_BN_TO_EN[bn]) {
    WORD_BN_TO_EN[bn] = en.replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

export function hasLatinLetters(text = '') {
  return /[A-Za-z]/.test(String(text));
}

export function hasBengaliLetters(text = '') {
  return /[\u0980-\u09FF]/.test(String(text));
}

// ============================================================================
// LAYER 3: LIGHTWEIGHT PHONETIC EN -> BN TRANSLITERATOR (ZERO-LEAK FALLBACK)
// ============================================================================

const DIGRAPH_MAP = [
  ['sh', 'শ'],
  ['ch', 'চ'],
  ['th', 'থ'],
  ['dh', 'ধ'],
  ['bh', 'ভ'],
  ['ph', 'ফ'],
  ['kh', 'খ'],
  ['gh', 'ঘ'],
  ['jh', 'ঝ'],
  ['ng', 'ং'],
  ['ee', 'ী'],
  ['oo', 'ু'],
  ['aa', 'া'],
  ['ai', 'াই'],
  ['au', 'ৌ'],
  ['ou', 'ৌ'],
];

const CHAR_MAP = {
  a: 'া',
  b: 'ব',
  c: 'ক',
  d: 'দ',
  e: 'ে',
  f: 'ফ',
  g: 'গ',
  h: 'হ',
  i: 'ি',
  j: 'জ',
  k: 'ক',
  l: 'ল',
  m: 'ম',
  n: 'ন',
  o: 'ো',
  p: 'প',
  q: 'ক',
  r: 'র',
  s: 'স',
  t: 'ত',
  u: 'ু',
  v: 'ভ',
  w: 'ওয়',
  x: 'ক্স',
  y: 'য়',
  z: 'জ',
};

const INITIAL_VOWEL_MAP = {
  a: 'আ',
  e: 'এ',
  i: 'ই',
  o: 'ও',
  u: 'উ',
};

function phoneticWordEnToBn(word) {
  const w = String(word || '').toLowerCase();
  if (!w || !/[a-z]/.test(w)) return toLocalizedDigits(word, 'bn');
  let out = '';
  let i = 0;
  while (i < w.length) {
    if (i === 0 && INITIAL_VOWEL_MAP[w[i]]) {
      out += INITIAL_VOWEL_MAP[w[i]];
      i += 1;
      continue;
    }
    let matched = false;
    for (const [digraph, bn] of DIGRAPH_MAP) {
      if (w.startsWith(digraph, i)) {
        out += bn;
        i += digraph.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const ch = w[i];
    out += CHAR_MAP[ch] || ch;
    i += 1;
  }
  return toLocalizedDigits(out, 'bn');
}

/**
 * Checks if Layer 1 dictionary can cleanly resolve the entire text without needing AI.
 */
export function resolveWithDictionary(text, lang = 'en') {
  const raw = String(text || '').trim();
  if (!raw) return { resolved: '', exact: true };

  if (lang === 'bn') {
    if (!hasLatinLetters(raw)) {
      return { resolved: toLocalizedDigits(raw, 'bn'), exact: true };
    }
    const lower = raw.toLowerCase();
    if (PHRASE_EN_TO_BN[lower]) {
      return { resolved: PHRASE_EN_TO_BN[lower], exact: true };
    }
    // Check unit/category/status maps too
    if (CATEGORY_MAP[lower]?.bn) return { resolved: CATEGORY_MAP[lower].bn, exact: true };
    if (PAYMENT_METHOD_MAP[lower]?.bn) return { resolved: PAYMENT_METHOD_MAP[lower].bn, exact: true };
    if (UNIT_MAP[lower]?.bn) return { resolved: UNIT_MAP[lower].bn, exact: true };
    if (STATUS_MAP[lower]?.bn) return { resolved: STATUS_MAP[lower].bn, exact: true };

    // Token-by-token replacement
    const tokens = raw.split(/(\s+|[()\-/,&]+)/);
    let allKnown = true;
    const mapped = tokens.map((tok) => {
      if (!tok || /^[\s()\-/,&]+$/.test(tok)) return tok;
      if (!hasLatinLetters(tok)) return toLocalizedDigits(tok, 'bn');
      const tl = tok.toLowerCase();
      if (PHRASE_EN_TO_BN[tl]) return PHRASE_EN_TO_BN[tl];
      if (WORD_EN_TO_BN[tl]) return WORD_EN_TO_BN[tl];
      if (UNIT_MAP[tl]?.bn) return UNIT_MAP[tl].bn;
      allKnown = false;
      return tok;
    });
    if (allKnown) {
      return { resolved: toLocalizedDigits(mapped.join(''), 'bn'), exact: true };
    }
    return { resolved: null, exact: false };
  }

  // Target EN
  if (!hasBengaliLetters(raw)) {
    return { resolved: toLocalizedDigits(raw, 'en'), exact: true };
  }
  if (PHRASE_BN_TO_EN[raw]) {
    return { resolved: PHRASE_BN_TO_EN[raw], exact: true };
  }
  if (CATEGORY_MAP[raw]?.en) return { resolved: CATEGORY_MAP[raw].en, exact: true };
  if (PAYMENT_METHOD_MAP[raw]?.en) return { resolved: PAYMENT_METHOD_MAP[raw].en, exact: true };
  if (UNIT_MAP[raw]?.en) return { resolved: UNIT_MAP[raw].en, exact: true };
  if (STATUS_MAP[raw]?.en) return { resolved: STATUS_MAP[raw].en, exact: true };

  const tokens = raw.split(/(\s+|[()\-/,&]+)/);
  let allKnown = true;
  const mapped = tokens.map((tok) => {
    if (!tok || /^[\s()\-/,&]+$/.test(tok)) return tok;
    if (!hasBengaliLetters(tok)) return toLocalizedDigits(tok, 'en');
    if (PHRASE_BN_TO_EN[tok]) return PHRASE_BN_TO_EN[tok];
    if (WORD_BN_TO_EN[tok]) return WORD_BN_TO_EN[tok];
    if (UNIT_MAP[tok]?.en) return UNIT_MAP[tok].en;
    allKnown = false;
    return tok;
  });
  if (allKnown) {
    return { resolved: toLocalizedDigits(mapped.join(''), 'en'), exact: true };
  }
  return { resolved: null, exact: false };
}

/**
 * 3-Layer Zero-Leak Dynamic Text Localizer:
 * Layer 1: Built-in dictionary -> Layer 2: AI cache -> Layer 3: Phonetic fallback (ONLY for person_or_shop)
 * For mode === 'product', phonetic transliteration is STRICTLY disabled so English grocery nouns
 * are never corrupted into phonetic Bangla (e.g., never "Wheat" -> "হুইট").
 */
export function localizeDynamicText(text, lang = 'en', cacheMap = {}, mode = 'person_or_shop') {
  const raw = String(text || '').trim();
  if (!raw) return '';

  // Layer 1: Built-in dictionary
  const dict = resolveWithDictionary(raw, lang);
  if (dict.exact && dict.resolved !== null) {
    return dict.resolved;
  }

  // Layer 2: Cached AI translation
  const modeKey = `${mode}:${lang}:${raw}`;
  const legacyKey = `${lang}:${raw}`;
  if (cacheMap && (cacheMap[modeKey] || cacheMap[legacyKey])) {
    return toLocalizedDigits(cacheMap[modeKey] || cacheMap[legacyKey], lang);
  }

  // Layer 3: For products, NEVER apply phonetic fallback — return clean original until semantic AI resolves
  if (mode === 'product') {
    return raw;
  }

  // For person/shop names in bn mode: partial dictionary + phonetic transliteration fallback
  if (lang === 'bn') {
    const tokens = raw.split(/(\s+|[()\-/,&]+)/);
    const out = tokens.map((tok) => {
      if (!tok || /^[\s()\-/,&]+$/.test(tok)) return tok;
      if (!hasLatinLetters(tok)) return toLocalizedDigits(tok, 'bn');
      const tl = tok.toLowerCase();
      if (PHRASE_EN_TO_BN[tl]) return PHRASE_EN_TO_BN[tl];
      if (WORD_EN_TO_BN[tl]) return WORD_EN_TO_BN[tl];
      if (UNIT_MAP[tl]?.bn) return UNIT_MAP[tl].bn;
      return phoneticWordEnToBn(tok);
    });
    return toLocalizedDigits(out.join(''), 'bn');
  }

  return toLocalizedDigits(raw, 'en');
}

/**
 * Unified Product Display Name Helper:
 * Prefers stored dual-language fields (name_bn / name_en) first, then semantic dictionary / AI cache.
 */
export function getProductDisplayName(itemOrName, lang = 'en', cacheMap = {}) {
  if (!itemOrName) return '';
  if (typeof itemOrName === 'string') {
    return localizeDynamicText(itemOrName, lang, cacheMap, 'product');
  }

  const nameEn = String(itemOrName.name_en || itemOrName.nameEn || '').trim();
  const nameBn = String(itemOrName.name_bn || itemOrName.nameBn || '').trim();
  const fallbackName = String(itemOrName.name || itemOrName.item_name || '').trim();

  if (lang === 'bn') {
    if (nameBn && hasBengaliLetters(nameBn)) return nameBn;
    const source = nameEn || fallbackName;
    if (!source) return '';
    return localizeDynamicText(source, 'bn', cacheMap, 'product');
  }

  if (nameEn && hasLatinLetters(nameEn)) return nameEn;
  const source = nameBn || fallbackName;
  if (!source) return '';
  return localizeDynamicText(source, 'en', cacheMap, 'product');
}
