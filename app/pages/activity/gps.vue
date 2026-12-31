<template>
  <ActivityAltitudeChart
    :date="queryDate"
    :from-date="queryFrom"
    :items="currentList"
  />
</template>

<script setup lang="ts">
// 활동 > GPS: 앱이 기록한 GPS 원본의 고도 · 속도. 방문 장소와 경로는 발자취(/activity/location)
definePageMeta({
  auth: true,
  panels: { left: false, right: false }
})

// 그래프에 그 시각의 장소 이름을 함께 보여 주려고 방문 목록도 받음
const { currentList, queryDate, queryFrom } = useActivityFeed('timeline')
</script>
