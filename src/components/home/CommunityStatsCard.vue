<script setup lang="ts">
import { onMounted, shallowRef } from 'vue'
import {
  fetchCommunityStats,
  type CommunityStats
} from '@/services/communityStatsService'

const stats = shallowRef<CommunityStats | null>(null)
const isLoading = shallowRef(true)

async function loadStats(force = false) {
  isLoading.value = true
  try {
    stats.value = await fetchCommunityStats(force)
  } finally {
    isLoading.value = false
  }
}

onMounted(() => {
  loadStats(false)
})
</script>

<template>
  <div class="bg-surface-container-lowest rounded-xl p-space-md shadow-sm">
    <div class="flex items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <div
          class="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center flex-shrink-0"
        >
          <span class="material-symbols-outlined text-[22px]">groups</span>
        </div>
        <div class="min-w-0">
          <h3 class="font-title-md text-title-md text-on-surface truncate">
            Pengguna MagangHub Reminder
          </h3>
          <p class="font-body-sm text-body-sm text-on-surface-variant truncate">
            {{
              stats && stats.totalReleases > 0
                ? `Total unduhan APK resmi • ${stats.totalReleases} rilis`
                : 'Total pemasangan & unduhan APK resmi'
            }}
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2 flex-shrink-0">
        <div class="text-right">
          <span
            v-if="isLoading && !stats"
            class="inline-block w-10 h-6 rounded-md bg-surface-container animate-pulse"
          />
          <template v-else-if="stats">
            <p class="font-headline-sm text-headline-sm text-primary font-bold leading-none">
              {{ stats.totalDownloads.toLocaleString('id-ID') }}
            </p>
            <span class="font-label-sm text-[11px] text-on-surface-variant">
              unduhan
            </span>
          </template>
        </div>

        <button
          type="button"
          class="w-8 h-8 rounded-lg bg-surface-container-low text-on-surface-variant hover:text-primary flex items-center justify-center transition-colors"
          aria-label="Muat ulang jumlah pengguna"
          :disabled="isLoading"
          @click="loadStats(true)"
        >
          <span
            class="material-symbols-outlined text-[17px]"
            :class="{ 'animate-spin': isLoading }"
          >
            refresh
          </span>
        </button>
      </div>
    </div>
  </div>
</template>
