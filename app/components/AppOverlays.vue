<template>
  <AppConfirmModal />

  <!-- 전역 동기화 액션: 데스크톱 header(#header-actions) / 모바일 footer(#footer-actions) 자동 배치 -->
  <AppActions>
    <GlobalSyncMenu />
  </AppActions>

  <!-- 전역 사진 EXIF·폴더 자동 첨부 모달 -->
  <ActivityPhotoAutoUploadModal
    :is-open="isPhotoUploadModalOpen"
    :current-date="selectedDate"
    :events="photoModalEvents"
    @close="isPhotoUploadModalOpen = false"
    @uploaded="notifySyncCompleted"
  />
</template>

<script setup lang="ts">
const { selectedDate } = useSelectedDate();
const {
  isPhotoUploadModalOpen,
  photoModalEvents,
  notifySyncCompleted
} = useActivitySync();
</script>
