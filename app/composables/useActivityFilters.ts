import type { Ref } from 'vue'
import type { RefinedTimelineEvent } from '#shared/types/domain'
import type { ActivityFilterItem, ActivityMessageSourceFilter, BrowseDomainSummary } from '~/utils/activityTypes'

/**
 * 활동 > 메시지 · 지출: 출처별 필터와 지출 요약
 */
export function useMessageSourceFilter(list: Ref<RefinedTimelineEvent[]>) {
  const { t } = useI18n()
  const selectedMessageSource = ref<ActivityMessageSourceFilter>('all')

  const messageSummary = computed(() => {
    let totalExpense = 0
    let telegramCount = 0
    let whatsappCount = 0
    let cardCount = 0
    let manualCount = 0
    for (const item of list.value) {
      if (item.amount) totalExpense += Number(item.amount) || 0
      if (item.source === 'telegram') telegramCount++
      else if (item.source === 'whatsapp') whatsappCount++
      else if (item.source === 'card') cardCount++
      else manualCount++
    }
    return { totalExpense, telegramCount, whatsappCount, cardCount, manualCount }
  })

  const displayedList = computed<RefinedTimelineEvent[]>(() => {
    const source = selectedMessageSource.value
    if (source === 'all') return list.value
    if (source === 'manual') {
      return list.value.filter(item => item.source !== 'telegram' && item.source !== 'whatsapp' && item.source !== 'card')
    }
    return list.value.filter(item => item.source === source)
  })

  // 왼쪽 패널 출처 필터 (ActivityFilterList)
  const sourceFilterItems = computed<Array<ActivityFilterItem & { id: ActivityMessageSourceFilter }>>(() => [
    {
      id: 'all',
      label: t('activity.sidebar.sourceAll'),
      icon: 'i-lucide-layers',
      count: list.value.length
    },
    {
      id: 'telegram',
      label: t('activity.sidebar.sourceTelegram'),
      icon: MESSAGE_SOURCE_ICONS.telegram,
      iconClass: 'text-info-600 dark:text-info-400',
      count: messageSummary.value.telegramCount
    },
    {
      id: 'whatsapp',
      label: t('activity.sidebar.sourceWhatsapp'),
      icon: MESSAGE_SOURCE_ICONS.whatsapp,
      iconClass: 'text-primary-strong',
      count: messageSummary.value.whatsappCount
    },
    {
      id: 'card',
      label: t('activity.sidebar.sourceCard'),
      icon: 'i-lucide-credit-card',
      iconClass: 'text-warning-600 dark:text-warning-400',
      count: messageSummary.value.cardCount
    },
    {
      id: 'manual',
      label: t('activity.sidebar.sourceManual'),
      icon: 'i-lucide-pen-line',
      iconClass: 'text-gof-600 dark:text-gof-300',
      count: messageSummary.value.manualCount
    }
  ])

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
