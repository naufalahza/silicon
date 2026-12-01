/**
 * Katalog model AI cloud produksi resmi & pemetaan migrasi nama model legacy.
 * Menjadi sumber kebenaran tunggal (Single Source of Truth) bagi aiChatService & settingsService.
 */

export const DEFAULT_CLOUD_MODEL = 'Gemini 2.5 Flash'

export const CLOUD_MODEL_CATALOG = [
  'Gemini 2.5 Pro',
  'Gemini 2.5 Flash',
  'Gemini 2.5 Flash-Lite',
  'Claude Opus 4.1',
  'Claude Sonnet 4.5',
  'Claude Haiku 4.5',
  'GPT-4.1',
  'GPT-4o',
  'o4-mini'
]

export const LEGACY_CLOUD_MODEL_ALIASES = {
  'gemini 4 neon': 'Gemini 2.5 Pro',
  'gemini-4-neon': 'Gemini 2.5 Pro',
  'gemini 4 argon': 'Gemini 2.5 Pro',
  'gemini-4-argon': 'Gemini 2.5 Pro',
  'gemini 4 hydrogen': 'Gemini 2.5 Flash',
  'gemini-4-hydrogen': 'Gemini 2.5 Flash',
  'gemini 3.8 flash': 'Gemini 2.5 Flash',
  'gemini-3.8-flash': 'Gemini 2.5 Flash',
  'claude opus 5.5': 'Claude Opus 4.1',
  'claude-opus-5-5': 'Claude Opus 4.1',
  'claude sonnet 5.5': 'Claude Sonnet 4.5',
  'claude-sonnet-5-5': 'Claude Sonnet 4.5',
  'claude haiku 5.5': 'Claude Haiku 4.5',
  'claude-haiku-5-5': 'Claude Haiku 4.5'
}

export const CLOUD_MODEL_CONFIGS = {
  'gemini 2.5 pro': {
    providerId: 'google',
    providerLabel: 'Google Gemini',
    apiModel: 'gemini-2.5-pro',
    supportsThinkingBudget: true,
    omitTemperature: false
  },
  'gemini 2.5 flash': {
    providerId: 'google',
    providerLabel: 'Google Gemini',
    apiModel: 'gemini-2.5-flash',
    supportsThinkingBudget: true,
    omitTemperature: false
  },
  'gemini 2.5 flash-lite': {
    providerId: 'google',
    providerLabel: 'Google Gemini',
    apiModel: 'gemini-2.5-flash-lite',
    supportsThinkingBudget: true,
    omitTemperature: false
  },
  'claude opus 4.1': {
    providerId: 'anthropic',
    providerLabel: 'Anthropic Claude',
    apiModel: 'claude-opus-4-1',
    supportsAdaptiveEffort: false
  },
  'claude sonnet 4.5': {
    providerId: 'anthropic',
    providerLabel: 'Anthropic Claude',
    apiModel: 'claude-sonnet-4-5',
    supportsAdaptiveEffort: false
  },
  'claude haiku 4.5': {
    providerId: 'anthropic',
    providerLabel: 'Anthropic Claude',
    apiModel: 'claude-haiku-4-5',
    supportsAdaptiveEffort: false
  },
  'gpt-4.1': {
    providerId: 'openai',
    providerLabel: 'OpenAI',
    apiModel: 'gpt-4.1'
  },
  'gpt-4o': {
    providerId: 'openai',
    providerLabel: 'OpenAI',
    apiModel: 'gpt-4o'
  },
  'o4-mini': {
    providerId: 'openai',
    providerLabel: 'OpenAI',
    apiModel: 'o4-mini'
  }
}

export function normalizeCloudModelName(modelName, fallback = DEFAULT_CLOUD_MODEL) {
  const clean = String(modelName || '').trim()
  if (!clean) return fallback
  return LEGACY_CLOUD_MODEL_ALIASES[clean.toLowerCase()] || clean
}

export function normalizeThinkingLevelString(thinkingLevel) {
  const lower = String(thinkingLevel || 'medium').trim().toLowerCase()
  if (lower === 'low' || lower === 'medium' || lower === 'high') {
    return lower
  }
  return 'medium'
}

export function resolveGeminiThinkingBudget(thinkingLevel) {
  const level = normalizeThinkingLevelString(thinkingLevel)
  if (level === 'high') return 8192
  if (level === 'low') return 1024
  return 4096
}
