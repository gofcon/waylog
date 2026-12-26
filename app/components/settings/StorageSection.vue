<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.storage.title')"
      :tooltip="$t('settings.storage.description')"
      icon="i-lucide-hard-drive"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <UBadge
          v-if="state?.configured"
          :color="state.secretUnreadable || state.lastError || !state.hasSecret ? 'warning' : 'success'"
          variant="subtle"
          size="sm"
        >
          {{ state.secretUnreadable || state.lastError || !state.hasSecret ? $t('settings.storage.status.needsAttention') : $t('settings.storage.status.connected', { bucket: state.bucket }) }}
        </UBadge>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <GLoading v-if="pending && !state" variant="block" />

    <template v-else>
      <UAlert
        v-if="state?.secretUnreadable"
        color="warning"
        variant="subtle"
        icon="i-lucide-key-round"
        :description="$t('settings.storage.secretUnreadable')"
      />
      <UAlert
        v-else-if="state?.configured && !state.hasSecret"
        color="warning"
        variant="subtle"
        icon="i-lucide-key-round"
        :description="$t('settings.storage.gsync.keyMissing')"
      />

      <!-- ── 1. GSync 연결 ───────────────────────────── -->
      <UAlert
        v-if="!gsyncAvailable && !isLinked"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :description="$t('settings.storage.gsync.notAvailable')"
      />

      <!-- 연결 전 (또는 다시 연결): 연결 코드만 넣음. gsync 주소는 관리자 설정 -->
      <GBlockSection
        v-else-if="!isLinked || showRelink"
        variant="card"
        as="h3"
        :title="isLinked ? $t('settings.storage.gsync.relinkTitle') : $t('settings.storage.gsync.title')"
        :tooltip="$t('settings.storage.gsync.tooltip')"
        icon="i-lucide-link"
        icon-class="text-primary"
        :ui="{ body: 'flex flex-col gap-3 text-xs' }"
      >
        <p class="text-muted">
          {{ $t('settings.storage.gsync.steps') }}
        </p>
        <div class="flex flex-col lg:flex-row lg:items-end gap-2">
          <UFormField :label="$t('settings.storage.gsync.codeLabel')" size="xs" class="flex-1 min-w-0">
            <UInput
              v-model="gsyncCode"
              placeholder="gsc_…"
              autocomplete="off"
              size="sm"
              class="w-full"
              :ui="{ base: 'font-mono' }"
              @keydown.enter="linkGsync"
            />
          </UFormField>
          <div class="flex items-center gap-1.5">
            <UButton
              color="primary"
              size="sm"
              icon="i-lucide-link"
              :loading="isLinking"
              :disabled="!gsyncCode.trim()"
              @click="linkGsync"
            >
              {{ isLinked ? $t('settings.storage.gsync.relinkButton') : $t('settings.storage.gsync.linkButton') }}
            </UButton>
            <UButton
              v-if="isLinked"
              color="neutral"
              variant="ghost"
              size="sm"
              @click="showRelink = false"
            >
              {{ $t('settings.storage.gsync.cancelButton') }}
            </UButton>
          </div>
        </div>
      </GBlockSection>

      <!-- 연결 후: 받은 저장소 정보 -->
      <GBlockSection
        v-if="isLinked && state"
        variant="card"
        as="h3"
        :title="$t('settings.storage.gsync.infoTitle')"
        icon="i-lucide-link"
        icon-class="text-primary"
        :ui="{ body: 'text-xs' }"
      >
        <template #actions>
          <div class="flex items-center gap-1.5 flex-wrap justify-end">
            <UBadge
              color="success"
              variant="subtle"
              size="sm"
              icon="i-lucide-link"
            >
              {{ $t('settings.storage.gsync.linked', { url: gsyncHost }) }}
            </UBadge>
            <UBadge
              :color="state.readOnly ? 'neutral' : 'primary'"
              variant="subtle"
              size="sm"
              :icon="state.readOnly ? 'i-lucide-lock' : 'i-lucide-key-round'"
            >
              {{ state.readOnly ? $t('settings.storage.gsync.readOnly') : $t('settings.storage.gsync.readWrite') }}
            </UBadge>
          </div>
        </template>
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          <template v-for="item in linkedInfo" :key="item.label">
            <dt class="text-muted">
              {{ item.label }}
            </dt>
            <dd class="font-mono text-default break-all min-w-0">
              <GTime v-if="item.time" :value="item.value" format="dateTime" />
              <template v-else>
                {{ item.value }}
              </template>
            </dd>
          </template>
        </dl>
        <template #footer>
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              size="xs"
              color="primary"
              variant="soft"
              icon="i-lucide-folder-sync"
              :title="$t('sync.gsyncAppTooltip')"
              @click="triggerGsyncAppSync()"
            >
              {{ $t('sync.gsyncAppSync') }}
            </UButton>
            <UButton
              v-if="!showRelink"
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-link-2"
              @click="showRelink = true"
            >
              {{ $t('settings.storage.gsync.relinkButton') }}
            </UButton>
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-unplug"
              :loading="isRemoving"
              @click="remove"
            >
              {{ $t('settings.storage.removeButton') }}
            </UButton>
          </div>
        </template>
      </GBlockSection>

      <!-- ── 2. 고급 설정 (저장소 바로 밑 · 접기/펼치기): 쓰기 권한용 Access Key 등록 ── -->
      <UCollapsible v-if="state?.configured" v-model:open="advancedOpen" class="space-y-3">
        <UButton
          color="neutral"
          variant="subtle"
          size="sm"
          icon="i-lucide-key-round"
          trailing-icon="i-lucide-chevron-down"
          block
          :ui="{
            trailingIcon: 'ms-auto transition-transform duration-200 group-data-[state=open]:rotate-180'
          }"
          class="group justify-start"
        >
          {{ $t('settings.storage.tabs.advanced') }}
        </UButton>

        <template #content>
          <GBlockSection
            variant="card"
            as="h3"
            :title="$t('settings.storage.gsync.saveKeyButton')"
            :tooltip="$t('settings.storage.connection.tooltip')"
            icon="i-lucide-key-round"
            icon-class="text-primary"
            :ui="{ body: 'space-y-3 text-xs' }"
          >
            <p class="text-muted">
              {{ $t('settings.storage.gsync.lockedHint') }}
            </p>
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <UFormField
                :label="$t('settings.storage.connection.accessKeyIdLabel')"
                required
                size="xs"
              >
                <UInput
                  v-model="keyForm.accessKeyId"
                  autocomplete="off"
                  size="sm"
                  class="w-full"
                  :ui="{ base: 'font-mono' }"
                />
              </UFormField>
              <UFormField
                :label="$t('settings.storage.connection.secretAccessKeyLabel')"
                required
                size="xs"
              >
                <UInput
                  v-model="keyForm.secretAccessKey"
                  type="password"
                  :placeholder="state.hasSecret ? $t('settings.storage.connection.secretSavedPlaceholder') : ''"
                  autocomplete="new-password"
                  size="sm"
                  class="w-full"
                  @keydown.enter="saveKey"
                />
              </UFormField>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <UButton
                color="primary"
                size="sm"
                icon="i-lucide-check"
                :loading="isSaving"
                :disabled="!keyForm.accessKeyId.trim() || !keyForm.secretAccessKey.trim()"
                @click="saveKey"
              >
                {{ $t('settings.storage.gsync.saveKeyButton') }}
              </UButton>
            </div>
          </GBlockSection>
        </template>
      </UCollapsible>

      <!-- ── 3. 조회 결과 ───────────────────────────── -->
      <SettingsStorageCheckResult
        v-if="state?.configured"
        :result="checkResult"
        :checking="isChecking"
        :disabled="!state.hasSecret"
        :last-checked-at="state.lastCheckedAt"
        @check="check()"
      />
    </template>
  </UContainer>
