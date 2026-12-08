import React from 'react';
import {
  Wheat,
  Droplet,
  Egg,
  Milk,
  Coffee,
  CupSoda,
  Cookie,
  Carrot,
  Fish,
  Flame,
  Sparkles,
  Pill,
  PenTool,
  ShoppingBag,
  Package,
  PackagePlus,
  Banknote,
  Smartphone,
  Clock,
  CheckCircle2,
  TrendingDown,
} from 'lucide-react';

const FALLBACK_PALETTES = [
  'bg-emerald-100/80 text-emerald-700',
  'bg-sky-100/80 text-sky-700',
  'bg-violet-100/80 text-violet-700',
  'bg-amber-100/80 text-amber-700',
  'bg-teal-100/80 text-teal-700',
  'bg-indigo-100/80 text-indigo-700',
];

const AVATAR_PALETTES = [
  'bg-emerald-100 text-emerald-800 border-emerald-200',
  'bg-sky-100 text-sky-800 border-sky-200',
  'bg-violet-100 text-violet-800 border-violet-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-teal-100 text-teal-800 border-teal-200',
  'bg-rose-100 text-rose-800 border-rose-200',
];

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

const KEYWORD_RULES = [
  {
    keywords: ['rice', 'chal', 'চাল', 'miniket', 'atta', 'আটা', 'moida', 'ময়দা', 'ময়দা', 'dal', 'ডাল', 'sugar', 'chini', 'চিনি', 'salt', 'lobon', 'লবণ', 'suji', 'সুজি', 'flour', 'lentil', 'grain'],
    icon: Wheat,
    badgeClass: 'bg-amber-100/80 text-amber-700',
  },
  {
    keywords: ['water', 'pani', 'পানি'],
    icon: Droplet,
    badgeClass: 'bg-sky-100/80 text-sky-600',
  },
  {
    keywords: ['oil', 'tel', 'তেল', 'soybean', 'সয়াবিন', 'সয়াবিন', 'mustard', 'sorisha', 'সরিষা', 'ghee', 'ঘি'],
    icon: Droplet,
    badgeClass: 'bg-yellow-100/80 text-amber-700',
  },
  {
    keywords: ['egg', 'dim', 'ডিম'],
    icon: Egg,
    badgeClass: 'bg-orange-100/80 text-orange-600',
  },
  {
    keywords: ['milk', 'dudh', 'দুধ', 'butter', 'cheese', 'doi', 'দই', 'yogurt', 'curd', 'dairy'],
    icon: Milk,
    badgeClass: 'bg-sky-100/80 text-sky-600',
  },
  {
    keywords: ['tea', 'cha', 'চা', 'coffee', 'কফি', 'latte', 'cappuccino'],
    icon: Coffee,
    badgeClass: 'bg-amber-100/80 text-amber-800',
  },
  {
    keywords: ['coke', 'pepsi', 'sprite', 'mojo', '7up', 'juice', 'জুছ', 'জুস', 'drink', 'soda', 'speed', 'energy', 'beverage'],
    icon: CupSoda,
    badgeClass: 'bg-teal-100/80 text-teal-700',
  },
  {
    keywords: ['biscuit', 'বিস্কুট', 'cookie', 'cake', 'কেক', 'bread', 'ruti', 'রুটি', 'paoruti', 'পাউরুটি', 'chips', 'চিপস', 'chanachur', 'চানাচুর', 'noodles', 'নুডলস', 'muri', 'মুড়ি', 'মুড়ি', 'snack', 'bakery'],
    icon: Cookie,
    badgeClass: 'bg-violet-100/80 text-violet-700',
  },
  {
    keywords: ['potato', 'alu', 'আলু', 'onion', 'peyaj', 'পেঁয়াজ', 'পেঁয়াজ', 'garlic', 'rosun', 'রসুন', 'tomato', 'টমেটো', 'apple', 'banana', 'kola', 'কলা', 'mango', 'veg', 'সবজি', 'chili', 'morich', 'মরিচ', 'ginger', 'ada', 'আদা', 'fruit'],
    icon: Carrot,
    badgeClass: 'bg-emerald-100/80 text-emerald-700',
  },
  {
    keywords: ['fish', 'mach', 'মাছ', 'chicken', 'murgi', 'মুরগি', 'beef', 'goru', 'meat', 'মাংস', 'poultry'],
    icon: Fish,
    badgeClass: 'bg-rose-100/80 text-rose-600',
  },
  {
    keywords: ['masala', 'মসলা', 'holud', 'হলুদ', 'spice', 'sauce', 'সস', 'pickle', 'achar', 'আচার'],
    icon: Flame,
    badgeClass: 'bg-orange-100/80 text-orange-700',
  },
  {
    keywords: ['soap', 'saban', 'সাবান', 'shampoo', 'শ্যাম্পু', 'detergent', 'surf', 'wheel', 'toothpaste', 'পেস্ট', 'tissue', 'টিস্যু', 'handwash', 'clean'],
    icon: Sparkles,
    badgeClass: 'bg-cyan-100/80 text-cyan-700',
  },
  {
    keywords: ['medicine', 'osudh', 'ওষুধ', 'napa', 'নাপা', 'paracetamol', 'tablet', 'syrup', 'saline', 'স্যালাইন', 'health'],
    icon: Pill,
    badgeClass: 'bg-rose-100/80 text-rose-600',
  },
  {
    keywords: ['pen', 'কলম', 'khata', 'খাতা', 'book', 'বই', 'battery', 'bulb', 'charger', 'cable', 'recharge', 'flexiload', 'stationery', 'electronics'],
    icon: PenTool,
    badgeClass: 'bg-indigo-100/80 text-indigo-600',
  },
];

