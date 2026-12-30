<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.storage.places.title')"
    :tooltip="$t('settings.storage.places.tooltip')"
    icon="i-lucide-map-pinned"
    icon-class="text-primary"
    :ui="{ body: 'flex flex-col gap-3 text-xs' }"
  >
    <GLoading v-if="!state" variant="inline" />
    <UAlert
      v-else-if="state.isAdmin"
      color="warning"
      variant="subtle"
      icon="i-lucide-shield-alert"
      :description="$t('settings.storage.places.admin')"
    />
    <template v-else>
      <p class="text-muted break-words">
        {{ $t('settings.storage.places.path', { path: state.path }) }}
      </p>
      <UAlert
        v-if="state.report?.status === 'readOnly' || state.report?.status === 'failed'"
        :color="state.report.status === 'failed' ? 'error' : 'warning'"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :description="state.report.status === 'failed' ? $t('settings.storage.places.lastFailed') : $t('sync.places.readOnly')"
      />
      <UFormField :label="$t('settings.storage.places.groupsLabel')" :help="$t('settings.storage.places.groupsHelp')" size="xs">
        <UCheckboxGroup v-model="selected" :items="groupItems" size="sm" />
      </UFormField>
    </template>

    <template v-if="state && !state.isAdmin" #footer>
      <p class="flex-1 min-w-0 text-[11px] text-muted">
        <template v-if="state.report">
          {{ $t('settings.storage.places.lastSynced') }} <GTime :value="state.report.at" />
          <template v-if="state.report.skipped">
            · {{ $t('settings.storage.places.skipped', { count: state.report.skipped }) }}
          </template>
        </template>
        <template v-else>
          {{ $t('settings.storage.places.never') }}
        </template>
      </p>
      <UButton
        size="xs"
        color="primary"
        icon="i-lucide-save"
        :loading="isSaving"
        :disabled="!isDirty"
        @click="save"
      >
        {{ $t('settings.storage.places.save') }}
      </UButton>
      <UButton
        size="xs"
        color="primary"
        variant="soft"
        icon="i-lucide-refresh-cw"
        :loading="isSyncingPlaces"
        :disabled="isDirty"
        @click="syncNow"
      >
        {{ $t('settings.storage.places.syncNow') }}
      </UButton>
    </template>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { PlaceSyncState } from '#shared/types/domain'

/** 묶음에 없는 장소를 고르는 칸의 값. 묶음의 uid 와 겹치지 않음 */
const UNGROUPED = '(ungrouped)'

const { t } = useI18n()
const f = useFormat()
const notify = useNotify()
const { isSyncingPlaces, triggerPlaceSync } = useActivitySync()

const { data: state, refresh } = useLazyFetch<PlaceSyncState>('/api/user/storage/places')

const savedSelection = computed(() => [...(state.value?.selected ?? []), ...(state.value?.ungrouped ? [UNGROUPED] : [])])
const selected = ref<string[]>([])
// 맞춘 뒤 다시 불러와도 고르던 것이 지워지지 않게, 저장된 값이 바뀔 때만 채움
watch(() => savedSelection.value.join(), () => {
  selected.value = [...savedSelection.value]
}, { immediate: true })
const isDirty = computed(() => [...selected.value].sort().join() !== [...savedSelection.value].sort().join())

const groupItems = computed(() => [
  ...(state.value?.groups ?? []).map(({ uid, name, count }) => ({
    value: uid,
    label: t('settings.storage.places.groupOption', { name, count: f.number(count) })
  })),
  { value: UNGROUPED, label: t('settings.storage.places.ungrouped') }
])

const isSaving = ref(false)
const save = async () => {
  isSaving.value = true
  try {
    state.value = await $fetch<PlaceSyncState>('/api/user/storage/places', {
      method: 'PUT',
      body: { groups: selected.value.filter(uid => uid !== UNGROUPED), ungrouped: selected.value.includes(UNGROUPED) }
    })
    notify.success(t('settings.storage.places.toastSaved'))
  } catch (err) {
    notify.fromError(err, t('settings.storage.places.toastSaveFailed'))
  } finally {
    isSaving.value = false
  }
}

const syncNow = async () => {
  await triggerPlaceSync()
  await refresh()
}
</script>
