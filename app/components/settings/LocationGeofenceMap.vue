<template>
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
    <!-- 좌측: 인터랙티브 지오펜스 지도 -->
    <div class="lg:col-span-8 flex flex-col gap-2">
      <!-- 지도 상단 툴바 -->
      <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-muted border border-default/80 text-xs">
        <GIconText
          icon="i-lucide-map"
          icon-class="text-gof-600 dark:text-gof-300"
          class="font-semibold text-default"
        >
          {{ $t('settings.geofenceMap.visibleCount', { count: f.number(items.length) }) }}
        </GIconText>

        <div class="flex items-center gap-1.5">
          <UButton
            size="xs"
            :color="isAddMode ? 'primary' : 'neutral'"
            :variant="isAddMode ? 'solid' : 'outline'"
            icon="i-lucide-map-pin-plus"
            :title="$t('settings.geofenceMap.addModeTitle')"
            @click="toggleAddMode"
          >
            {{ isAddMode ? $t('settings.geofenceMap.waitingMapClick') : $t('settings.geofenceMap.addByMapClick') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-maximize-2"
            :title="$t('settings.geofenceMap.fitAllTitle')"
            @click="fitAllMarkers"
          >
            {{ $t('settings.geofenceMap.fitAll') }}
          </UButton>
        </div>
      </div>

      <!-- 지도 캔버스 -->
      <div
        :class="[
          'relative w-full h-[520px] rounded-xl overflow-hidden border z-0 transition-colors',
          isAddMode
            ? 'border-gof-500 ring-2 ring-gof-500/30 cursor-crosshair'
            : 'border-default'
        ]"
      >
        <div ref="mapContainerRef" class="w-full h-full" />

        <!-- 추가 모드 안내 배너 -->
        <GIconText
          v-if="isAddMode"
          as="div"
          icon="i-lucide-crosshair"
          icon-class="text-xs"
          class="absolute top-3 left-1/2 -translate-x-1/2 z-[400] px-3 py-1.5 rounded-full bg-gof-600 text-white text-[11px] font-semibold shadow-md pointer-events-none"
          :truncate="false"
        >
          {{ $t('settings.geofenceMap.addModeBanner') }}
        </GIconText>

        <!-- 로딩 오버레이 -->
        <GLoading
          v-if="loading"
          variant="overlay"
          size="sm"
          :label="$t('settings.geofenceMap.loadingLocations')"
          class="z-[400]"
        />
      </div>
    </div>

    <!-- 우측: 선택 위치 실시간 편집 패널 / 신규 추가 패널 -->
    <div class="lg:col-span-4 flex flex-col gap-3">
      <!-- 신규 지도 클릭 추가 폼 -->
      <div
        v-if="draftNewPoint"
        class="p-4 rounded-xl bg-gof-50/70 dark:bg-gof-900/30 border border-gof-300 dark:border-gof-700 space-y-3 text-xs"
      >
        <div class="flex items-center justify-between">
          <GIconText
            icon="i-lucide-map-pin-plus"
            icon-class="text-sm"
            class="font-bold text-gof-800 dark:text-gof-200"
            :truncate="false"
          >
            {{ $t('settings.geofenceMap.newPoint.title', { scope: isAdmin ? $t('settings.geofenceMap.scope.system') : $t('settings.geofenceMap.scope.personal') }) }}
          </GIconText>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            square
            class="p-0.5 text-muted hover:text-toned"
            :aria-label="$t('settings.geofenceMap.actions.cancel')"
            @click="cancelDraftNew"
          />
        </div>

        <div class="space-y-2.5">
          <div>
            <label class="block font-semibold text-toned mb-1">{{ $t('settings.geofenceMap.form.titleRequiredLabel') }}</label>
            <UInput
              v-model="draftNewPoint.title"
              size="xs"
              :placeholder="$t('settings.geofenceMap.form.titlePlaceholder')"
              class="w-full"
            />
          </div>

          <div>
            <label class="block font-semibold text-toned mb-1">{{ $t('settings.geofenceMap.form.addressOptionalLabel') }}</label>
            <UInput
              v-model="draftNewPoint.address"
              size="xs"
              :placeholder="$t('settings.geofenceMap.form.addressPlaceholder')"
              class="w-full"
            />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] text-muted mb-0.5">{{ $t('settings.geofenceMap.form.latLabel') }}</label>
              <UInput
                v-model.number="draftNewPoint.lat"
                type="number"
                step="0.00001"
                size="xs"
                class="w-full font-mono"
                @update:model-value="updateDraftCircle"
              />
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-0.5">{{ $t('settings.geofenceMap.form.lngLabel') }}</label>
              <UInput
                v-model.number="draftNewPoint.lng"
                type="number"
                step="0.00001"
                size="xs"
                class="w-full font-mono"
                @update:model-value="updateDraftCircle"
              />
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-toned">{{ $t('settings.geofenceMap.form.radiusLabel') }}</label>
              <span class="font-mono font-bold text-gof-700 dark:text-gof-300">{{ draftNewPoint.radius }}m</span>
            </div>
            <USlider
              v-model="draftNewPoint.radius"
              :min="10"
              :max="500"
              :step="10"
              size="sm"
              class="my-2"
              @update:model-value="updateDraftCircle"
            />
            <div class="flex items-center gap-1 mt-1">
              <UButton
                v-for="preset in [30, 50, 100, 200]"
                :key="preset"
                size="xs"
                color="neutral"
                variant="outline"
                class="px-2 py-0.5 rounded bg-default border border-default text-[10px] font-mono hover:border-gof-500"
                @click="draftNewPoint.radius = preset; updateDraftCircle()"
              >
                {{ preset }}m
              </UButton>
            </div>
          </div>

          <div class="flex items-center justify-end gap-1.5 pt-1">
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              @click="cancelDraftNew"
            >
              {{ $t('settings.geofenceMap.actions.cancel') }}
            </UButton>
            <UButton
              size="xs"
              color="primary"
              icon="i-lucide-check"
              :loading="isCreating"
              @click="submitDraftNew"
            >
              {{ $t('settings.geofenceMap.actions.create') }}
            </UButton>
          </div>
        </div>
      </div>

      <!-- 선택된 기존 위치 편집 폼 -->
      <div
        v-else-if="selectedItem"
        class="p-4 rounded-xl bg-default border border-default shadow-xs space-y-3 text-xs"
      >
        <div class="flex items-center justify-between gap-2 pb-2 border-b border-muted">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="font-mono text-[11px] text-muted">#{{ selectedItem.id }}</span>
            <GBadge
              :value="getLocationSourceBadgeKey(selectedItem)"
              :map="locationSourceBadges"
              size="xs"
              class="shrink-0"
            />
          </div>
          <span class="text-[10px] text-muted">{{ $t('settings.geofenceMap.edit.dragPinHint') }}</span>
        </div>

        <div class="space-y-2.5">
          <div>
            <label class="block font-semibold text-toned mb-1">{{ $t('settings.geofenceMap.form.titleEditLabel') }}</label>
            <UInput
              v-model="editForm.title"
              size="xs"
              class="w-full"
              :ui="{ base: 'font-semibold' }"
            />
          </div>

          <div>
            <label class="block font-semibold text-toned mb-1">{{ $t('settings.geofenceMap.form.addressLabel') }}</label>
            <UInput
              v-model="editForm.address"
              size="xs"
              class="w-full"
            />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] text-muted mb-0.5">{{ $t('settings.geofenceMap.form.latLabel') }}</label>
              <UInput
                v-model.number="editForm.lat"
                type="number"
                step="0.00001"
                size="xs"
                class="w-full font-mono"
                @update:model-value="syncSelectedOverlay"
              />
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-0.5">{{ $t('settings.geofenceMap.form.lngLabel') }}</label>
              <UInput
                v-model.number="editForm.lng"
                type="number"
                step="0.00001"
                size="xs"
                class="w-full font-mono"
                @update:model-value="syncSelectedOverlay"
              />
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-toned">{{ $t('settings.geofenceMap.form.radiusLabel') }}</label>
              <div class="flex items-center gap-1">
                <UInput
                  v-model.number="editForm.radius"
                  type="number"
                  min="10"
                  max="1000"
                  step="10"
                  size="xs"
                  class="w-16 font-mono"
                  :ui="{ base: 'text-center font-bold text-gof-700 dark:text-gof-300' }"
                  @update:model-value="syncSelectedOverlay"
                />
                <span class="text-[11px] text-muted">m</span>
              </div>
            </div>
            <USlider
              v-model="editForm.radius"
              :min="10"
              :max="500"
              :step="10"
              size="sm"
              class="my-2"
              @update:model-value="syncSelectedOverlay"
            />
            <div class="flex items-center gap-1 mt-1">
              <UButton
                v-for="preset in [30, 50, 100, 200, 300]"
                :key="preset"
                size="xs"
                color="neutral"
                variant="outline"
                class="px-2 py-0.5 rounded bg-elevated border border-default text-[10px] font-mono hover:border-gof-500"
                @click="editForm.radius = preset; syncSelectedOverlay()"
              >
                {{ preset }}m
              </UButton>
            </div>
          </div>

          <div class="flex items-center justify-between gap-1.5 pt-2 border-t border-muted">
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash"
              :disabled="!canDeleteItem(selectedItem)"
              :loading="isDeleting"
              :title="canDeleteItem(selectedItem) ? $t('settings.geofenceMap.edit.deleteTitle') : $t('settings.geofenceMap.edit.deleteAdminOnlyTitle')"
              @click="deleteSelected"
            >
              {{ $t('settings.geofenceMap.actions.delete') }}
            </UButton>

            <UButton
              size="xs"
              color="primary"
              icon="i-lucide-save"
              :loading="isSaving"
              @click="saveSelected"
            >
              {{ !isPersonalItem(selectedItem) && !isAdmin ? $t('settings.geofenceMap.actions.saveAsPersonal') : $t('settings.geofenceMap.actions.saveChanges') }}
            </UButton>
          </div>
        </div>

        <!-- 같은 반경 내 겹치는 위치 목록 -->
        <div
          v-if="nearbyOverlappingItems.length > 0"
          class="pt-2.5 border-t border-muted space-y-1.5"
        >
          <p class="text-[11px] font-semibold text-muted">
            {{ $t('settings.geofenceMap.nearby.title', { count: f.number(nearbyOverlappingItems.length) }) }}
          </p>
          <div class="max-h-36 overflow-y-auto space-y-1 pr-0.5">
            <UButton
              v-for="nb in nearbyOverlappingItems"
              :key="nb.item.id"
              size="xs"
              color="neutral"
              variant="ghost"
              block
              class="justify-between text-left px-2.5 py-1.5 rounded-lg bg-muted hover:bg-gof-50 dark:hover:bg-gof-950/40 border border-default/70 gap-2 font-normal"
              @click="selectLocation(nb.item, true)"
            >
              <span class="truncate font-medium text-default">
                #{{ nb.item.id }} {{ nb.item.title }}
              </span>
              <span class="text-[10px] font-mono text-muted shrink-0">
                {{ nb.dist }}m · {{ nb.item.radius ?? 30 }}m
              </span>
            </UButton>
          </div>
        </div>
      </div>

      <!-- 미선택 안내 상태 -->
      <div
        v-else
        class="p-5 rounded-xl bg-muted border border-default/80 text-center space-y-2 text-xs text-muted"
      >
        <UIcon name="i-lucide-mouse-pointer-click" class="text-2xl text-gof-600 dark:text-gof-300 mx-auto" />
        <p class="font-semibold text-default">
          {{ $t('settings.geofenceMap.empty.title') }}
        </p>
        <p class="text-[11px] text-muted leading-relaxed">
          {{ $t('settings.geofenceMap.empty.description') }}
        </p>
      </div>

      <!-- 빠른 위치 이동 목록 (현재 필터된 위치) -->
      <div class="flex-1 min-h-0 bg-default border border-default rounded-xl p-3 flex flex-col gap-2 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-semibold text-toned text-[11px]">{{ $t('settings.geofenceMap.list.title', { count: f.number(items.length) }) }}</span>
          <span class="text-[10px] text-muted">{{ $t('settings.geofenceMap.list.clickToPanHint') }}</span>
        </div>
        <div class="max-h-[210px] overflow-y-auto space-y-1 pr-0.5">
          <UButton
            v-for="item in items"
            :key="item.id"
            size="xs"
            color="neutral"
            variant="ghost"
            block
            :class="[
              'justify-between text-left px-2.5 py-1.5 rounded-lg border gap-2 font-normal',
              selectedItem?.id === item.id
                ? 'bg-gof-50 dark:bg-gof-900/50 border-gof-400 dark:border-gof-700 text-gof-800 dark:text-gof-200 hover:bg-gof-50 dark:hover:bg-gof-900/50'
                : 'bg-muted/70 border-transparent hover:border-default hover:bg-muted/70 text-default'
            ]"
            @click="selectLocation(item, true)"
          >
            <div class="min-w-0 flex items-center gap-1.5">
              <span
                class="w-2 h-2 rounded-full shrink-0"
                :style="{ backgroundColor: getPinColor(item) }"
              />
              <span class="truncate font-medium">{{ item.title }}</span>
            </div>
            <span class="text-[10px] font-mono text-muted shrink-0">
              {{ item.radius ?? 30 }}m
            </span>
          </UButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type * as LType from 'leaflet'
