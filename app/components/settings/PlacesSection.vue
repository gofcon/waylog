<template>
  <UContainer as="section" class="space-y-4">
    <GBlockSectionHeader
      :title="$t('settings.geocoding.title')"
      :tooltip="$t('settings.geocoding.description')"
      icon="i-lucide-map-pin"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          icon="i-lucide-map-pin-plus"
          @click="isImportOpen = true"
        >
          {{ $t('settings.geocoding.actions.import') }}
        </UButton>
        <UButton size="sm" icon="i-lucide-plus" @click="openAdd()">
          {{ $t('settings.geocoding.actions.add') }}
        </UButton>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <!-- 검색 · 범위 · 묶음 · 보기 -->
    <div class="flex flex-wrap items-center gap-2">
      <UInput
        v-model="searchInput"
        icon="i-lucide-search"
        size="sm"
        class="w-full lg:w-auto lg:flex-1 min-w-0"
        :placeholder="$t('settings.geocoding.searchPlaceholder')"
      />
      <UTabs
        v-if="!isAdmin"
        v-model="scopeFilter"
        :items="scopeItems"
        :content="false"
        size="xs"
        class="flex-1 lg:flex-none"
        :ui="{ root: 'gap-0' }"
        @update:model-value="groupFilter = 'all'"
      />
      <USelect
        v-if="placeGroups.length"
        v-model="groupFilter"
        :items="groupFilterItems"
        size="sm"
        icon="i-lucide-layers"
        :aria-label="$t('settings.geocoding.filter.groupAria')"
        class="flex-1 lg:flex-none min-w-28 lg:max-w-48"
        @update:model-value="onGroupSelected"
      />
      <UTabs
        v-model="viewMode"
        :items="viewModeItems"
        :content="false"
        size="xs"
        :ui="{ root: 'gap-0' }"
      />
      <SettingsPlacesActionMenu
        :groups="placeGroups"
        :current="selectedGroup"
        :selected-ids="selectedIds"
        :is-admin="isAdmin"
        :extra-items="extraMenuItems"
        @changed="onGroupChanged"
      />
    </div>

    <UAlert
      v-if="reGeocodeMessage"
      color="primary"
      variant="subtle"
      icon="i-lucide-map-pinned"
      :description="reGeocodeMessage"
      :close="{ 'aria-label': $t('settings.geocoding.closeResultAria') }"
      @update:open="reGeocodeMessage = ''"
    />

    <!-- 지도 -->
    <ClientOnly v-if="viewMode === 'map'">
      <SettingsLocationGeofenceMap
        :items="mapData?.list || []"
        :loading="isMapLoading"
        :is-admin="isAdmin"
        :focus-id="mapFocusId"
        @refresh="refreshAll"
        @clear-focus="mapFocusId = null"
      />
    </ClientOnly>

    <!-- 목록 -->
    <section v-else class="border border-default rounded-xl overflow-hidden" :aria-label="$t('settings.geocoding.view.list')">
      <header class="px-3 py-2 min-h-11 bg-muted border-b border-default flex items-center justify-between gap-2">
        <UCheckbox
          :model-value="isAllSelected"
          :label="selectedIds.length ? $t('settings.geocoding.table.selectedCount', { count: f.number(selectedIds.length) }) : $t('settings.geocoding.table.total', { count: f.number(tableData?.total ?? 0) })"
          size="sm"
          :disabled="!tableData?.list.length"
          :ui="{ label: 'text-xs text-default' }"
          @update:model-value="toggleAllSelection"
        />
        <div v-if="selectedIds.length" class="flex items-center gap-1">
          <UButton
            size="xs"
            color="error"
            variant="soft"
            icon="i-lucide-trash-2"
            :loading="isDeleting"
            @click="removeSelected"
          >
            {{ $t('settings.geocoding.actions.deleteSelected') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            @click="selectedIds = []"
          >
            {{ $t('settings.geocoding.actions.clearSelection') }}
          </UButton>
        </div>
      </header>

      <GLoading
        v-if="isTableLoading && !tableData"
        size="sm"
        :label="$t('settings.geocoding.table.loading')"
        class="p-8"
      />
      <div v-else-if="!tableData?.list.length" class="p-8 text-center text-xs text-muted space-y-3">
        <p>{{ $t(isFiltered ? 'settings.geocoding.table.empty' : 'settings.geocoding.table.emptyMine') }}</p>
        <UButton
          v-if="!isFiltered"
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-map-pin-plus"
          @click="isImportOpen = true"
        >
          {{ $t('settings.geocoding.actions.import') }}
        </UButton>
      </div>

      <div v-else class="divide-y divide-default" :class="{ 'opacity-60': isTableLoading }">
        <article
          v-for="{ item, parent } in visibleRows"
          :key="item.id"
          :class="[
            'flex items-center gap-2.5 px-3 py-2.5 text-xs cursor-pointer hover:bg-muted/70 transition-colors',
            parent ? 'pl-9 bg-muted/50' : '',
            selectedIds.includes(item.id) ? 'bg-primary/5' : ''
          ]"
          @click="openEdit(item)"
        >
          <UCheckbox
            :model-value="selectedIds.includes(item.id)"
            size="sm"
            :aria-label="item.title || $t('settings.geocoding.table.untitled')"
            @click.stop
            @update:model-value="toggleSelected(item.id)"
          />
          <div class="flex-1 min-w-0 space-y-0.5">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="font-semibold text-highlighted truncate">{{ item.title || $t('settings.geocoding.table.untitled') }}</span>
              <GBadge
                :value="getLocationSourceBadgeKey(item)"
                :map="locationSourceBadges"
                size="xs"
                class="shrink-0"
              />
              <UButton
                v-if="item.children?.length"
                size="xs"
                color="info"
                variant="subtle"
                class="shrink-0 px-1.5 py-0.5 text-[10px]"
                :trailing-icon="expandedIds.includes(item.id) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
                :title="$t('settings.geocoding.table.childrenCountTitle', { count: item.children.length })"
                @click.stop="toggleExpand(item.id)"
              >
                +{{ item.children.length }}
              </UButton>
            </div>
            <p class="text-[11px] text-muted truncate">
              {{ item.address || `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}` }}
            </p>
          </div>
          <span class="font-mono text-[11px] text-muted shrink-0">
            {{ parent ? $t('settings.geocoding.table.distance', { distance: item.distance_from_parent ?? 0 }) : `${item.radius ?? DEFAULT_RADIUS_METERS}m` }}
          </span>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-pencil"
            square
            :aria-label="$t('settings.geocoding.table.editAria', { title: item.title })"
            @click.stop="openEdit(item)"
          />
        </article>
      </div>
    </section>

    <UPagination
      v-if="viewMode === 'list' && tableData && tableData.totalPages > 1"
      v-model:page="page"
      :total="tableData.totalGroups ?? tableData.total"
      :items-per-page="pageSize"
      size="sm"
      class="flex justify-center"
    />

    <SettingsPlacesEditModal
      v-model:open="isEditOpen"
      :place="editingPlace"
      :prefill="prefillPlace"
      :is-admin="isAdmin"
      :can-share-with-org="Boolean(tableData?.canShareWithOrg)"
      @saved="refreshAll"
      @remove="removeOne"
      @duplicate="openAdd"
      @show-on-map="showOnMap"
    />
    <SettingsPlacesImportModal v-model:open="isImportOpen" @imported="onImported" />
  </UContainer>
</template>

<script setup lang="ts">
import type { DropdownMenuItem, TabsItem } from '@nuxt/ui'
import type { LocationCacheItem, LocationCachePageResponse, PlaceGroupSummary } from '#shared/types/domain'
import { DEFAULT_RADIUS_METERS, usePlaceTableRows } from '~/composables/usePlaceTableRows'

type ScopeFilter = 'personal' | 'system' | 'all'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()
const { invalidatePlaceGroups } = useMapBase()

// ── 조회 조건
const searchInput = ref('')
const search = ref('')
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(searchInput, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    search.value = value.trim()
  }, 300)
})
onBeforeUnmount(() => clearTimeout(searchTimer))
const scopeFilter = ref<ScopeFilter>('personal')
/** 'all' · 'none'(묶음 없는 장소) · 'uid:<묶음 번호>' */
const groupFilter = ref('all')
const sourceFilter = ref('all')
const page = ref(1)
const pageSize = ref(25)
const viewMode = ref<'list' | 'map'>('list')

