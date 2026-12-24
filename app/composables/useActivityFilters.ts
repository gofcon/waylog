import type { Ref } from 'vue'
import type { RefinedTimelineEvent } from '#shared/types/domain'
import { detectAiOrigin, detectAiService } from '#shared/utils/aiService'
import type {
  ActivityFilterItem,
  ActivityMessageSourceFilter,
  AiOriginFilter,
  AiReflectFilter,
  AiServiceFilter,
  BrowseDomainSummary
} from '~/utils/activityTypes'

const PRIMARY_MESSAGE_FOLDERS = ['pay', 'memo', 'others'] as const

/**
 * 활동 > 메시지 · 지출: 저장소 서브폴더별 동적 필터와 지출 요약
 */
export function useMessageSourceFilter(list: Ref<RefinedTimelineEvent[]>) {
  const { t } = useI18n()
  const selectedMessageSource = ref<ActivityMessageSourceFilter>('all')

  const messageSummary = computed(() => {
    let totalExpense = 0
    const folderCounts = new Map<string, number>()
    for (const item of list.value) {
      if (item.amount) totalExpense += Number(item.amount) || 0
      const key = getMessageFolderKey(item)
      folderCounts.set(key, (folderCounts.get(key) || 0) + 1)
    }
    return { totalExpense, folderCounts }
  })

  // 목록이 바뀌어 선택한 폴더가 사라지면 전체로 복귀
  watch(() => messageSummary.value.folderCounts, (counts) => {
    const cur = selectedMessageSource.value
    if (cur !== 'all' && !(PRIMARY_MESSAGE_FOLDERS as readonly string[]).includes(cur) && !counts.has(cur)) {
      selectedMessageSource.value = 'all'
    }
  })

  const displayedList = computed<RefinedTimelineEvent[]>(() => {
    const selected = selectedMessageSource.value
    if (selected === 'all') return list.value
    return list.value.filter(item => getMessageFolderKey(item) === selected)
  })

  const folderMeta = (key: string): { label: string, icon: string, iconClass: string } => {
    if (key === 'pay') return { label: t('activity.sidebar.sourceCard'), icon: MESSAGE_SOURCE_ICONS.card, iconClass: 'text-warning-600 dark:text-warning-400' }
    if (key === 'memo') return { label: t('activity.sidebar.sourceMemo'), icon: MESSAGE_SOURCE_ICONS.storageMemo, iconClass: 'text-secondary' }
    if (key === 'others') return { label: t('activity.sidebar.sourceOthers'), icon: MESSAGE_SOURCE_ICONS.others, iconClass: 'text-muted' }
    if (key === 'telegram') return { label: t('activity.sidebar.sourceTelegram'), icon: MESSAGE_SOURCE_ICONS.telegram, iconClass: 'text-info-600 dark:text-info-400' }
    return { label: key, icon: MESSAGE_SOURCE_ICONS.folder, iconClass: 'text-gof-600 dark:text-gof-300' }
  }

  // 왼쪽 패널 폴더별 동적 필터 (기본 pay/memo/others 먼저 + 저장소에서 새로 들어온 서브폴더 자동 추가)
  const sourceFilterItems = computed<Array<ActivityFilterItem & { id: ActivityMessageSourceFilter }>>(() => {
    const counts = messageSummary.value.folderCounts
    const customKeys = Array.from(counts.keys())
      .filter(k => !(PRIMARY_MESSAGE_FOLDERS as readonly string[]).includes(k))
      .sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0) || a.localeCompare(b))
    const orderedKeys = [...PRIMARY_MESSAGE_FOLDERS, ...customKeys]

    return [
      {
        id: 'all',
        label: t('activity.sidebar.sourceAll'),
        icon: 'i-lucide-layers',
        count: list.value.length
      },
      ...orderedKeys.map((key) => {
        const meta = folderMeta(key)
        return {
          id: key,
          label: meta.label,
          icon: meta.icon,
          iconClass: meta.iconClass,
          count: counts.get(key) || 0
        }
      })
    ]
  })

  return { selectedMessageSource, messageSummary, displayedList, sourceFilterItems }
}

/**
 * 활동 > 웹 브라우징: 도메인별 묶음 필터
 */
export function useBrowseDomainFilter(list: Ref<RefinedTimelineEvent[]>) {
  const { t } = useI18n()
  const selectedBrowseDomain = ref('all')

  const extractDomain = (url?: string | null): string => {
    if (!url) return t('activity.workspace.domainOther')
    try {
      const parsed = new URL(url)
      return parsed.hostname.replace(/^www\./, '') || t('activity.workspace.domainOther')
    } catch {
      return t('activity.workspace.domainOther')
    }
  }

  const browseDomains = computed<BrowseDomainSummary[]>(() => {
    const counts = new Map<string, number>()
    for (const item of list.value) {
      const domain = extractDomain(item.description)
      counts.set(domain, (counts.get(domain) || 0) + 1)
    }
    return Array.from(counts.entries())
      .map(([domain, count]) => ({ domain, count }))
      .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain))
  })

  // 목록이 바뀌어 선택한 도메인이 사라지면 전체로
  watch(browseDomains, (domains) => {
    if (selectedBrowseDomain.value !== 'all' && !domains.some(d => d.domain === selectedBrowseDomain.value)) {
      selectedBrowseDomain.value = 'all'
    }
  })

  const displayedList = computed<RefinedTimelineEvent[]>(() => {
    if (selectedBrowseDomain.value === 'all') return list.value
    return list.value.filter(item => extractDomain(item.description) === selectedBrowseDomain.value)
  })

  // 왼쪽 패널 도메인 필터 (ActivityFilterList)
  const domainFilterItems = computed<ActivityFilterItem[]>(() => [
    {
      id: 'all',
      label: t('activity.sidebar.allDomains'),
      icon: 'i-lucide-layers',
      count: list.value.length
    },
    ...browseDomains.value.map(item => ({
      id: item.domain,
      label: item.domain,
      icon: 'i-lucide-globe',
      iconClass: 'text-gof-500 dark:text-gof-400',
      count: item.count,
      title: item.domain
    }))
  ])

  return { selectedBrowseDomain, browseDomains, displayedList, domainFilterItems }
}

