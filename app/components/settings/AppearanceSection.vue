<template>
  <!-- 개인 색 · 테마 · 언어는 nuxtbase, 여기는 지도 표시 미리보기만 -->
  <GBlockAppearance
    :tooltip="$t('settings.appearance.description')"
    variant="plain"
    :locale-flags="{ ko: '🇰🇷', en: '🇺🇸' }"
    :ui="{ title: 'text-xl' }"
    :row-ui="{ label: 'text-base', root: 'py-6' }"
  >
    <template #preview="{ color }">
      <!-- 개인 색상 × 모양 구분: 출발/도착 사각형 · 장소 원형(체류 시간별 농도) · 이동 마름모 -->
      <div class="mt-3 rounded-lg border border-default bg-muted/50 p-3 flex flex-wrap items-center gap-3 text-[11px] font-medium text-default">
        <span class="text-muted">{{ $t('settings.appearance.previewLabel') }}</span>

        <span class="inline-flex items-center gap-1.5">
          <span
            class="size-6 rounded-md inline-flex items-center justify-center text-white font-bold shadow-xs"
            :style="{ backgroundColor: color }"
          >1</span>
          {{ $t('settings.appearance.previewStartEnd') }}
        </span>

        <span class="inline-flex items-center gap-1.5">
          <span class="inline-flex items-center -space-x-1">
            <span
              v-for="(shade, index) in [0.42, 0, -0.26]"
              :key="shade"
              class="size-6 rounded-full inline-flex items-center justify-center text-white text-[10px] font-bold shadow-xs ring-2 ring-default"
              :style="{ backgroundColor: shade ? shadeHexColor(color, shade) : color }"
            >{{ index + 2 }}</span>
          </span>
          {{ $t('settings.appearance.previewPlace') }}
        </span>

        <span class="inline-flex items-center gap-1.5">
          <span class="size-6 inline-flex items-center justify-center">
            <span
              class="size-5 rounded-sm rotate-45 inline-flex items-center justify-center text-white shadow-xs"
              :style="{ backgroundColor: color }"
            >
              <UIcon name="i-lucide-car" class="-rotate-45 size-3" />
            </span>
          </span>
          {{ $t('settings.appearance.previewMove') }}
        </span>

        <GIconText
          icon="i-lucide-user"
          :truncate="false"
          class="text-[10px] font-bold px-2 py-0.5 rounded text-white gap-1 shadow-xs"
          :style="{ backgroundColor: color }"
        >
          {{ $t('settings.appearance.previewSample') }}
        </GIconText>
      </div>
    </template>
  </GBlockAppearance>
</template>

<script setup lang="ts">
import { shadeHexColor } from '~/utils/nodeColor'
</script>
