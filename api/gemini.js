import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { z } from 'zod';

// Ensure environment variables from .env are loaded
dotenv.config();

// Maximum allowed payload size: 10MB (to support base64 receipt photos)
const MAX_PAYLOAD_SIZE = 10 * 1024 * 1024;

// In-memory state-hash cache for business insights to avoid burning duplicate tokens
const insightsCache = new Map();

/**
 * Universal JSON response helper compatible with Vercel and raw Node/Vite connect middleware
 */
function sendJson(res, statusCode, data) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(data);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

/**
 * Reads stream body if not already parsed by middleware
 */
async function parseBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_PAYLOAD_SIZE) {
        req.destroy();
        reject(new Error('PAYLOAD_TOO_LARGE'));
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        resolve(null);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Robust JSON extractor: strips <think>...</think> reasoning blocks, markdown code fences,
 * and locates the outer JSON object or array safely.
 */
function extractJson(text) {
  if (!text || typeof text !== 'string') return {};
  // Strip <think>...</think> tags (common in reasoning models)
  const withoutThink = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  try {
    return JSON.parse(withoutThink);
  } catch (e) {
    const match = withoutThink.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (match && match[1]) {
      try {
        return JSON.parse(match[1].trim());
      } catch {}
    }
    const firstBrace = withoutThink.indexOf('{');
    const lastBrace = withoutThink.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(withoutThink.substring(firstBrace, lastBrace + 1));
      } catch {}
    }
    const firstBracket = withoutThink.indexOf('[');
    const lastBracket = withoutThink.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(withoutThink.substring(firstBracket, lastBracket + 1));
      } catch {}
    }
    throw e;
  }
}

// -------------------------------------------------------------
// STRICT & RESILIENT ZOD VALIDATION SCHEMAS
// -------------------------------------------------------------

const RequestEnvelopeSchema = z.object({
  action: z.enum(['parse_command', 'scan_receipt', 'generate_insights', 'shop_qa', 'assistant_chat']),
  payload: z.any().optional().default({})
});

const ParsedCommandOutputSchema = z.object({
  type: z.string().optional().nullable().transform((val) => {
    const s = String(val || '').toLowerCase().trim();
    if (['baki_payment', 'shodh', 'cleared'].includes(s)) return 'baki_payment';
    if (['baki_add', 'baki', 'due', 'credit'].includes(s)) return 'baki_add';
    if (['expense', 'khoroch', 'cost'].includes(s)) return 'expense';
    if (['restock', 'purchase', 'wholesale'].includes(s)) return 'restock';
    return 'sale';
  }).default('sale'),
  matchedCustomerId: z.string().optional().nullable().default(null),
  customerName: z.string().optional().nullable().default(null),
  matchedItemId: z.string().optional().nullable().default(null),
  itemName: z.string().optional().nullable().default(null),
  quantity: z.preprocess((val) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return isNaN(n) ? null : n;
  }, z.number().nullable().optional()).default(null),
  unit: z.string().optional().nullable().default(null),
  amount: z.preprocess((val) => {
    if (val === null || val === undefined || val === '') return 0;
    const n = Number(String(val).replace(/[^0-9.-]+/g, ''));
    return isNaN(n) ? 0 : n;
  }, z.number()).default(0),
  note: z.string().optional().nullable().default('')
});

const ReceiptScanOutputSchema = z.object({
  type: z.string().optional().nullable().transform((val) => {
    const s = String(val || '').toLowerCase().trim();
    return s === 'sale' ? 'sale' : 'expense';
  }).default('expense'),
  item: z.string().optional().nullable().default('Scanned Items'),
  quantity: z.preprocess(val => String(val ?? '1'), z.string()).default('1'),
  amount: z.preprocess(val => {
    const n = Number(String(val ?? 0).replace(/[^0-9.-]+/g, ''));
    return isNaN(n) ? 0 : n;
  }, z.number()).default(0),
  customer: z.string().optional().nullable().default(null),
  note: z.string().optional().nullable().default(''),
  vendor: z.string().optional().nullable().default('Supplier / Counter Memo'),
  lineItems: z.array(z.object({
    name: z.string().optional().nullable().default('Item'),
    qty: z.preprocess(val => String(val ?? '1'), z.string()).default('1'),
    total: z.preprocess(val => {
      const n = Number(String(val ?? 0).replace(/[^0-9.-]+/g, ''));
      return isNaN(n) ? 0 : n;
    }, z.number()).default(0)
  })).optional().default([])
});

