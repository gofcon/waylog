<template>
  <GBlockSection
    variant="card"
    as="h3"
    :title="$t('settings.storage.result.title')"
    :tooltip="$t('settings.storage.result.tooltip')"
    icon="i-lucide-folder-search"
    icon-class="text-primary"
    divided
    :ui="{ body: 'text-xs' }"
  >
    <template #actions>
      <div class="flex items-center gap-2">
        <span v-if="lastCheckedAt" class="text-[11px] text-muted hidden lg:inline">
          {{ $t('settings.storage.lastChecked') }} <GTime :value="`${lastCheckedAt.replace(' ', 'T')}Z`" format="dateTime" />
        </span>
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-refresh-cw"
          :loading="checking"
          :disabled="disabled"
          @click="emit('check')"
        >
          {{ $t('settings.storage.result.refreshButton') }}
        </UButton>
      </div>
    </template>

    <GLoading v-if="checking && !result" variant="block" />
    <p v-else-if="!result" class="py-3 text-muted">
      {{ $t('settings.storage.result.notChecked') }}
    </p>

    <template v-else>
      <GBlockSettingRow
        v-for="row in rows"
        :key="row.kind"
        stacked
        :label="$t(`settings.storage.folders.${row.kind}.label`)"
        :icon="row.icon"
        :ui="{ label: 'text-xs font-medium text-default' }"
      >
        <div class="flex flex-col gap-1.5 w-full min-w-0">
          <div class="flex flex-wrap items-center gap-1.5 min-w-0">
            <code class="font-mono text-[11px] text-toned truncate min-w-0">{{ row.result?.folder || '/' }}</code>
            <UBadge
              v-if="row.result"
              :color="row.result.ok ? 'success' : 'error'"
              variant="subtle"
              size="sm"
            >
              {{ row.result.ok
                ? $t('settings.storage.folders.fileCount', { count: f.number(row.result.count), more: row.result.truncated ? '+' : '' })
                : $t('settings.storage.folders.checkFailed') }}
            </UBadge>
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              :icon="row.syncIcon"
              :loading="row.loading.value"
              :disabled="disabled || !row.result?.ok"
              class="lg:ml-auto"
              @click="row.sync()"
            >
              {{ $t(`settings.storage.folders.${row.kind}.syncButton`) }}
            </UButton>
          </div>

          <p v-if="row.result?.error" class="text-[11px] text-error break-all">
            {{ row.result.error }}
          </p>
          <ul v-else-if="row.result?.latest.length" class="flex flex-col gap-0.5 text-[11px]">
            <li class="text-dimmed">
              {{ $t('settings.storage.folders.latestTitle') }}
            </li>
            <li
              v-for="file in row.result.latest"
              :key="file.key"
              class="flex items-center gap-2 min-w-0"
            >
              <span class="font-mono text-default truncate min-w-0 flex-1">{{ file.key }}</span>
              <span class="text-muted shrink-0">{{ f.bytes(file.size) }}</span>
              <GTime
                v-if="file.lastModified"
                :value="file.lastModified"
                format="dateTime"
                class="text-muted shrink-0"
              />
            </li>
          </ul>
          <p v-else-if="row.result?.ok" class="text-[11px] text-dimmed">
            {{ $t('settings.storage.folders.empty') }}
          </p>
        </div>
      </GBlockSettingRow>
    </template>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { UserStorageCheckResult } from '#shared/types/domain'
import type { StorageFolderKind } from '#shared/utils/storageFolders'

/** 개인 저장소 조회 결과: 폴더별 파일 수 · 최근 파일 · 가져오기 */
const props = defineProps<{
  result: UserStorageCheckResult | null
  checking?: boolean
  disabled?: boolean
  lastCheckedAt?: string | null
}>()

const emit = defineEmits<{
  check: []
}>()

const f = useFormat()
const { isSyncingRelay, isSyncingPhotos, isSyncingMemos, triggerTrackStorageSync, triggerTimelineStorageSync, triggerS3PhotoScan, triggerMemoStorageSync } = useActivitySync()

const folderRows: { kind: StorageFolderKind, icon: string, syncIcon: string, loading: Ref<boolean>, sync: () => Promise<void> }[] = [
  { kind: 'track', icon: 'i-lucide-navigation', syncIcon: 'i-lucide-download', loading: isSyncingRelay, sync: () => triggerTrackStorageSync() },
  { kind: 'timeline', icon: 'i-lucide-route', syncIcon: 'i-lucide-cloud-download', loading: isSyncingRelay, sync: () => triggerTimelineStorageSync({ days: 7 }) },
  { kind: 'photos', icon: 'i-lucide-images', syncIcon: 'i-lucide-scan-search', loading: isSyncingPhotos, sync: () => triggerS3PhotoScan() },
  { kind: 'memos', icon: 'i-lucide-message-square-text', syncIcon: 'i-lucide-download', loading: isSyncingMemos, sync: () => triggerMemoStorageSync() }
]

const rows = computed(() => folderRows
  .map(row => ({
    ...row,
    result: props.result?.folders.find(r => r.kind === row.kind)
  }))
  .filter(row => row.kind !== 'track' || Boolean(row.result)))
</script>