</template>

<script setup lang="ts">
import type { UserStorageCheckResult, UserStorageState } from '#shared/types/domain'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const { triggerGsyncAppSync } = useActivitySync()

const { state, pending, refresh } = useUserStorage()

const isLinked = computed(() => Boolean(state.value?.gsync))
const gsyncAvailable = ref(false)
watch(state, (s) => {
  if (typeof s?.gsyncAvailable === 'boolean') gsyncAvailable.value = s.gsyncAvailable
}, { immediate: true })

// ── 고급 설정 (쓰기 권한용 Access Key 수정)
const advancedOpen = ref(false)
const keyForm = reactive({
  accessKeyId: '',
  secretAccessKey: ''
})

watch(state, (s) => {
  if (!s) return
  keyForm.accessKeyId = s.accessKeyId
  keyForm.secretAccessKey = ''
  if (s.configured && !s.hasSecret) advancedOpen.value = true
}, { immediate: true })

// ── gsync 연결 (코드는 한 번만 쓸 수 있으므로 성공하면 비움)
const gsyncCode = ref('')
const showRelink = ref(false)
const gsyncHost = computed(() => {
  try {
    return state.value?.gsync ? new URL(state.value.gsync.url).host : ''
  } catch {
    return state.value?.gsync?.url || ''
  }
})

