import type { Ref } from 'vue'
import type { RefinedTimelineEvent } from '#shared/types/domain'
import type {
  ActivityFilterItem,
  ActivityMessageSourceFilter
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