const InsightItemSchema = z.object({
  id: z.string().optional().nullable().default(() => `insight-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`),
  type: z.string().optional().nullable().transform((val) => {
    const s = String(val || '').toLowerCase().trim();
    if (s.includes('warn')) return 'warning';
    if (s.includes('succ') || s.includes('good')) return 'success';
    return 'tip';
  }).default('tip'),
  title: z.string().optional().nullable().default(''),
  desc: z.string().optional().nullable().default(''),
  actionText: z.string().optional().nullable().default('View')
});

const InsightsOutputSchema = z.array(InsightItemSchema);

const ShopQaOutputSchema = z.object({
  answer: z.string().optional().nullable().default(''),
  answerBn: z.string().optional().nullable().default(''),
  keyMetric: z.string().optional().nullable().default(''),
  intent: z.string().optional().nullable().default('general')
});

const ProposedActionSchema = z.object({
  type: z.string().optional().nullable().transform((val) => {
    const s = String(val || '').toLowerCase().trim();
    if (['baki_payment', 'shodh', 'cleared'].includes(s)) return 'baki_payment';
    if (['baki_add', 'baki', 'due', 'credit'].includes(s)) return 'baki_add';
    if (['expense', 'khoroch', 'cost'].includes(s)) return 'expense';
    if (['restock', 'purchase', 'wholesale'].includes(s)) return 'restock';
    return 'sale';
  }).default('sale'),
  item_name: z.string().optional().nullable().default(null),
  matchedItemId: z.string().optional().nullable().default(null),
  quantity: z.preprocess((val) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return isNaN(n) ? null : n;
  }, z.number().nullable().optional()).default(null),
  unit: z.string().optional().nullable().default(null),
  amount: z.preprocess((val) => {
    if (val === null || val === undefined || val === '') return 0;
    const n = Number(String(val).replace(/[^0-9.-]+/g, ''));
    return isNaN(n) ? 0 : n;
  }, z.number()).default(0),
  payment_method: z.string().optional().nullable().default('Cash'),
  customer_name: z.string().optional().nullable().default(null),
  matchedCustomerId: z.string().optional().nullable().default(null),
  note: z.string().optional().nullable().default('')
});

const AssistantChatOutputSchema = z.object({
  mode: z.string().optional().nullable().transform((val) => {
    return String(val || '').toLowerCase().trim() === 'action' ? 'action' : 'answer';
  }).default('answer'),
  reply: z.string().optional().nullable().default(''),
  proposedAction: ProposedActionSchema.optional().nullable().default(null)
});

// -------------------------------------------------------------
// MODEL CATALOG & DISPLAY NAMES (Exact 5 Configured Models)
// -------------------------------------------------------------

const MODEL_DISPLAY_NAMES = {
  'gemini-2.5-flash-lite': 'Gemini Flash-Lite',
  'gemma-4-31b-it': 'Gemma 4 31B (Google)',
  'gemma-4-26b-a4b-it': 'Gemma 4 26B MoE (Google)',
  'openai/gpt-oss-120b': 'GPT-OSS 120B (Groq)',
  'openai/gpt-oss-20b': 'GPT-OSS 20B (Groq)',
};

const DEFAULT_GOOGLE_MODELS = [
  'gemini-2.5-flash-lite',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
];

const DEFAULT_GROQ_MODELS = [
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
];

async function callGoogleModel(ai, model, contents, temperature = 0.2) {
  const isGemma = model.startsWith('gemma-');
  const config = isGemma
    ? { temperature }
    : { responseMimeType: 'application/json', temperature };

  const response = await ai.models.generateContent({
    model,
    contents,
    config,
  });

  return {
    text: response.text || '{}',
    provider: MODEL_DISPLAY_NAMES[model] || model,
    modelId: model,
  };
}

