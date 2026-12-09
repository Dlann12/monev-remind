/**
 * Vercel Serverless Function — Monev Kemnaker API Proxy
 * Forwards allowlisted requests to Kemnaker with Origin and Referer headers.
 */

const KEMNAKER_API_ORIGIN = 'https://monev-api.maganghub.kemnaker.go.id'
const ALLOWED_METHODS = new Set(['GET', 'POST', 'OPTIONS'])
const ALLOWED_PATH_PREFIXES = [
  'users/me',
  'attendances',
  'daily-logs',
  'holidays'
]

function isAllowedOrigin(origin, hostHeader) {
  if (!origin) return true
  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (envOrigins.includes(origin)) return true

  try {
    const parsed = new URL(origin)
    if (hostHeader && parsed.host === hostHeader) return true
    if (
      parsed.protocol === 'chrome-extension:' ||
      parsed.protocol === 'capacitor:'
    ) {
      return true
    }
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      return true
    }
    return false
  } catch {
    return false
  }
}

function isAllowedApiPath(cleanPath) {
  if (!cleanPath) return false
  if (
    cleanPath.includes('..') ||
    cleanPath.includes('\\') ||
    cleanPath.includes('//') ||
    /^[a-z]+:/i.test(cleanPath)
  ) {
    return false
  }
  return ALLOWED_PATH_PREFIXES.some(
    (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
  )
}

export default async function handler(req, res) {
  const origin = req.headers.origin || ''
  const hostHeader = req.headers.host || ''

  if (origin && !isAllowedOrigin(origin, hostHeader)) {
    return res.status(403).json({ error: 'Forbidden origin' })
  }

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  if (!ALLOWED_METHODS.has(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' })
  }

  try {
    const rawPath = req.query.path || ''
    const cleanPath = (
      Array.isArray(rawPath) ? rawPath.join('/') : String(rawPath)
    ).replace(/^\/+/, '')

    if (!isAllowedApiPath(cleanPath)) {
      return res.status(400).json({ error: 'Invalid or disallowed API path' })
    }

    const targetUrl = new URL(`${KEMNAKER_API_ORIGIN}/api/v1/${cleanPath}`)
    if (
      targetUrl.origin !== KEMNAKER_API_ORIGIN ||
      !targetUrl.pathname.startsWith('/api/v1/')
    ) {
      return res.status(400).json({ error: 'Invalid target URL' })
    }

    // Forward query params (excluding the proxy route param 'path')
    for (const [key, val] of Object.entries(req.query)) {
      if (key !== 'path') {
        targetUrl.searchParams.set(key, String(val))
      }
    }

    const headers = {
      Accept: 'application/json',
      Origin: 'https://monev.maganghub.kemnaker.go.id',
      Referer: 'https://monev.maganghub.kemnaker.go.id/'
    }

    if (req.headers.authorization) {
      headers.Authorization = req.headers.authorization
    }
    if (req.headers['content-type']) {
      headers['Content-Type'] = req.headers['content-type']
    }

    const fetchOptions = {
      method: req.method,
      headers
    }

    if (!['GET', 'HEAD'].includes(req.method) && req.body) {
      fetchOptions.body =
        typeof req.body === 'string' ? req.body : JSON.stringify(req.body)
    }

    const kemnakerRes = await fetch(targetUrl.toString(), fetchOptions)
    const contentType = kemnakerRes.headers.get('content-type') || 'application/json'

    res.status(kemnakerRes.status)
    res.setHeader('Content-Type', contentType)

    if (contentType.includes('application/json')) {
      const data = await kemnakerRes.json().catch(() => ({}))
      return res.json(data)
    }
    const text = await kemnakerRes.text()
    return res.send(text)
  } catch {
    return res.status(502).json({
      error: 'Proxy Error',
      message: 'Gagal menghubungi server Kemnaker.'
    })
  }
}