import type { LocationCacheItem } from '#shared/types/domain'
import { DEFAULT_MAP_CENTER, escapeMapHtml, useLeafletMap } from '~/composables/useLeafletMap'

const DEFAULT_RADIUS_METERS = 30

const props = defineProps<{
  items: LocationCacheItem[]
  loading?: boolean
  isAdmin: boolean
  focusId?: number | null
}>()

const emit = defineEmits<{
  refresh: []
  clearFocus: []
}>()

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()
const { mapContainerRef, ensureMap, getMap, fitPoints } = useLeafletMap(13)

const selectedItem = ref<LocationCacheItem | null>(null)
const editForm = reactive({
  title: '',
  address: '',
  lat: 0,
  lng: 0,
  radius: DEFAULT_RADIUS_METERS
})

const isAddMode = ref(false)
const draftNewPoint = ref<{
  title: string
  address: string
  lat: number
  lng: number
  radius: number
} | null>(null)

const isSaving = ref(false)
const isCreating = ref(false)
const isDeleting = ref(false)

let itemsLayer: LType.LayerGroup | null = null
let activeLayer: LType.LayerGroup | null = null
let draftLayer: LType.LayerGroup | null = null
let mapClickBound = false

const isPersonalItem = (item: LocationCacheItem) => {
  if (item.scope === 'personal') return true
  if (item.scope === 'system') return false
  return item.owner_admin_yn === 'N'
}