export function getProductIconMeta(productName = '', category = '') {
  const haystack = `${productName} ${category}`.toLowerCase();
  for (const rule of KEYWORD_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return { Icon: rule.icon, badgeClass: rule.badgeClass };
    }
  }
  const h = hashString(String(productName || category || 'item').toLowerCase());
  return {
    Icon: h % 2 === 0 ? ShoppingBag : Package,
    badgeClass: FALLBACK_PALETTES[h % FALLBACK_PALETTES.length],
  };
}

export function ProductBadgeIcon({ name = '', category = '', size = 'md' }) {
  const meta = getProductIconMeta(name, category);
  const Icon = meta?.Icon;
  const SafeIcon =
    Icon && (typeof Icon === 'function' || typeof Icon === 'object') ? Icon : Package;
  const badgeClass = meta?.badgeClass || FALLBACK_PALETTES[0];
  const sizeCls =
    size === 'sm'
      ? 'w-7 h-7'
      : size === 'lg'
      ? 'w-10 h-10'
      : 'w-8 h-8';
  const iconCls =
    size === 'sm'
      ? 'w-3.5 h-3.5'
      : size === 'lg'
      ? 'w-5 h-5'
      : 'w-4 h-4';

  return (
    <div
      className={`${sizeCls} rounded-full flex items-center justify-center shrink-0 ${badgeClass}`}
    >
      <SafeIcon className={iconCls} />
    </div>
  );
}

export function getTransactionIconMeta(tx = {}) {
  const type = String(tx.type || '').toLowerCase();
  const pm = String(tx.paymentMethod || tx.payment_method || '').toLowerCase();
  const due = Number(tx.dueAmount ?? tx.due_amount ?? 0);

  if (type === 'expense') {
    return { Icon: TrendingDown, badgeClass: 'bg-rose-100 text-rose-600' };
  }
  if (type === 'restock') {
    return { Icon: PackagePlus, badgeClass: 'bg-indigo-100 text-indigo-600' };
  }
  if (type === 'baki_payment' || (tx.category || '').toLowerCase().includes('settlement')) {
    return { Icon: CheckCircle2, badgeClass: 'bg-emerald-100 text-emerald-700' };
  }
  if (type === 'baki' || type === 'baki_add' || due > 0 || pm === 'baki') {
    return { Icon: Clock, badgeClass: 'bg-amber-100 text-amber-700' };
  }
  if (pm === 'bkash' || pm === 'nagad' || pm === 'card' || pm === 'digital') {
    return { Icon: Smartphone, badgeClass: 'bg-sky-100 text-sky-600' };
  }
  return { Icon: Banknote, badgeClass: 'bg-emerald-100 text-emerald-600' };
}

export function CustomerAvatar({ name = '', size = 'md' }) {
  const clean = String(name || 'C').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  let initials = 'C';
  if (parts.length >= 2) {
    initials = `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  } else if (parts.length === 1) {
    initials = parts[0].slice(0, 2).toUpperCase();
  }

  const h = hashString(clean.toLowerCase());
  const colorCls = AVATAR_PALETTES[h % AVATAR_PALETTES.length];
  const sizeCls =
    size === 'sm'
      ? 'w-7 h-7 text-[10px]'
      : size === 'lg'
      ? 'w-10 h-10 text-xs'
      : 'w-9 h-9 text-[11px]';

  return (
    <div
      className={`${sizeCls} rounded-full border font-extrabold flex items-center justify-center shrink-0 ${colorCls}`}
    >
      {initials}
    </div>
  );
}
