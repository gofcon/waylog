<template>
  <div class="h-full overflow-y-auto p-3 flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
    <!-- 공통 조회 필터 -->
    <section class="pb-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <IconText
          as="h2"
          icon="i-lucide-sliders-horizontal"
          icon-class="text-gof-600 dark:text-gof-300"
          class="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300"
        >
          조회 필터
        </IconText>
        <span class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
          {{ showAllDates ? '전체 기간' : sharedDate }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <select
          v-if="(data?.familyMembers || []).length > 0"
          v-model="selectedUserId"
          class="flex-1 min-w-[100px] h-7 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-md px-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
        >
          <option value="all">
            전체 구성원
          </option>
          <option
            v-for="member in (data?.familyMembers || [])"
            :key="member.id"
            :value="member.id"
          >
            {{ member.name || member.email?.split('@')[0] }}
          </option>
          <option value="unassigned">
            미지정 기기
          </option>
        </select>

        <UButton
          :color="showAllDates ? 'neutral' : 'primary'"
          :variant="showAllDates ? 'outline' : 'soft'"
          size="xs"
          class="h-7"
          icon="i-lucide-calendar"
          :title="showAllDates ? '선택 날짜만 보기' : '전체 날짜 보기'"
          @click="toggleAllDates"
        >
          {{ showAllDates ? '전체' : '당일' }}
        </UButton>

        <UButton
          color="neutral"
          variant="outline"
          size="xs"
          class="h-7 w-7 justify-center"
          square
          :icon="sortOrder === 'asc' ? 'i-lucide-arrow-up-narrow-wide' : 'i-lucide-arrow-down-wide-narrow'"
          :title="sortOrder === 'asc' ? '시간순 (오름차순)' : '최신순 (내림차순)'"
          @click="toggleSortOrder"
        />
      </div>
    </section>

    <!-- 1. 장소 동기화 -->
    <section class="py-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <IconText
          :as="NuxtLink"
          to="/activity/location"
          icon="i-lucide-map-pin"
          :icon-class="mode === 'timeline' ? 'text-primary-600 dark:text-primary-400' : 'text-gof-600 dark:text-gof-300'"
          :class="[
            'text-sm font-bold transition-colors',
            mode === 'timeline'
              ? 'text-primary-700 dark:text-primary-400'
              : 'text-zinc-800 dark:text-zinc-100 hover:text-primary-600 dark:hover:text-primary-400'
          ]"
        >
          장소 동기화
        </IconText>
        <span
          v-if="mode === 'timeline'"
          class="text-xs font-semibold text-primary-700 dark:text-primary-400 tabular-nums shrink-0"
        >
          {{ currentList.length }}건
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <UButton
          :color="mode === 'timeline' ? 'primary' : 'neutral'"
          :variant="mode === 'timeline' ? 'solid' : 'soft'"
          size="xs"
          class="h-7 flex-1 justify-center"
          icon="i-lucide-satellite"
          :loading="isSyncingRelay"
          title="새로 쌓인 GPS 좌표를 동기화합니다"
          @click="triggerRelaySync()"
        >
          GPS 동기화
        </UButton>

        <UDropdownMenu :items="timelineSyncMenuItems">
          <UButton
            color="neutral"
            variant="outline"
            size="xs"
            class="h-7 w-7 justify-center shrink-0"
            icon="i-lucide-ellipsis-vertical"
            square
            aria-label="추가 GPS 동기화"
            title="날짜별 GPS · 전체 재동기화 · 저장소 타임라인"
          />
        </UDropdownMenu>
      </div>

      <p class="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
        GPS 이동 좌표와 저장소 타임라인을 동기화합니다.
      </p>
    </section>

    <!-- 2. 메시지 · 지출 동기화 -->
    <section class="py-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <IconText
          :as="NuxtLink"
          to="/activity/messages"
          icon="i-lucide-message-circle"
          :icon-class="mode === 'messages' ? 'text-primary-600 dark:text-primary-400' : 'text-gof-600 dark:text-gof-300'"
          :class="[
            'text-sm font-bold transition-colors',
            mode === 'messages'
              ? 'text-primary-700 dark:text-primary-400'
              : 'text-zinc-800 dark:text-zinc-100 hover:text-primary-600 dark:hover:text-primary-400'
          ]"
        >
          메시지 · 지출 동기화
        </IconText>
        <span
          v-if="mode === 'messages'"
          class="text-xs font-semibold text-primary-700 dark:text-primary-400 tabular-nums shrink-0"
        >
          {{ currentList.length }}건
        </span>
      </div>

      <UButton
        :color="mode === 'messages' ? 'primary' : 'neutral'"
        :variant="mode === 'messages' ? 'solid' : 'soft'"
        size="xs"
        class="h-7 w-full justify-center"
        icon="i-lucide-cloud-download"
        :loading="isSyncingExpenseRelay"
        title="OCI 24시 중계기에 쌓인 카드/Pay 결제 푸시 내역을 동기화합니다"
        @click="triggerExpenseRelaySync"
      >
        결제 동기화
      </UButton>

      <div v-if="mode === 'messages'" class="space-y-1 text-xs pt-0.5">
        <div class="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
          <span>총 지출</span>
          <strong class="font-mono text-amber-700 dark:text-amber-300">{{ messageSummary.totalExpense.toLocaleString() }}원</strong>
        </div>
        <div class="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
          <span>출처 분포</span>
          <span class="font-medium text-zinc-700 dark:text-zinc-200">
            WA {{ messageSummary.whatsappCount }} · 결제 {{ messageSummary.cardCount }} · 수동 {{ messageSummary.manualCount }}
          </span>
        </div>
      </div>

      <p v-else class="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
        WhatsApp 메시지와 카드/Pay 결제 푸시를 동기화합니다.
      </p>
    </section>

    <!-- 3. 웹 브라우징 동기화 -->
    <section class="pt-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <IconText
          :as="NuxtLink"
          to="/activity/browse"
          icon="i-lucide-globe"
          :icon-class="mode === 'browse' ? 'text-primary-600 dark:text-primary-400' : 'text-gof-600 dark:text-gof-300'"
          :class="[
            'text-sm font-bold transition-colors',
            mode === 'browse'
              ? 'text-primary-700 dark:text-primary-400'
              : 'text-zinc-800 dark:text-zinc-100 hover:text-primary-600 dark:hover:text-primary-400'
          ]"
        >
          브라우저 동기화
        </IconText>
        <span
          v-if="mode === 'browse'"
          class="text-xs font-semibold text-primary-700 dark:text-primary-400 tabular-nums shrink-0"
        >
          {{ currentList.length }}건
        </span>
      </div>

      <UButton
        :color="mode === 'browse' ? 'primary' : 'neutral'"
        :variant="mode === 'browse' ? 'solid' : 'soft'"
        size="xs"
        class="h-7 w-full justify-center"
        icon="i-lucide-refresh-cw"
        :loading="isSyncingChrome"
        :title="`상단 선택 날짜(${sharedDate})의 Chrome 방문 기록을 동기화합니다`"
        @click="triggerChromeSync"
      >
        웹 기록 동기화
      </UButton>

      <p class="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
        선택 날짜({{ sharedDate }})의 Chrome 방문 기록을 동기화합니다.
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { NuxtLink } from '#components';
import { ACTIVITY_WORKSPACE_KEY } from '~/utils/activityWorkspaceContext';

const ctx = inject(ACTIVITY_WORKSPACE_KEY);
if (!ctx) {
  throw new Error('ActivityWorkspaceLeft는 ActivityWorkspace 내부에서 사용해야 합니다.');
}

const {
  mode,
  sharedDate,
  data,
  currentList,
  messageSummary,
  selectedUserId,
  showAllDates,
  sortOrder,
  isSyncingRelay,
  isSyncingChrome,
  isSyncingExpenseRelay,
  timelineSyncMenuItems,
  triggerRelaySync,
  triggerChromeSync,
  triggerExpenseRelaySync,
  toggleAllDates,
  toggleSortOrder
} = ctx;
</script>
