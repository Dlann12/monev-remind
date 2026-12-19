<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import { CURRENT_APP_VERSION } from '@/constants/appVersion'
import { getInstalledAppVersion } from '@/services/updateService'
import {
  AI_PROVIDER_PRESETS,
  fetchAvailableAiModels,
  getAiProviderPreset,
  isAiConfigReady,
  type AiModelOption
} from '@/services/aiGeneratorService'
import {
  isNativePlatform,
  registerAppResumeListener
} from '@/services/capacitorBridge'
import {
  checkDeviceAlarmPermissions,
  openDeviceAlarmPermissionSettings,
  type DeviceAlarmPermissions
} from '@/services/monevPortalService'
import type {
  AiProviderType,
  AlarmRule,
  InternProfile,
  ScheduleConfig,
  TimezoneLabel
} from '@/types/app'

interface Props {
  schedule: ScheduleConfig
  alarms: ReadonlyArray<AlarmRule>
  profile: InternProfile
  isHolidayToday: boolean
  nationalHolidayName: string | null
}

interface Emits {
  updateSchedule: [patch: Partial<ScheduleConfig>]
  toggleAlarm: [alarmId: string]
  updateAlarmTime: [alarmId: string, time: string]
  customizeAlarm: [alarm: AlarmRule]
  toggleHolidayToday: []
  testAlarm: []
  updateProfile: [patch: Partial<InternProfile>]
  checkUpdate: []
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const dayLabels = [
  { id: 1, short: 'Sen' },
  { id: 2, short: 'Sel' },
  { id: 3, short: 'Rab' },
  { id: 4, short: 'Kam' },
  { id: 5, short: 'Jum' },
  { id: 6, short: 'Sab' },
  { id: 7, short: 'Min' }
] as const

const timezones: TimezoneLabel[] = ['WIB', 'WITA', 'WIT']

const monevCheckTime = shallowRef(props.schedule.monevCheckTime)
const autoFillTime = shallowRef(props.schedule.autoFillTime || '23:00')
const botToken = shallowRef(props.profile.telegramBotToken)
const chatId = shallowRef(props.profile.telegramChatId)
const telegramSavedMsg = shallowRef('')

const aiProvider = shallowRef<AiProviderType>(
  props.profile.aiConfig?.provider ?? 'offline'
)
const aiApiKey = shallowRef(props.profile.aiConfig?.apiKey ?? '')
const aiBaseUrl = shallowRef(props.profile.aiConfig?.baseUrl ?? '')
const aiModel = shallowRef(props.profile.aiConfig?.model ?? '')
const aiCustomPrompt = shallowRef(props.profile.aiConfig?.customPrompt ?? '')
const fetchedAiModels = shallowRef<AiModelOption[]>(
  props.profile.aiConfig?.model && props.profile.aiConfig?.provider !== 'offline'
    ? [{ id: props.profile.aiConfig.model, label: props.profile.aiConfig.model }]
    : []
)
const isAiVerified = shallowRef(isAiConfigReady(props.profile.aiConfig))
const isCustomModelManual = shallowRef(false)
const showAiKey = shallowRef(false)
const isTestingAi = shallowRef(false)
const aiStatusMsg = shallowRef('')
const aiStatusError = shallowRef(false)

const selectedAiPreset = computed(() => getAiProviderPreset(aiProvider.value))
const isProfileAiActive = computed(() => isAiConfigReady(props.profile.aiConfig))

const aiModelSelectValue = computed(() => {
  if (isCustomModelManual.value) return '__custom__'
  if (fetchedAiModels.value.some((m) => m.id === aiModel.value)) {
    return aiModel.value
  }
  return fetchedAiModels.value[0]?.id ?? ''
})

function resetAiVerification() {
  isAiVerified.value = false
  fetchedAiModels.value = []
  isCustomModelManual.value = false
  aiModel.value = ''
  aiStatusMsg.value = ''
  aiStatusError.value = false
}

function handleAiProviderChange(nextProvider: AiProviderType) {
  aiProvider.value = nextProvider
  const preset = getAiProviderPreset(nextProvider)
  aiBaseUrl.value = preset.defaultBaseUrl
  resetAiVerification()
}

function handleAiModelSelectChange(value: string) {
  if (value === '__custom__') {
    isCustomModelManual.value = true
    aiModel.value = ''
  } else {
    isCustomModelManual.value = false
    aiModel.value = value
  }
}

function buildCurrentAiConfig() {
  const preset = getAiProviderPreset(aiProvider.value)
  return {
    provider: aiProvider.value,
    apiKey: aiApiKey.value.trim(),
    baseUrl: (aiBaseUrl.value.trim() || preset.defaultBaseUrl).trim(),
    model: aiModel.value.trim(),
    customPrompt: aiCustomPrompt.value.trim()
  }
}

async function handleVerifyAndLoadModels() {
  if (isTestingAi.value) return
  isTestingAi.value = true
  aiStatusMsg.value = 'Memeriksa API Key & memuat daftar model...'
  aiStatusError.value = false
  try {
    const res = await fetchAvailableAiModels({
      provider: aiProvider.value,
      apiKey: aiApiKey.value.trim(),
      baseUrl: aiBaseUrl.value.trim()
    })
    aiStatusError.value = !res.ok
    aiStatusMsg.value = res.message
    if (res.ok && res.models.length > 0) {
      fetchedAiModels.value = res.models
      isAiVerified.value = true
      isCustomModelManual.value = false
      const presetDefault = getAiProviderPreset(aiProvider.value).defaultModel
      const preferred =
        res.models.find((m) => m.id === aiModel.value) ||
        res.models.find((m) => m.id === presetDefault) ||
        res.models[0]
      aiModel.value = preferred?.id ?? ''
    } else {
      isAiVerified.value = false
      fetchedAiModels.value = []
    }
  } finally {
    isTestingAi.value = false
  }
}

function saveAiConfig() {
  if (aiProvider.value !== 'offline') {
    if (!isAiVerified.value) {
      aiStatusError.value = true
      aiStatusMsg.value = 'Silakan klik "Cek Koneksi & Muat Model" terlebih dahulu.'
      return
    }
    if (!aiModel.value.trim()) {
      aiStatusError.value = true
      aiStatusMsg.value = 'Pilih salah satu model AI terlebih dahulu.'
      return
    }
  }
  const nextConfig = buildCurrentAiConfig()
  emit('updateProfile', { aiConfig: nextConfig })
  aiStatusError.value = false
  aiStatusMsg.value =
    nextConfig.provider === 'offline'
      ? 'Generator dialihkan ke Mode Offline Bawaan.'
      : `Konfigurasi AI (${nextConfig.model}) tersimpan lokal.`
  setTimeout(() => {
    if (!aiStatusError.value) aiStatusMsg.value = ''
  }, 3500)
}
const isNative = isNativePlatform()
const installedAppVersion = shallowRef(CURRENT_APP_VERSION)
const devicePerms = shallowRef<DeviceAlarmPermissions>({
  canScheduleExactAlarms: true,
  ignoringBatteryOptimizations: true
})

let cleanupResume: (() => void) | null = null

async function refreshDevicePerms() {
  if (!isNative) return
  devicePerms.value = await checkDeviceAlarmPermissions()
}

onMounted(() => {
  getInstalledAppVersion()
    .then((ver) => {
      installedAppVersion.value = ver
    })
    .catch(() => {})
  refreshDevicePerms().catch(() => {})
  cleanupResume = registerAppResumeListener(() => {
    refreshDevicePerms().catch(() => {})
  })
})

onUnmounted(() => {
  if (cleanupResume) cleanupResume()
})

watch(
  () => props.schedule.monevCheckTime,
  (val) => {
    monevCheckTime.value = val
  }
)

watch(
  () => props.schedule.autoFillTime,
  (val) => {
    if (val) autoFillTime.value = val
  }
)

function toggleWorkDay(dayId: number) {
  const exists = props.schedule.workDays.includes(dayId)
  const next = exists
    ? props.schedule.workDays.filter((d) => d !== dayId)
    : [...props.schedule.workDays, dayId].sort((a, b) => a - b)
  if (next.length === 0) return
  emit('updateSchedule', { workDays: next, workDaysCustomized: true })
}

function saveMonevCheckTime() {
  if (!/^\d{2}:\d{2}$/.test(monevCheckTime.value)) return
  if (monevCheckTime.value === props.schedule.monevCheckTime) return
  emit('updateSchedule', { monevCheckTime: monevCheckTime.value })
}

function saveAutoFillTime() {
  if (!/^\d{2}:\d{2}$/.test(autoFillTime.value)) return
  if (autoFillTime.value === props.schedule.autoFillTime) return
  emit('updateSchedule', { autoFillTime: autoFillTime.value })
}

function handleAlarmTimeInput(
  alarmId: string,
  currentTime: string,
  event: Event
) {
  const nextTime = (event.target as HTMLInputElement).value
  if (!/^\d{2}:\d{2}$/.test(nextTime) || nextTime === currentTime) return
  emit('updateAlarmTime', alarmId, nextTime)
}

function saveTelegramConfig() {
  emit('updateProfile', {
    telegramBotToken: botToken.value.trim(),
    telegramChatId: chatId.value.trim()
  })
  telegramSavedMsg.value = 'Konfigurasi Telegram tersimpan lokal di perangkat.'
  setTimeout(() => {
    telegramSavedMsg.value = ''
  }, 3000)
}
</script>

<template>
  <div class="flex flex-col w-full px-margin space-y-space-md">
    <!-- Mode Libur & Hari Kerja (FR-06) -->
    <div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-3">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="font-title-md text-title-md text-on-surface">
            Hari Kerja &amp; Mode Libur
          </h2>
          <p class="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
            Alarm hanya aktif di hari kerja dan otomatis dijeda saat libur/cuti.
          </p>
        </div>
        <button
          type="button"
          class="px-3 py-1.5 rounded-full font-label-md text-label-md transition-colors flex-shrink-0"
          :class="
            isHolidayToday
              ? 'bg-secondary text-on-secondary'
              : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
          "
          @click="emit('toggleHolidayToday')"
        >
          {{ isHolidayToday ? 'Libur Aktif' : 'Libur Hari Ini' }}
        </button>
      </div>

