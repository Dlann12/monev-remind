import { App as CapacitorApp } from '@capacitor/app'
import { isNativePlatform } from '@/services/capacitorBridge'
import { MonevSync } from '@/services/monevPortalService'
import { CURRENT_APP_VERSION } from '@/constants/appVersion'

export interface AppUpdateInfo {
  hasUpdate: boolean
  currentVersion: string
  latestVersion: string
  downloadUrl: string
  sha256?: string
  releaseName: string
  releaseNotes: string
  publishedAt: string
}

export interface UpdateInstallResult {
  state: 'install_launched' | 'opened_browser' | 'error'
  message?: string
  error?: string
}

export const GITHUB_REPO_RELEASES_URL =
  'https://api.github.com/repos/Dlann12/monev-remind/releases?per_page=15'
export const GITHUB_REPO_LATEST_RELEASE_URL =
  'https://api.github.com/repos/Dlann12/monev-remind/releases/latest'

interface GitHubReleaseAsset {
  name?: string
  browser_download_url?: string
  digest?: string
}

interface GitHubReleasePayload {
  tag_name?: string
  name?: string
  body?: string
  published_at?: string
  html_url?: string
  draft?: boolean
  prerelease?: boolean
  assets?: GitHubReleaseAsset[]
}

const APP_SEMVER_TAG_REGEX = /^v?\d+\.\d+\.\d+$/i
const NON_APP_UPDATE_MARKER_REGEX =
  /(\[skip-app-update\]|\[no-app-update\]|\[extension-only\]|\[web-only\]|<!--\s*app-update\s*:\s*false\s*-->|<!--\s*release-scope\s*:\s*(extension|web|vercel|pwa|docs|ci)\s*-->)/i
const NON_APP_TITLE_REGEX = /\b(extension|ekstensi|chrome|browser|vercel|pwa|web|docs)\b/i
const NON_APP_CHANGE_SUMMARY_REGEX =
  /perubahan utama\s*:\s*[^\n]*(extension|ekstensi|browser|chrome|vercel|pwa|web|readme|docs|workflow|ci\b)/i
const APP_CHANGE_KEYWORD_REGEX =
  /(android|apk|alarm|notifikasi|notification|auto[- ]?isi|auto[- ]?generate|ai model|monev|quick[- ]?fill|jadwal|schedule|profile|foto|avatar)/i

/**
 * Determines whether a GitHub release represents an actual Android App APK update
 * rather than an extension-only, web/Vercel-only, or documentation release.
 */
export function isAndroidAppRelease(release: GitHubReleasePayload): boolean {
  if (!release || release.draft || release.prerelease) return false

  const tag = (release.tag_name || '').trim()
  if (!APP_SEMVER_TAG_REGEX.test(tag)) return false

  const assets = Array.isArray(release.assets) ? release.assets : []
  const hasApkAsset = assets.some(
    (asset) =>
      typeof asset?.name === 'string' &&
      asset.name.toLowerCase().endsWith('.apk') &&
      Boolean(asset.browser_download_url)
  )
  if (!hasApkAsset) return false

  const releaseTitle = (release.name || '').trim()
  const releaseBody = release.body || ''
  const combinedText = `${releaseTitle}\n${releaseBody}`

  if (NON_APP_UPDATE_MARKER_REGEX.test(combinedText)) return false

  // Skip if release title explicitly targets extension/web/vercel/pwa/docs
  if (
    NON_APP_TITLE_REGEX.test(releaseTitle) &&
    !APP_CHANGE_KEYWORD_REGEX.test(releaseTitle)
  ) {
    return false
  }

  // Skip auto-generated releases whose sole change is extension/Vercel/PWA/web/docs/CI
  const summaryLine =
    releaseBody.match(/perubahan utama\s*:\s*[^\n]*/i)?.[0] || ''
  if (
    NON_APP_CHANGE_SUMMARY_REGEX.test(combinedText) &&
    !APP_CHANGE_KEYWORD_REGEX.test(summaryLine)
  ) {
    return false
  }

  return true
}

/**
 * Compares two semantic version strings (e.g. '1.3.0' vs '1.2.2').
 * Returns true if remoteVer is strictly newer than currentVer.
 */
