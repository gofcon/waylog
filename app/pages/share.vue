<template>
  <UContainer as="section" class="h-full overflow-y-auto py-4 lg:py-8 max-w-2xl">
    <header class="flex flex-col gap-1">
      <h1 class="text-lg lg:text-xl font-bold text-highlighted">
        {{ $t('share.title') }}
      </h1>
      <p class="text-sm text-muted">
        {{ $t('share.description') }}
      </p>
    </header>

    <USeparator class="my-4" />

    <form class="flex flex-col gap-5" @submit.prevent="save">
      <UFormField :label="$t('share.kindLabel')">
        <URadioGroup
          v-model="kind"
          :items="kindItems"
          orientation="horizontal"
          variant="card"
          indicator="hidden"
          :ui="{ fieldset: 'grid grid-cols-4 gap-2', item: 'p-2 justify-center', label: 'text-xs' }"
        />
      </UFormField>

      <UFormField :label="$t('share.contentLabel')" :hint="$t('share.contentCount', { count: content.length, max: MAX_CONTENT })">
        <template #help>
          <div class="flex items-center justify-between gap-2">
            <span>{{ $t('share.contentHelp') }}</span>
            <UButton
              icon="i-lucide-clipboard-paste"
              color="neutral"
              variant="subtle"
              size="xs"
              :label="$t('share.pasteButton')"
              @click="pasteFromClipboard"
            />
          </div>
        </template>
        <UTextarea
          v-model="content"
          :rows="10"
          autoresize
          :maxrows="18"
          :maxlength="MAX_CONTENT"
          class="w-full"
          :placeholder="$t('share.contentPlaceholder')"
        />
      </UFormField>

      <UFormField :label="$t('share.titleLabel')" :hint="$t('share.optional')">
        <UInput
          v-model="title"
          class="w-full"
          :maxlength="300"
          :placeholder="autoTitle || $t('share.titlePlaceholder')"
        />
      </UFormField>

      <UFormField :label="$t('share.placeLabel')" :hint="$t('share.optional')" :help="$t('share.placeHelp')">
        <UInput
          v-model="place"
          icon="i-lucide-map-pin"
          class="w-full"
          :maxlength="60"
          :placeholder="tagPlace || $t('share.placePlaceholder')"
        />
      </UFormField>

      <div class="flex items-center justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          :label="$t('share.cancel')"
          @click="navigateTo('/')"
        />
        <UButton
          type="submit"
          icon="i-lucide-save"
          :label="$t('share.save')"
          :loading="isSaving"
          :disabled="!content.trim()"
        />
      </div>
    </form>
  </UContainer>
</template>

<script setup lang="ts">
import { parsePlaceTag } from '#shared/utils/placeTag'
import { getTodayKst, toKstLocalIso } from '#shared/utils/date'
import { composeSharedText, detectShareKind, sharedTitleFrom, type ShareKind } from '#shared/utils/sharedText'

// 휴대폰 공유 목록 → /share?title=&text=&url= (manifest share_target)
definePageMeta({
  auth: true,
  panels: { left: false, right: false }
})

const MAX_CONTENT = 20000

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const notify = useNotify()

const content = ref('')
const title = ref('')
const place = ref('')
const kind = ref<ShareKind>('memo')
const sharedUrl = ref('')
const isSaving = ref(false)

const kindItems = computed(() => [
  { value: 'claude', label: 'Claude', icon: 'i-simple-icons-claude' },
  { value: 'chatgpt', label: 'ChatGPT', icon: 'i-simple-icons-openai' },
  { value: 'gemini', label: 'Gemini', icon: 'i-simple-icons-googlegemini' },
  { value: 'memo', label: t('share.kindMemo'), icon: 'i-lucide-sticky-note' }
])

const autoTitle = computed(() => sharedTitleFrom(parsePlaceTag(content.value).text || content.value))
// 본문의 [장소] · @장소 표시
const tagPlace = computed(() => parsePlaceTag(content.value).place || '')

const queryString = (value: unknown) => (typeof value === 'string' ? value : '')

onMounted(() => {
  const qTitle = queryString(route.query.title)
  const qText = queryString(route.query.text)
  const qUrl = queryString(route.query.url)
  if (qTitle || qText || qUrl) {
    content.value = composeSharedText(qTitle, qText, qUrl).slice(0, MAX_CONTENT)
    sharedUrl.value = qUrl
    kind.value = detectShareKind(content.value, qUrl)
    // 공유 내용이 방문 기록·주소창에 남지 않게 바로 지움
    router.replace({ query: {} })
  }
})

const pasteFromClipboard = async () => {
  try {
    const text = await navigator.clipboard.readText()
    if (!text.trim()) {
      notify.info(t('share.clipboardEmpty'))
      return
    }
    content.value = (content.value.trim() ? `${content.value.trim()}\n\n${text}` : text).slice(0, MAX_CONTENT)
    if (kind.value === 'memo') kind.value = detectShareKind(content.value, sharedUrl.value)
  } catch {
    notify.warning(t('share.clipboardDenied'))
  }
}

const save = async () => {
  const body = content.value.trim()
  if (!body || isSaving.value) return
  isSaving.value = true
  try {
    const now = Date.now()
    const date = getTodayKst()
    const placeHint = place.value.trim() || tagPlace.value || undefined
    await $fetch('/api/events', {
      method: 'POST',
      body: {
        journal_date: date,
        timestamp: toKstLocalIso(now),
        source: 'manual',
        // AI 대화는 category 로 서비스까지 구분 (아이콘·라벨에 사용)
        category: kind.value === 'memo' ? 'memo' : `ai-${kind.value}`,
        title: (title.value.trim() || autoTitle.value || t('share.untitled')).slice(0, 300),
        description: body,
        metadata: {
          via: 'share',
          ai: kind.value === 'memo' ? undefined : kind.value,
          url: sharedUrl.value || undefined,
          placeHint
        }
      }
    })
    // AI 대화는 활동 > AI, 메모는 활동 > 메시지
    const isAi = kind.value !== 'memo'
    notify.success(t('share.savedTitle'), isAi ? t('share.savedAiDesc') : t('share.savedDesc'))
    await navigateTo({ path: isAi ? '/activity/ai' : '/activity/messages', query: { date } })
  } catch (err: unknown) {
    notify.error(t('share.saveFailTitle'), toErrorMessage(err, t('share.saveFailTitle')))
  } finally {
    isSaving.value = false
  }
}
</script>
