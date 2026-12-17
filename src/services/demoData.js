/**
 * Rich Pre-Loaded Demo Shop ("বিসমিল্লাহ জেনারেল স্টোর" / "Bismillah General Store")
 * Persisted cleanly in sessionStorage so Guest Demo Mode never fires unauthorized Supabase calls.
 */

const DEMO_STATE_KEY = 'dokan_demo_state_v1';
const DEMO_PROFILE_KEY = 'dokan_demo_profile_v1';

function getDhakaDateKey(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  try {
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return d.toISOString().split('T')[0];
  }
}

function getIsoDaysAgo(daysAgo = 0, hour = 11, minute = 30) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function buildWeeklyTrendsFromTxs(transactions = []) {
  const days = [];
  const today = new Date();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateKey = getDhakaDateKey(i);
    const dayName = i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' });
    const dateLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const dayTxs = transactions.filter((tx) => tx.dateKey === dateKey);
    const sales = dayTxs
      .filter((tx) => tx.type === 'sale')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const expenses = dayTxs
      .filter((tx) => tx.type === 'expense')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
    const bakiGiven = dayTxs
      .filter((tx) => tx.type === 'baki')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    days.push({
      day: dayName,
      date: dateLabel,
      dateKey,
      sales,
      expenses,
      bakiGiven,
    });
  }
  return days;
}

export function createDefaultDemoProfile() {
  return {
    user_id: 'demo-bismillah-store',
    shop_name: 'বিসমিল্লাহ জেনারেল স্টোর',
    owner_name: 'আব্দুর রহমান',
    shop_type: 'Grocery',
    phone: '01711223344',
    personal_whatsapp: '01811223344',
    address: 'মিরপুর-১০, ঢাকা-১২১৬',
    bkash_number: '01711223344',
    nagad_number: '01811223344',
    memo_footer: 'ধন্যবাদ, আবার আসবেন!',
    logo_url: '',
  };
}

