<template>
  <GBlockSection
    :title="$t('settings.places.title')"
    :tooltip="$t('settings.places.description')"
    icon="i-lucide-map-pin"
    variant="plain"
    :actions="headerActions"
    :ui="{ title: 'text-xl', header: 'pb-3 border-b border-default', body: 'gap-6' }"
  >
    <!-- 요약 및 필터 바 -->
    <GBlockSection variant="card">
      <div class="space-y-3 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <UBadge
              :color="selectedCount > MAX_OWNTRACKS_WAYPOINTS ? 'warning' : selectedCount > 0 ? 'primary' : 'neutral'"
              variant="subtle"
              size="sm"
              class="font-mono"
            >
              {{ $t('settings.places.selectedCountBadge', { count: selectedCount, max: MAX_OWNTRACKS_WAYPOINTS }) }}
            </UBadge>
            <span class="text-muted">
              {{ $t('settings.places.totalCustomCount', { count: f.number(customPlaces.length) }) }}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <UButton
              size="xs"
              :color="filterMode === 'all' ? 'primary' : 'neutral'"
              :variant="filterMode === 'all' ? 'solid' : 'outline'"
              @click="filterMode = 'all'"
            >
              {{ $t('settings.places.filterAll') }}
            </UButton>
            <UButton
              size="xs"
              :color="filterMode === 'selected' ? 'primary' : 'neutral'"
              :variant="filterMode === 'selected' ? 'solid' : 'outline'"
              @click="filterMode = 'selected'"
            >
              {{ $t('settings.places.filterSelected', { count: selectedCount }) }}
            </UButton>
            <UButton
              v-if="orgSharedCount > 0 || canShareWithOrg"
              size="xs"
              :color="filterMode === 'org' ? 'info' : 'neutral'"
              :variant="filterMode === 'org' ? 'solid' : 'outline'"
              icon="i-lucide-building-2"
              @click="filterMode = 'org'"
            >
              {{ $t('settings.places.filterOrg', { count: orgSharedCount }) }}
            </UButton>
          </div>
        </div>

        <UAlert
          v-if="selectedCount > MAX_OWNTRACKS_WAYPOINTS"
          color="warning"
          variant="subtle"
          icon="i-lucide-alert-triangle"
          :description="$t('settings.places.maxLimitWarning', { max: MAX_OWNTRACKS_WAYPOINTS })"
        />

        <UAlert
          v-if="canShareWithOrg"
          color="info"
          variant="subtle"
          icon="i-lucide-building-2"
          :description="$t('settings.places.orgShareGuide')"
        />

        <UInput
          v-model="searchQuery"
          icon="i-lucide-search"
          size="sm"
          class="w-full"
          :placeholder="$t('settings.places.searchPlaceholder')"
        >
          <template v-if="searchQuery" #trailing>
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              square
              :aria-label="$t('settings.places.clearSearch')"
              @click="searchQuery = ''"
            />
          </template>
        </UInput>
      </div>
    </GBlockSection>

    <!-- 커스텀 장소 목록 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.places.listTitle', { count: f.number(filteredPlaces.length) })"
      icon="i-lucide-list-checks"
      :actions="listActions"
      :divided="!isLoading && filteredPlaces.length > 0"
    >
      <GLoading
        v-if="isLoading"
        variant="block"
        size="sm"
        :label="$t('settings.places.loading')"
      />

      <UAlert
        v-else-if="customPlaces.length === 0"
        color="neutral"
        variant="subtle"
        icon="i-lucide-map-pin"
        :title="$t('settings.places.emptyTitle')"
        :description="$t('settings.places.emptyDesc')"
      >
        <template #actions>
          <UButton
            size="xs"
            color="primary"
            variant="solid"
            icon="i-lucide-navigation"
            @click="emit('goToGeocoding')"
          >
            {{ $t('settings.places.goToGeocodingButton') }}
          </UButton>
        </template>
      </UAlert>

      <UAlert
        v-else-if="filteredPlaces.length === 0"
        color="neutral"
        variant="subtle"
        icon="i-lucide-search"
        :description="$t('settings.places.noMatches')"
      />

      <template v-else>
        <article
          v-for="place in filteredPlaces"
          :key="place.id"
          class="py-3 flex items-center justify-between gap-3 text-xs"
        >
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="font-bold text-highlighted truncate">{{ place.title }}</span>
              <GBadge
                :value="getLocationSourceBadgeKey(place)"
                :map="locationSourceBadges"
                size="xs"
              />
              <UBadge
                v-if="place.owntracks_export_inherited"
                color="info"
                variant="soft"
                size="xs"
                :title="$t('settings.places.orgInheritedTooltip')"
              >
                {{ $t('settings.places.orgInheritedBadge') }}
              </UBadge>
              <UBadge
                color="neutral"
                variant="outline"
                size="xs"
                class="font-mono"
              >
                {{ place.radius || 30 }}m
              </UBadge>
            </div>
            <p class="text-[11px] text-muted truncate">
              {{ place.address || `${Number(place.lat).toFixed(5)}, ${Number(place.lng).toFixed(5)}` }}
            </p>
          </div>

          <div class="flex items-center gap-2.5 shrink-0">
            <UButton
              v-if="canToggleOrgShare(place)"
              size="xs"
              :color="place.scope === 'org' ? 'info' : 'neutral'"
              :variant="place.scope === 'org' ? 'subtle' : 'outline'"
              icon="i-lucide-building-2"
              :loading="sharingIds.has(place.id)"
              :title="place.scope === 'org' ? $t('settings.places.orgUnshareTooltip') : $t('settings.places.orgShareTooltip')"
              @click="toggleOrgShare(place)"
            >
              {{ place.scope === 'org' ? $t('settings.places.orgSharedButton') : $t('settings.places.orgShareButton') }}
            </UButton>
            <USwitch
              :model-value="Boolean(place.owntracks_export)"
              :disabled="togglingIds.has(place.id)"
              :aria-label="$t('settings.places.toggleAria', { title: place.title })"
              @update:model-value="(val) => toggleExportPlace(place, Boolean(val))"
            />
          </div>
        </article>
      </template>
    </GBlockSection>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { LocationCacheItem, LocationCachePageResponse } from '#shared/types/domain'