const canDeleteItem = (item: LocationCacheItem) => {
  return isPersonalItem(item) || props.isAdmin
}

const getPinColor = (item: LocationCacheItem): string => {
  if (isPersonalItem(item)) return '#00a155' // primary-600 (내 커스텀)
  switch (item.source) {
    case 'custom': return '#505f6d' // gof-500 (시스템 커스텀)
    case 'naver': return '#00c16a' // primary-500
    case 'google': return '#3f4e5b' // gof-600
    case 'kakao': return '#d97706' // amber-600
    default: return '#71717a' // zinc-500
  }
}

const calcDistanceMeters = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const R = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a
    = Math.sin(dLat / 2) ** 2
      + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

const nearbyOverlappingItems = computed(() => {
  const cur = selectedItem.value
  if (!cur) return []
  const curRadius = Number(editForm.radius || cur.radius || DEFAULT_RADIUS_METERS)
  return props.items
    .filter(other => other.id !== cur.id)
    .map((other) => {
      const dist = Math.round(calcDistanceMeters(editForm.lat, editForm.lng, other.lat, other.lng))
      const maxR = Math.max(curRadius, Number(other.radius || DEFAULT_RADIUS_METERS))
      return { item: other, dist, maxR }
    })
    .filter(entry => entry.dist <= Math.max(entry.maxR, 60))
    .sort((a, b) => a.dist - b.dist)
})