const isAdmin = ref(false)
// 관리자의 장소는 모두 시스템 장소라 범위를 나누지 않음
const scopeQuery = computed(() => isAdmin.value ? 'all' : scopeFilter.value)
const filters = { search, source: sourceFilter, scope: scopeQuery, group: groupFilter }

watch([search, sourceFilter, scopeQuery, groupFilter, pageSize], () => {
  page.value = 1
})

const { data: tableData, pending: isTableLoading, refresh: refreshTable } = useLazyFetch<LocationCachePageResponse>(
  '/api/settings/location-cache',
  { query: { ...filters, page, limit: pageSize } }
)
watch(tableData, (value) => {
  if (value) isAdmin.value = Boolean(value.isAdmin)
}, { immediate: true })

const { data: mapData, pending: isMapLoading, execute: fetchMap } = useLazyFetch<LocationCachePageResponse>(
  '/api/settings/location-cache',
  { key: 'waylog-places-map', immediate: false, watch: false, query: { ...filters, grouped: 'false', limit: 'all' } }
)
watch([viewMode, search, sourceFilter, scopeQuery, groupFilter], () => {
  if (viewMode.value === 'map') fetchMap()
})

const { data: placeGroupsData, refresh: refreshPlaceGroups } = useLazyFetch<{ groups: PlaceGroupSummary[] }>('/api/settings/place-groups')
const placeGroups = computed(() => placeGroupsData.value?.groups ?? [])
const selectedGroup = computed(() => placeGroups.value.find(({ uid }) => groupFilter.value === `uid:${uid}`))