/** 연결 후 보여 줄 받은 정보 */
const linkedInfo = computed(() => {
  const s = state.value
  if (!s?.gsync) return []
  const items: { label: string, value: string, time?: boolean }[] = [
    { label: t('settings.storage.gsync.info.server'), value: s.gsync.url },
    { label: t('settings.storage.connection.bucketLabel'), value: s.bucket },
    { label: t('settings.storage.folders.root.label'), value: s.rootFolder || '/' },
    { label: t('settings.storage.folders.timeline.label'), value: s.paths.timeline || '/' },
    { label: t('settings.storage.folders.photos.label'), value: s.paths.photos || '/' },
    { label: t('settings.storage.folders.memos.label'), value: s.paths.memos || '/' },
    {
      label: t('settings.storage.gsync.info.key'),
      value: !s.hasSecret
        ? t('settings.storage.gsync.info.keyMissing')
        : s.readOnly
          ? t('settings.storage.gsync.info.keyReadOnly', { id: s.accessKeyId.slice(-4) })
          : t('settings.storage.gsync.info.keyReadWrite', { id: s.accessKeyId.slice(-4) })
    }
  ]
  if (s.gsync.linkedAt) items.push({ label: t('settings.storage.gsync.info.linkedAt'), value: `${s.gsync.linkedAt.replace(' ', 'T')}Z`, time: true })
  return items
})

const isLinking = ref(false)
const linkGsync = async () => {
  if (!gsyncCode.value.trim() || isLinking.value) return
  isLinking.value = true
  try {
    const res = await $fetch<{ state: UserStorageState, keyReceived: boolean, test: { ok: boolean, error: string | null } }>(
      '/api/user/storage/gsync',
      { method: 'POST', body: { code: gsyncCode.value } }
    )
    state.value = res.state
    gsyncCode.value = ''
    showRelink.value = false
    advancedOpen.value = false
    if (!res.keyReceived) notify.warning(t('settings.storage.gsync.toast.linkedNoKey'))
    else if (!res.test.ok) notify.warning(t('settings.storage.gsync.toast.linkedTestFailed', { error: res.test.error || '-' }))
    else notify.success(t('settings.storage.gsync.toast.linked'))
    if (res.keyReceived) await check({ quiet: true })
  } catch (err) {
    notify.fromError(err, t('settings.storage.gsync.toast.linkFailed'))
  } finally {
    isLinking.value = false
  }
}

// ── 조회 · 키 저장 · 해제
const checkResult = ref<UserStorageCheckResult | null>(null)
const isSaving = ref(false)
const isChecking = ref(false)
const isRemoving = ref(false)

/** quiet: 화면을 열 때 · 연결 직후 자동 조회 (성공 알림 없음) */
const check = async (options: { quiet?: boolean } = {}) => {
  isChecking.value = true
  try {
    checkResult.value = await $fetch<UserStorageCheckResult>('/api/user/storage/check', { method: 'POST' })
    if (!checkResult.value.ok) notify.warning(t('settings.storage.toast.checkFailed'))
    else if (!options.quiet) notify.success(t('settings.storage.toast.checkOk'))
    await refresh()
  } catch (err) {
    if (!options.quiet) notify.fromError(err, t('settings.storage.toast.checkFailed'))
  } finally {
    isChecking.value = false
  }
}

const saveKey = async () => {
  if (!keyForm.accessKeyId.trim() || !keyForm.secretAccessKey.trim() || isSaving.value) return
  isSaving.value = true
  try {
    state.value = await $fetch<UserStorageState>('/api/user/storage', {
      method: 'PUT',
      body: {
        accessKeyId: keyForm.accessKeyId.trim(),
        secretAccessKey: keyForm.secretAccessKey.trim()
      }
    })
    keyForm.secretAccessKey = ''
    advancedOpen.value = false
    notify.success(t('settings.storage.toast.saved'))
    await check({ quiet: true })
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.saveFailed'))
  } finally {
    isSaving.value = false
  }
}

// 화면을 열면 한 번 조회해 폴더별 파일 수 · 최근 파일을 보여 줌
const stopAutoCheck = watch(state, (s) => {
  if (!s) return
  queueMicrotask(() => stopAutoCheck())
  if (s.configured && s.hasSecret && !checkResult.value) void check({ quiet: true })
}, { immediate: true })

const remove = async () => {
  const ok = await confirm({
    title: t('settings.storage.removeConfirm.title'),
    description: isLinked.value ? t('settings.storage.removeConfirm.gsyncDescription') : t('settings.storage.removeConfirm.description'),
    confirmLabel: t('settings.storage.removeButton'),
    destructive: true
  })
  if (!ok) return
  isRemoving.value = true
  try {
    state.value = await $fetch<UserStorageState>('/api/user/storage', { method: 'DELETE' })
    checkResult.value = null
    showRelink.value = false
    advancedOpen.value = false
    notify.success(t('settings.storage.toast.removed'))
  } catch (err) {
    notify.fromError(err, t('settings.storage.toast.removeFailed'))
  } finally {
    isRemoving.value = false
  }
}
</script>
