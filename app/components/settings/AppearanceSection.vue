<template>
  <GBlockSection
    :title="$t('settings.appearance.title')"
    :tooltip="$t('settings.appearance.description')"
    icon="i-lucide-palette"
    variant="plain"
    divided
    :actions="headerActions"
    :ui="{ title: 'text-xl' }"
  >
    <!-- 1) 이동 구간 강조 색상 -->
    <!-- <div class="w-full space-y-3 py-4" /> -->
    <div class="pb-4">
      <GBlockSettingRow
        :label="$t('settings.appearance.activityColorLabel')"
        :tooltip="$t('settings.appearance.activityColorDesc')"
        icon="i-lucide-swatch-book"
        :ui="{ label: 'text-base', root: 'pt-10' }"
      >
        <ColorSwatchPicker
          v-model="selectedActivityColor"
          :items="activityColorItems"
          :aria-label="$t('settings.appearance.activityColorLabel')"
          variant="list"
        />
      </GBlockSettingRow>

      <!-- 실시간 미리보기 바 (개인 색상 × 모양 구분: 출발/도착 사각형 · 장소 원형 · 이동 마름모) -->
      <div class="rounded-lg border border-default bg-muted/50 p-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-3">
          <span class="text-[11px] text-muted font-medium">{{ $t('settings.appearance.previewLabel') }}</span>

          <!-- 출발/도착: 둥근 사각형 -->
          <span class="inline-flex items-center gap-1.5 text-[11px] text-default font-medium">
            <span
              class="size-6 rounded-md inline-flex items-center justify-center text-white text-[11px] font-bold shadow-xs"
              :style="{ backgroundColor: activityTheme.currentColor.value.color }"
            >
              1
            </span>
            <span>{{ $t('settings.appearance.previewStartEnd') }}</span>
          </span>

          <!-- 장소: 원형 (체류 시간별 연함 → 진함 미리보기) -->
          <span class="inline-flex items-center gap-1.5 text-[11px] text-default font-medium">
            <span class="inline-flex items-center -space-x-1">
              <span
                class="size-6 rounded-full inline-flex items-center justify-center text-white text-[10px] font-bold shadow-xs ring-2 ring-default"
                :style="{ backgroundColor: shadeHexColor(activityTheme.currentColor.value.color, 0.42) }"
              >
                2
              </span>
              <span
                class="size-6 rounded-full inline-flex items-center justify-center text-white text-[10px] font-bold shadow-xs ring-2 ring-default"
                :style="{ backgroundColor: activityTheme.currentColor.value.color }"
              >
                3
              </span>
              <span
                class="size-6 rounded-full inline-flex items-center justify-center text-white text-[10px] font-bold shadow-xs ring-2 ring-default"
                :style="{ backgroundColor: shadeHexColor(activityTheme.currentColor.value.color, -0.26) }"
              >
                4
              </span>
            </span>
            <span>{{ $t('settings.appearance.previewPlace') }}</span>
          </span>

          <!-- 이동: 목록 수단 아이콘 (지도에는 경로선으로만 표시) -->
          <span class="inline-flex items-center gap-1.5 text-[11px] text-default font-medium">
            <span class="size-6 inline-flex items-center justify-center">
              <span
                class="size-5 rounded-sm rotate-45 inline-flex items-center justify-center text-white shadow-xs"
                :style="{ backgroundColor: activityTheme.currentColor.value.color }"
              >
                <UIcon name="i-lucide-car" class="-rotate-45 size-3" />
              </span>
            </span>
            <span>{{ $t('settings.appearance.previewMove') }}</span>
          </span>

          <GIconText
            icon="i-lucide-user"
            icon-class="text-[10px]"
            :truncate="false"
            class="text-[10px] font-bold px-2 py-0.5 rounded text-white gap-1 shadow-xs"
            :style="{ backgroundColor: activityTheme.currentColor.value.color }"
          >
            {{ $t('settings.appearance.previewSample') }}
          </GIconText>
        </div>

        <UBadge color="success" variant="subtle" size="sm">
          {{ $t('settings.appearance.wcagBadge') }}
        </UBadge>
      </div>
    </div>

    <!-- 2) 다크 모드 / 라이트 모드 테마 선택 -->
    <GBlockSettingRow
      :label="$t('settings.appearance.colorModeLabel')"
      icon="i-lucide-sun-moon"
      :ui="{ label: 'text-base', root: 'py-10' }"
    >
      <URadioGroup
        v-model="colorMode.preference"
        :items="colorModeItems"
        variant="card"
        indicator="hidden"
        orientation="horizontal"
        color="primary"
        size="sm"
        :ui="optionRadioUi"
      />
    </GBlockSettingRow>

    <!-- 3) 표시 언어 선택 (nuxtbase @nuxtjs/i18n 연동) -->
    <GBlockSettingRow
      :label="$t('settings.appearance.languageTitle')"
      :tooltip="$t('settings.appearance.languageDesc')"
      icon="i-lucide-languages"

      :ui="{ label: 'text-base', root: 'py-10' }"
    >
      <URadioGroup
        v-model="selectedLocale"
        :items="localeItems"
        variant="card"
        indicator="hidden"
        orientation="horizontal"
        color="primary"
        size="sm"
        :ui="optionRadioUi"
      />
    </GBlockSettingRow>
  </GBlockSection>