/**
 * 활동 > AI: 반영 상태 · 서비스 · 가져온 곳 필터 (세 조건을 함께 적용)
 * - 각 필터의 개수는 다른 두 조건을 적용한 결과 기준 → 누르면 그 개수만큼 남음
 */
export function useAiFilter(list: Ref<RefinedTimelineEvent[]>) {
  const { t } = useI18n()
  const selectedReflect = ref<AiReflectFilter>('all')
  const selectedService = ref<AiServiceFilter>('all')
  const selectedOrigin = ref<AiOriginFilter>('all')

  const serviceOf = (item: RefinedTimelineEvent): AiServiceFilter => detectAiService(item) ?? 'other'

  const matchReflect = (item: RefinedTimelineEvent, value: AiReflectFilter) =>
    value === 'all' || (value === 'reflected') === Boolean(item.isIncludedInJournal)
  const matchService = (item: RefinedTimelineEvent, value: AiServiceFilter) =>
    value === 'all' || serviceOf(item) === value
  const matchOrigin = (item: RefinedTimelineEvent, value: AiOriginFilter) =>
    value === 'all' || detectAiOrigin(item) === value

  const displayedList = computed(() => list.value.filter(item =>
    matchReflect(item, selectedReflect.value)
    && matchService(item, selectedService.value)
    && matchOrigin(item, selectedOrigin.value)
  ))

  const countBy = (pred: (item: RefinedTimelineEvent) => boolean) => list.value.filter(pred).length

  const reflectFilterItems = computed<Array<ActivityFilterItem & { id: AiReflectFilter }>>(() => {
    const base = (item: RefinedTimelineEvent) => matchService(item, selectedService.value) && matchOrigin(item, selectedOrigin.value)
    return [
      { id: 'all', label: t('activity.ai.filterAll'), icon: 'i-lucide-layers', count: countBy(base) },
      { id: 'unreflected', label: t('activity.status.journalUnreflected'), icon: 'i-lucide-circle-dashed', count: countBy(i => base(i) && !i.isIncludedInJournal) },
      { id: 'reflected', label: t('activity.status.journalReflected'), icon: 'i-lucide-check-circle-2', count: countBy(i => base(i) && Boolean(i.isIncludedInJournal)) }
    ]
  })

  const serviceFilterItems = computed<Array<ActivityFilterItem & { id: AiServiceFilter }>>(() => {
    const base = (item: RefinedTimelineEvent) => matchReflect(item, selectedReflect.value) && matchOrigin(item, selectedOrigin.value)
    const items: Array<ActivityFilterItem & { id: AiServiceFilter }> = [
      { id: 'all', label: t('activity.ai.filterAll'), icon: 'i-lucide-layers', count: countBy(base) },
      { id: 'claude', label: t('activity.messageList.sourceAiClaude'), icon: AI_CATEGORY_ICONS['ai-claude']!, count: countBy(i => base(i) && serviceOf(i) === 'claude') },
      { id: 'chatgpt', label: t('activity.messageList.sourceAiChatgpt'), icon: AI_CATEGORY_ICONS['ai-chatgpt']!, count: countBy(i => base(i) && serviceOf(i) === 'chatgpt') },
      { id: 'gemini', label: t('activity.messageList.sourceAiGemini'), icon: AI_CATEGORY_ICONS['ai-gemini']!, count: countBy(i => base(i) && serviceOf(i) === 'gemini') }
    ]
    const otherCount = countBy(i => base(i) && serviceOf(i) === 'other')
    if (otherCount > 0) items.push({ id: 'other', label: t('activity.ai.serviceOther'), icon: 'i-lucide-sparkles', count: otherCount })
    return items
  })

  const originFilterItems = computed<Array<ActivityFilterItem & { id: AiOriginFilter }>>(() => {
    const base = (item: RefinedTimelineEvent) => matchReflect(item, selectedReflect.value) && matchService(item, selectedService.value)
    return [
      { id: 'all', label: t('activity.ai.filterAll'), icon: 'i-lucide-layers', count: countBy(base) },
      { id: 'share', label: t('activity.ai.originShare'), icon: 'i-lucide-share-2', count: countBy(i => base(i) && detectAiOrigin(i) === 'share') },
      { id: 'web', label: t('activity.ai.originWeb'), icon: 'i-lucide-globe', count: countBy(i => base(i) && detectAiOrigin(i) === 'web') },
      { id: 'message', label: t('activity.ai.originMessage'), icon: 'i-lucide-message-circle', count: countBy(i => base(i) && detectAiOrigin(i) === 'message') },
      { id: 'export', label: t('activity.ai.originExport'), icon: 'i-lucide-file-archive', count: countBy(i => base(i) && detectAiOrigin(i) === 'export') }
    ]
  })

  return {
    selectedReflect,
    selectedService,
    selectedOrigin,
    displayedList,
    reflectFilterItems,
    serviceFilterItems,
    originFilterItems
  }
}