      <div
        v-if="nationalHolidayName"
        class="bg-secondary-fixed/40 text-on-secondary-fixed rounded-lg p-2.5 flex items-center gap-2 font-label-md text-label-md"
      >
        <span class="material-symbols-outlined text-[18px]">celebration</span>
        <span>Libur Nasional Terdeteksi: {{ nationalHolidayName }}</span>
      </div>

      <div>
        <span class="block font-label-md text-label-md text-on-surface-variant mb-2">
          Hari Kerja Aktif
        </span>
        <div class="grid grid-cols-7 gap-1.5">
          <button
            v-for="day in dayLabels"
            :key="day.id"
            type="button"
            class="py-2 rounded-lg font-label-md text-label-md transition-colors"
            :class="
              schedule.workDays.includes(day.id)
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-surface-container-low text-on-surface-variant'
            "
            @click="toggleWorkDay(day.id)"
          >
            {{ day.short }}
          </button>
        </div>
      </div>

      <div class="flex items-center justify-between bg-surface-container-low rounded-lg p-2.5">
        <div>
          <p class="font-label-md text-label-md text-on-surface font-semibold">
            Sinkron Kalender Libur Nasional RI
          </p>
          <p class="font-body-sm text-body-sm text-on-surface-variant">
            Database tanggal merah 2025–2027 tersimpan offline
          </p>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="schedule.syncNationalHolidays"
          class="relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full transition-colors"
          :class="schedule.syncNationalHolidays ? 'bg-secondary' : 'bg-outline-variant'"
          @click="
            emit('updateSchedule', {
              syncNationalHolidays: !schedule.syncNationalHolidays
            })
          "
        >
          <span
            class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-surface shadow transition mt-0.5 ml-0.5"
            :class="schedule.syncNationalHolidays ? 'translate-x-5' : 'translate-x-0'"
          />
        </button>
      </div>
    </div>

