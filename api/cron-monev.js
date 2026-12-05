/**
 * Vercel Cron Job — Auto-Fill Monev Pukul 23:00 WIB
 * Berjalan otomatis sesuai jadwal di vercel.json (Setiap hari pukul 16:00 UTC = 23:00 WIB).
 * Status hari libur / akhir pekan dicek per akun melalui API resmi Kemnaker.
 */

const KEMNAKER_API_BASE = 'https://monev-api.maganghub.kemnaker.go.id/api/v1'
const MONEV_MIN_CHARS = 100

const DEFAULT_LOGS = {
  activity:
    'Melaksanakan rangkaian kegiatan operasional harian magang sesuai arahan mentor serta memastikan seluruh target tugas selesai tepat waktu.',
  lesson:
    'Memperoleh pemahaman praktis mengenai alur kerja tim, koordinasi operasional, komunikasi profesional, serta standar penyelesaian tugas harian di lingkungan magang.',
  obstacles:
    'Tidak terdapat kendala signifikan selama pelaksanaan kegiatan hari ini; seluruh koordinasi pekerjaan dan penyelesaian tugas bersama tim berjalan lancar sesuai rencana.'
}

const PAD_SUFFIX = {
  activity:
    'Kegiatan dilaksanakan secara konsisten bersama tim sesuai arahan mentor lapangan dan target evaluasi harian program magang.',
  lesson:
    'Pembelajaran ini meningkatkan pemahaman terhadap alur kerja tim, standar kualitas operasional, serta ketepatan koordinasi harian di tempat magang.',
  obstacles:
    'Kendala yang ditemui dapat diatasi dengan baik melalui koordinasi bersama mentor dan rekan tim sehingga seluruh tugas harian tetap berjalan lancar.'
}

function padText(text, kind) {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim()
  if (cleaned.length >= MONEV_MIN_CHARS) return cleaned
  if (!cleaned) return DEFAULT_LOGS[kind]
  const sep = /[.!?]$/.test(cleaned) ? ' ' : '. '
  return `${cleaned}${sep}${PAD_SUFFIX[kind]}`
}

function getMonthStartsFromDateKey(todayKey) {
  const [yearStr, monthStr] = todayKey.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const curMonth = `${year}-${String(month).padStart(2, '0')}-01`
  const prevYear = month === 1 ? year - 1 : year
  const prevMon = month === 1 ? 12 : month - 1
  const prevMonth = `${prevYear}-${String(prevMon).padStart(2, '0')}-01`
  return { curMonth, prevMonth }
}

async function fetchLatestDailyLog(userId, todayKey, headers) {
  const { curMonth, prevMonth } = getMonthStartsFromDateKey(todayKey)

  for (const monthStart of [curMonth, prevMonth]) {
    const logsRes = await fetch(
      `${KEMNAKER_API_BASE}/daily-logs?participant_id=${encodeURIComponent(userId)}&date=${monthStart}&limit=100`,
      { headers }
    )
    if (!logsRes.ok) continue

    const logsJson = await logsRes.json().catch(() => ({}))
    const logsList = Array.isArray(logsJson.data) ? logsJson.data : []
    const validLogs = logsList
      .filter(
        (l) =>
          l.date &&
          l.date.slice(0, 10) < todayKey &&
          typeof l.activity_log === 'string' &&
          l.activity_log.trim().length > 0
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))

    if (validLogs.length > 0) {
      return validLogs[0]
    }
  }

  return null
}

async function sendTelegramAlert(botToken, chatId, message) {
  if (!botToken || !chatId) return
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML'
      })
    })
  } catch (err) {
    console.warn('[Telegram Alert Error]:', err)
  }
}