const toggleAddMode = () => {
  isAddMode.value = !isAddMode.value
  if (!isAddMode.value) {
    cancelDraftNew()
  }
}

const cancelDraftNew = () => {
  draftNewPoint.value = null
  isAddMode.value = false
  draftLayer?.clearLayers()
}

const updateDraftCircle = async () => {
  const ctx = await ensureMap()
  if (!ctx || !draftNewPoint.value) return
  const { L, map } = ctx
  if (!draftLayer) draftLayer = L.layerGroup().addTo(map)
  draftLayer.clearLayers()

  const { lat, lng, radius } = draftNewPoint.value
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

  L.circle([lat, lng], {
    radius: Math.max(10, Math.min(1000, Number(radius) || DEFAULT_RADIUS_METERS)),
    color: '#00a155',
    fillColor: '#00c16a',
    fillOpacity: 0.22,
    weight: 2,
    dashArray: '5, 5'
  }).addTo(draftLayer)

  const marker = L.marker([lat, lng], {
    draggable: true,
    icon: L.divIcon({
      className: 'geofence-draft-pin',
      html: `<div style="background:#00a155;width:22px;height:22px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;">+</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    })
  }).addTo(draftLayer)

  marker.on('dragend', () => {
    const pos = marker.getLatLng()
    if (draftNewPoint.value) {
      draftNewPoint.value.lat = Number(pos.lat.toFixed(6))
      draftNewPoint.value.lng = Number(pos.lng.toFixed(6))
      updateDraftCircle()
    }
  })
}

const syncSelectedOverlay = async () => {
  const ctx = await ensureMap()
  if (!ctx) return
  const { L, map } = ctx
  if (!activeLayer) activeLayer = L.layerGroup().addTo(map)
  activeLayer.clearLayers()

  const cur = selectedItem.value
  if (!cur) return
  if (!Number.isFinite(editForm.lat) || !Number.isFinite(editForm.lng)) return

  const color = getPinColor(cur)
  const clampedR = Math.max(10, Math.min(1000, Math.round(Number(editForm.radius) || DEFAULT_RADIUS_METERS)))

  const circle = L.circle([editForm.lat, editForm.lng], {
    radius: clampedR,
    color,
    fillColor: color,
    fillOpacity: 0.22,
    weight: 2.5
  }).addTo(activeLayer)

  const marker = L.marker([editForm.lat, editForm.lng], {
    draggable: true,
    zIndexOffset: 1000,
    icon: L.divIcon({
      className: 'geofence-selected-pin',
      html: `<div style="background:${color};width:24px;height:24px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 3px ${color}55,0 3px 8px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:800;">●</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    })
  }).addTo(activeLayer)

  marker.on('drag', () => {
    const pos = marker.getLatLng()
    circle.setLatLng(pos)
  })

  marker.on('dragend', () => {
    const pos = marker.getLatLng()
    editForm.lat = Number(pos.lat.toFixed(6))
    editForm.lng = Number(pos.lng.toFixed(6))
    circle.setLatLng(pos)
  })
}