const isFiltered = computed(() => Boolean(search.value.trim()) || scopeFilter.value !== 'personal' || groupFilter.value !== 'all' || sourceFilter.value !== 'all')

const scopeItems = computed<TabsItem[]>(() => [
  { value: 'personal', label: t('settings.geocoding.scope.personal') },
  { value: 'system', label: t('settings.geocoding.scope.system') },
  { value: 'all', label: t('settings.geocoding.filter.scopeAll') }
])
const viewModeItems = computed<TabsItem[]>(() => [
  { value: 'list', label: t('settings.geocoding.view.list'), icon: 'i-lucide-list' },
  { value: 'map', label: t('settings.geocoding.view.map'), icon: 'i-lucide-map' }
])
const groupFilterItems = computed(() => [
  { value: 'all', label: t('settings.geocoding.filter.groupAll') },
  { value: 'none', label: t('settings.geocoding.filter.groupNone') },
  ...placeGroups.value.map(({ uid, name, count, scope }) => ({
    value: `uid:${uid}`,
    label: `${name} (${f.number(count)})`,
    icon: scope === 'personal' ? 'i-lucide-user' : 'i-lucide-globe'
  }))
])

/** 묶음에는 내 장소와 시스템 장소가 함께 들 수 있어 전체 범위로 봄 */
const onGroupSelected = (value: unknown) => {
  if (String(value).startsWith('uid:')) scopeFilter.value = 'all'
}

// ── 목록
const {
  selectedIds,
  expandedIds,
  hasParents,
  areAllExpanded,
  toggleExpandAll,
  toggleExpand,
  visibleRows,
  isAllSelected,
  toggleAllSelection,
  toggleSelected
} = usePlaceTableRows(() => tableData.value?.list)

// 조건을 바꾸면 화면에 없는 장소가 골라진 채로 남지 않게 함
watch([search, sourceFilter, scopeQuery, groupFilter], () => {
  selectedIds.value = []
})

const refreshAll = async () => {
  await Promise.all([refreshTable(), refreshPlaceGroups(), viewMode.value === 'map' ? fetchMap() : null])
}

const onGroupChanged = async ({ uid, deleted }: { uid?: string, deleted?: boolean }) => {
  selectedIds.value = []
  if (uid) {
    groupFilter.value = `uid:${uid}`
    scopeFilter.value = 'all'
  } else if (deleted) {
    groupFilter.value = 'all'
  }
  invalidatePlaceGroups()
  await refreshAll()
}

// ── 추가 · 수정 · 가져오기
const isImportOpen = ref(false)
const isEditOpen = ref(false)
const editingPlace = ref<LocationCacheItem | null>(null)
const prefillPlace = ref<LocationCacheItem | null>(null)
const mapFocusId = ref<number | null>(null)

