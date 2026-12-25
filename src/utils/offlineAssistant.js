/**
 * Smart Local Offline Assistant Engine for Dokan Helper
 * Handles EN, বাংলা, and Banglish (including common typos like "transistion", "lav", "ke kinse")
 * strictly using the active account's scoped shop data.
 */

const BN_DIGITS = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

const EN_TO_BN = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toAsciiDigits(str = '') {
  return String(str).replace(/[০-৯]/g, (d) => BN_DIGITS[d] || d);
}

function toBnDigits(val) {
  return String(val).replace(/[0-9]/g, (d) => EN_TO_BN[Number(d)] || d);
}

function fmtMoney(amount, useBn) {
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  const formatted = n.toLocaleString('en-IN');
  return useBn ? `৳${toBnDigits(formatted)}` : `৳${formatted}`;
}

import { getBDDateString, getBDDateOffset, getTxBDDateKey } from './bdDate';

function getTodayKey() {
  return getBDDateString(new Date());
}

function getTxDateKey(tx) {
  return getTxBDDateKey(tx);
}

function hasBanglaScript(text = '') {
  return /[\u0980-\u09FF]/.test(String(text));
}

function isBanglish(text = '') {
  return /\b(ajke|ajker|koto|ki ki|korsi|korchi|kinse|kinte|kar|kache|baki|lav|labh|bikri|bechlam|khoroch|joma|shodh|ponno|kom|ase|ache|taka|tk|dokan|transistion|tranzaction|hisab|nam|ke)\b/i.test(
    String(text)
  );
}

/**
 * Generates an accurate offline conversational answer strictly from the active shop's state.
 */
