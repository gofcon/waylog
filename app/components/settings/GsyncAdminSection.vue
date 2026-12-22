<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.gsyncAdmin.title')"
      :tooltip="$t('settings.gsyncAdmin.description')"
      icon="i-lucide-link"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <UBadge
          :color="data?.effectiveUrl ? 'success' : 'neutral'"
          variant="subtle"
          size="sm"
        >
          {{ data?.effectiveUrl ? $t('settings.gsyncAdmin.ready') : $t('settings.gsyncAdmin.notSet') }}
        </UBadge>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <GLoading v-if="pending && !data" variant="block" />

    <GBlockSection
      v-else
      variant="card"
      as="h3"
      :title="$t('settings.gsyncAdmin.urlTitle')"
      icon="i-lucide-globe"
      icon-class="text-primary"
      :ui="{ body: 'flex flex-col gap-3 text-xs' }"
    >
      <UFormField
        :label="$t('settings.gsyncAdmin.urlLabel')"
        :help="data?.fromEnv ? $t('settings.gsyncAdmin.fromEnv', { url: data.effectiveUrl }) : $t('settings.gsyncAdmin.urlHelp')"
        size="xs"
      >
        <UInput
          v-model="url"
          placeholder="https://gsync.example.com"
          size="sm"
          class="w-full"
          :ui="{ base: 'font-mono' }"
          @keydown.enter="save"
        />
      </UFormField>
      <template #footer>
        <UButton
          color="primary"
          size="sm"
          icon="i-lucide-check"
          :loading="isSaving"
          :disabled="url.trim() === (data?.url || '')"
          @click="save"
        >
          {{ $t('settings.gsyncAdmin.saveButton') }}
        </UButton>
      </template>
    </GBlockSection>
  </UContainer>
</template>

<script setup lang="ts">
interface GsyncServerState {
  url: string
  effectiveUrl: string | null
  fromEnv: boolean
}

const { t } = useI18n()
const notify = useNotify()

const { data, pending } = useLazyFetch<GsyncServerState>('/api/admin/gsync', { key: 'waylog-admin-gsync' })
const url = ref('')
watch(data, (d) => {
  if (d) url.value = d.url
}, { immediate: true })

const isSaving = ref(false)
const save = async () => {
  isSaving.value = true
  try {
    data.value = await $fetch<GsyncServerState>('/api/admin/gsync', { method: 'PUT', body: { url: url.value } })
    // 사용자 화면의 "gsync 연결 가능" 표시도 다시 읽게
    await refreshNuxtData('waylog-user-storage')
    notify.success(t('settings.gsyncAdmin.toast.saved'))
  } catch (err) {
    notify.fromError(err, t('settings.gsyncAdmin.toast.saveFailed'))
  } finally {
    isSaving.value = false
  }
}
</script>
