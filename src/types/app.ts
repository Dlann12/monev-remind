export type AppTab = 'beranda' | 'jadwal-alarm' | 'riwayat'

export type TimezoneLabel = 'WIB' | 'WITA' | 'WIT'

export type MonevDayStatus = 'belum' | 'terisi' | 'izin' | 'libur' | 'terlewat'

export type AlarmKind = 'primary' | 'snooze'

export type AlarmSoundType = 'voice' | 'chime' | 'bell' | 'system' | 'silent'

export type AiProviderType =
  | 'offline'
  | 'gemini'
  | 'openai'
  | 'groq'
  | 'openrouter'
  | 'deepseek'
  | 'custom'

export interface AiModelConfig {
  provider: AiProviderType
  apiKey: string
  baseUrl: string
  model: string
  customPrompt?: string
}

export type PortalSyncState =
  | 'disconnected'
  | 'connected'
  | 'session_expired'
  | 'unavailable'

export interface InternProfile {
  id: 'default'
  portalUserId: string
  name: string
  initials: string
  role: string
  company: string
  batch: string
  photoUrl: string
  portalUrl: string
  telegramBotToken: string
  telegramChatId: string
  sessionLastVerifiedAt: string | null
  sessionTimeoutHours: number
  portalSyncState: PortalSyncState
  lastPortalSyncAt: string | null
  lastPortalSyncNote: string
  portalAccessToken: string
  aiConfig?: AiModelConfig
}

export interface ScheduleConfig {
  id: 'default'
  workDays: readonly number[] // 1 = Senin ... 7 = Minggu
  workDaysCustomized?: boolean
  monevCheckTime: string // Default '17:00'
  snoozeEnabled: boolean
  timezone: TimezoneLabel
  syncNationalHolidays: boolean
  autoFillAt2300: boolean
  autoFillTime: string // Default '23:00'
  lastAutoFilledDate?: string
}

export interface AlarmRule {
  id: string
  key: string
  title: string
  subtitle: string
  time: string // HH:mm
  icon: string
  enabled: boolean
  kind: AlarmKind
  lastTriggeredDate?: string
  customTitle?: string
  customMessage?: string
  soundType?: AlarmSoundType
  vibrate?: boolean
}

export interface MonevRecord {
  date: string // YYYY-MM-DD
  status: MonevDayStatus
  filledAt: string | null // ISO timestamp
  approvalStatus?: string
  dailyLogState?: string
  activityLog?: string
  lessonLearned?: string
  obstacles?: string
  leaveReason?: string
  holidayName?: string
  isAutoFilled?: boolean
  isHolidayOverride: boolean
}

export interface NotificationLog {
  id?: number
  createdAt: string // ISO string
  title: string
  body: string
  type: 'alarm' | 'catch_up' | 'session_expired' | 'auto_fill' | 'info'
  read: boolean
}