export function generateSmartOfflineAnswer(question = '', state = {}, lang = 'en') {
  const raw = String(question || '').trim();
  const lower = toAsciiDigits(raw).toLowerCase();
  const useBn = lang === 'bn' || hasBanglaScript(raw);
  const mirrorBanglish = !hasBanglaScript(raw) && isBanglish(raw);

  const inventory = Array.isArray(state?.inventory) ? state.inventory : [];
  const dues = Array.isArray(state?.customersBaki) ? state.customersBaki : [];
  const transactions = Array.isArray(state?.transactions) ? state.transactions : [];
  const todayKey = getTodayKey();
  const todayTxs = transactions.filter((tx) => tx && getTxDateKey(tx) === todayKey);

  // Security guardrail (even offline!)
  if (
    /(other user|other account|other shop|another shop|mamar dokan|api key|service role|database password|অন্য দোকান|অন্য অ্যাকাউন্ট|মামার দোকান)/i.test(
      lower
    )
  ) {
    return {
      modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
      reply: useBn
        ? 'দুঃখিত, আমি শুধুমাত্র বর্তমানে লগইন করা আপনার দোকানের হিসাব থেকেই উত্তর দিতে পারি। অন্য কোনো অ্যাকাউন্ট বা দোকানের তথ্য দেখানোর অনুমতি আমার নেই।'
        : 'Sorry, I can only access and answer using the currently signed-in shop’s own records. I cannot view or reveal data belonging to any other account or shop.',
    };
  }

  // Helper labels
  const typeLabel = (tx) => {
    const t = tx?.type || 'sale';
    if (
      t === 'baki_payment' ||
      tx?.category === 'Baki Settlement' ||
      String(tx?.itemName || '').toLowerCase() === 'baki payment'
    ) {
      return useBn ? 'বাকি জমা' : mirrorBanglish ? 'Baki Joma' : 'Due Payment';
    }
    if (t === 'expense') return useBn ? 'খরচ' : mirrorBanglish ? 'Khoroch' : 'Expense';
    if (t === 'baki') return useBn ? 'বাকি বিক্রি' : mirrorBanglish ? 'Baki' : 'Due Sale';
    return useBn ? 'বিক্রি' : mirrorBanglish ? 'Bikri' : 'Sale';
  };

  const custLabel = (tx) => {
    const c = String(tx?.customer || '').trim();
    if (!c || c.toLowerCase() === 'walk-in customer') {
      return useBn ? 'নগদ ক্রেতা (নাম নেই)' : mirrorBanglish ? 'Walk-in (nam save nei)' : 'Walk-in Customer (no name saved)';
    }
    return c;
  };

  const txLine = (tx) => {
    const timeStr = tx?.createdAt
      ? new Date(tx.createdAt).toLocaleTimeString(useBn ? 'bn-BD' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
    const item = tx?.itemName || tx?.description || (useBn ? 'লেনদেন' : 'Transaction');
    const amt = fmtMoney(tx?.amount, useBn);
    const timePart = timeStr ? `[${timeStr}] ` : '';
    return `• ${timePart}**${typeLabel(tx)}**: ${item} — **${amt}** (${custLabel(tx)})`;
  };

  // 1a. Past date queries ("yesterday" / "গতকাল" / "gotokal" / "2 days ago" / "২ দিন আগে")
  if (/(yesterday|gotokal|গতকাল|গত কাল|আগের দিন|2 days ago|২ দিন আগে|দুই দিন আগে|পরশু|porshu)/i.test(lower)) {
    const isTwoDays = /(2 days ago|২ দিন আগে|দুই দিন আগে|পরশু|porshu)/i.test(lower);
    const targetKey = getBDDateOffset(isTwoDays ? -2 : -1);
    const targetLabelBn = isTwoDays ? `২ দিন আগে (${toBnDigits(targetKey)})` : `গতকাল (${toBnDigits(targetKey)})`;
    const targetLabelEn = isTwoDays ? `2 days ago (${targetKey})` : `Yesterday (${targetKey})`;
    const dayTxs = transactions.filter((tx) => tx && getTxDateKey(tx) === targetKey);
    if (dayTxs.length === 0) {
      return {
        modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
        reply: useBn
          ? `${targetLabelBn}-এ কোনো লেনদেন পাওয়া যায়নি (৳০)।`
          : `No transactions were recorded on ${targetLabelEn} (৳0).`,
      };
    }
    const daySales = dayTxs.filter((t) => t.type === 'sale' || t.type === 'baki').reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const dayExp = dayTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const header = useBn
      ? `${targetLabelBn}-এর হিসাব: বিক্রি ${fmtMoney(daySales, true)}, খরচ ${fmtMoney(dayExp, true)} (${toBnDigits(dayTxs.length)}টি লেনদেন):`
      : `${targetLabelEn} summary: Sales ${fmtMoney(daySales, false)}, Expenses ${fmtMoney(dayExp, false)} (${dayTxs.length} transactions):`;
    return {
      modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
      reply: `${header}\n${dayTxs.slice(0, 12).map(txLine).join('\n')}`,
    };
  }

  // 1. Today's transactions / history (including common typos like "transistion", "tranzaction")
  if (/(transact|transist|tranzact|history|list|hisab|ki ki|লেনদেন|হিসাব|তালিকা|কী কী)/i.test(lower)) {
    if (todayTxs.length === 0) {
      return {
        modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
        reply: useBn
          ? 'আজ এখনো কোনো লেনদেন রেকর্ড করা হয়নি।'
          : mirrorBanglish
          ? 'Ajke ekhono kono transaction record kora hoyni.'
          : 'No transactions have been recorded today yet.',
      };
    }

    const totalAmt = todayTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const lines = todayTxs.slice(0, 15).map(txLine).join('\n');
    const countText = useBn ? toBnDigits(todayTxs.length) : todayTxs.length;
    const header = useBn
      ? `আজকের মোট ${countText}টি লেনদেন (মোট ${fmtMoney(totalAmt, true)}):`
      : mirrorBanglish
      ? `Ajker mot ${countText}ti transaction (mot ${fmtMoney(totalAmt, false)}):`
      : `Today's ${countText} transaction(s) (total ${fmtMoney(totalAmt, false)}):`;

    return {
      modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
      reply: `${header}\n${lines}`,
    };
  }

  // 2. Customer lookup ("who bought it", "ke kinse", "name of customer")
  if (/(who bought|who paid|ke kinse|k kinte|ke nilo|ke diyese|which customer|customer name|where did i get|কে কিনছে|কে কিনল|কে নিছে|কে দিয়েছে|কোন গ্রাহক|ক্রেতার নাম|আয় কোথা থেকে)/i.test(lower)) {
    const salesPool = (todayTxs.length > 0 ? todayTxs : transactions).filter(
      (tx) => tx && (tx.type === 'sale' || tx.type === 'baki' || tx.type === 'baki_payment')
    );
    if (salesPool.length === 0) {
      return {
        modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
        reply: useBn
          ? 'এখনো কোনো বিক্রির রেকর্ড পাওয়া যায়নি।'
          : 'No recent sales or payment records were found.',
      };
    }
    const header = useBn
      ? todayTxs.some((t) => t.type === 'sale' || t.type === 'baki')
        ? 'আজকের বিক্রির গ্রাহক তালিকা:'
        : 'সাম্প্রতিক বিক্রির গ্রাহক তালিকা:'
      : mirrorBanglish
      ? 'Bikrir customer list:'
      : 'Customer breakdown from recent sales:';
    return {
      modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
      reply: `${header}\n${salesPool.slice(0, 8).map(txLine).join('\n')}`,
    };
  }

  // 3. Dues / Baki queries
  if (/(baki|due|owe|kar kache|বাকি|পাওনা|কার কাছে)/i.test(lower)) {
    const activeDues = dues
      .filter((c) => Number(c?.totalDue || 0) > 0)
      .sort((a, b) => Number(b.totalDue) - Number(a.totalDue));
    const totalDue = activeDues.reduce((s, c) => s + (Number(c.totalDue) || 0), 0);

    if (activeDues.length === 0) {
      return {
        modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
        reply: useBn
          ? 'বর্তমানে কোনো গ্রাহকের বাকি নেই!'
          : mirrorBanglish
          ? 'Ekhon kono customer er baki nei!'
          : 'All customer dues are currently cleared!',
      };
    }

    const lines = activeDues
      .slice(0, 12)
      .map((c) => `• **${c.customerName}**: ${fmtMoney(c.totalDue, useBn)}${c.phone ? ` (${useBn ? toBnDigits(c.phone) : c.phone})` : ''}`)
      .join('\n');
    const header = useBn
      ? `মোট বাকি ${fmtMoney(totalDue, true)} (${toBnDigits(activeDues.length)} জন গ্রাহক):`
      : mirrorBanglish
      ? `Mot baki ${fmtMoney(totalDue, false)} (${activeDues.length} jon customer):`
      : `Total pending dues: ${fmtMoney(totalDue, false)} across ${activeDues.length} customer(s):`;

    return {
      modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
      reply: `${header}\n${lines}`,
    };
  }

  // 4. Inventory & Low Stock (including specific product lookup across name_en & name_bn)
  const matchedProduct = inventory.find((item) => {
    const en = String(item?.nameEn || item?.name || '').toLowerCase();
    const bn = String(item?.nameBn || '').toLowerCase();
    return (en && en.length > 2 && lower.includes(en)) || (bn && bn.length > 1 && lower.includes(bn));
  });

  if (matchedProduct) {
    const pName = useBn ? matchedProduct.nameBn || matchedProduct.name : matchedProduct.nameEn || matchedProduct.name;
    const stockVal = useBn ? toBnDigits(matchedProduct.stock) : matchedProduct.stock;
    return {
      modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
      reply: useBn
        ? `**${pName}**: বর্তমান স্টক **${stockVal} ${matchedProduct.unit || ''}**, বিক্রয়মূল্য ${fmtMoney(matchedProduct.sellingPrice, true)}।`
        : `**${pName}**: Current stock is **${stockVal} ${matchedProduct.unit || ''}**, selling price ${fmtMoney(matchedProduct.sellingPrice, false)}.`,
    };
  }

  if (/(low stock|stock|kon ponno|kom|inventory|স্টক|কম|পণ্য|মজুদ)/i.test(lower)) {
    const lowItems = inventory.filter(
      (i) => Number(i?.stock || 0) <= Math.max(5, Number(i?.lowStockThreshold || 0))
    );
    if (lowItems.length === 0) {
      return {
        modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
        reply: useBn
          ? 'সব পণ্যের পর্যাপ্ত স্টক রয়েছে!'
          : mirrorBanglish
          ? 'Shob ponner stock thik ache!'
          : 'All products are currently well stocked!',
      };
    }
    const lines = lowItems
      .slice(0, 12)
      .map((i) => {
        const name = useBn ? i.nameBn || i.name : i.nameEn || i.name;
        const qty = useBn ? toBnDigits(i.stock) : i.stock;
        return `• **${name}**: ${qty} ${i.unit || ''}`;
      })
      .join('\n');
    const header = useBn
      ? `কম স্টকে থাকা ${toBnDigits(lowItems.length)}টি পণ্য:`
      : mirrorBanglish
      ? `Kom stock e thaka ${lowItems.length}ti ponno:`
      : `${lowItems.length} low-stock item(s):`;
    return {
      modelUsed: useBn ? 'অফলাইন সহায়ক' : 'Offline Assistant',
      reply: `${header}\n${lines}`,
    };
  }

  // 5. Sales, Expenses & Net Profit Summary (Default smart summary)
  const todaySales = todayTxs
    .filter((t) => t.type === 'sale' && t.category !== 'Baki Settlement')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const dueCollected = todayTxs
    .filter((t) => t.category === 'Baki Settlement' || t.type === 'baki_payment')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const todayExpenses = todayTxs
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const itemProfit = todayTxs
    .filter((t) => t.type === 'sale' || t.type === 'baki')
    .reduce((s, t) => s + (Number(t.profit) || 0), 0);
  const operatingExp = todayTxs
    .filter((t) => t.type === 'expense' && t.category !== 'Inventory Restock')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const netProfit = itemProfit > 0 ? itemProfit - operatingExp : todaySales - todayExpenses;
  const totalDue = dues.reduce((s, c) => s + Math.max(0, Number(c?.totalDue || 0)), 0);

  if (useBn) {
    return {
      modelUsed: 'অফলাইন সহায়ক',
      reply: [
        `**আজকের দোকানের সারাংশ (${toBnDigits(todayTxs.length)}টি লেনদেন):**`,
        `• মোট বিক্রি: **${fmtMoney(todaySales, true)}**`,
        `• বাকি আদায়: **${fmtMoney(dueCollected, true)}**`,
        `• মোট খরচ: **${fmtMoney(todayExpenses, true)}**`,
        `• নিট লাভ: **${fmtMoney(netProfit, true)}**`,
        `• মোট বকেয়া: **${fmtMoney(totalDue, true)}**`,
      ].join('\n'),
    };
  }

  return {
    modelUsed: 'Offline Assistant',
    reply: [
      `**Today's Shop Summary (${todayTxs.length} transactions):**`,
      `• Sales: **${fmtMoney(todaySales, false)}**`,
      `• Due Collected: **${fmtMoney(dueCollected, false)}**`,
      `• Expenses: **${fmtMoney(todayExpenses, false)}**`,
      `• Net Profit: **${fmtMoney(netProfit, false)}**`,
      `• Total Pending Dues: **${fmtMoney(totalDue, false)}**`,
    ].join('\n'),
  };
}

/**
 * Enhanced offline command parser for Bangla, Banglish & English voice/text entries.
 */
export function parseSmartOfflineCommand(rawText = '', state = {}) {
  const normalized = toAsciiDigits(String(rawText || '').trim());
  const lower = normalized.toLowerCase();

  const inventory = Array.isArray(state?.inventory) ? state.inventory : [];
  const customers = Array.isArray(state?.customersBaki) ? state.customersBaki : [];

  // Distinguish "Add New Product to Inventory" (NO matching) vs explicit "Restock" (strict whole-word matching)
  const isExplicitRestock = /(restock|রিস্টক|স্টক বাড়াও|স্টক বাড়াও|স্টক যোগ|add stock|stock add)/i.test(lower);
  const isNewProductCmd =
    !isExplicitRestock &&
    /(add to inventory|add new product|new product|add product|নতুন পণ্য|ইনভেন্টরিতে অ্যাড|ইনভেন্টরিতে যোগ|ইনভেন্টরি তে অ্যাড)/i.test(
      lower
    );

  // Extract type
  let type = 'sale';
  if (/(joma|shodh|paid due|baki dilo|জমা|পরিশোধ|শোধ)/i.test(lower)) {
    type = 'baki_payment';
  } else if (/(khoroch|expense|bill|vara|rent|biddut|খরচ|বিল|ভাড়া|বিদ্যুৎ)/i.test(lower)) {
    type = 'expense';
  } else if (isNewProductCmd || isExplicitRestock || /(kinlam|স্টক|কিনলাম|মাল ক্রয়)/i.test(lower)) {
    type = 'restock';
  } else if (/(baki|due|credit|বাকি)/i.test(lower)) {
    type = 'baki_add';
  }

  // Extract quantity & unit (e.g. "2 kg", "৫ লিটার")
  const qtyMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(kg|g|gm|gram|l|liter|litre|ml|pcs|pc|pack|packs|hali|dozen|কেজি|গ্রাম|লিটার|পিস|টা|প্যাকেট|হালি|ডজন)/i);
  const quantity = qtyMatch ? Number(qtyMatch[1]) : 1;
  const rawUnit = qtyMatch ? qtyMatch[2].toLowerCase() : 'pcs';
  const unitMap = {
    'কেজি': 'kg', 'গ্রাম': 'gm', 'লিটার': 'L', 'পিস': 'pcs', 'টা': 'pcs',
    'প্যাকেট': 'packs', 'হালি': 'hali', 'ডজন': 'dozen', 'l': 'L', 'liter': 'L', 'litre': 'L',
  };
  const unit = unitMap[rawUnit] || rawUnit;

  // Extract Taka amount (prefer number right next to taka/tk/টাকা, else last standalone number)
  const takaMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:taka|tk|৳|টাকা)/i);
  const allNums = normalized.match(/\d+(?:\.\d+)?/g) || [];
  const amount = takaMatch
    ? Number(takaMatch[1])
    : allNums.length > 0
    ? Number(allNums[allNums.length - 1])
    : 0;

  // Extract BD phone if mentioned
  const phoneMatch = normalized.match(/(?:\+?88)?(01\d{9})/);
  const customerPhone = phoneMatch ? phoneMatch[1] : '';

  // Strict whole-word token match (NEVER matches "cha" inside "Miniket Chal")
  const matchesWholeWord = (textStr, term) => {
    const t = String(term || '').trim().toLowerCase();
    if (!t || t.length < 2) return false;
    const textTokens = String(textStr || '')
      .toLowerCase()
      .split(/[\s,./()\-_]+/)
      .filter(Boolean);
    const termTokens = t.split(/[\s,./()\-_]+/).filter(Boolean);
    if (termTokens.length === 0) return false;
    return termTokens.every((tok) => textTokens.includes(tok));
  };

  // Match existing inventory ONLY when NOT adding a brand-new product
  const matchedInv = isNewProductCmd
    ? null
    : inventory.find((item) => {
        const candidates = [item?.name, item?.nameEn, item?.name_en, item?.nameBn, item?.name_bn]
          .map((v) => String(v || '').trim())
          .filter(Boolean);
        return candidates.some((c) => matchesWholeWord(lower, c));
      });

  // Match existing customer
  const matchedCust = customers.find((c) => {
    const cn = String(c?.customerName || '').toLowerCase().trim();
    const first = cn.split(' ')[0];
    return (cn && matchesWholeWord(lower, cn)) || (first && first.length > 2 && matchesWholeWord(lower, first));
  });

  // Fallback customer name extraction (first word before number on baki / payment commands)
  let extractedCustName = matchedCust?.customerName || null;
  if (!extractedCustName && (type === 'baki_add' || type === 'baki_payment')) {
    const firstWord = normalized.split(/\s+/)[0]?.trim();
    if (firstWord && !/\d/.test(firstWord) && firstWord.length >= 2) {
      extractedCustName = firstWord;
    }
  }

  return {
    type,
    isNewProduct: isNewProductCmd,
    title: rawText.trim(),
    matchedInventoryId: isNewProductCmd ? null : (matchedInv?.id || null),
    matchedItem: isNewProductCmd ? null : (matchedInv?.name || null),
    quantity,
    unit: matchedInv?.unit || unit,
    amount,
    total_amount: amount,
    paid_amount: type === 'baki_add' ? 0 : amount,
    due_amount: type === 'baki_add' ? amount : 0,
    customerName: extractedCustName || (type === 'expense' ? 'Operating Expense' : 'Walk-in Customer'),
    customerPhone: customerPhone || matchedCust?.phone || '',
    matchedCustomerId: matchedCust?.id || null,
    paymentMethod: type === 'baki_add' ? 'Baki' : 'Cash',
    items: matchedInv || amount > 0 || isNewProductCmd
      ? [{
          matchedItemId: isNewProductCmd ? null : (matchedInv?.id || null),
          isNewProduct: isNewProductCmd,
          item_name: isNewProductCmd ? rawText.trim() : (matchedInv?.name || rawText.trim()),
          name_en: isNewProductCmd ? rawText.trim() : (matchedInv?.nameEn || matchedInv?.name || rawText.trim()),
          name_bn: isNewProductCmd ? '' : (matchedInv?.nameBn || ''),
          quantity,
          unit: matchedInv?.unit || unit,
          unit_price: quantity > 0 && amount > 0 ? Math.round((amount / quantity) * 100) / 100 : (matchedInv?.sellingPrice || 0),
          line_total: amount > 0 ? amount : Math.round((matchedInv?.sellingPrice || 0) * quantity * 100) / 100,
        }]
      : [],
  };
}
