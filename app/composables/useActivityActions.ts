import type { Ref } from 'vue'
import type { ContextMenuItem } from '@nuxt/ui'
import type { EventPhoto, RefinedTimelineEvent } from '#shared/types/domain'
import type { ActivityFeed } from './useActivityFeed'

/**
 * 활동 화면(장소 · 메시지 · 웹) 공통 동작
 * - 선택: 화면에 보이는 목록(displayedList) 기준 전체 선택, 필터가 바뀌면 보이지 않는 선택은 정리
 * - 일기 반영 · 반영 취소 · 삭제 (단건 / 일괄), 수정 모달, 사진 직접 첨부 · 라이트박스
 * - 메시지 · 카드내역 · 메모의 방문 장소 자동 연결
 */
export type ActivityActions = ReturnType<typeof useActivityActions>

export function useActivityActions(feed: ActivityFeed, displayedList: Ref<RefinedTimelineEvent[]>) {
  const { t } = useI18n()
  const router = useRouter()
  const notify = useNotify()
  const confirm = useConfirm()
  const eventApi = useEventApi()
  const { setDate } = useSelectedDate()
  const { uploadPhotos } = usePhotoUpload()
  const { data, refresh, currentList, onlyUnreflected, sortOrder, queryDate, queryFrom } = feed

  // ---------- 선택 ----------
  const selectedIds = ref<string[]>([])

  // 이동 노드는 일기 반영·선택 대상이 아님 (목록에 시간·소요시간만 표시)
  const selectableList = computed(() => displayedList.value.filter(item => !item.is_activity))

  const isAllSelected = computed(() => {
    if (selectableList.value.length === 0) return false
    return selectableList.value.every(item => selectedIds.value.includes(item.id))
  })

  const toggleSelectAll = () => {
    selectedIds.value = isAllSelected.value ? [] : selectableList.value.map(item => item.id)
  }

  // 필터를 바꿔 화면에서 사라진 항목은 선택에서 뺌
  watch(displayedList, (list) => {
    const validIds = new Set(list.map(item => item.id))
    selectedIds.value = selectedIds.value.filter(id => validIds.has(id))
  })

  // ---------- 일기 반영 / 반영 취소 ----------
  const isApplying = ref(false)
  const applyingItemId = ref<string | null>(null)
  const isUnapplying = ref(false)
  const unapplyingItemId = ref<string | null>(null)

  const applySingleItem = async (item: RefinedTimelineEvent) => {
    applyingItemId.value = item.id
    try {
      await eventApi.apply([item.id])
      notify.success(
        t('activity.workspace.applySuccessTitle'),
        t('activity.workspace.applySuccessDesc', { name: item.custom_title || item.title })
      )
      await refresh()
    } catch (err) {
      notify.fromError(err, t('activity.workspace.applyFailTitle'))
    } finally {
      applyingItemId.value = null
    }
  }

  const applySelectedToJournal = async () => {
    if (selectedIds.value.length === 0) return
    isApplying.value = true
    try {
      const res = await eventApi.apply(selectedIds.value)
      notify.success(t('activity.workspace.bulkApplySuccessTitle'), res.message)
      selectedIds.value = []
      await refresh()
    } catch (err) {
      notify.fromError(err, t('activity.workspace.applyFailTitle'))
    } finally {
      isApplying.value = false
    }
  }

  const unapplySingleItem = async (item: RefinedTimelineEvent) => {
    const ok = await confirm({
      title: t('activity.workspace.unapplyConfirmTitle'),
      description: t('activity.workspace.unapplyConfirmMessage', { name: item.custom_title || item.title }),
      confirmLabel: t('activity.workspace.unapplyConfirmLabel')
    })
    if (!ok) return
    unapplyingItemId.value = item.id
    try {
      await eventApi.unapply([item.id])
      notify.success(
        t('activity.workspace.unapplySuccessTitle'),
        t('activity.workspace.unapplySuccessDesc', { name: item.custom_title || item.title })
      )
      await refresh()
    } catch (err) {
      notify.fromError(err, t('activity.workspace.unapplyFailTitle'))
    } finally {
      unapplyingItemId.value = null
    }
  }

  const unapplySelectedFromJournal = async () => {
    if (selectedIds.value.length === 0) return
    const ok = await confirm({
      title: t('activity.workspace.bulkUnapplyConfirmTitle'),
      description: t('activity.workspace.bulkUnapplyConfirmMessage', { count: selectedIds.value.length }),
      confirmLabel: t('activity.workspace.unapplyConfirmLabel')
    })
    if (!ok) return
    isUnapplying.value = true
    try {
      const res = await eventApi.unapply(selectedIds.value)
      notify.success(t('activity.workspace.bulkUnapplySuccessTitle'), res.message)
      selectedIds.value = []
      await refresh()
    } catch (err) {
      notify.fromError(err, t('activity.workspace.unapplyFailTitle'))
    } finally {
      isUnapplying.value = false
    }
  }

  // ---------- 삭제 ----------
  const deletingItemId = ref<string | null>(null)
  const isDeleting = ref(false)

  const deleteSingleItem = async (item: RefinedTimelineEvent) => {
    const name = item.custom_title || item.title
    const ok = await confirm({
      title: t('activity.workspace.deleteConfirmTitle'),
      description: t('activity.workspace.deleteConfirmMessage', { name }),
      confirmLabel: t('activity.workspace.deleteConfirmLabel'),
      destructive: true
    })
    if (!ok) return

    deletingItemId.value = item.id
    try {
      await eventApi.remove(item.id)
      notify.success(
        t('activity.workspace.deleteSuccessTitle'),
        t('activity.workspace.deleteSuccessDesc', { name })
      )
      selectedIds.value = selectedIds.value.filter(id => id !== item.id)
      await refresh()
    } catch (err) {
      notify.fromError(err, t('activity.workspace.deleteFailTitle'))
    } finally {
      deletingItemId.value = null
    }
  }

  const deleteSelectedItems = async () => {
    if (selectedIds.value.length === 0) return
    // 선택에는 일기 반영용으로 가족 기록이 섞일 수 있음 → 본인 기록만 삭제 (서버는 하나라도 남의 기록이면 전체 거부)
    const byId = new Map(currentList.value.map(item => [item.id, item]))
    const deletableIds = selectedIds.value.filter(id => byId.get(id)?.can_modify !== false)
    const skippedCount = selectedIds.value.length - deletableIds.length
    if (deletableIds.length === 0) {
      notify.warning(t('activity.workspace.deleteFailTitle'), t('activity.readonly.bulkNoneDeletable'))
      return
    }
    const ok = await confirm({
      title: t('activity.workspace.bulkDeleteConfirmTitle'),
      description: [
        t('activity.workspace.bulkDeleteConfirmMessage', { count: deletableIds.length }),
        skippedCount > 0 ? t('activity.readonly.bulkSkipped', { count: skippedCount }) : ''
      ].filter(Boolean).join(' '),
      confirmLabel: t('activity.workspace.bulkDeleteConfirmLabel'),
      destructive: true
    })
    if (!ok) return

    isDeleting.value = true
    try {
      const res = await eventApi.removeMany(deletableIds)
      notify.success(t('activity.workspace.bulkDeleteSuccessTitle'), res.message)
      selectedIds.value = selectedIds.value.filter(id => !deletableIds.includes(id))
      await refresh()
    } catch (err) {
      notify.fromError(err, t('activity.workspace.deleteFailTitle'))
    } finally {
      isDeleting.value = false
    }
  }

  // ---------- 수정 ----------
  const isEditModalOpen = ref(false)
  const editingItem = ref<RefinedTimelineEvent | null>(null)

  const openEditModal = (item: RefinedTimelineEvent) => {
    editingItem.value = { ...item }
    isEditModalOpen.value = true
  }

  const onItemUpdated = (updatedEvent?: RefinedTimelineEvent) => {
    if (updatedEvent && data.value && Array.isArray(data.value.activities)) {
      const target = data.value.activities.find(a => a.id === updatedEvent.id)
      if (target) {
        target.custom_title = updatedEvent.custom_title
        target.title = updatedEvent.title
        target.description = updatedEvent.description
        target.category = updatedEvent.category
        target.timestamp = updatedEvent.timestamp
        target.amount = updatedEvent.amount
      }
    }
    const display = updatedEvent?.custom_title || updatedEvent?.title || t('activity.workspace.defaultItemName')
    notify.success(
      t('activity.workspace.editSuccessTitle'),
      t('activity.workspace.editSuccessDesc', { name: display })
    )
    refresh()
  }

  // 지도에서 노드를 끌어 위치를 옮긴 경우
  const handleLocationUpdated = (updatedEvent: RefinedTimelineEvent) => {
    if (!updatedEvent?.id) return
    if (data.value && Array.isArray(data.value.activities)) {
      const target = data.value.activities.find(a => a.id === updatedEvent.id)
      if (target) {
        target.lat = updatedEvent.lat
        target.lng = updatedEvent.lng
        target.title = updatedEvent.title
        target.description = updatedEvent.description
        if (updatedEvent.custom_title !== undefined) target.custom_title = updatedEvent.custom_title
      }
    }
    notify.success(
      t('activity.workspace.locationUpdateSuccessTitle'),
      t('activity.workspace.locationUpdateSuccessDesc', { name: updatedEvent.custom_title || updatedEvent.title })
    )
    refresh()
  }

  // ---------- 사진 직접 첨부 / 라이트박스 ----------
  const directPhotoInputRef = ref<HTMLInputElement | null>(null)
  const directPhotoTargetItem = ref<RefinedTimelineEvent | null>(null)
  const uploadingPhotoItemId = ref<string | null>(null)

  const lightboxState = reactive<{
    isOpen: boolean
    photos: EventPhoto[]
    index: number
    placeTitle: string
  }>({
    isOpen: false,
    photos: [],
    index: 0,
    placeTitle: ''
  })

  const triggerDirectPhotoUpload = (item: RefinedTimelineEvent) => {
    directPhotoTargetItem.value = item
    directPhotoInputRef.value?.click()
  }

  const handleDirectPhotoSelected = async (event: Event) => {
    const input = event.target as HTMLInputElement
    const files = input.files ? Array.from(input.files) : []
    const target = directPhotoTargetItem.value
    if (!files.length || !target) return

    uploadingPhotoItemId.value = target.id
    try {
      const res = await uploadPhotos(files, {
        eventId: target.id,
        date: target.journal_date
      })
      notify.success(t('activity.workspace.photoAttachSuccessTitle'), res.message)
      await refresh()
    } catch (err) {
      notify.fromError(err, t('activity.workspace.photoAttachFailTitle'))
    } finally {
      uploadingPhotoItemId.value = null
      directPhotoTargetItem.value = null
      input.value = ''
    }
  }

  // 숨긴 파일 입력 (ActivityActionDialogs 가 연결)
  const setPhotoInput = (el: unknown) => {
    directPhotoInputRef.value = el instanceof HTMLInputElement ? el : null
  }

  const openPhotoLightbox = (item: RefinedTimelineEvent, photoIndex: number) => {
    if (!item.photos || item.photos.length === 0) return
    lightboxState.photos = [...item.photos]
    lightboxState.index = photoIndex
    lightboxState.placeTitle = item.custom_title || item.title
    lightboxState.isOpen = true
  }

  const onPhotoDeleted = async (photoId: string) => {
    lightboxState.photos = lightboxState.photos.filter(p => p.id !== photoId)
    await refresh()
  }

  const onPhotoCaptionUpdated = async ({ id, caption }: { id: string, caption: string }) => {
    const target = lightboxState.photos.find(p => p.id === id)
    if (target) target.caption = caption
    await refresh()
  }

  // ---------- 장소 연결 · 이동 ----------
  const isLinkingNodes = ref(false)

  // 메시지·카드내역·메모를 같은 날 방문 장소에 자동 연결 (선택한 날짜, 전체 보기면 모든 날짜)
  const linkNodesForCurrentDate = async () => {
    isLinkingNodes.value = true
    try {
      const res = await eventApi.autoLinkNodes(queryDate.value || undefined, queryFrom.value || undefined)
      notify.success(t('activity.nodeLink.autoSuccessTitle'), t('activity.nodeLink.autoSuccessDesc', { count: res.linked }))
      await refresh()
    } catch (err) {
      notify.fromError(err, t('activity.nodeLink.autoFailTitle'))
    } finally {
      isLinkingNodes.value = false
    }
  }

  const goToJournal = (dateStr: string) => {
    setDate(dateStr)
    router.push(`/diary?date=${dateStr}`)
  }

  // ---------- 목록 오른쪽 클릭 메뉴 ----------
  const bulkContextMenuItems = computed<ContextMenuItem[][]>(() => [
    [
      {
        label: t('activity.workspace.menuApplySelected', { count: selectedIds.value.length }),
        icon: 'i-lucide-sparkles',
        disabled: selectedIds.value.length === 0 || isApplying.value,
        onSelect: () => applySelectedToJournal()
      },
      {
        label: t('activity.workspace.menuUnapplySelected'),
        icon: 'i-lucide-undo-2',
        disabled: selectedIds.value.length === 0 || isUnapplying.value,
        onSelect: () => unapplySelectedFromJournal()
      },
      {
        label: t('activity.workspace.menuDeleteSelected'),
        icon: 'i-lucide-trash-2',
        color: 'error',
        disabled: selectedIds.value.length === 0 || isDeleting.value,
        onSelect: () => deleteSelectedItems()
      }
    ],
    [
      {
        label: t('activity.workspace.menuOnlyUnreflected'),
        icon: onlyUnreflected.value ? 'i-lucide-check' : 'i-lucide-filter',
        color: onlyUnreflected.value ? 'primary' : undefined,
        onSelect: () => { onlyUnreflected.value = !onlyUnreflected.value }
      }
    ],
    [
      {
        label: t('activity.workspace.menuSortAsc'),
        icon: sortOrder.value === 'asc' ? 'i-lucide-check' : 'i-lucide-arrow-up-narrow-wide',
        color: sortOrder.value === 'asc' ? 'primary' : undefined,
        onSelect: () => { sortOrder.value = 'asc' }
      },
      {
        label: t('activity.workspace.menuSortDesc'),
        icon: sortOrder.value === 'desc' ? 'i-lucide-check' : 'i-lucide-arrow-down-wide-narrow',
        color: sortOrder.value === 'desc' ? 'primary' : undefined,
        onSelect: () => { sortOrder.value = 'desc' }
      }
    ]
  ])

  return {
    selectedIds,
    isAllSelected,
    toggleSelectAll,
    isApplying,
    applyingItemId,
    isUnapplying,
    unapplyingItemId,
    isDeleting,
    deletingItemId,
    applySingleItem,
    applySelectedToJournal,
    unapplySingleItem,
    unapplySelectedFromJournal,
    deleteSingleItem,
    deleteSelectedItems,
    isEditModalOpen,
    editingItem,
    openEditModal,
    onItemUpdated,
    handleLocationUpdated,
    setPhotoInput,
    uploadingPhotoItemId,
    lightboxState,
    triggerDirectPhotoUpload,
    handleDirectPhotoSelected,
    openPhotoLightbox,
    onPhotoDeleted,
    onPhotoCaptionUpdated,
    isLinkingNodes,
    linkNodesForCurrentDate,
    goToJournal,
    bulkContextMenuItems
  }
}