const selectLocation = async (item: LocationCacheItem, panTo = false) => {
  cancelDraftNew()
  selectedItem.value = item
  editForm.title = item.title || ''
  editForm.address = item.address || ''
  editForm.lat = Number(item.lat.toFixed(6))
  editForm.lng = Number(item.lng.toFixed(6))
  editForm.radius = item.radius ?? DEFAULT_RADIUS_METERS

  await renderBaseMarkers()
  await syncSelectedOverlay()

  if (panTo) {
    const map = getMap()
    if (map) {
      map.setView([item.lat, item.lng], Math.max(map.getZoom(), 17), { animate: true })
    }
  }
}

const renderBaseMarkers = async (shouldFit = false) => {
  const ctx = await ensureMap()
  if (!ctx) return
  const { L, map } = ctx

  if (!itemsLayer) itemsLayer = L.layerGroup().addTo(map)
  if (!activeLayer) activeLayer = L.layerGroup().addTo(map)
  if (!draftLayer) draftLayer = L.layerGroup().addTo(map)

  if (!mapClickBound) {
    mapClickBound = true
    map.on('click', (e: LType.LeafletMouseEvent) => {
      if (!isAddMode.value) return
      selectedItem.value = null
      activeLayer?.clearLayers()
      draftNewPoint.value = {
        title: '',
        address: '',
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
        radius: DEFAULT_RADIUS_METERS
      }
      isAddMode.value = false
      updateDraftCircle()
    })
  }

  itemsLayer.clearLayers()

  const validItems = props.items.filter(
    it => Number.isFinite(it.lat) && Number.isFinite(it.lng) && !(it.lat === 0 && it.lng === 0)
  )

  if (validItems.length === 0) {
    if (shouldFit) map.setView(DEFAULT_MAP_CENTER, 12)
    return
  }

  const coords: LType.LatLngTuple[] = []
  const selectedId = selectedItem.value?.id

  for (const item of validItems) {
    coords.push([item.lat, item.lng])
    if (item.id === selectedId) continue // 선택된 항목은 activeLayer에서 드래그 가능하게 별도 렌더

    const color = getPinColor(item)
    const radius = Math.max(10, Math.min(1000, Number(item.radius) || DEFAULT_RADIUS_METERS))

    const circle = L.circle([item.lat, item.lng], {
      radius,
      color,
      fillColor: color,
      fillOpacity: 0.1,
      weight: 1.5
    })
    circle.on('click', () => {
      if (!isAddMode.value) selectLocation(item, false)
    })
    circle.addTo(itemsLayer)

    const safeTitle = escapeMapHtml(item.title)
    const marker = L.circleMarker([item.lat, item.lng], {
      radius: 6,
      color: '#ffffff',
      weight: 2,
      fillColor: color,
      fillOpacity: 0.95
    }).bindTooltip(`<strong>${safeTitle}</strong> (${radius}m)`, {
      direction: 'top',
      offset: [0, -6]
    })

    marker.on('click', () => {
      if (!isAddMode.value) selectLocation(item, false)
    })
    marker.addTo(itemsLayer)
  }

  if (shouldFit && coords.length > 0) {
    fitPoints(coords, [36, 36], 16)
  }
}