    <!-- Auto-Isi Monev Otomatis -->
    <div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-3">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h3 class="font-title-md text-title-md text-on-surface">
            Auto-Isi Monev Pukul {{ schedule.autoFillTime || '23:00' }}
          </h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
            Jika hingga pukul {{ schedule.autoFillTime || '23:00' }} {{ schedule.timezone }} hari kerja Monev belum diisi, aplikasi otomatis memparafrase log kegiatan terakhir agar tidak identik kata per kata.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="schedule.autoFillAt2300"
          class="relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full transition-colors"
          :class="schedule.autoFillAt2300 ? 'bg-secondary' : 'bg-outline-variant'"
          @click="
            emit('updateSchedule', {
              autoFillAt2300: !schedule.autoFillAt2300
            })
          "
        >
          <span
            class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-surface shadow transition mt-0.5 ml-0.5"
            :class="schedule.autoFillAt2300 ? 'translate-x-5' : 'translate-x-0'"
          />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-2.5 items-center">
        <label class="bg-surface-container-low rounded-lg p-2.5 flex flex-col gap-1">
          <span class="font-label-sm text-label-sm text-on-surface-variant">
            Jam Eksekusi Auto-Isi
          </span>
          <input
            v-model="autoFillTime"
            type="time"
            class="bg-transparent font-title-md text-title-md text-on-surface focus:outline-none"
            @input="saveAutoFillTime"
            @change="saveAutoFillTime"
          />
        </label>