async function processAccount(acc, todayKey, globalBotToken) {
  const token = (acc.token || '').replace(/^Bearer\s+/i, '').trim()
  const name = acc.name || 'Peserta'
  const chatId = acc.telegramChatId || process.env.TELEGRAM_CHAT_ID

  if (!token) {
    return { name, status: 'skipped', reason: 'Token kosong' }
  }

  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
    Origin: 'https://monev.maganghub.kemnaker.go.id',
    Referer: 'https://monev.maganghub.kemnaker.go.id/'
  }

  try {
    const homeRes = await fetch(`${KEMNAKER_API_BASE}/users/me/home`, { headers })
    if (homeRes.status === 401 || homeRes.status === 403) {
      await sendTelegramAlert(
        globalBotToken,
        chatId,
        `⚠️ <b>Auto-Monev 23:00 Gagal untuk ${name}</b>\nSesi MagangHub Anda berakhir. Silakan login ulang dan perbarui token.`
      )
      return { name, status: 'session_expired' }
    }

    if (!homeRes.ok) {
      return {
        name,
        status: 'error',
        httpStatus: homeRes.status,
        note: 'Gagal mengecek status portal Kemnaker'
      }
    }

    const homeJson = await homeRes.json().catch(() => ({}))
    const homeData = homeJson.data || homeJson

    if (homeData.has_attendance) {
      return { name, status: 'already_filled', note: 'Sudah diisi sebelumnya' }
    }

    if (homeData.is_scheduled_off_day || homeData.is_holiday) {
      return { name, status: 'off_day', note: 'Hari libur / tidak ada jadwal' }
    }

    const userRes = await fetch(`${KEMNAKER_API_BASE}/users/me`, { headers })
    const userJson = userRes.ok ? await userRes.json().catch(() => ({})) : {}
    const userId = userJson.data?.id || userJson.id

    const draft = userId ? await fetchLatestDailyLog(userId, todayKey, headers) : null

    const payload = {
      date: todayKey,
      status: 'PRESENT',
      activity_log: padText(draft?.activity_log, 'activity'),
      lesson_learned: padText(draft?.lesson_learned, 'lesson'),
      obstacles: padText(draft?.obstacles, 'obstacles')
    }

    const postRes = await fetch(`${KEMNAKER_API_BASE}/attendances/with-daily-log`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })

    if (postRes.ok) {
      await sendTelegramAlert(
        globalBotToken,
        chatId,
        `✅ <b>Auto-Monev 23:00 Berhasil (${name})</b>\nAbsensi tanggal ${todayKey} telah berhasil diisi otomatis ke portal MagangHub Kemnaker.`
      )
      return {
        name,
        status: 'submitted',
        date: todayKey,
        copiedFromDate: draft?.date?.slice(0, 10) || 'default'
      }
    }

    const postErr = await postRes.text().catch(() => '')
    await sendTelegramAlert(
      globalBotToken,
      chatId,
      `❌ <b>Auto-Monev 23:00 Gagal (${name})</b>\nServer Kemnaker merespons status ${postRes.status}.`
    )
    return { name, status: 'error', httpStatus: postRes.status, error: postErr }
  } catch (err) {
    return { name, status: 'error', error: err instanceof Error ? err.message : String(err) }
  }
}

export default async function handler(req, res) {
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized: Invalid CRON_SECRET' })
  }

  let accounts = []
  if (process.env.MONEV_ACCOUNTS) {
    try {
      const parsed = JSON.parse(process.env.MONEV_ACCOUNTS)
      if (Array.isArray(parsed)) accounts = parsed
    } catch {
      console.warn('Gagal parse MONEV_ACCOUNTS JSON')
    }
  }

  if (accounts.length === 0 && process.env.MONEV_ACCESS_TOKEN) {
    accounts.push({
      name: 'Peserta',
      token: process.env.MONEV_ACCESS_TOKEN,
      telegramChatId: process.env.TELEGRAM_CHAT_ID
    })
  }

  if (accounts.length === 0) {
    return res.status(200).json({
      message:
        'Tidak ada akun yang dikonfigurasi di Environment Variables (MONEV_ACCOUNTS / MONEV_ACCESS_TOKEN).'
    })
  }

  const globalBotToken = process.env.TELEGRAM_BOT_TOKEN
  const todayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())

  const results = await Promise.all(
    accounts.map((acc) => processAccount(acc, todayKey, globalBotToken))
  )

  return res.status(200).json({
    success: true,
    executionTimeWIB: `${todayKey} 23:00`,
    totalAccounts: accounts.length,
    results
  })
}
