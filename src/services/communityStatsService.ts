export interface CommunityStats {
  totalDownloads: number
  totalReleases: number
  latestTag: string
  fetchedAt: number
  source: 'live' | 'cache' | 'fallback'
}

const GITHUB_ALL_RELEASES_URL =
  'https://api.github.com/repos/Dlann12/monev-remind/releases?per_page=100'
const CACHE_KEY = 'maganghub_community_stats_v1'
const CACHE_TTL_MS = 15 * 60 * 1000 // 15 minutes

interface RawReleaseAsset {
  name?: string
  download_count?: number
}

interface RawReleaseItem {
  tag_name?: string
  draft?: boolean
  prerelease?: boolean
  assets?: RawReleaseAsset[]
}

/**
 * Pure helper to aggregate APK download counts across GitHub releases.
 */
export function aggregateReleaseDownloads(releases: RawReleaseItem[]): {
  totalDownloads: number
  totalReleases: number
  latestTag: string
} {
  let totalDownloads = 0
  let totalReleases = 0
  let latestTag = ''

  for (const rel of releases) {
    if (!rel || rel.draft || rel.prerelease) continue
    totalReleases += 1
    if (!latestTag && rel.tag_name) {
      latestTag = rel.tag_name
    }
    const assets = Array.isArray(rel.assets) ? rel.assets : []
    for (const asset of assets) {
      if (
        typeof asset?.name === 'string' &&
        asset.name.toLowerCase().endsWith('.apk') &&
        typeof asset.download_count === 'number' &&
        asset.download_count > 0
      ) {
        totalDownloads += asset.download_count
      }
    }
  }

  return {
    totalDownloads: Math.max(1, totalDownloads),
    totalReleases,
    latestTag
  }
}

function readCachedStats(): CommunityStats | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CommunityStats
    if (typeof parsed.totalDownloads === 'number' && parsed.totalDownloads > 0) {
      return { ...parsed, source: 'cache' }
    }
    return null
  } catch {
    return null
  }
}

function writeCachedStats(stats: CommunityStats): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(CACHE_KEY, JSON.stringify(stats))
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Fetches real-time APK download & user adoption stats from GitHub Releases
 * with 15-minute localStorage caching and offline fallback.
 */
export async function fetchCommunityStats(
  forceRefresh = false
): Promise<CommunityStats> {
  const cached = readCachedStats()
  if (
    !forceRefresh &&
    cached &&
    Date.now() - cached.fetchedAt < CACHE_TTL_MS
  ) {
    return cached
  }

  try {
    const res = await fetch(GITHUB_ALL_RELEASES_URL, {
      headers: { Accept: 'application/vnd.github.v3+json' }
    })
    if (!res.ok) {
      return (
        cached ?? {
          totalDownloads: 1,
          totalReleases: 1,
          latestTag: '',
          fetchedAt: Date.now(),
          source: 'fallback'
        }
      )
    }

    const raw = await res.json()
    const releases: RawReleaseItem[] = Array.isArray(raw) ? raw : []
    const agg = aggregateReleaseDownloads(releases)
    const liveStats: CommunityStats = {
      ...agg,
      fetchedAt: Date.now(),
      source: 'live'
    }
    writeCachedStats(liveStats)
    return liveStats
  } catch {
    return (
      cached ?? {
        totalDownloads: 1,
        totalReleases: 1,
        latestTag: '',
        fetchedAt: Date.now(),
        source: 'fallback'
      }
    )
  }
}