        <div class="bg-surface-container-low rounded-lg p-2.5 text-on-surface-variant font-body-sm text-body-sm">
          <span class="block font-label-sm text-label-sm text-on-surface font-semibold">
            Sumber Kegiatan
          </span>
          {{
            isProfileAiActive
              ? `Diparafrase otomatis memakai AI (${profile.aiConfig?.model || profile.aiConfig?.provider}) dari log terakhir.`
              : 'Diparafrase otomatis secara offline dari log hari kerja terakhir.'
          }}
        </div>
      </div>

      <div
        v-if="
          isNative &&
          (!devicePerms.canScheduleExactAlarms ||
            !devicePerms.ignoringBatteryOptimizations)
        "
        class="rounded-xl bg-error-container/75 text-on-error-container p-3 space-y-2.5"
      >
        <div class="flex items-start gap-2">
          <span class="material-symbols-outlined text-[18px] mt-0.5 flex-shrink-0">
            warning
          </span>
          <div class="font-body-sm text-body-sm">
            <p class="font-semibold">
              Izin Background Android Perlu Diaktifkan
            </p>
            <p class="mt-0.5 opacity-90">
              Agar alarm &amp; Auto-Isi {{ schedule.autoFillTime || '23:00' }} tetap berjalan tepat waktu saat layar terkunci, izinkan akses berikut:
            </p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            v-if="!devicePerms.canScheduleExactAlarms"
            type="button"
            class="px-3 py-1.5 rounded-lg bg-error text-on-error font-label-sm text-label-sm flex items-center gap-1 active:scale-[0.98] transition-transform"
            @click="openDeviceAlarmPermissionSettings('exact_alarm')"
          >
            <span class="material-symbols-outlined text-[15px]">alarm</span>
            <span>Izinkan Alarm Tepat Waktu</span>
          </button>
          <button
            v-if="!devicePerms.ignoringBatteryOptimizations"
            type="button"
            class="px-3 py-1.5 rounded-lg bg-on-error-container text-error-container font-label-sm text-label-sm flex items-center gap-1 active:scale-[0.98] transition-transform"
            @click="openDeviceAlarmPermissionSettings('battery')"
          >
            <span class="material-symbols-outlined text-[15px]">battery_charging_full</span>
            <span>Matikan Pembatasan Baterai</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Jam Pengingat Utama & Zona Waktu (FR-01) -->
    <div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-3">
      <div>
        <h3 class="font-title-md text-title-md text-on-surface">
          Jadwal Pengingat Utama ({{ schedule.monevCheckTime }} {{ schedule.timezone }})
        </h3>
        <p class="font-body-sm text-body-sm text-on-surface-variant">
          Jika Monev belum diisi sampai pukul {{ schedule.monevCheckTime }} {{ schedule.timezone }}, alarm &amp; notifikasi suara muncul otomatis.
        </p>
      </div>

      <div class="grid grid-cols-2 gap-2.5">
        <label class="bg-surface-container-low rounded-lg p-2.5 flex flex-col gap-1">
          <span class="font-label-sm text-label-sm text-on-surface-variant">
            Jam Pengingat Utama
          </span>
          <input
            v-model="monevCheckTime"
            type="time"
            class="bg-transparent font-title-md text-title-md text-on-surface focus:outline-none"
            @input="saveMonevCheckTime"
            @change="saveMonevCheckTime"
          />
        </label>

