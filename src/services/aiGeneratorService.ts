import {
  MONEV_MIN_CHARS,
  ensureMinMonevLength,
  type LatestDailyLogDraft
} from '@/services/monevPortalService'
import type { AiModelConfig, AiProviderType } from '@/types/app'
import type { MonevActivityCategory } from '@/utils/monevGenerator'

export interface AiModelOption {
  id: string
  label: string
}

export interface AiProviderPreset {
  id: AiProviderType
  label: string
  description: string
  defaultBaseUrl: string
  defaultModel: string
  modelPlaceholder: string
  requiresApiKey: boolean
  models: ReadonlyArray<AiModelOption>
}

export const AI_PROVIDER_PRESETS: ReadonlyArray<AiProviderPreset> = [
  {
    id: 'offline',
    label: 'Offline Bawaan',
    description: 'Gratis tanpa API Key, langsung jalan di perangkat.',
    defaultBaseUrl: '',
    defaultModel: '',
    modelPlaceholder: '',
    requiresApiKey: false,
    models: []
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    description: 'Google AI Studio API (Gemini 2.5 Flash / Pro).',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    modelPlaceholder: 'gemini-2.5-flash',
    requiresApiKey: true,
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Rekomendasi)' },
      { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Ringan)' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Akurat)' },
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' }
    ]
  },
  {
    id: 'openai',
    label: 'OpenAI',
    description: 'ChatGPT API (GPT-4o Mini, GPT-4.1 Mini, dll).',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    modelPlaceholder: 'gpt-4o-mini',
    requiresApiKey: true,
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o Mini (Rekomendasi)' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
      { id: 'gpt-4.1-nano', label: 'GPT-4.1 Nano (Hemat)' },
      { id: 'gpt-4o', label: 'GPT-4o' }
    ]
  },
  {
    id: 'groq',
    label: 'Groq',
    description: 'Inferensi super cepat (Llama 3.3 70B, Llama 3.1 8B, dll).',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    modelPlaceholder: 'llama-3.3-70b-versatile',
    requiresApiKey: true,
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile (Rekomendasi)' },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Super Cepat)' },
      { id: 'gemma2-9b-it', label: 'Gemma 2 9B IT' },
      { id: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B' }
    ]
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    description: 'Akses banyak model AI dalam 1 API Key.',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.0-flash-exp:free',
    modelPlaceholder: 'google/gemini-2.0-flash-exp:free',
    requiresApiKey: true,
    models: [
      { id: 'google/gemini-2.0-flash-exp:free', label: 'Gemini 2.0 Flash (Free)' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (Free)' },
      { id: 'deepseek/deepseek-chat-v3-0324:free', label: 'DeepSeek V3 (Free)' },
      { id: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o Mini' },
      { id: 'anthropic/claude-3.5-haiku', label: 'Claude 3.5 Haiku' }
    ]
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    description: 'DeepSeek Chat / Reasoner API.',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    modelPlaceholder: 'deepseek-chat',
    requiresApiKey: true,
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat (V3)' },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (R1)' }
    ]
  },
  {
    id: 'custom',
    label: 'Custom API (OpenAI-Compatible)',
    description: 'Endpoint sendiri seperti Ollama, LM Studio, LiteLLM, atau gateway pribadi.',
    defaultBaseUrl: '',
    defaultModel: '',
    modelPlaceholder: 'nama-model-anda (mis. qwen2.5:7b)',
    requiresApiKey: false,
    models: []
  }
]

export function getAiProviderPreset(provider: AiProviderType): AiProviderPreset {
  return (
    AI_PROVIDER_PRESETS.find((p) => p.id === provider) ?? AI_PROVIDER_PRESETS[0]!
  )
}

export function isAiConfigReady(config?: AiModelConfig | null): boolean {
  if (!config || config.provider === 'offline') return false
  const preset = getAiProviderPreset(config.provider)
  const model = (config.model || preset.defaultModel).trim()
  if (!model) return false
  if (config.provider === 'custom') {
    return Boolean(config.baseUrl.trim())
  }
  if (preset.requiresApiKey && !config.apiKey.trim()) {
    return false
  }
  return true
}

