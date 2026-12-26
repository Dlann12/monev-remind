import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { App } from '@capacitor/app'
import type { AlarmRule, AlarmSoundType, MonevRecord, ScheduleConfig } from '@/types/app'
import { playReminderChime } from '@/utils/audio'
import {
  INDONESIAN_HOLIDAYS,
  getZonedTargetInstant,
  toZonedDateKey
} from '@/utils/dateTime'
import { MonevSync } from '@/services/monevPortalService'

export function toIanaTimezone(tz: ScheduleConfig['timezone']): string {
  if (tz === 'WITA') return 'Asia/Makassar'
  if (tz === 'WIT') return 'Asia/Jayapura'
  return 'Asia/Jakarta'
}

/**
 * Builds a comma-separated list of all holiday date keys (YYYY-MM-DD) for native Android
 * receivers: manual overrides, synced portal/regional holidays, and national holidays
 * (when syncNationalHolidays is enabled).
 */
export function buildHolidayDatesCsv(
  schedule: ScheduleConfig,
  records: ReadonlyArray<MonevRecord> = [],
  todayRecord?: MonevRecord | null,
  now: Date = new Date()
): string {
  const holidaySet = new Set<string>()

  if (todayRecord && (todayRecord.isHolidayOverride || todayRecord.status === 'libur')) {
    holidaySet.add(todayRecord.date)
  }

  for (const rec of records) {
    if (rec && (rec.isHolidayOverride || rec.status === 'libur')) {
      holidaySet.add(rec.date)
    }
  }

  if (schedule.syncNationalHolidays) {
    for (let dayOffset = 0; dayOffset < 35; dayOffset += 1) {
      const { dateKey } = getZonedTargetInstant(now, dayOffset, '12:00', schedule.timezone)
      if (INDONESIAN_HOLIDAYS[dateKey]) {
        holidaySet.add(dateKey)
      }
    }
  }

  return Array.from(holidaySet).sort().join(',')
}

export const MONEV_NOTIFICATION_CHANNEL_ID = 'monev_voice_alarm_v1'
export const MONEV_CUSTOM_SOUND_FILE = 'reminder_sound.mp3'

let channelInitialized = false

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform()
}

export async function ensureNotificationChannel(): Promise<void> {
  if (!isNativePlatform() || channelInitialized) return

  try {
    await LocalNotifications.createChannel({
      id: MONEV_NOTIFICATION_CHANNEL_ID,
      name: 'Pengingat Suara Monev',
      description: 'Notifikasi suara pengingat dan auto-isi Monev MagangHub',
      sound: MONEV_CUSTOM_SOUND_FILE,
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#006972'
    })
    channelInitialized = true
  } catch {
    // Ignore channel setup errors on non-Android platforms
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isNativePlatform()) {
    try {
      const perm = await LocalNotifications.requestPermissions()
      await ensureNotificationChannel()
      return perm.display === 'granted'
    } catch {
      return false
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') return true
    if (Notification.permission !== 'denied') {
      const res = await Notification.requestPermission()
      return res === 'granted'
    }
  }
  return false
}

export async function triggerImmediateAlert(
  title: string,
  body: string,
  soundType: AlarmSoundType = 'voice',
  vibrate: boolean = true
): Promise<void> {
  playReminderChime(soundType, vibrate)

  if (isNativePlatform()) {
    try {
      await ensureNotificationChannel()
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483647),
            title,
            body,
            channelId: MONEV_NOTIFICATION_CHANNEL_ID,
            sound: soundType === 'silent' ? undefined : MONEV_CUSTOM_SOUND_FILE,
            schedule: { at: new Date(Date.now() + 400) },
            smallIcon: 'ic_stat_alarm'
          }
        ]
      })
      return
    } catch {
      // Fallback below
    }
  }

  if (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    try {
      new Notification(title, { body })
    } catch {
      // Some mobile webviews disallow Notification constructor directly
    }
  }
}

/**
 * Stops any actively ringing native alarm audio on Android.
 */
export async function stopNativeAlarmAudio(): Promise<void> {
  if (!isNativePlatform()) return
  try {
    await MonevSync.stopAlarmAudio()
  } catch {
    // Ignore if plugin not ready
  }
}

/**
 * Syncs recurring native Android AlarmManager.setAlarmClock as the SINGLE source of truth.
 * Cancels any leftover static LocalNotifications so blind OS notifications never fire on
 * holidays, non-workdays, or after Monev has already been filled via laptop/browser.
 */
export async function syncNativeAlarms(
  alarms: ReadonlyArray<AlarmRule>,
  schedule: ScheduleConfig,
  todayFilled: boolean,
  todayRecord?: MonevRecord | null,
  allRecords: ReadonlyArray<MonevRecord> = []
): Promise<void> {
  if (!isNativePlatform()) return

  const holidayDatesCsv = buildHolidayDatesCsv(schedule, allRecords, todayRecord)
  const todayKey = toZonedDateKey(new Date(), schedule.timezone)
  const effectiveTodayFilled =
    todayFilled || (todayRecord?.date === todayKey && todayRecord.status === 'terisi')

  // 1. Always cancel any leftover static LocalNotifications from older app versions
  //    (they fire blindly without checking live portal status, holidays, or updated workDays)
  try {
    const pending = await LocalNotifications.getPending()
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id }))
      })
    }
  } catch {
    // Ignore if plugin unavailable
  }

  // 2. Sync Native AlarmClock via AlarmManager (single source of truth)
  try {
    const enabledList = alarms.filter((a) => a.enabled)
    await MonevSync.syncNativeAlarmClocks({
      alarms: enabledList.map((a) => ({
        id: a.id,
        title: a.customTitle || a.title,
        message:
          a.customMessage ||
          'Jangan lupa isi monev! Absen Monev MagangHub hari ini belum diisi.',
        time: a.time,
        enabled: a.enabled,
        kind: a.kind,
        soundType: a.soundType || 'voice',
        vibrate: a.vibrate !== false
      })),
      timezone: toIanaTimezone(schedule.timezone),
      workDaysCsv: schedule.workDays.join(','),
      holidayOverrideDate:
        todayRecord && (todayRecord.isHolidayOverride || todayRecord.status === 'libur')
          ? todayRecord.date
          : '',
      holidayDatesCsv,
      syncNationalHolidays: schedule.syncNationalHolidays,
      todayFilled: effectiveTodayFilled,
      snoozeEnabled: schedule.snoozeEnabled
    })

    if (effectiveTodayFilled) {
      await stopNativeAlarmAudio()
    }
  } catch {
    // Ignore native sync error in unsupported environments
  }
}

export function registerAppResumeListener(onResume: () => void): () => void {
  if (isNativePlatform()) {
    const handlePromise = App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        stopNativeAlarmAudio().catch(() => {})
        onResume()
      }
    })
    return () => {
      handlePromise.then((h) => h.remove()).catch(() => {})
    }
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      onResume()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