        <div class="bg-surface-container-low rounded-lg p-2.5 flex flex-col gap-1">
          <span class="font-label-sm text-label-sm text-on-surface-variant">
            Zona Waktu
          </span>
          <div class="flex gap-1 pt-0.5">
            <button
              v-for="tz in timezones"
              :key="tz"
              type="button"
              class="flex-1 py-1 rounded-md font-label-md text-label-md"
              :class="
                schedule.timezone === tz
                  ? 'bg-secondary text-on-secondary'
                  : 'bg-surface-container-lowest text-on-surface-variant'
              "
              @click="emit('updateSchedule', { timezone: tz })"
            >
              {{ tz }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Alarm Utama & Eskalasi Snooze (FR-03 & FR-05) -->
    <div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h3 class="font-title-md text-title-md text-on-surface">
            Alarm &amp; Pengingat Ulang (Snooze)
          </h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant">
            Memutar audio pengingat kustom &amp; berhenti otomatis saat Monev terisi.
          </p>
        </div>
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg bg-secondary text-on-secondary font-label-md text-label-md flex items-center gap-1 flex-shrink-0"
          @click="emit('testAlarm')"
        >
          <span class="material-symbols-outlined text-[16px]">volume_up</span>
          <span>Uji Alarm</span>
        </button>
      </div>

      <div class="space-y-2">
        <div
          v-for="alarm in alarms"
          :key="alarm.id"
          class="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low gap-2"
        >
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <div
              class="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
              :class="
                alarm.kind === 'snooze'
                  ? 'bg-error-container text-on-error-container'
                  : 'bg-surface-container-highest text-on-surface'
              "
            >
              <span class="material-symbols-outlined text-[17px]">
                {{ alarm.icon }}
              </span>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <p class="font-label-md text-label-md text-on-surface font-semibold truncate">
                  {{ alarm.title }}
                </p>
                <span
                  v-if="alarm.customMessage"
                  class="text-[10px] px-1.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-medium"
                >
                  Pesan Kustom
                </span>
                <span
                  v-if="alarm.soundType && alarm.soundType !== 'voice'"
                  class="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-medium"
                >
                  {{ alarm.soundType === 'silent' ? 'Senyap' : alarm.soundType }}
                </span>
              </div>
              <p class="font-body-sm text-body-sm text-on-surface-variant truncate">
                {{ alarm.subtitle }}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              class="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-variant/40 transition-colors"
              title="Kustom Notifikasi & Suara"
              aria-label="Kustom Notifikasi"
              @click="emit('customizeAlarm', alarm)"
            >
              <span class="material-symbols-outlined text-[19px]">tune</span>
            </button>

            <input
              :value="alarm.time"
              type="time"
              aria-label="Ubah jam alarm"
              class="bg-surface-container-lowest rounded-md px-1.5 py-1 font-label-md text-label-md text-primary w-20 text-center"
              @input="handleAlarmTimeInput(alarm.id, alarm.time, $event)"
              @change="handleAlarmTimeInput(alarm.id, alarm.time, $event)"
            />

            <button
              type="button"
              role="switch"
              :aria-checked="alarm.enabled"
              class="relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full transition-colors"
              :class="alarm.enabled ? 'bg-secondary' : 'bg-outline-variant'"
              @click="emit('toggleAlarm', alarm.id)"
            >
              <span
                class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-surface shadow transition mt-0.5 ml-0.5"
                :class="alarm.enabled ? 'translate-x-5' : 'translate-x-0'"
              />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Custom AI Model API (Auto-Generate & Auto-Isi) -->
    <div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <h3 class="font-title-md text-title-md text-on-surface flex items-center gap-1.5">
            <span class="material-symbols-outlined text-[20px] text-primary">smart_toy</span>
            <span>API Model AI Sendiri (Auto-Isi)</span>
          </h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
            Gunakan API Key model AI sendiri (Gemini, OpenAI, Groq, OpenRouter, DeepSeek, atau endpoint custom) untuk menyusun kalimat Auto-Generate &amp; Auto-Isi Monev. Tersimpan lokal di perangkat.
          </p>
        </div>
        <span
          class="font-label-sm text-label-sm px-2 py-0.5 rounded-full flex-shrink-0"
          :class="
            isProfileAiActive
              ? 'bg-secondary-container text-on-secondary-container font-semibold'
              : 'bg-surface-container text-on-surface-variant'
          "
        >
          {{ isProfileAiActive ? 'AI Aktif' : 'Offline' }}
        </span>
      </div>

      <div class="space-y-2.5">
        <div>
          <label
            for="ai-provider-select"
            class="block font-label-sm text-label-sm text-on-surface-variant mb-1"
          >
            Penyedia Model AI
          </label>
          <select
            id="ai-provider-select"
            :value="aiProvider"
            class="w-full bg-surface-container-low rounded-lg px-3 py-2.5 font-body-sm text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary/40"
            @change="handleAiProviderChange(($event.target as HTMLSelectElement).value as AiProviderType)"
          >
            <option
              v-for="preset in AI_PROVIDER_PRESETS"
              :key="preset.id"
              :value="preset.id"
            >
              {{ preset.label }}
            </option>
          </select>
          <p class="font-body-xs text-body-xs text-on-surface-variant mt-1">
            {{ selectedAiPreset.description }}
          </p>
        </div>

        <template v-if="aiProvider !== 'offline'">
          <!-- Step 1: Base URL (for Custom) & API Key -->
          <div v-if="aiProvider === 'custom'">
            <label
              for="ai-base-url"
              class="block font-label-sm text-label-sm text-on-surface-variant mb-1"
            >
              1. Base URL Endpoint
            </label>
            <input
              id="ai-base-url"
              v-model="aiBaseUrl"
              type="url"
              placeholder="https://api.domain.com/v1"
              class="w-full bg-surface-container-low rounded-lg px-3 py-2.5 font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-secondary/40"
              @input="resetAiVerification"
            />
          </div>

          <div>
            <label
              for="ai-api-key"
              class="block font-label-sm text-label-sm text-on-surface-variant mb-1"
            >
              {{ aiProvider === 'custom' ? '2. API Key (Opsional untuk local Ollama/LM Studio)' : '1. Masukkan API Key' }}
            </label>
            <div class="relative flex items-center">
              <input
                id="ai-api-key"
                v-model="aiApiKey"
                :type="showAiKey ? 'text' : 'password'"
                placeholder="Masukkan API Key pribadi Anda..."
                class="w-full bg-surface-container-low rounded-lg pl-3 pr-10 py-2.5 font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-secondary/40"
                @input="resetAiVerification"
              />
              <button
                type="button"
                class="absolute right-2 p-1 text-on-surface-variant hover:text-on-surface"
                :aria-label="showAiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'"
                @click="showAiKey = !showAiKey"
              >
                <span class="material-symbols-outlined text-[18px]">
                  {{ showAiKey ? 'visibility_off' : 'visibility' }}
                </span>
              </button>
            </div>
          </div>

          <!-- Step 2: Check Connection & Fetch Models -->
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="w-full py-2.5 px-3.5 rounded-xl bg-secondary text-on-secondary font-label-md text-label-md flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-60"
              :disabled="isTestingAi"
              @click="handleVerifyAndLoadModels"
            >
              <span
                class="material-symbols-outlined text-[17px]"
                :class="{ 'animate-spin': isTestingAi }"
              >
                {{ isTestingAi ? 'progress_activity' : isAiVerified ? 'refresh' : 'bolt' }}
              </span>
              <span>
                {{
                  isTestingAi
                    ? 'Memeriksa API Key & Memuat Model...'
                    : isAiVerified
                      ? 'Cek Ulang Koneksi & Muat Ulang Model'
                      : 'Cek Koneksi & Muat Model'
                }}
              </span>
            </button>
          </div>

          <!-- Step 3: Model Dropdown (only unlocked after connection verified) -->
          <div v-if="isAiVerified && fetchedAiModels.length > 0" class="space-y-2.5 pt-1">
            <div>
              <label
                for="ai-model-select"
                class="block font-label-sm text-label-sm text-on-surface-variant mb-1"
              >
                Pilih Model Tersedia ({{ fetchedAiModels.length }} model dari API Key Anda)
              </label>
              <select
                id="ai-model-select"
                :value="aiModelSelectValue"
                class="w-full bg-surface-container-low rounded-lg px-3 py-2.5 font-body-sm text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary/40"
                @change="handleAiModelSelectChange(($event.target as HTMLSelectElement).value)"
              >
                <option
                  v-for="m in fetchedAiModels"
                  :key="m.id"
                  :value="m.id"
                >
                  {{ m.label }}
                </option>
                <option value="__custom__">Model lainnya (ketik manual)...</option>
              </select>

              <input
                v-if="isCustomModelManual"
                id="ai-model-name"
                v-model="aiModel"
                type="text"
                :placeholder="selectedAiPreset.modelPlaceholder"
                class="mt-2 w-full bg-surface-container-low rounded-lg px-3 py-2.5 font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-secondary/40"
              />
            </div>

            <div>
              <label
                for="ai-custom-prompt"
                class="block font-label-sm text-label-sm text-on-surface-variant mb-1"
              >
                Gaya Bahasa / Instruksi Tambahan (Opsional)
              </label>
              <input
                id="ai-custom-prompt"
                v-model="aiCustomPrompt"
                type="text"
                placeholder="Contoh: Gunakan bahasa formal teknis dan ringkas"
                class="w-full bg-surface-container-low rounded-lg px-3 py-2.5 font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-secondary/40"
              />
            </div>
          </div>

          <div
            v-else
            class="rounded-lg bg-surface-container-low/70 border border-dashed border-outline-variant/60 px-3 py-2.5 font-body-xs text-body-xs text-on-surface-variant flex items-center gap-2"
          >
            <span class="material-symbols-outlined text-[16px] shrink-0">lock</span>
            <span>
              Daftar model akan muncul otomatis setelah API Key diverifikasi lewat tombol <strong>Cek Koneksi &amp; Muat Model</strong> di atas.
            </span>
          </div>
        </template>
      </div>

      <p
        v-if="aiStatusMsg"
        class="font-body-sm text-body-sm"
        :class="aiStatusError ? 'text-error' : 'text-secondary font-medium'"
      >
        {{ aiStatusMsg }}
      </p>

      <div class="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          class="px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-label-md disabled:opacity-50"
          :disabled="aiProvider !== 'offline' && (!isAiVerified || !aiModel.trim())"
          @click="saveAiConfig"
        >
          Simpan AI
        </button>
      </div>
    </div>

    <!-- FR-07 Optional Telegram Webhook Escalation -->
    <div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <h3 class="font-title-md text-title-md text-on-surface">
            Notifikasi Telegram (Opsional)
          </h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant">
            Tersimpan lokal. Mengirim pesan pengingat ke HP saat online jika pukul {{ schedule.monevCheckTime }} {{ schedule.timezone }} masih kosong.
          </p>
        </div>
        <span
          class="bg-surface-container text-on-surface-variant font-label-sm text-label-sm px-2 py-0.5 rounded-full"
        >
          Opsional
        </span>
      </div>

      <div class="space-y-2">
        <input
          v-model="botToken"
          type="password"
          placeholder="Bot Token Telegram (mis. 123456:ABC-DEF...)"
          class="w-full bg-surface-container-low rounded-lg px-3 py-2.5 font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-secondary/40"
        />
        <input
          v-model="chatId"
          type="text"
          placeholder="Chat ID Telegram (mis. 987654321)"
          class="w-full bg-surface-container-low rounded-lg px-3 py-2.5 font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-secondary/40"
        />
      </div>

      <div class="flex items-center justify-between gap-2">
        <span class="font-body-sm text-body-sm text-secondary">
          {{ telegramSavedMsg }}
        </span>
        <button
          type="button"
          class="px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-label-md"
          @click="saveTelegramConfig"
        >
          Simpan Telegram
        </button>
      </div>
    </div>

    <!-- App Version & In-App Update Check (Android Native Only) -->
    <div
      v-if="isNative"
      class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm space-y-3"
    >
      <div class="flex items-start justify-between gap-2">
        <div>
          <h3 class="font-title-md text-title-md text-on-surface flex items-center gap-2">
            <span>Pembaruan Aplikasi</span>
            <span
              class="text-xs font-semibold px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container"
            >
              v{{ installedAppVersion }}
            </span>
          </h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant">
            Pembaruan otomatis terpasang langsung di atas versi lama tanpa perlu menghapus aplikasi atau kehilangan data tersimpan.
          </p>
        </div>
      </div>

      <div class="pt-1 flex items-center justify-end">
        <button
          type="button"
          class="px-4 py-2 rounded-xl bg-secondary text-on-secondary font-label-md text-label-md flex items-center gap-1.5 transition-all shadow-sm active:scale-95"
          @click="emit('checkUpdate')"
        >
          <span class="material-symbols-outlined text-[18px]">sync</span>
          <span>Periksa Pembaruan</span>
        </button>
      </div>
    </div>
  </div>
</template>
