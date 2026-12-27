<template>
  <UContainer as="section" class="max-w-6xl mx-auto p-3 lg:p-6 space-y-6">
    <!-- 상단 헤더 & 기간 선택 -->
    <GBlockSectionHeader
      :title="$t('dashboard.title')"
      :tooltip="$t('dashboard.description')"
      icon="i-lucide-layout-dashboard"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <div class="flex items-center gap-2 flex-wrap">
          <UTabs
            v-model="selectedDays"
            :items="rangeTabItems"
            :content="false"
            size="xs"
            variant="pill"
          />
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-refresh-cw"
            :loading="pending"
            :aria-label="$t('dashboard.refresh')"
            @click="refresh()"
          />
        </div>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <GLoading
      v-if="pending && !data"
      variant="block"
      :label="$t('dashboard.loading')"
      class="py-16"
    />

    <template v-else-if="data">
      <!-- 1. 핵심 KPI 요약 (4열) -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <article
          v-for="card in kpiCards"
          :key="card.key"
          class="rounded-xl border border-default bg-default p-3.5 flex flex-col gap-1.5 min-w-0"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs text-muted truncate">{{ card.label }}</span>
            <UIcon :name="card.icon" class="size-4 text-primary shrink-0" />
          </div>
          <strong class="text-xl lg:text-2xl font-extrabold text-highlighted tabular-nums truncate">
            {{ card.value }}
          </strong>
          <p class="text-[11px] text-muted truncate">
            {{ card.sub }}
          </p>
        </article>
      </div>

      <!-- 2. 일별 방문 · 지출 추이 차트 (Nuxt UI UChart) -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GBlockSection
          variant="card"
          as="h2"
          :title="$t('dashboard.charts.visitsTitle')"
          :tooltip="$t('dashboard.charts.visitsTooltip')"
          icon="i-lucide-map-pin"
          icon-class="text-primary"
          :ui="{ body: 'pt-2' }"
        >
          <UChart
            v-if="hasVisits"
            type="bar"
            :data="data.dailySeries"
            index="label"
            :categories="visitChartCategories"
            :height="240"
            :legend="false"
            :format="formatCount"
            :aria-label="$t('dashboard.charts.visitsTitle')"
            class="w-full"
          />
          <p v-else class="py-12 text-center text-xs text-muted">
            {{ $t('dashboard.empty.visits') }}
          </p>
        </GBlockSection>

        <GBlockSection
          variant="card"
          as="h2"
          :title="$t('dashboard.charts.expenseTitle')"
          :tooltip="$t('dashboard.charts.expenseTooltip')"
          icon="i-lucide-wallet"
          icon-class="text-primary"
          :ui="{ body: 'pt-2' }"
        >
          <UChart
            v-if="hasExpenses"
            type="area"
            curve="monotone"
            :data="data.dailySeries"
            index="label"
            :categories="expenseChartCategories"
            :height="240"
            :legend="false"
            :format="formatCurrency"
            :aria-label="$t('dashboard.charts.expenseTitle')"
            class="w-full"
          />
          <p v-else class="py-12 text-center text-xs text-muted">
            {{ $t('dashboard.empty.expenses') }}
          </p>
        </GBlockSection>
      </div>

      <!-- 3. 자주 방문한 장소 & 지출 카테고리 분포 -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GBlockSection
          variant="card"
          as="h2"
          :title="$t('dashboard.topPlaces.title')"
          icon="i-lucide-award"
          icon-class="text-primary"
          :ui="{ body: 'text-xs' }"
        >
          <template #actions>
            <UButton
              to="/activity/location"
              size="xs"
              color="neutral"
              variant="ghost"
              trailing-icon="i-lucide-arrow-right"
            >
              {{ $t('dashboard.viewAll') }}
            </UButton>
          </template>

          <ul v-if="data.topPlaces.length > 0" class="space-y-2.5">
            <li
              v-for="(place, idx) in data.topPlaces"
              :key="place.title"
              class="space-y-1"
            >
              <div class="flex items-center justify-between gap-2 min-w-0">
                <button
                  type="button"
                  class="flex items-center gap-2 min-w-0 text-left hover:text-primary transition-colors cursor-pointer"
                  @click="goToDate(place.lastDate)"
                >
                  <span class="w-4 text-[11px] font-mono text-muted shrink-0">{{ idx + 1 }}</span>
                  <span class="font-medium text-highlighted truncate">{{ place.title }}</span>
                </button>
                <div class="flex items-center gap-2 shrink-0 tabular-nums">
                  <span class="text-[11px] text-muted">{{ place.lastDate }}</span>
                  <UBadge color="primary" variant="subtle" size="xs">
                    {{ $t('dashboard.topPlaces.count', { count: place.count }) }}
                  </UBadge>
                </div>
              </div>
              <UProgress
                :model-value="place.count"
                :max="maxPlaceCount"
                size="xs"
                color="primary"
              />
            </li>
          </ul>
          <p v-else class="py-8 text-center text-muted">
            {{ $t('dashboard.empty.places') }}
          </p>
        </GBlockSection>

        <GBlockSection
          variant="card"
          as="h2"
          :title="$t('dashboard.expenseCategory.title')"
          icon="i-lucide-pie-chart"
          icon-class="text-primary"
          :ui="{ body: 'text-xs' }"
        >
          <template #actions>
            <UButton
              to="/activity/messages"
              size="xs"
              color="neutral"
              variant="ghost"
              trailing-icon="i-lucide-arrow-right"
            >
              {{ $t('dashboard.viewAll') }}
            </UButton>
          </template>

          <div v-if="data.expenseByCategory.length > 0" class="grid grid-cols-1 lg:grid-cols-[180px_1fr] gap-4 items-center">
            <UChart
              type="donut"
              :data="data.expenseByCategory"
              index="category"
              :categories="donutCategories"
              :height="170"
              :legend="false"
              :format="formatCurrency"
              :aria-label="$t('dashboard.expenseCategory.title')"
            />
            <ul class="divide-y divide-default">
              <li
                v-for="cat in data.expenseByCategory"
                :key="cat.category"
                class="py-1.5 flex items-center justify-between gap-2"
              >
                <span class="font-medium text-default truncate">
                  {{ cat.category }}
                  <span class="text-[11px] text-muted ml-1">({{ cat.count }})</span>
                </span>
                <strong class="font-semibold text-highlighted tabular-nums shrink-0">
                  {{ formatCurrency(cat.amount) }}
                </strong>
              </li>
            </ul>
          </div>
          <p v-else class="py-8 text-center text-muted">
            {{ $t('dashboard.empty.expenses') }}
          </p>
        </GBlockSection>
      </div>

      <!-- 4. 최근 활동 타임라인 -->
      <GBlockSection
        variant="card"
        as="h2"
        :title="$t('dashboard.recent.title')"
        icon="i-lucide-clock"
        icon-class="text-primary"
        :ui="{ body: 'text-xs' }"
      >
        <template #actions>
          <UButton
            to="/calendar"
            size="xs"
            color="neutral"
            variant="ghost"
            trailing-icon="i-lucide-arrow-right"
          >
            {{ $t('menu.calendar') }}
          </UButton>
        </template>

        <ul v-if="data.recentActivities.length > 0" class="divide-y divide-default">
          <li
            v-for="item in data.recentActivities"
            :key="item.id"
            class="py-2 flex items-center justify-between gap-3 hover:bg-muted/40 rounded-md px-1.5 -mx-1.5 transition-colors cursor-pointer"
            @click="goToDate(item.date)"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <UIcon :name="activityIcon(item.category)" class="size-4 text-primary shrink-0" />
              <div class="min-w-0">
                <p class="font-medium text-highlighted truncate">
                  {{ item.title || $t('dashboard.recent.untitled') }}
                </p>
                <p class="text-[11px] text-muted tabular-nums">
                  {{ item.date }} · {{ formatTime(item.timestamp) }}
                </p>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <strong v-if="item.amount" class="font-semibold text-default tabular-nums">
                {{ formatCurrency(item.amount) }}
              </strong>
              <UBadge color="neutral" variant="subtle" size="xs">
                {{ item.category }}
              </UBadge>
            </div>
          </li>
        </ul>
        <p v-else class="py-8 text-center text-muted">
          {{ $t('dashboard.empty.recent') }}
        </p>
      </GBlockSection>
    </template>
  </UContainer>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import type { DashboardApiResponse } from '#shared/types/domain'

