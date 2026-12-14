<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
          <UIcon name="i-lucide-palette" class="text-gof-600 dark:text-gof-300" />
          <span>화면 및 테마 설정 (Appearance)</span>
        </h2>
        <p class="text-xs text-zinc-500 mt-0.5">
          타임라인 이동 구간(Activity)의 강조 색상 및 앱 전체 다크/라이트 테마를 변경합니다.
        </p>
      </div>

      <UButton
        color="primary"
        size="sm"
        icon="i-lucide-check"
        :loading="isSaving"
        @click="emit('save')"
      >
        설정 저장
      </UButton>
    </div>

    <div class="pb-6 border-b border-zinc-200 dark:border-zinc-800 last:border-b-0 space-y-5">
      <!-- 1) 이동 구간 노드 색상 선택 -->
      <div>
        <label class="block font-semibold text-xs text-zinc-700 dark:text-zinc-200 mb-1">
          이동 구간(Activity) 노드 강조 색상
        </label>
        <p class="text-[11px] text-zinc-500 dark:text-zinc-400 mb-3">
          차량, 도보 등 이동 노드에 적용되는 고대비 색상을 선택하세요.
        </p>

        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
          <button
            v-for="preset in activityTheme.presets"
            :key="preset.id"
            type="button"
            :class="[
              'flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-all text-center cursor-pointer',
              activityTheme.selectedColorId.value === preset.id
                ? 'border-zinc-900 dark:border-white ring-2 ring-zinc-900/10 dark:ring-white/20 bg-zinc-50 dark:bg-zinc-800'
                : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
            ]"
            @click="activityTheme.setColor(preset.id)"
          >
            <div
              class="w-7 h-7 rounded-full flex items-center justify-center text-white shadow-xs text-xs font-bold"
              :style="{ backgroundColor: preset.color }"
            >
              <UIcon v-if="activityTheme.selectedColorId.value === preset.id" name="i-lucide-check" class="text-xs stroke-[3]" />
            </div>
            <span class="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
              {{ preset.name.split(' ')[0] }}
            </span>
          </button>
        </div>

        <!-- 실시간 미리보기 바 -->
        <div class="mt-3.5 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">선택된 색상 적용 미리보기:</span>
            <div
              class="w-6 h-6 rounded-full flex items-center justify-center text-white text-[11px] font-bold shadow-xs"
              :style="{ backgroundColor: activityTheme.currentColor.value.color }"
            >
              3
            </div>
            <span
              class="text-[10px] font-extrabold px-1.5 py-0.5 rounded border inline-flex items-center gap-1"
              :style="{
                color: activityTheme.currentColor.value.color,
                borderColor: activityTheme.currentColor.value.color + '40',
                backgroundColor: activityTheme.currentColor.value.color + '15'
              }"
            >
              <UIcon name="i-lucide-car" class="text-xs" />
              노드 #3 · 차량 41분
            </span>
          </div>
          <span class="text-[10px] font-medium text-primary-700 dark:text-primary-400 bg-primary-50 dark:bg-primary-950/60 px-2 py-0.5 rounded-md border border-primary-200 dark:border-primary-800">
            WCAG AA 기준 준수 (대조비 4.5:1+)
          </span>
        </div>
      </div>

      <!-- 2) 다크 모드 / 라이트 모드 테마 선택 -->
      <div class="pt-4 border-t border-zinc-100 dark:border-zinc-800">
        <label class="block font-semibold text-xs text-zinc-700 dark:text-zinc-200 mb-2">
          앱 화면 테마 (Color Mode)
        </label>
        <div class="flex items-center gap-2">
          <UButton
            :color="colorMode.preference === 'system' ? 'primary' : 'neutral'"
            :variant="colorMode.preference === 'system' ? 'solid' : 'outline'"
            size="sm"
            icon="i-lucide-monitor"
            @click="colorMode.preference = 'system'"
          >
            시스템 설정
          </UButton>
          <UButton
            :color="colorMode.preference === 'light' ? 'primary' : 'neutral'"
            :variant="colorMode.preference === 'light' ? 'solid' : 'outline'"
            size="sm"
            icon="i-lucide-sun"
            @click="colorMode.preference = 'light'"
          >
            라이트 모드
          </UButton>
          <UButton
            :color="colorMode.preference === 'dark' ? 'primary' : 'neutral'"
            :variant="colorMode.preference === 'dark' ? 'solid' : 'outline'"
            size="sm"
            icon="i-lucide-moon"
            @click="colorMode.preference = 'dark'"
          >
            다크 모드
          </UButton>
        </div>
      </div>

      <!-- 3) 표시 언어 선택 (nuxtbase @nuxtjs/i18n 연동) -->
      <div class="pt-4 border-t border-zinc-100 dark:border-zinc-800">
        <label class="block font-semibold text-xs text-zinc-700 dark:text-zinc-200 mb-1">
          {{ $t('appearance.languageTitle') }}
        </label>
        <p class="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2.5">
          {{ $t('appearance.languageDesc') }}
        </p>
        <div class="flex items-center gap-2">
          <UButton
            v-for="item in localeOptions"
            :key="item.code"
            :color="locale === item.code ? 'primary' : 'neutral'"
            :variant="locale === item.code ? 'solid' : 'outline'"
            size="sm"
            icon="i-lucide-languages"
            @click="setLocale(item.code)"
          >
            {{ item.name }}
          </UButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  isSaving?: boolean
}>()

const emit = defineEmits<{
  (e: 'save'): void
}>()

const activityTheme = useActivityTheme()
const colorMode = useColorMode()
const { locale, locales, setLocale } = useI18n()

const localeOptions = computed(() =>
  locales.value.map(item => ({
    code: item.code,
    name: item.name ?? item.code
  }))
)
</script>