const openEdit = (place: LocationCacheItem) => {
  editingPlace.value = place
  isEditOpen.value = true
}
/** from: 같은 자리에 다른 이름의 장소를 더할 때 */
const openAdd = async (from?: LocationCacheItem) => {
  isEditOpen.value = false
  await nextTick()
  editingPlace.value = null
  prefillPlace.value = from ?? null
  isEditOpen.value = true
}
const showOnMap = (id: number) => {
  isEditOpen.value = false
  mapFocusId.value = id
  viewMode.value = 'map'
}
const onImported = async () => {
  if (!isAdmin.value) scopeFilter.value = 'personal'
  groupFilter.value = 'all'
  searchInput.value = ''
  await refreshAll()
}

// ── 삭제
const isDeleting = ref(false)
const remove = async (ids: number[], title: string, description: string) => {
  const ok = await confirm({ title, description, confirmLabel: t('settings.geocoding.actions.delete'), destructive: true })
  if (!ok) return false
  isDeleting.value = true
  try {
    const res = await $fetch<{ message: string }>('/api/settings/location-cache', { method: 'DELETE', body: { ids } })
    notify.success(t('settings.geocoding.toast.deleteSuccessTitle'), res.message)
    selectedIds.value = selectedIds.value.filter(id => !ids.includes(id))
    await refreshAll()
    return true
  } catch (err) {
    notify.fromError(err, t('settings.geocoding.toast.deleteFailedTitle'))
    return false
  } finally {
    isDeleting.value = false
  }
}
const removeSelected = () => remove(
  [...selectedIds.value],
  t('settings.geocoding.confirm.bulkDeleteTitle'),
  t('settings.geocoding.confirm.bulkDeleteMessage', { count: f.number(selectedIds.value.length) })
)
const removeOne = async (place: LocationCacheItem) => {
  const done = await remove([place.id], t('settings.geocoding.confirm.singleDeleteTitle'), t('settings.geocoding.confirm.singleDeleteMessage', { title: place.title }))
  if (done) isEditOpen.value = false
}

// ── 장소명 일괄 반영
const isReGeocoding = ref(false)
const reGeocodeMessage = ref('')
const runReGeocode = async () => {
  isReGeocoding.value = true
  reGeocodeMessage.value = t('settings.geocoding.reGeocodeInProgress')
  try {
    const res = await $fetch<{ message: string }>('/api/sync/re-geocode', { method: 'POST' })
    reGeocodeMessage.value = res.message
    await refreshAll()
  } catch (err) {
    reGeocodeMessage.value = ''
    notify.fromError(err, t('settings.geocoding.toast.reGeocodeFailedTitle'))
  } finally {
    isReGeocoding.value = false
  }
}

const SOURCES = ['all', 'custom', 'csv', 'naver', 'google', 'kakao', 'osm'] as const
const extraMenuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: t('settings.geocoding.filter.sourceLabel'),
      icon: 'i-lucide-filter',
      children: SOURCES.map(source => ({
        label: t(`settings.geocoding.sources.${source}`),
        type: 'checkbox' as const,
        checked: sourceFilter.value === source,
        onUpdateChecked: () => { sourceFilter.value = source }
      }))
    },
    {
      label: t('settings.geocoding.filter.pageSizeLabel'),
      icon: 'i-lucide-rows-3',
      children: [25, 50, 100].map(count => ({
        label: t('settings.geocoding.filter.countOption', { count }),
        type: 'checkbox' as const,
        checked: pageSize.value === count,
        onUpdateChecked: () => { pageSize.value = count }
      }))
    },
    ...(hasParents.value && viewMode.value === 'list'
      ? [{
          label: t(areAllExpanded.value ? 'settings.geocoding.actions.collapseTree' : 'settings.geocoding.actions.expandTree'),
          icon: areAllExpanded.value ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down',
          onSelect: () => toggleExpandAll()
        }]
      : [])
  ],
  [{
    label: t('settings.geocoding.actions.reGeocode'),
    icon: 'i-lucide-map-pinned',
    disabled: isReGeocoding.value,
    onSelect: () => { void runReGeocode() }
  }]
])
</script>