</template>

<script setup lang="ts">
import type { RadioGroupItem } from '@nuxt/ui'
import { shadeHexColor } from '~/utils/nodeColor'

const deviceColor = defineModel<string>('deviceColor', { default: '#4f46e5' })

const props = defineProps<{
  isSaving?: boolean
}>()

const emit = defineEmits<{
  save: []
}>()

const activityTheme = useActivityTheme()
const notify = useNotify()
const colorMode = useColorMode()
const { t, locale, locales, setLocale } = useI18n()

const headerActions = computed(() => [
  {
    label: t('settings.appearance.saveButton'),
    color: 'primary' as const,
    icon: 'i-lucide-check',
    loading: props.isSaving,
    onClick: () => emit('save')
  }
])

const optionRadioUi = {
  fieldset: 'flex flex-wrap gap-2',
  item: 'px-3 py-2 cursor-pointer',
  container: 'sr-only',
  wrapper: 'flex flex-row items-center gap-1.5 w-auto',
  icon: 'size-4'
}

const selectedActivityColor = computed({
  get: () => activityTheme.selectedColorId.value,
  set: (id: string) => {
    activityTheme.setColor(id).catch(err => notify.fromError(err))
    const preset = activityTheme.presets.find(p => p.id === id)
    if (preset) {
      deviceColor.value = preset.color
    }
  }
})

const activityColorItems = computed(() =>
  activityTheme.presets.map(preset => ({
    value: preset.id,
    color: preset.color,
    label: t(`settings.appearance.colors.${preset.id}`)
  }))
)

const colorModeItems = computed<RadioGroupItem[]>(() => [
  { value: 'system', label: t('settings.appearance.colorModeSystem'), icon: 'i-lucide-monitor' },
  { value: 'light', label: t('settings.appearance.colorModeLight'), icon: 'i-lucide-sun' },
  { value: 'dark', label: t('settings.appearance.colorModeDark'), icon: 'i-lucide-moon' }
])

const LOCALE_FLAGS: Record<string, string> = {
  ko: '🇰🇷',
  en: '🇺🇸'
}

const selectedLocale = computed({
  get: () => locale.value,
  set: (code: string) => setLocale(code as typeof locale.value)
})

const localeItems = computed<RadioGroupItem[]>(() =>
  locales.value.map((item) => {
    const flag = LOCALE_FLAGS[item.code]
    const name = item.name ?? item.code
    return {
      value: item.code,
      label: flag ? `${flag} ${name}` : name
    }
  })
)
</script>
