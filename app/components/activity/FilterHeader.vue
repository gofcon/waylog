<template>
  <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
          <UIcon name="i-lucide-activity" class="text-xl" />
        </div>
        <div>
          <h1 class="text-xl sm:text-2xl font-bold tracking-tight">활동 내역 & 일기 연동</h1>
          <p class="text-xs text-slate-400">수집된 위치 타임라인, WhatsApp 메시지·지출, 웹 탐색 기록을 검토하고 일기 본문에 선택 반영합니다.</p>
        </div>
      </div>

      <!-- 필터 컨트롤 -->
      <div class="flex flex-wrap items-center gap-2">
        <!-- 가족 구성원 선택 필터 -->
        <div class="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
          <UIcon name="i-lucide-users" class="text-slate-400 text-sm" />
          <select
            :value="selectedUserId"
            @change="emit('update:selectedUserId', ($event.target as HTMLSelectElement).value)"
            class="bg-transparent border-none text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="all">🏢 전체 구성원</option>
            <option
              v-for="member in familyMembers"
              :key="member.id"
              :value="member.id"
            >
              👤 {{ member.name || member.email?.split('@')[0] }} ({{ member.role || 'member' }})
            </option>
            <option value="unassigned">📱 미지정 기기</option>
          </select>
        </div>

        <!-- 특정 날짜 필터 -->
        <div class="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
          <UIcon name="i-lucide-calendar" class="text-slate-400 text-sm" />
          <input
            type="date"
            :value="effectiveDate"
            @input="emit('updateDate', ($event.target as HTMLInputElement).value)"
            class="bg-transparent border-none text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
          />
          <button
            v-if="effectiveDate"
            type="button"
            @click="emit('clearDate')"
            class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 ml-1"
            title="날짜 필터 초기화(전체 날짜)"
          >
            <UIcon name="i-lucide-x" class="text-xs" />
          </button>
        </div>

        <!-- 미반영 항목만 보기 토글 -->
        <UButton
          :color="onlyUnreflected ? 'primary' : 'neutral'"
          :variant="onlyUnreflected ? 'solid' : 'outline'"
          size="sm"
          icon="i-lucide-filter"
          @click="emit('update:onlyUnreflected', !onlyUnreflected)"
        >
          {{ onlyUnreflected ? '미반영 항목만 보는 중' : '미반영 항목만 필터' }}
        </UButton>

        <!-- 정렬 순서 토글 -->
        <UButton
          :color="sortOrder === 'asc' ? 'primary' : 'neutral'"
          :variant="sortOrder === 'asc' ? 'subtle' : 'outline'"
          size="sm"
          :icon="sortOrder === 'asc' ? 'i-lucide-arrow-up-narrow-wide' : 'i-lucide-arrow-down-wide-narrow'"
          @click="emit('toggleSort')"
          :title="sortOrder === 'asc' ? '시간 오름차순 (아침→저녁)' : '시간 내림차순 (최신순)'"
        >
          {{ sortOrder === 'asc' ? '시간순 (오름차순)' : '최신순 (내림차순)' }}
        </UButton>

        <!-- EXIF 사진 자동 첨부 -->
        <UButton
          v-if="activeTab === 'timeline'"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-images"
          @click="emit('openPhotoUpload')"
          title="사진 EXIF(GPS·촬영시각)를 분석해 동일 위치의 타임라인 장소에 자동 첨부합니다"
        >
          사진 자동 첨부
        </UButton>

        <!-- OCI GPS 중계기 실시간 동기화 -->
        <UButton
          color="primary"
          variant="solid"
          size="sm"
          icon="i-lucide-satellite"
          :loading="isSyncingRelay"
          @click="emit('syncRelay')"
          title="OCI 클라우드에 수집된 스마트폰 실시간 위치 좌표를 당겨옵니다"
        >
          GPS 동기화
        </UButton>
      </div>
    </div>

    <!-- 탭 네비게이션 -->
    <div class="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pt-2 text-sm font-semibold">
      <button
        type="button"
        @click="emit('changeTab', 'timeline')"
        :class="[
          'flex items-center gap-2 pb-2.5 px-3 border-b-2 transition-colors',
          activeTab === 'timeline'
            ? 'border-primary-500 text-primary-600 dark:text-primary-400'
            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
        ]"
      >
        <UIcon name="i-lucide-map-pin" class="text-base" />
        <span>위치 / 이동 타임라인</span>
      </button>

      <button
        type="button"
        @click="emit('changeTab', 'messages')"
        :class="[
          'flex items-center gap-2 pb-2.5 px-3 border-b-2 transition-colors',
          activeTab === 'messages'
            ? 'border-primary-500 text-primary-600 dark:text-primary-400'
            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
        ]"
      >
        <UIcon name="i-lucide-message-circle" class="text-base" />
        <span>메시지 · 지출</span>
      </button>

      <button
        type="button"
        @click="emit('changeTab', 'browse')"
        :class="[
          'flex items-center gap-2 pb-2.5 px-3 border-b-2 transition-colors',
          activeTab === 'browse'
            ? 'border-primary-500 text-primary-600 dark:text-primary-400'
            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
        ]"
      >
        <UIcon name="i-lucide-globe" class="text-base" />
        <span>웹 브라우징 기록</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { FamilyMember } from '#shared/types/domain';

defineProps<{
  activeTab: 'timeline' | 'messages' | 'browse';
  familyMembers: FamilyMember[];
  selectedUserId: string;
  effectiveDate: string;
  onlyUnreflected: boolean;
  sortOrder: 'asc' | 'desc';
  isSyncingRelay: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:selectedUserId', val: string): void;
  (e: 'update:onlyUnreflected', val: boolean): void;
  (e: 'updateDate', val: string): void;
  (e: 'clearDate'): void;
  (e: 'toggleSort'): void;
  (e: 'syncRelay'): void;
  (e: 'openPhotoUpload'): void;
  (e: 'changeTab', tab: 'timeline' | 'messages' | 'browse'): void;
}>();
</script>