const fitAllMarkers = () => {
  const coords: LType.LatLngTuple[] = props.items
    .filter(it => Number.isFinite(it.lat) && Number.isFinite(it.lng) && !(it.lat === 0 && it.lng === 0))
    .map(it => [it.lat, it.lng])
  if (coords.length > 0) {
    fitPoints(coords, [36, 36], 16)
  }
}

const saveSelected = async () => {
  const cur = selectedItem.value
  if (!cur) return
  const trimmedTitle = editForm.title.trim()
  if (!trimmedTitle) {
    notify.warning(t('settings.geofenceMap.toast.titleRequiredTitle'), t('settings.geofenceMap.toast.titleRequiredDesc'))
    return
  }

  isSaving.value = true
  try {
    const res = await $fetch<{
      success: boolean
      id: number
      title: string
      address: string
      lat: number
      lng: number
      radius: number
      message?: string
    }>('/api/settings/location-cache', {
      method: 'PUT',
      body: {
        id: cur.id,
        title: trimmedTitle,
        address: editForm.address.trim(),
        lat: editForm.lat,
        lng: editForm.lng,
        radius: Math.max(10, Math.min(1000, Math.round(Number(editForm.radius) || DEFAULT_RADIUS_METERS)))
      }
    })
    notify.success(
      t('settings.geofenceMap.toast.saveSuccessTitle'),
      res.message || t('settings.geofenceMap.toast.saveSuccessFallback', { id: res.id, title: res.title })
    )
    emit('refresh')
  } catch (err) {
    notify.fromError(err, t('settings.geofenceMap.toast.saveFailedTitle'))
  } finally {
    isSaving.value = false
  }
}

