<template>
  <UDropdownMenu :items="menuItems">
    <UButton
      size="sm"
      color="neutral"
      variant="outline"
      icon="i-lucide-ellipsis"
      square
      class="shrink-0"
      :loading="isBusy"
      :aria-label="$t('settings.geocoding.actions.more')"
      :title="$t('settings.geocoding.actions.more')"
    />
  </UDropdownMenu>

  <UModal
    v-model:open="isNameOpen"
    :title="isRenaming ? $t('settings.geocoding.group.renameTitle') : $t('settings.geocoding.group.createTitle')"
    :description="isRenaming ? undefined : $t(isAdmin ? 'settings.geocoding.group.createSystemDesc' : 'settings.geocoding.group.createPersonalDesc')"
  >
    <template #body>
      <form id="place-group-name" @submit.prevent="submitName">
        <UFormField :label="$t('settings.geocoding.group.nameLabel')">
          <UInput
            v-model="nameInput"
            class="w-full"
            autofocus
            :maxlength="40"
          />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" @click="isNameOpen = false">
        {{ $t('settings.geocoding.actions.cancel') }}
      </UButton>
      <UButton
        type="submit"
        form="place-group-name"
        :loading="isBusy"
        :disabled="!nameInput.trim()"
      >
        {{ $t('settings.geocoding.actions.save') }}
      </UButton>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { PlaceGroupSummary } from '#shared/types/domain'

const props = defineProps<{
  groups: PlaceGroupSummary[]
  /** 지금 목록에서 고른 묶음 */
  current?: PlaceGroupSummary
  selectedIds: number[]
  isAdmin: boolean
  /** 묶음 메뉴 아래에 함께 보여 줄 항목 */
  extraItems?: DropdownMenuItem[][]
}>()

/** uid: 새로 만들어 바로 보여 줄 묶음 */
const emit = defineEmits<{ changed: [change: { uid?: string, deleted?: boolean }] }>()

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()

const isBusy = ref(false)
const isNameOpen = ref(false)
const isRenaming = ref(false)
const nameInput = ref('')

const openName = (renaming: boolean) => {
  isRenaming.value = renaming
  nameInput.value = renaming ? props.current?.name ?? '' : ''
  isNameOpen.value = true
}

const run = async (action: () => Promise<void>) => {
  isBusy.value = true
  try {
    await action()
  } catch (err) {
    notify.fromError(err, t('settings.geocoding.group.failedTitle'))
  } finally {
    isBusy.value = false
  }
}

const submitName = () => run(async () => {
  const name = nameInput.value.trim()
  if (!name) return
  if (isRenaming.value) {
    await $fetch('/api/settings/place-groups', { method: 'PATCH', body: { uid: props.current!.uid, name } })
    notify.success(t('settings.geocoding.group.renamed', { name }))
    emit('changed', {})
  } else {
    const res = await $fetch<{ uid: string, added: number }>('/api/settings/place-groups', {
      method: 'POST',
      body: { name, placeIds: props.selectedIds }
    })
    notify.success(t('settings.geocoding.group.created', { name }), t('settings.geocoding.group.addedDesc', { count: f.number(res.added) }))
    emit('changed', { uid: res.uid })
  }
  isNameOpen.value = false
})

const addTo = (group: PlaceGroupSummary) => run(async () => {
  const res = await $fetch<{ added: number }>('/api/settings/place-groups', {
    method: 'PATCH',
    body: { uid: group.uid, addIds: props.selectedIds }
  })
  notify.success(t('settings.geocoding.group.addedTitle', { name: group.name }), t('settings.geocoding.group.addedDesc', { count: f.number(res.added) }))
  emit('changed', {})
})

const removeFromCurrent = () => run(async () => {
  const res = await $fetch<{ removed: number }>('/api/settings/place-groups', {
    method: 'PATCH',
    body: { uid: props.current!.uid, removeIds: props.selectedIds }
  })
  notify.success(t('settings.geocoding.group.removedTitle', { name: props.current!.name }), t('settings.geocoding.group.removedDesc', { count: f.number(res.removed) }))
  emit('changed', {})
})

const deleteCurrent = async () => {
  const group = props.current
  if (!group) return
  const ok = await confirm({
    title: t('settings.geocoding.confirm.groupDeleteTitle'),
    description: t('settings.geocoding.confirm.groupDeleteMessage', { name: group.name, count: f.number(group.count) }),
    confirmLabel: t('settings.geocoding.actions.delete'),
    destructive: true
  })
  if (!ok) return
  await run(async () => {
    const res = await $fetch<{ deletedCount: number }>('/api/settings/place-groups', { method: 'DELETE', body: { uid: group.uid } })
    notify.success(t('settings.geocoding.toast.deleteSuccessTitle'), t('settings.geocoding.toast.groupDeleteSuccessDesc', { name: group.name, count: f.number(res.deletedCount) }))
    emit('changed', { deleted: true })
  })
}

const menuItems = computed<DropdownMenuItem[][]>(() => {
  const hasSelection = props.selectedIds.length > 0
  const targets = props.groups.filter(g => g.editable && g.uid !== props.current?.uid)
  const items: DropdownMenuItem[][] = [[
    {
      label: hasSelection ? t('settings.geocoding.group.addSelected', { count: f.number(props.selectedIds.length) }) : t('settings.geocoding.group.selectFirst'),
      type: 'label'
    },
    ...(hasSelection
      ? targets.map((group): DropdownMenuItem => ({ label: group.name, icon: 'i-lucide-folder-plus', onSelect: () => addTo(group) }))
      : []),
    { label: t('settings.geocoding.group.create'), icon: 'i-lucide-plus', onSelect: () => openName(false) }
  ]]
  if (props.current?.editable) {
    items.push([
      { label: props.current.name, type: 'label' },
      { label: t('settings.geocoding.group.removeSelected'), icon: 'i-lucide-folder-minus', disabled: !hasSelection, onSelect: () => removeFromCurrent() },
      { label: t('settings.geocoding.group.rename'), icon: 'i-lucide-pencil', onSelect: () => openName(true) },
      { label: t('settings.geocoding.actions.deleteGroup'), icon: 'i-lucide-trash-2', color: 'error', onSelect: () => deleteCurrent() }
    ])
  }
  return [...items, ...(props.extraItems ?? [])]
})
</script>
