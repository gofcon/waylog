<template>
  <!-- 활동 화면 공통 모달 & 숨긴 파일 입력 (useActivityActions 와 짝) -->
  <EditEventModal
    :is-open="isEditModalOpen"
    :event-data="editingItem"
    @close="isEditModalOpen = false"
    @updated="onItemUpdated"
    @changed="refresh()"
  />

  <input
    :ref="setPhotoInput"
    type="file"
    multiple
    accept="image/jpeg,image/png,image/webp,image/gif"
    class="hidden"
    @change="handleDirectPhotoSelected"
  >

  <PhotoLightboxModal
    :is-open="lightboxState.isOpen"
    :photos="lightboxState.photos"
    :initial-index="lightboxState.index"
    :place-title="lightboxState.placeTitle"
    @close="lightboxState.isOpen = false"
    @deleted="onPhotoDeleted"
    @updated="onPhotoCaptionUpdated"
  />
</template>

<script setup lang="ts">
import type { ActivityActions } from '~/composables/useActivityActions'

const props = defineProps<{
  /** 페이지에서 만든 useActivityActions() 결과 (한 페이지에 하나, 바뀌지 않음) */
  actions: ActivityActions
}>()

const {
  isEditModalOpen,
  editingItem,
  onItemUpdated,
  refresh,
  setPhotoInput,
  handleDirectPhotoSelected,
  lightboxState,
  onPhotoDeleted,
  onPhotoCaptionUpdated
} = props.actions
</script>