import { buildOwnTracksWaypoints, MAX_OWNTRACKS_WAYPOINTS } from '#shared/utils/owntracksConfig'

const emit = defineEmits<{
  goToDevices: []
  goToGeocoding: []
}>()

const { t } = useI18n()
const f = useFormat()
const notify = useNotify()

const searchQuery = ref('')
const filterMode = ref<'all' | 'selected' | 'org'>('all')
const togglingIds = ref<Set<number>>(new Set())
const sharingIds = ref<Set<number>>(new Set())

const { data, status, refresh } = useLazyFetch<LocationCachePageResponse>('/api/settings/location-cache', {
  key: 'waylog-favorite-custom-places',
  query: {
    source: 'custom',
    grouped: 'false',
    limit: '200'
  }
})

const isLoading = computed(() => status.value === 'pending' && !data.value)
const customPlaces = computed<LocationCacheItem[]>(() => data.value?.list || [])
const canShareWithOrg = computed(() => Boolean(data.value?.canShareWithOrg))
const currentUserId = computed(() => data.value?.currentUserId || null)
const isAppAdmin = computed(() => Boolean(data.value?.isAdmin))

const selectedPlaces = computed(() => customPlaces.value.filter(p => Boolean(p.owntracks_export)))
const selectedCount = computed(() => selectedPlaces.value.length)
const orgSharedCount = computed(() => customPlaces.value.filter(p => p.scope === 'org').length)

const filteredPlaces = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return customPlaces.value.filter((p) => {
    if (filterMode.value === 'selected' && !p.owntracks_export) return false
    if (filterMode.value === 'org' && p.scope !== 'org') return false
    if (!q) return true
    return (
      (p.title || '').toLowerCase().includes(q)
      || (p.address || '').toLowerCase().includes(q)
    )
  })
})