definePageMeta({
  auth: true,
  panels: {
    left: false,
    right: false
  }
})

const { t } = useI18n()
const f = useFormat()
const router = useRouter()
const { setDate } = useSelectedDate()
const { syncVersion } = useActivitySync()

const selectedDays = ref('30')
const rangeTabItems = computed(() => [
  { label: t('dashboard.range.d7'), value: '7' },
  { label: t('dashboard.range.d30'), value: '30' },
  { label: t('dashboard.range.d90'), value: '90' }
])

const queryParams = computed(() => ({ days: Number(selectedDays.value) }))
const { data, pending, refresh } = useLazyFetch<DashboardApiResponse>('/api/dashboard', {
  query: queryParams,
  watch: [queryParams]
})

watch(syncVersion, () => {
  refresh()
})

const formatCurrency = (val: number) => `${Math.round(val).toLocaleString()}원`
const formatCount = (val: number) => `${Math.round(val)}`
const formatTime = (ts: string) => dayjs(ts).format('HH:mm')

const kpiCards = computed(() => {
  const kpi = data.value?.kpi
  if (!kpi) return []
  return [
    {
      key: 'visits',
      label: t('dashboard.kpi.visits'),
      icon: 'i-lucide-map-pin',
      value: t('dashboard.kpi.visitsValue', { count: f.number(kpi.visitCount) }),
      sub: t('dashboard.kpi.uniquePlaces', { count: f.number(kpi.uniquePlaces) })
    },
    {
      key: 'expense',
      label: t('dashboard.kpi.expense'),
      icon: 'i-lucide-wallet',
      value: formatCurrency(kpi.totalExpense),
      sub: t('dashboard.kpi.rangeDays', { days: data.value?.range.days ?? 30 })
    },
    {
      key: 'diary',
      label: t('dashboard.kpi.diary'),
      icon: 'i-lucide-book-open',
      value: t('dashboard.kpi.diaryValue', { count: f.number(kpi.diaryCount) }),
      sub: t('dashboard.kpi.diaryStreak', { count: f.number(kpi.diaryStreak) })
    },
    {
      key: 'media',
      label: t('dashboard.kpi.media'),
      icon: 'i-lucide-images',
      value: t('dashboard.kpi.mediaValue', { photos: f.number(kpi.photoCount), memos: f.number(kpi.memoCount) }),
      sub: kpi.maxAltitude !== null
        ? t('dashboard.kpi.maxAltitude', { alt: f.number(kpi.maxAltitude) })
        : t('dashboard.kpi.gpsPoints', { count: f.number(kpi.gpsPointCount) })
    }
  ]
})

const hasVisits = computed(() => (data.value?.dailySeries || []).some(d => d.visits > 0))
const hasExpenses = computed(() => (data.value?.dailySeries || []).some(d => d.expense > 0))
const maxPlaceCount = computed(() => Math.max(1, ...(data.value?.topPlaces || []).map(p => p.count)))

const visitChartCategories = computed(() => [
  { key: 'visits', label: t('dashboard.charts.visitsSeries'), color: 'primary' }
])
const expenseChartCategories = computed(() => [
  { key: 'expense', label: t('dashboard.charts.expenseSeries'), color: 'secondary' }
])
const donutCategories = computed(() => [
  { key: 'amount', label: t('dashboard.charts.expenseSeries') }
])

const activityIcon = (category: string) => {
  if (category === 'location') return 'i-lucide-map-pin'
  if (category === 'expense' || category === 'meal') return 'i-lucide-credit-card'
  if (category === 'memo' || category === 'message') return 'i-lucide-message-square-text'
  return 'i-lucide-activity'
}

const goToDate = (date: string) => {
  setDate(date)
  router.push(`/diary?date=${date}`)
}
</script>