export function isNewerVersion(remoteVer: string, currentVer: string): boolean {
  const parse = (v: string): [number, number, number] => {
    const clean = v.replace(/^v/i, '').trim()
    const parts = clean.split('.').map((p) => Number.parseInt(p, 10) || 0)
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0]
  }

  const [rMaj, rMin, rPat] = parse(remoteVer)
  const [cMaj, cMin, cPat] = parse(currentVer)

  if (rMaj > cMaj) return true
  if (rMaj < cMaj) return false
  if (rMin > cMin) return true
  if (rMin < cMin) return false
  return rPat > cPat
}

/**
 * Reads the true installed APK versionName on native Android via @capacitor/app,
 * falling back to CURRENT_APP_VERSION on web or if unavailable.
 */
export async function getInstalledAppVersion(): Promise<string> {
  if (isNativePlatform()) {
    try {
      const info = await CapacitorApp.getInfo()
      const nativeVer = (info?.version || '').trim().replace(/^v/i, '')
      if (/^\d+\.\d+\.\d+/.test(nativeVer)) {
        return nativeVer
      }
    } catch {
      // Fallback to bundled constant
    }
  }
  return CURRENT_APP_VERSION
}

/**
 * Checks GitHub Releases API for newer Android APK version of MagangHub Reminder.
 * Ignores non-app releases (e.g. browser extension, Vercel/web, or releases without an APK).
 */
export async function checkForAppUpdate(): Promise<AppUpdateInfo> {
  const installedVersion = await getInstalledAppVersion()
  const fallbackInfo: AppUpdateInfo = {
    hasUpdate: false,
    currentVersion: installedVersion,
    latestVersion: installedVersion,
    downloadUrl: '',
    releaseName: '',
    releaseNotes: '',
    publishedAt: ''
  }

  try {
    const res = await fetch(GITHUB_REPO_RELEASES_URL, {
      headers: {
        Accept: 'application/vnd.github.v3+json'
      }
    })

    if (!res.ok) {
      return fallbackInfo
    }

    const raw = await res.json()
    const releases: GitHubReleasePayload[] = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object'
        ? [raw as GitHubReleasePayload]
        : []

    const eligibleRelease = releases.find((rel) => isAndroidAppRelease(rel))
    if (!eligibleRelease) {
      return fallbackInfo
    }

    const tag = (eligibleRelease.tag_name || '').trim()
    const latestVersion = tag.replace(/^v/i, '')

    if (!tag || !latestVersion) {
      return fallbackInfo
    }

    const hasUpdate = isNewerVersion(latestVersion, installedVersion)

    const apkAsset = (eligibleRelease.assets || []).find(
      (asset) =>
        typeof asset.name === 'string' &&
        asset.name.toLowerCase().endsWith('.apk') &&
        Boolean(asset.browser_download_url)
    )
    const downloadUrl = apkAsset?.browser_download_url || ''
    if (!downloadUrl) {
      return fallbackInfo
    }

    return {
      hasUpdate,
      currentVersion: installedVersion,
      latestVersion,
      downloadUrl,
      sha256: typeof apkAsset?.digest === 'string' ? apkAsset.digest : undefined,
      releaseName: eligibleRelease.name || `MagangHub Reminder v${latestVersion}`,
      releaseNotes: eligibleRelease.body || '',
      publishedAt: eligibleRelease.published_at || ''
    }
  } catch {
    return fallbackInfo
  }
}

/**
 * Initiates APK download and launches Android package installer in-place.
 */
export async function triggerUpdateInstall(
  updateInfo: Pick<AppUpdateInfo, 'downloadUrl' | 'latestVersion' | 'sha256'>
): Promise<UpdateInstallResult> {
  const { downloadUrl, latestVersion, sha256 } = updateInfo

  if (!downloadUrl) {
    return { state: 'error', error: 'URL pembaruan tidak ditemukan.' }
  }

  if (isNativePlatform()) {
    try {
      const res = await MonevSync.downloadAndInstallUpdate({
        url: downloadUrl,
        version: latestVersion,
        sha256
      })

      if (res.state === 'install_launched') {
        return {
          state: 'install_launched',
          message:
            'File APK berhasil diunduh. Dialog penginstalan Android telah dibuka.'
        }
      }

      return {
        state: 'error',
        error: res.error || 'Gagal memulai penginstalan APK Android.'
      }
    } catch (err) {
      return {
        state: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat mengunduh APK pembaruan.'
      }
    }
  }

  if (typeof window !== 'undefined' && downloadUrl) {
    window.open(downloadUrl, '_blank')
    return {
      state: 'opened_browser',
      message: 'Membuka tautan unduhan pembaruan di browser.'
    }
  }

  return { state: 'error', error: 'Lingkungan aplikasi tidak didukung.' }
}