async function callGoogleCascade(ai, contents, temperature = 0.2, candidateModels = DEFAULT_GOOGLE_MODELS) {
  let lastErr = null;
  for (const model of candidateModels) {
    try {
      const res = await callGoogleModel(ai, model, contents, temperature);
      console.log(`[AI Router] Answered via Google model: ${model}`);
      return res;
    } catch (err) {
      lastErr = err;
      console.warn(`[AI Router] Google model ${model} failed:`, err.message);
    }
  }
  throw lastErr || new Error('All Google candidate models failed');
}

async function callGroqModel(model, promptText, temperature = 0.2) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'your_groq_api_key_here') {
    throw new Error('GROQ_API_KEY is not configured');
  }

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: promptText }],
      temperature,
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Groq HTTP ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || '{}';
  return {
    text: content,
    provider: MODEL_DISPLAY_NAMES[model] || model,
    modelId: model,
  };
}

async function callGroqCascade(promptText, temperature = 0.2, candidateModels = DEFAULT_GROQ_MODELS) {
  let lastErr = null;
  for (const model of candidateModels) {
    try {
      const res = await callGroqModel(model, promptText, temperature);
      console.log(`[AI Router] Answered via Groq model: ${model}`);
      return res;
    } catch (err) {
      lastErr = err;
      console.warn(`[AI Router] Groq model ${model} failed:`, err.message);
    }
  }
  throw lastErr || new Error('All Groq candidate models failed');
}

// -------------------------------------------------------------
// VERCEL SERVERLESS FUNCTION & VITE PROXY HANDLER
// -------------------------------------------------------------