export function createDemoDokanState() {
  const inventory = [
    {
      id: 'demo-inv-1',
      name: 'Miniket Rice',
      nameEn: 'Miniket Rice',
      nameBn: 'মিনিকেট চাল',
      name_en: 'Miniket Rice',
      name_bn: 'মিনিকেট চাল',
      category: 'Grains',
      stock: 42,
      unit: 'kg',
      lowStockThreshold: 10,
      costPrice: 68,
      sellingPrice: 76,
      supplier: 'Dhaka Rice Agency',
      sku: 'SKU-DEMO01',
    },
    {
      id: 'demo-inv-2',
      name: 'Soybean Oil 5L',
      nameEn: 'Soybean Oil 5L',
      nameBn: 'সয়াবিন তেল ৫ লিটার',
      name_en: 'Soybean Oil 5L',
      name_bn: 'সয়াবিন তেল ৫ লিটার',
      category: 'Oil & Liquid',
      stock: 4,
      unit: 'pcs',
      lowStockThreshold: 5,
      costPrice: 840,
      sellingPrice: 890,
      supplier: 'Rupchanda Distributor',
      sku: 'SKU-DEMO02',
    },
    {
      id: 'demo-inv-3',
      name: 'Red Lentils',
      nameEn: 'Red Lentils',
      nameBn: 'মসুর ডাল',
      name_en: 'Red Lentils',
      name_bn: 'মসুর ডাল',
      category: 'Grains',
      stock: 18,
      unit: 'kg',
      lowStockThreshold: 5,
      costPrice: 120,
      sellingPrice: 140,
      supplier: 'Kawran Bazar Wholesale',
      sku: 'SKU-DEMO03',
    },
    {
      id: 'demo-inv-4',
      name: 'Farm Eggs',
      nameEn: 'Farm Eggs',
      nameBn: 'ফার্মের ডিম',
      name_en: 'Farm Eggs',
      name_bn: 'ফার্মের ডিম',
      category: 'Dairy & Eggs',
      stock: 120,
      unit: 'pcs',
      lowStockThreshold: 24,
      costPrice: 11,
      sellingPrice: 13,
      supplier: 'Gazipur Poultry',
      sku: 'SKU-DEMO04',
    },
    {
      id: 'demo-inv-5',
      name: 'Sugar',
      nameEn: 'Sugar',
      nameBn: 'চিনি',
      name_en: 'Sugar',
      name_bn: 'চিনি',
      category: 'Grains',
      stock: 3,
      unit: 'kg',
      lowStockThreshold: 5,
      costPrice: 125,
      sellingPrice: 140,
      supplier: 'City Sugar Depot',
      sku: 'SKU-DEMO05',
    },
    {
      id: 'demo-inv-6',
      name: 'Milk Powder',
      nameEn: 'Milk Powder',
      nameBn: 'গুঁড়া দুধ',
      name_en: 'Milk Powder',
      name_bn: 'গুঁড়া দুধ',
      category: 'Dairy & Eggs',
      stock: 9,
      unit: 'packs',
      lowStockThreshold: 4,
      costPrice: 410,
      sellingPrice: 450,
      supplier: 'Marks Dairy',
      sku: 'SKU-DEMO06',
    },
    {
      id: 'demo-inv-7',
      name: 'Tea Leaves',
      nameEn: 'Tea Leaves',
      nameBn: 'চা পাতা',
      name_en: 'Tea Leaves',
      name_bn: 'চা পাতা',
      category: 'Beverages',
      stock: 14,
      unit: 'packs',
      lowStockThreshold: 5,
      costPrice: 185,
      sellingPrice: 220,
      supplier: 'Ispahani Tea',
      sku: 'SKU-DEMO07',
    },
    {
      id: 'demo-inv-8',
      name: 'Onion',
      nameEn: 'Onion',
      nameBn: 'পেঁয়াজ',
      name_en: 'Onion',
      name_bn: 'পেঁয়াজ',
      category: 'Vegetables',
      stock: 25,
      unit: 'kg',
      lowStockThreshold: 8,
      costPrice: 85,
      sellingPrice: 100,
      supplier: 'Shyambazar Traders',
      sku: 'SKU-DEMO08',
    },
    {
      id: 'demo-inv-9',
      name: 'Potato',
      nameEn: 'Potato',
      nameBn: 'আলু',
      name_en: 'Potato',
      name_bn: 'আলু',
      category: 'Vegetables',
      stock: 35,
      unit: 'kg',
      lowStockThreshold: 10,
      costPrice: 45,
      sellingPrice: 55,
      supplier: 'Munshiganj Cold Storage',
      sku: 'SKU-DEMO09',
    },
    {
      id: 'demo-inv-10',
      name: 'Soap',
      nameEn: 'Soap',
      nameBn: 'সাবান',
      name_en: 'Soap',
      name_bn: 'সাবান',
      category: 'Household',
      stock: 2,
      unit: 'pcs',
      lowStockThreshold: 5,
      costPrice: 48,
      sellingPrice: 58,
      supplier: 'Unilever BD',
      sku: 'SKU-DEMO10',
    },
  ];

  const customersBaki = [
    {
      id: 'demo-cust-1',
      customerName: 'মোঃ রহিম মিয়া',
      customerNameBn: 'মোঃ রহিম মিয়া',
      phone: '01712345678',
      address: 'ব্লক-বি, মিরপুর-১০',
      totalDue: 1450,
      lastTransactionDate: getDhakaDateKey(1),
      updatedAt: getIsoDaysAgo(1, 16, 20),
      createdAt: getIsoDaysAgo(6, 10, 0),
      itemsNote: 'মিনিকেট চাল, সয়াবিন তেল',
      status: 'unpaid',
    },
    {
      id: 'demo-cust-2',
      customerName: 'করিম শেখ',
      customerNameBn: 'করিম শেখ',
      phone: '01723456789',
      address: 'সেনপাড়া পর্বতা',
      totalDue: 820,
      lastTransactionDate: getDhakaDateKey(2),
      updatedAt: getIsoDaysAgo(2, 18, 10),
      createdAt: getIsoDaysAgo(5, 11, 0),
      itemsNote: 'চিনি, মসুর ডাল, চা পাতা',
      status: 'unpaid',
    },
    {
      id: 'demo-cust-3',
      customerName: 'সালমা বেগম',
      customerNameBn: 'সালমা বেগম',
      phone: '01819876543',
      address: 'কাজীপাড়া, ঢাকা',
      totalDue: 560,
      lastTransactionDate: getDhakaDateKey(0),
      updatedAt: getIsoDaysAgo(0, 10, 15),
      createdAt: getIsoDaysAgo(4, 14, 0),
      itemsNote: 'ফার্মের ডিম, গুঁড়া দুধ',
      status: 'unpaid',
    },
    {
      id: 'demo-cust-4',
      customerName: 'জামাল উদ্দিন',
      customerNameBn: 'জামাল উদ্দিন',
      phone: '01911223344',
      address: 'শেওড়াপাড়া',
      totalDue: 340,
      lastTransactionDate: getDhakaDateKey(3),
      updatedAt: getIsoDaysAgo(3, 19, 5),
      createdAt: getIsoDaysAgo(6, 15, 0),
      itemsNote: 'পেঁয়াজ, আলু',
      status: 'unpaid',
    },
  ];

  const makeTx = ({
    id,
    daysAgo,
    hour,
    minute,
    type,
    itemName,
    quantity,
    unit,
    unitPrice,
    amount,
    paidAmount,
    dueAmount,
    profit,
    paymentMethod,
    category,
    customerId = null,
    customer = 'Walk-in Customer',
    items = [],
    note = '',
  }) => {
    const createdAt = getIsoDaysAgo(daysAgo, hour, minute);
    const dateKey = getDhakaDateKey(daysAgo);
    return {
      id,
      type,
      description: note || itemName,
      descriptionBn: '',
      itemName,
      quantity,
      unit,
      unitPrice,
      amount,
      paidAmount,
      dueAmount,
      items,
      profit,
      paymentMethod,
      category,
      status: dueAmount > 0 ? (paidAmount > 0 ? 'partial' : 'unpaid') : 'completed',
      customerId,
      customer,
      note: note || itemName,
      timestamp: new Date(createdAt).toLocaleString('en-GB', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      dateKey,
      createdAt,
    };
  };

  const transactions = [
    // Today
    makeTx({
      id: 'demo-tx-1',
      daysAgo: 0,
      hour: 11,
      minute: 45,
      type: 'sale',
      itemName: 'Miniket Rice (5 kg), Soybean Oil 5L (1 pcs)',
      quantity: null,
      unit: '',
      unitPrice: 1270,
      amount: 1270,
      paidAmount: 1270,
      dueAmount: 0,
      profit: 90,
      paymentMethod: 'Cash',
      category: 'Retail Sale',
      items: [
        {
          matchedItemId: 'demo-inv-1',
          item_name: 'Miniket Rice',
          name_en: 'Miniket Rice',
          name_bn: 'মিনিকেট চাল',
          quantity: 5,
          unit: 'kg',
          unit_price: 76,
          buy_price: 68,
          line_total: 380,
        },
        {
          matchedItemId: 'demo-inv-2',
          item_name: 'Soybean Oil 5L',
          name_en: 'Soybean Oil 5L',
          name_bn: 'সয়াবিন তেল ৫ লিটার',
          quantity: 1,
          unit: 'pcs',
          unit_price: 890,
          buy_price: 840,
          line_total: 890,
        },
      ],
      note: 'Sale: Miniket Rice (5 kg), Soybean Oil 5L (1 pcs)',
    }),
    makeTx({
      id: 'demo-tx-2',
      daysAgo: 0,
      hour: 10,
      minute: 15,
      type: 'baki',
      itemName: 'Milk Powder (1 packs), Farm Eggs (8 pcs)',
      quantity: null,
      unit: '',
      unitPrice: 560,
      amount: 560,
      paidAmount: 0,
      dueAmount: 560,
      profit: 56,
      paymentMethod: 'Baki',
      category: 'Baki Credit',
      customerId: 'demo-cust-3',
      customer: 'সালমা বেগম',
      items: [
        {
          matchedItemId: 'demo-inv-6',
          item_name: 'Milk Powder',
          name_en: 'Milk Powder',
          name_bn: 'গুঁড়া দুধ',
          quantity: 1,
          unit: 'packs',
          unit_price: 450,
          buy_price: 410,
          line_total: 450,
        },
        {
          matchedItemId: 'demo-inv-4',
          item_name: 'Farm Eggs',
          name_en: 'Farm Eggs',
          name_bn: 'ফার্মের ডিম',
          quantity: 8,
          unit: 'pcs',
          unit_price: 13.75,
          buy_price: 11,
          line_total: 110,
        },
      ],
      note: 'Baki: সালমা বেগম (Milk Powder, Farm Eggs)',
    }),
    makeTx({
      id: 'demo-tx-3',
      daysAgo: 0,
      hour: 9,
      minute: 20,
      type: 'sale',
      itemName: 'Sugar (3 kg), Tea Leaves (2 packs)',
      quantity: null,
      unit: '',
      unitPrice: 860,
      amount: 860,
      paidAmount: 860,
      dueAmount: 0,
      profit: 115,
      paymentMethod: 'bKash',
      category: 'Retail Sale',
      items: [
        {
          matchedItemId: 'demo-inv-5',
          item_name: 'Sugar',
          name_en: 'Sugar',
          name_bn: 'চিনি',
          quantity: 3,
          unit: 'kg',
          unit_price: 140,
          buy_price: 125,
          line_total: 420,
        },
        {
          matchedItemId: 'demo-inv-7',
          item_name: 'Tea Leaves',
          name_en: 'Tea Leaves',
          name_bn: 'চা পাতা',
          quantity: 2,
          unit: 'packs',
          unit_price: 220,
          buy_price: 185,
          line_total: 440,
        },
      ],
      note: 'Sale: Sugar (3 kg), Tea Leaves (2 packs)',
    }),
    makeTx({
      id: 'demo-tx-4',
      daysAgo: 0,
      hour: 8,
      minute: 40,
      type: 'expense',
      itemName: 'Shop Electricity & Polybags',
      quantity: 1,
      unit: 'pcs',
      unitPrice: 250,
      amount: 250,
      paidAmount: 250,
      dueAmount: 0,
      profit: 0,
      paymentMethod: 'Cash',
      category: 'Operating Expense',
      customer: 'Operating Expense',
      note: 'দোকানের বিদ্যুৎ বিল ও পলিথিন',
    }),
    // Yesterday & earlier (7-day trend)
    makeTx({
      id: 'demo-tx-5',
      daysAgo: 1,
      hour: 17,
      minute: 10,
      type: 'sale',
      itemName: 'Red Lentils (4 kg), Onion (5 kg)',
      quantity: null,
      unit: '',
      unitPrice: 1060,
      amount: 1060,
      paidAmount: 1060,
      dueAmount: 0,
      profit: 155,
      paymentMethod: 'Cash',
      category: 'Retail Sale',
      items: [
        {
          matchedItemId: 'demo-inv-3',
          item_name: 'Red Lentils',
          name_en: 'Red Lentils',
          name_bn: 'মসুর ডাল',
          quantity: 4,
          unit: 'kg',
          unit_price: 140,
          buy_price: 120,
          line_total: 560,
        },
        {
          matchedItemId: 'demo-inv-8',
          item_name: 'Onion',
          name_en: 'Onion',
          name_bn: 'পেঁয়াজ',
          quantity: 5,
          unit: 'kg',
          unit_price: 100,
          buy_price: 85,
          line_total: 500,
        },
      ],
    }),
    makeTx({
      id: 'demo-tx-6',
      daysAgo: 1,
      hour: 16,
      minute: 20,
      type: 'baki',
      itemName: 'Miniket Rice (10 kg), Soybean Oil 5L (1 pcs)',
      quantity: null,
      unit: '',
      unitPrice: 1450,
      amount: 1450,
      paidAmount: 0,
      dueAmount: 1450,
      profit: 130,
      paymentMethod: 'Baki',
      category: 'Baki Credit',
      customerId: 'demo-cust-1',
      customer: 'মোঃ রহিম মিয়া',
      note: 'Baki: মোঃ রহিম মিয়া',
    }),
    makeTx({
      id: 'demo-tx-7',
      daysAgo: 2,
      hour: 15,
      minute: 0,
      type: 'sale',
      itemName: 'Potato (10 kg), Farm Eggs (24 pcs)',
      quantity: null,
      unit: '',
      unitPrice: 862,
      amount: 862,
      paidAmount: 862,
      dueAmount: 0,
      profit: 148,
      paymentMethod: 'Nagad',
      category: 'Retail Sale',
    }),
    makeTx({
      id: 'demo-tx-8',
      daysAgo: 2,
      hour: 12,
      minute: 30,
      type: 'expense',
      itemName: 'Staff Lunch & Shop Cleaning',
      quantity: 1,
      unit: 'pcs',
      unitPrice: 320,
      amount: 320,
      paidAmount: 320,
      dueAmount: 0,
      profit: 0,
      paymentMethod: 'Cash',
      category: 'Operating Expense',
      customer: 'Operating Expense',
      note: 'দোকান পরিষ্কার ও নাস্তা খরচ',
    }),
    makeTx({
      id: 'demo-tx-9',
      daysAgo: 3,
      hour: 18,
      minute: 0,
      type: 'sale',
      itemName: 'Soybean Oil 5L (2 pcs)',
      quantity: 2,
      unit: 'pcs',
      unitPrice: 890,
      amount: 1780,
      paidAmount: 1780,
      dueAmount: 0,
      profit: 100,
      paymentMethod: 'Cash',
      category: 'Retail Sale',
    }),
    makeTx({
      id: 'demo-tx-10',
      daysAgo: 4,
      hour: 14,
      minute: 15,
      type: 'sale',
      itemName: 'Miniket Rice (15 kg)',
      quantity: 15,
      unit: 'kg',
      unitPrice: 76,
      amount: 1140,
      paidAmount: 1140,
      dueAmount: 0,
      profit: 120,
      paymentMethod: 'bKash',
      category: 'Retail Sale',
    }),
    makeTx({
      id: 'demo-tx-11',
      daysAgo: 5,
      hour: 11,
      minute: 30,
      type: 'sale',
      itemName: 'Milk Powder (3 packs)',
      quantity: 3,
      unit: 'packs',
      unitPrice: 450,
      amount: 1350,
      paidAmount: 1350,
      dueAmount: 0,
      profit: 120,
      paymentMethod: 'Cash',
      category: 'Retail Sale',
    }),
    makeTx({
      id: 'demo-tx-12',
      daysAgo: 5,
      hour: 10,
      minute: 0,
      type: 'expense',
      itemName: 'Transport & Rickshaw Fare',
      quantity: 1,
      unit: 'pcs',
      unitPrice: 180,
      amount: 180,
      paidAmount: 180,
      dueAmount: 0,
      profit: 0,
      paymentMethod: 'Cash',
      category: 'Operating Expense',
      customer: 'Operating Expense',
      note: 'মালামাল পরিবহন ভাড়া',
    }),
    makeTx({
      id: 'demo-tx-13',
      daysAgo: 6,
      hour: 16,
      minute: 45,
      type: 'sale',
      itemName: 'Miniket Rice (12 kg), Red Lentils (5 kg)',
      quantity: null,
      unit: '',
      unitPrice: 1612,
      amount: 1612,
      paidAmount: 1612,
      dueAmount: 0,
      profit: 196,
      paymentMethod: 'Cash',
      category: 'Retail Sale',
    }),
  ];

  return {
    shopInfo: {
      id: 'demo-bismillah-store',
      name: 'বিসমিল্লাহ জেনারেল স্টোর',
      proprietor: 'আব্দুর রহমান',
      contact: '01711223344',
    },
    inventory,
    customersBaki,
    transactions,
    weeklyTrends: buildWeeklyTrendsFromTxs(transactions),
  };
}

export function loadDemoState() {
  try {
    const raw = sessionStorage.getItem(DEMO_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.inventory)) {
        return {
          ...parsed,
          weeklyTrends: buildWeeklyTrendsFromTxs(parsed.transactions || []),
        };
      }
    }
  } catch {
    // ignore parse errors
  }
  const fresh = createDemoDokanState();
  saveDemoState(fresh);
  return fresh;
}

export function saveDemoState(state) {
  try {
    const next = {
      ...state,
      weeklyTrends: buildWeeklyTrendsFromTxs(state?.transactions || []),
    };
    sessionStorage.setItem(DEMO_STATE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return state;
  }
}

export function resetDemoState() {
  try {
    sessionStorage.removeItem(DEMO_STATE_KEY);
    sessionStorage.removeItem(DEMO_PROFILE_KEY);
  } catch {
    // ignore
  }
  const fresh = createDemoDokanState();
  saveDemoState(fresh);
  return fresh;
}

export function loadDemoProfile() {
  try {
    const raw = sessionStorage.getItem(DEMO_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  const fresh = createDefaultDemoProfile();
  saveDemoProfile(fresh);
  return fresh;
}

export function saveDemoProfile(profileData) {
  try {
    sessionStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(profileData));
  } catch {
    // ignore
  }
  return profileData;
}
