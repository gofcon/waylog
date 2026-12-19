<template>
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
const { selectedDate } = useSelectedDate()
const {
  isPhotoUploadModalOpen,
  photoModalEvents,
  notifySyncCompleted
} = useActivitySync()

// 활성 조직이 바뀌면(사용자 메뉴 · 설정에서 전환, 초대 수락, 나가기) 화면 데이터를 새 조직 범위로 다시 읽음
const { session } = useAuth()
watch(() => session.value?.session.activeOrganizationId, (current, previous) => {
  if (current && previous && current !== previous) refreshNuxtData()
})
</script>