export default async function handler(req, res) {
  // 1. Allow POST only
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method Not Allowed. Only POST is supported.' });
  }

  // 2. Read and parse request body
  let rawBody;
  try {
    rawBody = await parseBody(req);
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'Payload too large. Maximum size is 10MB.' });
    }
    return sendJson(res, 400, { error: 'Invalid JSON payload' });
  }

  // 3. Strict Zod Validation of Request Payload
  const parseResult = RequestEnvelopeSchema.safeParse(rawBody);
  if (!parseResult.success) {
    return sendJson(res, 400, {
      error: 'Invalid request schema',
      details: parseResult.error.format()
    });
  }

  const { action, payload } = parseResult.data;
  const geminiKey = process.env.GEMINI_API_KEY;
  const hasGemini = !!(geminiKey && geminiKey.trim() !== '' && geminiKey !== 'your_gemini_api_key_here');
  const groqKey = process.env.GROQ_API_KEY;
  const hasGroq = !!(groqKey && groqKey.trim() !== '' && groqKey !== 'your_groq_api_key_here');

  if (!hasGemini && !hasGroq) {
    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'No AI API keys configured on server. Falling back to local offline engine.',
      mode: 'offline_fallback'
    });
  }

  const ai = hasGemini ? new GoogleGenAI({ apiKey: geminiKey.trim() }) : null;

  // ==========================================================================
  // ACTION 1: parse_command (Primary: Gemini Flash-Lite -> Fallback: Groq GPT-OSS)
  // ==========================================================================
  if (action === 'parse_command') {
    const text = payload?.text || '';
    const context = payload?.context || {};
    const bakiList = Array.isArray(context.bakiList) ? context.bakiList : [];
    const inventory = Array.isArray(context.inventory) ? context.inventory : [];

    if (!text.trim()) {
      return sendJson(res, 400, { error: 'No text provided for parse_command' });
    }

    const commandPrompt = `Act as an intelligent retail bookkeeping assistant for a Bangladeshi grocery shop (Mudi Dokan).
Analyze the shopkeeper's voice transcript or typed entry in Bangla, Banglish, or English:
"${text}"

CURRENT LIVE STORE CONTEXT:
[EXISTING BAKI / DEBTOR CUSTOMERS]:
${JSON.stringify(bakiList, null, 2)}

[CURRENT INVENTORY CATALOG]:
${JSON.stringify(inventory, null, 2)}

PARSING RULES & INSTRUCTIONS:
1. Transaction "type":
   - "sale": Regular retail sale of goods (e.g. "bikri", "bechlam", "বিক্রি", "sold", "cash sale").
   - "expense": Operating costs, utilities/bills, rent, transport, tea/snacks ("khoroch", "bill", "rent", "vara", "খরচ").
   - "baki_add": Customer takes goods on credit/due ("baki nilo", "bakite dilam", "বাকি", "due", "credit", "dhar").
   - "baki_payment": Customer pays back / clears existing due ("baki shodh", "shodh dilo", "baki dilo", "বাকি পরিশোধ", "পরিশোধ").
   - "restock": Shopkeeper purchases wholesale inventory ("mal kinlam", "restock", "mal anlam", "পাইকারি কিনলাম").

2. CONTEXT-AWARE INTELLIGENT MATCHING:
   - Match Customer: If the mentioned customer matches someone in [EXISTING BAKI], "matchedCustomerId" MUST be their exact "id", and "customerName" MUST be their exact "customerName". Otherwise "matchedCustomerId" is null.
   - Match Inventory: If the mentioned item matches [CURRENT INVENTORY], "matchedItemId" MUST be its exact "id", and "itemName" MUST be its exact "name". Otherwise "matchedItemId" is null.

3. NUMERIC EXTRACTION:
   - "quantity": Extract numeric quantity as a number or null (convert Bengali digits ০-৯ to 0-9). For eggs, 1 hali = 4 pcs.
   - "unit": Extract unit ("kg", "liters", "pcs", "packs").
   - "amount": Extract numeric Taka amount ONLY if explicitly mentioned by the user (or if selling a matched inventory item with a known price). If the user does NOT mention a price/amount (e.g., "10 kg sugar stock koresi"), set "amount": 0 — NEVER guess or invent a random price.
   - "note": 1-line clean summary of what was detected.

Return strictly a valid JSON object matching this schema (no extra prose):
{
  "type": "sale" | "expense" | "baki_add" | "baki_payment" | "restock",
  "matchedCustomerId": string | null,
  "customerName": string | null,
  "matchedItemId": string | null,
  "itemName": string | null,
  "quantity": number | null,
  "unit": string | null,
  "amount": number,
  "note": string
}`;

    if (hasGemini) {
      try {
        const { text: rawText, provider } = await callGoogleCascade(ai, [commandPrompt], 0.1, DEFAULT_GOOGLE_MODELS);
        const rawJson = extractJson(rawText);
        const validated = ParsedCommandOutputSchema.parse(rawJson);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (geminiErr) {
        console.warn('Google models failed for parse_command, falling back to Groq:', geminiErr.message);
      }
    }

    if (hasGroq) {
      try {
        const { text: rawText, provider } = await callGroqCascade(commandPrompt, 0.1, ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']);
        const rawJson = extractJson(rawText);
        const validated = ParsedCommandOutputSchema.parse(rawJson);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (groqErr) {
        console.error('Groq fallback failed for parse_command:', groqErr.message);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'All AI models unavailable. Using local fallback.',
      mode: 'offline_fallback'
    });
  }

  // ==========================================================================
  // ACTION 2: scan_receipt (Multimodal Receipt Image Scanning -> Gemini Flash-Lite)
  // ==========================================================================
  if (action === 'scan_receipt') {
    const { image, mimeType = 'image/jpeg' } = payload || {};
    if (!image) {
      return sendJson(res, 400, { error: 'Missing base64 image data in payload' });
    }

    const cleanBase64 = image.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    const receiptPrompt = `Act as an intelligent document OCR and bookkeeping parser for a Bangladeshi retail/wholesale trade cash memo or receipt.
Inspect this image carefully.
1. Determine if this is a wholesale supplier receipt (an "expense" for stock restock) or counter sales memo (a "sale").
2. Extract the vendor/shop name or customer name.
3. Extract the primary item or list of items and quantities.
4. Extract the total final amount in Bangladeshi Taka (৳). Notice both Bengali digits (০-৯) and English digits.
5. Provide a short 1-line summary note.

Return strictly a valid JSON object:
{
  "type": "expense" | "sale",
  "item": string,
  "quantity": string,
  "amount": number,
  "customer": string | null,
  "note": string,
  "vendor": string,
  "lineItems": [
    { "name": string, "qty": string, "total": number }
  ]
}`;

    if (hasGemini) {
      try {
        const contents = [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: cleanBase64,
            }
          },
          receiptPrompt
        ];
        const { text: rawText, provider } = await callGoogleCascade(ai, contents, 0.1, ['gemini-2.5-flash-lite']);
        const rawJson = extractJson(rawText);
        const validated = ReceiptScanOutputSchema.parse(rawJson);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (geminiErr) {
        console.warn('Gemini Vision failed:', geminiErr.message);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'Receipt scan vision fallback triggered.',
      mode: 'offline_fallback'
    });
  }

  // ==========================================================================
  // ACTION 3: generate_insights (Cached + Groq GPT-OSS 120B/20B -> Gemini Flash-Lite)
  // ==========================================================================
  if (action === 'generate_insights') {
    const { summary } = payload || {};
    const cacheKey = JSON.stringify(summary || {});
    if (insightsCache.has(cacheKey)) {
      return sendJson(res, 200, {
        success: true,
        fallback: false,
        provider: 'Memory Cache (Insights)',
        source: 'Memory Cache (Insights)',
        data: insightsCache.get(cacheKey)
      });
    }

    const insightsPrompt = `You are an experienced retail business advisor for Bangladeshi grocery shopkeepers.
Here is the current snapshot of today's shop operations:
- Today's Sales: ৳${summary?.todaySales || 0}
- Today's Expenses: ৳${summary?.todayExpenses || 0}
- Net Profit: ৳${(summary?.todaySales || 0) - (summary?.todayExpenses || 0)}
- Total Outstanding Customer Baki (Dues): ৳${summary?.totalBaki || 0} (${summary?.debtorCount || 0} customers pending)
- Low Stock Products: ${JSON.stringify(summary?.lowStockItems || [])}

Provide exactly 2 to 3 practical, friendly, high-impact business insights or recommendations tailored for a local Bangladeshi store.
Format your answer strictly as a JSON object with an "insights" array:
{
  "insights": [
    {
      "id": string,
      "type": "warning" | "tip" | "success",
      "title": string,
      "desc": string,
      "actionText": string
    }
  ]
}`;

    if (hasGroq) {
      try {
        const { text: rawText, provider } = await callGroqCascade(insightsPrompt, 0.3, ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
        const parsed = extractJson(rawText);
        const list = Array.isArray(parsed) ? parsed : (parsed.insights || parsed.recommendations || []);
        const validated = InsightsOutputSchema.parse(list);
        insightsCache.set(cacheKey, validated);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (groqErr) {
        console.warn('Groq failed for generate_insights, trying Google fallback:', groqErr.message);
      }
    }

    if (hasGemini) {
      try {
        const { text: rawText, provider } = await callGoogleCascade(ai, [insightsPrompt], 0.3, DEFAULT_GOOGLE_MODELS);
        const parsed = extractJson(rawText);
        const list = Array.isArray(parsed) ? parsed : (parsed.insights || parsed.recommendations || []);
        const validated = InsightsOutputSchema.parse(list);
        insightsCache.set(cacheKey, validated);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (geminiErr) {
        console.error('Google fallback failed for generate_insights:', geminiErr.message);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Rules Engine',
      source: 'Local Rules Engine',
      message: 'AI unavailable for insights, using local rules.',
      mode: 'offline_fallback'
    });
  }

  // ==========================================================================
  // ACTION 4: shop_qa (Hybrid Q&A -> Groq GPT-OSS 20B/120B -> Gemini Flash-Lite)
  // ==========================================================================
  if (action === 'shop_qa') {
    const { question, retrievedContext } = payload || {};
    if (!question || !question.trim()) {
      return sendJson(res, 400, { error: 'No question provided for shop_qa' });
    }

    const qaPrompt = `You are "Dokan Helper AI", the dedicated financial and operational intelligence assistant for a Bangladeshi grocery shop.
Answer the shopkeeper's question accurately using ONLY the verified shop context provided below.

QUESTION ASKED BY SHOPKEEPER:
"${question}"

VERIFIED SHOP GROUND TRUTH CONTEXT (Hybrid Retrieved):
${JSON.stringify(retrievedContext || {}, null, 2)}

GUIDELINES:
1. Provide a direct, crisp, helpful answer with exact numbers (in ৳ Taka) and names.
2. Provide both a clear English response AND an authentic, natural Bengali response ("সহজ বাংলা").
3. Extract the single most important summary metric (e.g. "৳ ৩,৪০০ বাকি (করিম স্টোর)" or "২টি পণ্য স্টকে কম" or "আজকের লাভ ৳ ১,৪৫০").
4. Return strictly a valid JSON object matching:
{
  "answer": "Clear English answer stating the exact figure, person, or stock situation.",
  "answerBn": "সহজ বাংলায় স্পষ্ট ও সরাসরি উত্তর।",
  "keyMetric": "Short badge text highlighting the key metric",
  "intent": "baki" | "inventory" | "finance" | "general"
}`;

    if (hasGroq) {
      try {
        const { text: rawText, provider } = await callGroqCascade(qaPrompt, 0.2, ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']);
        const parsed = extractJson(rawText);
        const validated = ShopQaOutputSchema.parse(parsed);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (groqErr) {
        console.warn('Groq failed for shop_qa, trying Google fallback:', groqErr.message);
      }
    }

    if (hasGemini) {
      try {
        const { text: rawText, provider } = await callGoogleCascade(ai, [qaPrompt], 0.2, DEFAULT_GOOGLE_MODELS);
        const parsed = extractJson(rawText);
        const validated = ShopQaOutputSchema.parse(parsed);
        return sendJson(res, 200, {
          success: true,
          fallback: false,
          provider,
          source: provider,
          data: validated
        });
      } catch (geminiErr) {
        console.error('Google fallback failed for shop_qa:', geminiErr.message);
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'AI unavailable for Q&A, using local hybrid retrieval answer.',
      mode: 'offline_fallback'
    });
  }

  // ==========================================================================
  // ACTION 5: assistant_chat (Exact Model Selection + Cross-Provider Failover)
  // ==========================================================================
  if (action === 'assistant_chat') {
    const {
      message,
      history = [],
      shopContext = {},
      modelId = 'gemini-2.5-flash-lite',
      provider: requestedProvider = 'google',
    } = payload || {};

    if (!message || !String(message).trim()) {
      return sendJson(res, 400, { error: 'No message provided for assistant_chat' });
    }

    const recentHistory = Array.isArray(history) ? history.slice(-8) : [];
    const formattedHistory = recentHistory
      .map(h => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
      .join('\n');

    const chatPrompt = `You are "Dokan Helper AI", an intelligent, friendly business assistant for a Bangladeshi retail/grocery shop (Mudi Dokan).
Ground EVERY factual statement strictly in the LIVE SHOP CONTEXT provided below. Never invent numbers, products, or customers that do not exist in the context.

LIVE SHOP CONTEXT (Real-Time Supabase Database):
${JSON.stringify(shopContext, null, 2)}

RECENT CONVERSATION HISTORY:
${formattedHistory || '(New conversation)'}

CURRENT USER MESSAGE:
"${String(message).trim()}"

INSTRUCTIONS:
1. Determine "mode":
   - Use "action" ONLY when the user wants to record/log/add a transaction or update inventory/baki (e.g., selling items, recording an expense, adding baki/due, clearing/paying baki, restocking inventory, adding a product).
   - Use "answer" when the user is asking a question, greeting, requesting a summary, asking about stock/baki/profit, or asking for business advice.
2. Write "reply" in the SAME language the user used (Bangla, Banglish, or English). Be concise, helpful, and format numbers with ৳ Taka. You may use clean Markdown (bold **text**, bullet lists, tables).
3. If "mode" === "action", populate "proposedAction":
   - "type": "sale" | "expense" | "baki_add" | "baki_payment" | "restock"
   - "matchedItemId": exact "id" from shopContext inventory if matched, else null
   - "item_name": exact inventory item name if matched, else extracted item name
   - "quantity": numeric quantity (convert Bengali digits ০-৯ to 0-9; 1 hali = 4 pcs) or null
   - "unit": "kg" | "liters" | "pcs" | "packs" | null
   - "amount": numeric Taka amount ONLY if explicitly mentioned by the user (or if selling a matched inventory item with a known sell_price). If the user does NOT mention a price/amount (e.g., "10 kg sugar stock koresi"), set "amount": 0 — NEVER guess or invent a random price.
   - "payment_method": "Cash" | "Baki / Credit" | "bKash" | "Nagad"
   - "matchedCustomerId": exact "id" from shopContext customers if matched, else null
   - "customer_name": exact existing customer name if matched, else extracted name or null
   - "note": short clean 1-line summary
4. If "mode" === "answer", set "proposedAction" to null.

Return strictly a valid JSON object matching this exact structure (no extra text outside JSON):
{
  "mode": "answer" | "action",
  "reply": "string",
  "proposedAction": {
    "type": "sale" | "expense" | "baki_add" | "baki_payment" | "restock",
    "matchedItemId": string | null,
    "item_name": string | null,
    "quantity": number | null,
    "unit": string | null,
    "amount": number,
    "payment_method": string,
    "matchedCustomerId": string | null,
    "customer_name": string | null,
    "note": string
  } | null
}`;

    const isGroqSelected = requestedProvider === 'groq' || String(modelId).startsWith('openai/');

    if (!isGroqSelected) {
      // Primary: Requested Google Model (gemini-2.5-flash-lite / gemma-4-31b-it / gemma-4-26b-a4b-it)
      if (hasGemini) {
        const googleQueue = [
          modelId,
          ...DEFAULT_GOOGLE_MODELS.filter(m => m !== modelId),
        ];
        try {
          const { text: rawText, provider } = await callGoogleCascade(ai, [chatPrompt], 0.2, googleQueue);
          const parsed = extractJson(rawText);
          const validated = AssistantChatOutputSchema.parse(parsed);
          return sendJson(res, 200, {
            success: true,
            fallback: false,
            provider,
            source: provider,
            data: validated
          });
        } catch (googleErr) {
          console.warn(`[AI Router] Google selection (${modelId}) failed, failing over to Groq:`, googleErr.message);
        }
      }

      // Cross-provider failover -> Groq
      if (hasGroq) {
        try {
          const { text: rawText, provider } = await callGroqCascade(chatPrompt, 0.2, ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']);
          const parsed = extractJson(rawText);
          const validated = AssistantChatOutputSchema.parse(parsed);
          return sendJson(res, 200, {
            success: true,
            fallback: false,
            provider,
            source: provider,
            data: validated
          });
        } catch (groqErr) {
          console.error('[AI Router] Groq failover failed for assistant_chat:', groqErr.message);
        }
      }
    } else {
      // Primary: Requested Groq Model (openai/gpt-oss-120b / openai/gpt-oss-20b)
      if (hasGroq) {
        const groqQueue = [
          modelId,
          ...DEFAULT_GROQ_MODELS.filter(m => m !== modelId),
        ];
        try {
          const { text: rawText, provider } = await callGroqCascade(chatPrompt, 0.2, groqQueue);
          const parsed = extractJson(rawText);
          const validated = AssistantChatOutputSchema.parse(parsed);
          return sendJson(res, 200, {
            success: true,
            fallback: false,
            provider,
            source: provider,
            data: validated
          });
        } catch (groqErr) {
          console.warn(`[AI Router] Groq selection (${modelId}) failed, failing over to Google:`, groqErr.message);
        }
      }

      // Cross-provider failover -> Google (gemini-2.5-flash-lite)
      if (hasGemini) {
        try {
          const { text: rawText, provider } = await callGoogleCascade(ai, [chatPrompt], 0.2, DEFAULT_GOOGLE_MODELS);
          const parsed = extractJson(rawText);
          const validated = AssistantChatOutputSchema.parse(parsed);
          return sendJson(res, 200, {
            success: true,
            fallback: false,
            provider,
            source: provider,
            data: validated
          });
        } catch (googleErr) {
          console.error('[AI Router] Google failover failed for assistant_chat:', googleErr.message);
        }
      }
    }

    return sendJson(res, 200, {
      success: false,
      fallback: true,
      provider: 'Local Parser (Offline Fallback)',
      source: 'Local Parser (Offline Fallback)',
      message: 'AI unavailable for assistant_chat, using local fallback.',
      mode: 'offline_fallback'
    });
  }

  return sendJson(res, 400, { error: `Unsupported action: "${action}"` });
}