const canToggleOrgShare = (place: LocationCacheItem): boolean => {
  if (!canShareWithOrg.value) return false
  if (place.scope === 'org') return true
  if (place.scope === 'personal' && currentUserId.value && place.user_id === currentUserId.value) return true
  if (place.scope === 'system' && isAppAdmin.value) return true
  return false
}

const exportWaypointsOnly = () => {
  if (selectedPlaces.value.length === 0) {
    notify.warning(t('settings.places.exportEmptyTitle'), t('settings.places.exportEmptyDesc'))
    return
  }

  const waypoints = buildOwnTracksWaypoints(selectedPlaces.value)
  const payload = {
    _type: 'waypoints',
    waypoints
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const filename = `glog-waypoints-${new Date().toISOString().slice(0, 10)}.otrc`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)

  notify.success(
    t('settings.places.exportSuccessTitle'),
    t('settings.places.exportSuccessDesc', { count: waypoints.length, filename })
  )
}

const headerActions = computed(() => [
  {
    label: t('settings.places.exportOtrcButton'),
    size: 'sm' as const,
    color: 'neutral' as const,
    variant: 'outline' as const,
    icon: 'i-lucide-download',
    disabled: selectedCount.value === 0,
    onClick: () => exportWaypointsOnly()
  },
  {
    label: t('settings.places.applyInDevicesButton'),
    size: 'sm' as const,
    color: 'primary' as const,
    variant: 'solid' as const,
    icon: 'i-lucide-qr-code',
    onClick: () => emit('goToDevices')
  }
])

const listActions = computed(() => [
  {
    label: t('settings.devices.refreshButton'),
    size: 'xs' as const,
    color: 'neutral' as const,
    variant: 'ghost' as const,
    icon: 'i-lucide-refresh-cw',
    loading: status.value === 'pending',
    onClick: () => refresh()
  }
])

const toggleExportPlace = async (place: LocationCacheItem, nextEnabled: boolean) => {
  const prevValue = place.owntracks_export
  const prevInherited = place.owntracks_export_inherited
  place.owntracks_export = nextEnabled ? 1 : 0
  place.owntracks_export_inherited = false
  togglingIds.value = new Set([...togglingIds.value, place.id])

  try {
    await $fetch('/api/settings/location-cache-export', {
      method: 'PATCH',
      body: {
        id: place.id,
        enabled: nextEnabled
      }
    })
    await refreshNuxtData('waylog-devices-export-places')
  } catch (err) {
    place.owntracks_export = prevValue
    place.owntracks_export_inherited = prevInherited
    notify.fromError(err, t('settings.places.toggleFailedTitle'))
  } finally {
    const next = new Set(togglingIds.value)
    next.delete(place.id)
    togglingIds.value = next
  }
}

const toggleOrgShare = async (place: LocationCacheItem) => {
  const nextShared = place.scope !== 'org'
  sharingIds.value = new Set([...sharingIds.value, place.id])

  try {
    await $fetch('/api/settings/location-cache-share', {
      method: 'PATCH',
      body: {
        id: place.id,
        shared: nextShared
      }
    })
    notify.success(
      nextShared ? t('settings.places.orgSharedSuccessTitle') : t('settings.places.orgUnsharedSuccessTitle'),
      nextShared
        ? t('settings.places.orgSharedSuccessDesc', { title: place.title })
        : t('settings.places.orgUnsharedSuccessDesc', { title: place.title })
    )
    await Promise.all([
      refresh(),
      refreshNuxtData('waylog-devices-export-places')
    ])
  } catch (err) {
    notify.fromError(err, t('settings.places.orgShareFailedTitle'))
  } finally {
    const next = new Set(sharingIds.value)
    next.delete(place.id)
    sharingIds.value = next
  }
}
</script>
