<template>
  <UModal
    v-model:open="open"
    :title="place ? $t('settings.geocoding.edit.title') : $t('settings.geocoding.edit.addTitle')"
    :description="description"
  >
    <template #body>
      <form id="place-edit" class="space-y-4" @submit.prevent="save">
        <UFormField :label="$t('settings.geocoding.edit.nameLabel')" required>
          <UInput
            v-model="form.title"
            class="w-full"
            autofocus
            :maxlength="200"
            :placeholder="$t('settings.geocoding.edit.namePlaceholder')"
          />
        </UFormField>

        <UFormField :label="$t('settings.geocoding.edit.addressLabel')">
          <UInput v-model="form.address" class="w-full" :maxlength="500" />
        </UFormField>

        <div v-if="!place" class="grid grid-cols-2 gap-3">
          <UFormField :label="$t('settings.geocoding.edit.latLabel')" required>
            <UInput
              v-model="form.lat"
              inputmode="decimal"
              class="w-full"
              placeholder="37.56654"
            />
          </UFormField>
          <UFormField :label="$t('settings.geocoding.edit.lngLabel')" required>
            <UInput
              v-model="form.lng"
              inputmode="decimal"
              class="w-full"
              placeholder="126.97801"
            />
          </UFormField>
        </div>

        <UFormField :label="$t('settings.geocoding.edit.radiusLabel')" :help="$t('settings.geocoding.edit.radiusHelp')">
          <UInputNumber
            v-model="form.radius"
            class="w-40"
            :min="10"
            :max="1000"
            :step="10"
          />
        </UFormField>

        <USwitch
          v-if="canShare"
          v-model="form.shared"
          :label="$t('settings.geocoding.edit.shareLabel')"
          :description="$t('settings.geocoding.edit.shareDesc')"
        />

        <div v-if="place" class="flex flex-wrap gap-1.5">
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-map-pin"
            @click="emit('showOnMap', place.id)"
          >
            {{ $t('settings.geocoding.edit.showOnMap') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-copy-plus"
            @click="emit('duplicate', place)"
          >
            {{ $t('settings.geocoding.edit.addHere') }}
          </UButton>
        </div>
      </form>
    </template>

    <template #footer>
      <UButton
        v-if="place?.editable"
        color="error"
        variant="ghost"
        icon="i-lucide-trash-2"
        class="mr-auto"
        :disabled="isSaving"
        @click="emit('remove', place)"
      >
        {{ $t('settings.geocoding.actions.delete') }}
      </UButton>
      <UButton color="neutral" variant="ghost" @click="open = false">
        {{ $t('settings.geocoding.actions.cancel') }}
      </UButton>
      <UButton type="submit" form="place-edit" :loading="isSaving">
        {{ $t('settings.geocoding.actions.save') }}
      </UButton>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import type { LocationCacheItem } from '#shared/types/domain'
import { DEFAULT_RADIUS_METERS } from '~/composables/usePlaceTableRows'

const props = defineProps<{
  /** 없으면 새 장소 추가 */
  place: LocationCacheItem | null
  /** 새 장소에 미리 채울 위치 */
  prefill?: Pick<LocationCacheItem, 'lat' | 'lng' | 'address' | 'radius'> | null
  isAdmin: boolean
  canShareWithOrg: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  saved: []
  remove: [place: LocationCacheItem]
  duplicate: [place: LocationCacheItem]
  showOnMap: [id: number]
}>()

const { t } = useI18n()
const notify = useNotify()

const isSaving = ref(false)
const form = reactive({ title: '', address: '', lat: '', lng: '', radius: DEFAULT_RADIUS_METERS, shared: false })

watch(open, (isOpen) => {
  if (!isOpen) return
  const from = props.place ?? props.prefill
  Object.assign(form, {
    title: props.place?.title ?? '',
    address: from?.address ?? '',
    lat: from ? String(Number(from.lat.toFixed(6))) : '',
    lng: from ? String(Number(from.lng.toFixed(6))) : '',
    radius: from?.radius ?? DEFAULT_RADIUS_METERS,
    shared: props.place?.scope === 'org'
  })
}, { immediate: true })

// 내 장소만 공유할 수 있음. 관리자의 장소는 이미 모두가 쓰는 시스템 장소
const canShare = computed(() => props.canShareWithOrg && !props.isAdmin && (!props.place || Boolean(props.place.editable)))

const description = computed(() => {
  if (props.place && !props.place.editable) return t('settings.geocoding.edit.overrideDesc')
  if (props.isAdmin) return t('settings.geocoding.edit.systemDesc')
  return t('settings.geocoding.edit.personalDesc')
})

const save = async () => {
  const title = form.title.trim()
  if (!title) {
    notify.warning(t('settings.geocoding.toast.titleRequiredTitle'), t('settings.geocoding.toast.titleRequiredDesc'))
    return
  }
  const lat = form.lat.trim() ? Number(form.lat) : NaN
  const lng = form.lng.trim() ? Number(form.lng) : NaN
  if (!props.place && !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
    notify.warning(t('settings.geocoding.toast.invalidCoordsTitle'), t('settings.geocoding.toast.invalidCoordsDesc'))
    return
  }

  const place = props.place
  const address = form.address.trim()
  const radius = form.radius || DEFAULT_RADIUS_METERS
  isSaving.value = true
  try {
    let id = place?.id
    let message = t('settings.geocoding.edit.shareSaved')
    if (!place) {
      const res = await $fetch<{ message: string, item?: LocationCacheItem }>('/api/settings/location-cache', {
        method: 'POST',
        body: { title, address, lat, lng, radius }
      })
      id = res.item?.id
      message = res.message
    } else if (title !== place.title || address !== (place.address || '') || radius !== (place.radius ?? DEFAULT_RADIUS_METERS)) {
      const res = await $fetch<{ message: string }>('/api/settings/location-cache', {
        method: 'PUT',
        body: { id: place.id, title, address, radius }
      })
      message = res.message
    }
    if (canShare.value && id && form.shared !== (place?.scope === 'org')) {
      await $fetch('/api/settings/location-cache-share', { method: 'PATCH', body: { id, shared: form.shared } })
    }
    notify.success(t(place ? 'settings.geocoding.toast.updateSuccessTitle' : 'settings.geocoding.toast.createSuccessTitle'), message)
    open.value = false
  } catch (err) {
    notify.fromError(err, t('settings.geocoding.toast.saveFailedTitle'))
  } finally {
    isSaving.value = false
    emit('saved')
  }
}
</script>
