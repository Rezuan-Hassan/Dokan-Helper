/**
 * Server-side OpenRouter API Client with Live :free Model Resolver & Auto-Failover.
 * NEVER import this file in client-side src/ code.
 */

const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const CATALOG_TTL_MS = 30 * 60 * 1000; // 30 minutes

const STATIC_NEMOTRON_FALLBACKS = [
  'nvidia/nemotron-nano-12b-v2-vl:free',
  'nvidia/llama-3.1-nemotron-70b-instruct:free',
];

const STATIC_TEXT_FREE_FALLBACKS = [
  'qwen/qwen3-32b:free',
  'google/gemma-3-27b-it:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'deepseek/deepseek-chat-v3-0324:free',
  'openrouter/free',
];

let cachedCatalog = null;
let cachedAt = 0;

export function hasOpenRouterKey() {
  const key = process.env.OPENROUTER_API_KEY;
  return !!(key && key.trim() !== '' && key !== 'your_openrouter_api_key_here');
}

function getHeaders(apiKey) {
  return {
    Authorization: `Bearer ${apiKey.trim()}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': 'https://dokan-helper.vercel.app',
    'X-Title': 'Dokan Helper',
  };
}

/**
 * Resolves live :free OpenRouter model slugs with 30-min in-memory cache and 4s timeout.
 */
export async function resolveOpenRouterModels() {
  const now = Date.now();
  if (cachedCatalog && now - cachedAt < CATALOG_TTL_MS) {
    return cachedCatalog;
  }

  let nemotronVlFree =
    process.env.OPENROUTER_CHAT_MODEL?.trim() || STATIC_NEMOTRON_FALLBACKS[0];
  let backendTextFreeChain = [...STATIC_TEXT_FREE_FALLBACKS];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const res = await fetch(OPENROUTER_MODELS_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    if (res.ok) {
      const json = await res.json();
      const models = Array.isArray(json?.data) ? json.data : [];
      const freeIds = models
        .map((m) => String(m?.id || ''))
        .filter((id) => id.endsWith(':free'));

      if (freeIds.length > 0) {
        if (!process.env.OPENROUTER_CHAT_MODEL?.trim()) {
          const nemotronSuper =
            freeIds.find(
              (id) =>
                id.includes('nemotron') &&
                id.includes('super') &&
                (id.includes('3.5') || id.includes('vl'))
            ) ||
            freeIds.find((id) => id.includes('nemotron') && id.includes('super')) ||
            freeIds.find((id) => id.includes('nemotron') && id.includes('vl')) ||
            freeIds.find((id) => id.includes('nemotron'));
          if (nemotronSuper) {
            nemotronVlFree = nemotronSuper;
          }
        }

        const preferredText = [];
        const matchers = ['qwen', 'gemma', 'llama-3.3', 'deepseek', 'mistral'];
        for (const pattern of matchers) {
          const found = freeIds.find(
            (id) => id.includes(pattern) && !preferredText.includes(id)
          );
          if (found) preferredText.push(found);
        }

        if (preferredText.length > 0) {
          backendTextFreeChain = Array.from(
            new Set([...preferredText, ...STATIC_TEXT_FREE_FALLBACKS, 'openrouter/free'])
          );
        }
      }
    }
  } catch {
    // Immediate static fallback if catalog request times out or fails
  } finally {
    clearTimeout(timer);
  }

  cachedCatalog = {
    nemotronVlFree,
    nemotronChain: Array.from(
      new Set([nemotronVlFree, ...STATIC_NEMOTRON_FALLBACKS, 'openrouter/free'])
    ),
    backendTextFreeChain,
  };
  cachedAt = now;
  return cachedCatalog;
}

/**
 * Calls OpenRouter chat/completions across an ordered list of candidate models
 * with automatic failover on 404/429/502/503/504 or timeouts.
 */
export async function callOpenRouter({
  messages,
  modelCandidates = [],
  jsonMode = false,
  temperature = 0.2,
  timeoutMs = 18000,
}) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!hasOpenRouterKey()) {
    throw new Error('OPENROUTER_API_KEY is not configured');
  }

  const catalog = await resolveOpenRouterModels();
  const candidates =
    Array.isArray(modelCandidates) && modelCandidates.length > 0
      ? modelCandidates
      : catalog.backendTextFreeChain;

  let lastError = null;

  for (const model of candidates) {
    if (!model) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const body = {
        model,
        messages,
        temperature,
        max_tokens: 1024,
      };
      if (jsonMode) {
        body.response_format = { type: 'json_object' };
      }

      const response = await fetch(OPENROUTER_CHAT_URL, {
        method: 'POST',
        headers: getHeaders(apiKey),
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        const err = new Error(`OpenRouter HTTP ${response.status} (${model}): ${errText}`);
        err.status = response.status;
        lastError = err;
        // Fail over to next candidate on 404, 429, 5xx, or unsupported json_object 400
        if ([400, 404, 429, 500, 502, 503, 504].includes(response.status)) {
          continue;
        }
        throw err;
      }

      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text || !String(text).trim()) {
        lastError = new Error(`OpenRouter returned empty content for ${model}`);
        continue;
      }

      return {
        text: String(text),
        modelUsed: model,
        provider: 'openrouter',
      };
    } catch (err) {
      lastError = err;
      // Continue to next candidate on AbortError or network error
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('All OpenRouter candidate models failed');
}