export function parseAiMonevJson(rawText: string): {
  activity_log: string
  lesson_learned: string
  obstacles: string
} | null {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  const tryParse = (candidate: string) => {
    try {
      const obj = JSON.parse(candidate) as Record<string, unknown>
      if (!obj || typeof obj !== 'object') return null
      const activity = String(
        obj.activity_log ?? obj.activityLog ?? obj.uraian_kegiatan ?? ''
      ).trim()
      const lesson = String(
        obj.lesson_learned ?? obj.lessonLearned ?? obj.pembelajaran ?? ''
      ).trim()
      const obstacles = String(
        obj.obstacles ?? obj.kendala ?? ''
      ).trim()
      if (!activity && !lesson && !obstacles) return null
      return {
        activity_log: activity,
        lesson_learned: lesson,
        obstacles
      }
    } catch {
      return null
    }
  }

  const direct = tryParse(cleaned)
  if (direct) return direct

  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(cleaned.slice(firstBrace, lastBrace + 1))
  }

  return null
}

async function callAiModelText(
  config: AiModelConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const preset = getAiProviderPreset(config.provider)
  const model = (config.model || preset.defaultModel).trim()
  const apiKey = config.apiKey.trim()
  const baseUrl = (config.baseUrl || preset.defaultBaseUrl)
    .trim()
    .replace(/\/+$/, '')

  if (!model) {
    throw new Error('Nama model AI belum diisi.')
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 30000)

  try {
    if (config.provider === 'gemini') {
      if (!apiKey) throw new Error('API Key Google Gemini belum diisi.')
      const endpoint = `${baseUrl || 'https://generativelanguage.googleapis.com/v1beta'}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }]
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userPrompt }]
            }
          ],
          generationConfig: {
            temperature: 0.7,
            responseMimeType: 'application/json'
          }
        })
      })

      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 140)}`)
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> }
        }>
      }
      const text =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || ''
      if (!text) throw new Error('Respons model Gemini kosong.')
      return text
    }

    // OpenAI-compatible chat completions (OpenAI, Groq, OpenRouter, DeepSeek, Custom)
    if (!baseUrl) {
      throw new Error('Base URL endpoint API belum diisi.')
    }
    const endpoint = baseUrl.endsWith('/chat/completions')
      ? baseUrl
      : `${baseUrl}/chat/completions`

    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    }
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`
    }
    if (config.provider === 'openrouter') {
      headers['HTTP-Referer'] = 'https://monev.maganghub.kemnaker.go.id'
      headers['X-Title'] = 'MagangHub Monev Reminder'
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`AI API HTTP ${res.status}: ${errText.slice(0, 140)}`)
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const text = data.choices?.[0]?.message?.content?.trim() || ''
    if (!text) throw new Error('Respons model AI kosong.')
    return text
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Permintaan ke API AI timeout (>30 detik).')
    }
    throw err
  } finally {
    clearTimeout(timeoutId)
  }
}

export interface GenerateMonevAiOptions {
  config: AiModelConfig
  shortActivity: string
  shortObstacle?: string
  category?: MonevActivityCategory
  role?: string
  company?: string
  variant?: number
}

/**
 * Generates formal Indonesian Monev daily log entries (>= 100 chars per field)
 * using the user's configured AI model API.
 */
export async function generateMonevWithAi(
  options: GenerateMonevAiOptions
): Promise<LatestDailyLogDraft> {
  const { config, shortActivity, shortObstacle, category, role, company, variant } =
    options

  const systemPrompt = [
    'Kamu adalah asisten penulis laporan harian (Monev) peserta magang Kemnaker MagangHub dalam bahasa Indonesia formal dan natural.',
    `Setiap field (activity_log, lesson_learned, obstacles) WAJIB minimal ${MONEV_MIN_CHARS + 30} karakter (2-3 kalimat lengkap yang jelas, konkret, dan tidak bertele-tele).`,
    'Balas HANYA dengan objek JSON valid tanpa teks tambahan dengan format persis:',
    '{"activity_log": "...", "lesson_learned": "...", "obstacles": "..."}',
    config.customPrompt?.trim()
      ? `Instruksi tambahan dari pengguna: ${config.customPrompt.trim()}`
      : ''
  ]
    .filter(Boolean)
    .join('\n')

  const contextLines = [
    `Kegiatan singkat hari ini: ${shortActivity.trim()}`,
    shortObstacle?.trim()
      ? `Kendala singkat: ${shortObstacle.trim()}`
      : 'Kendala singkat: Tidak ada kendala signifikan, berjalan lancar.',
    category && category !== 'auto' ? `Kategori: ${category}` : '',
    role && !role.toLowerCase().includes('menunggu') ? `Peran magang: ${role}` : '',
    company && !company.toLowerCase().includes('monev kemnaker')
      ? `Instansi/Perusahaan: ${company}`
      : '',
    variant ? `Variasi gaya kalimat ke-${variant + 1} (buat rumusan kalimat yang berbeda dan segar).` : ''
  ].filter(Boolean)

  const rawText = await callAiModelText(
    config,
    systemPrompt,
    contextLines.join('\n')
  )
  const parsed = parseAiMonevJson(rawText)
  if (!parsed) {
    throw new Error('Format JSON dari model AI tidak sesuai.')
  }

  return {
    sourceDate: '',
    activity_log: ensureMinMonevLength(parsed.activity_log, 'activity'),
    lesson_learned: ensureMinMonevLength(parsed.lesson_learned, 'lesson'),
    obstacles: ensureMinMonevLength(parsed.obstacles, 'obstacles')
  }
}

/**
 * Rewrites / paraphrases a previous daily log into a fresh today's log using the user's AI API
 * for scheduled Auto-Isi (23:00).
 */
export async function paraphraseMonevWithAi(
  previousDraft: LatestDailyLogDraft,
  config: AiModelConfig,
  profile?: { role?: string; company?: string }
): Promise<LatestDailyLogDraft> {
  const systemPrompt = [
    'Kamu adalah asisten penulis laporan harian (Monev) peserta magang Kemnaker MagangHub dalam bahasa Indonesia formal.',
    'Tugasmu menyusun laporan harian baru yang merupakan kelanjutan/variasi natural dari laporan kerja sebelumnya agar tidak identik kata per kata.',
    `Setiap field (activity_log, lesson_learned, obstacles) WAJIB minimal ${MONEV_MIN_CHARS + 30} karakter.`,
    'Balas HANYA dengan objek JSON valid dengan format:',
    '{"activity_log": "...", "lesson_learned": "...", "obstacles": "..."}',
    config.customPrompt?.trim()
      ? `Instruksi tambahan pengguna: ${config.customPrompt.trim()}`
      : ''
  ]
    .filter(Boolean)
    .join('\n')

  const userPrompt = [
    profile?.role && !profile.role.toLowerCase().includes('menunggu')
      ? `Peran: ${profile.role}`
      : '',
    profile?.company && !profile.company.toLowerCase().includes('monev kemnaker')
      ? `Perusahaan: ${profile.company}`
      : '',
    'Referensi log sebelumnya:',
    `- Uraian kegiatan: ${previousDraft.activity_log}`,
    `- Pembelajaran: ${previousDraft.lesson_learned}`,
    `- Kendala: ${previousDraft.obstacles}`
  ]
    .filter(Boolean)
    .join('\n')

  const rawText = await callAiModelText(config, systemPrompt, userPrompt)
  const parsed = parseAiMonevJson(rawText)
  if (!parsed) {
    throw new Error('Format JSON parafrase AI tidak sesuai.')
  }

  return {
    sourceDate: previousDraft.sourceDate,
    activity_log: ensureMinMonevLength(parsed.activity_log, 'activity'),
    lesson_learned: ensureMinMonevLength(parsed.lesson_learned, 'lesson'),
    obstacles: ensureMinMonevLength(parsed.obstacles, 'obstacles')
  }
}

/**
 * Verifies that the configured AI API credentials and model respond properly.
 */
export async function testAiModelConnection(
  config: AiModelConfig
): Promise<{ ok: boolean; message: string }> {
  if (config.provider === 'offline') {
    return { ok: true, message: 'Mode Offline Bawaan aktif (tidak memerlukan koneksi API).' }
  }
  if (!isAiConfigReady(config)) {
    return {
      ok: false,
      message:
        config.provider === 'custom'
          ? 'Lengkapi Base URL dan Nama Model terlebih dahulu.'
          : 'Lengkapi API Key dan Nama Model terlebih dahulu.'
    }
  }
  try {
    const raw = await callAiModelText(
      config,
      'Balas HANYA JSON: {"activity_log":"ok","lesson_learned":"ok","obstacles":"ok"}',
      'Tes koneksi singkat.'
    )
    const parsed = parseAiMonevJson(raw)
    if (parsed) {
      return { ok: true, message: `Koneksi ke model ${config.model || getAiProviderPreset(config.provider).defaultModel} berhasil!` }
    }
    return { ok: true, message: 'API terhubung dan merespons dengan baik.' }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal terhubung ke API model AI.'
    }
  }
}
