<template>
  <GSection
    :title="$t('settings.appearance.title')"
    :tooltip="$t('settings.appearance.description')"
    icon="i-lucide-palette"
    variant="plain"
    divided
    :actions="headerActions"
    :ui="{ header: '[&_h2]:text-xl text-xl' }"
  >
    <GSection variant="plain" divided>
      <!-- 1) 이동 구간 강조 색상 -->
      <GSettingRow
        :label="$t('settings.appearance.activityColorLabel')"
        :tooltip="$t('settings.appearance.activityColorDesc')"
        icon="i-lucide-swatch-book"
        stacked
      >
        <div class="w-full space-y-3">
          <ColorSwatchPicker
            v-model="selectedActivityColor"
            :items="activityColorItems"
            :aria-label="$t('settings.appearance.activityColorLabel')"
            variant="card"
          />

          <!-- 실시간 미리보기 바 -->
          <div class="rounded-lg border border-default bg-muted/50 p-3 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="text-[11px] text-muted font-medium">{{ $t('settings.appearance.previewLabel') }}</span>
              <UBadge
                :style="{ backgroundColor: activityTheme.currentColor.value.color }"
                class="size-6 justify-center rounded-full text-white font-bold shadow-xs"
              >
                3
              </UBadge>
              <GIconText
                icon="i-lucide-car"
                icon-class="text-xs"
                :truncate="false"
                class="text-[10px] font-extrabold px-1.5 py-0.5 rounded border gap-1"
                :style="{
                  color: activityTheme.currentColor.value.color,
                  borderColor: activityTheme.currentColor.value.color + '40',
                  backgroundColor: activityTheme.currentColor.value.color + '15'
                }"
              >
                {{ $t('settings.appearance.previewSample') }}
              </GIconText>
            </div>

            <UBadge color="success" variant="subtle" size="sm">
              {{ $t('settings.appearance.wcagBadge') }}
            </UBadge>
          </div>
        </div>
      </GSettingRow>

      <!-- 2) 다크 모드 / 라이트 모드 테마 선택 -->
      <GSettingRow
        :label="$t('settings.appearance.colorModeLabel')"
        icon="i-lucide-sun-moon"
        stacked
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
      </GSettingRow>

      <!-- 3) 표시 언어 선택 (nuxtbase @nuxtjs/i18n 연동) -->
      <GSettingRow
        :label="$t('settings.appearance.languageTitle')"
        :tooltip="$t('settings.appearance.languageDesc')"
        icon="i-lucide-languages"
        stacked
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
      </GSettingRow>
    </GSection>
  </GSection>
</template>

<script setup lang="ts">
import type { RadioGroupItem } from '@nuxt/ui'

const props = defineProps<{
  isSaving?: boolean
}>()

const emit = defineEmits<{
  save: []
}>()

const activityTheme = useActivityTheme()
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
  set: (id: string) => activityTheme.setColor(id)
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