const submitDraftNew = async () => {
  if (!draftNewPoint.value) return
  const title = draftNewPoint.value.title.trim()
  if (!title) {
    notify.warning(t('settings.geofenceMap.toast.titleRequiredTitle'), t('settings.geofenceMap.toast.titleRequiredDesc'))
    return
  }

  isCreating.value = true
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/settings/location-cache', {
      method: 'POST',
      body: {
        title,
        address: draftNewPoint.value.address.trim(),
        lat: draftNewPoint.value.lat,
        lng: draftNewPoint.value.lng,
        radius: Math.max(10, Math.min(1000, Math.round(Number(draftNewPoint.value.radius) || DEFAULT_RADIUS_METERS)))
      }
    })
    notify.success(t('settings.geofenceMap.toast.createSuccessTitle'), res.message)
    cancelDraftNew()
    emit('refresh')
  } catch (err) {
    notify.fromError(err, t('settings.geofenceMap.toast.createFailedTitle'))
  } finally {
    isCreating.value = false
  }
}

const deleteSelected = async () => {
  const cur = selectedItem.value
  if (!cur || !canDeleteItem(cur)) return
  const ok = await confirm({
    title: t('settings.geofenceMap.confirm.deleteTitle'),
    description: t('settings.geofenceMap.confirm.deleteMessage', { id: cur.id, title: cur.title }),
    confirmLabel: t('settings.geofenceMap.actions.delete'),
    destructive: true
  })
  if (!ok) return

  isDeleting.value = true
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { id: cur.id }
    })
    notify.success(t('settings.geofenceMap.toast.deleteSuccessTitle'), res.message)
    selectedItem.value = null
    activeLayer?.clearLayers()
    emit('refresh')
  } catch (err) {
    notify.fromError(err, t('settings.geofenceMap.toast.deleteFailedTitle'))
  } finally {
    isDeleting.value = false
  }
}

const onKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && (isAddMode.value || draftNewPoint.value)) {
    cancelDraftNew()
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeyDown)
  await nextTick()
  await renderBaseMarkers(!props.focusId)
  if (props.focusId) {
    const target = props.items.find(i => i.id === props.focusId)
    if (target) {
      await selectLocation(target, true)
      emit('clearFocus')
    }
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
})

watch(
  () => props.items,
  async (newItems) => {
    await nextTick()
    if (selectedItem.value) {
      const updated = newItems.find(i => i.id === selectedItem.value?.id)
      if (updated) {
        selectedItem.value = updated
        editForm.title = updated.title || ''
        editForm.address = updated.address || ''
        editForm.lat = Number(updated.lat.toFixed(6))
        editForm.lng = Number(updated.lng.toFixed(6))
        editForm.radius = updated.radius ?? DEFAULT_RADIUS_METERS
      }
    }
    await renderBaseMarkers(!selectedItem.value && !props.focusId)
    await syncSelectedOverlay()

    if (props.focusId) {
      const target = newItems.find(i => i.id === props.focusId)
      if (target) {
        await selectLocation(target, true)
        emit('clearFocus')
      }
    }
  }
)

watch(
  () => props.focusId,
  async (fid) => {
    if (!fid) return
    const target = props.items.find(i => i.id === fid)
    if (target) {
      await selectLocation(target, true)
      emit('clearFocus')
    }
  }
)
</script>
