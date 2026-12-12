<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
      <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
        <UIcon name="i-lucide-download" class="text-primary-500" />
        <span>MD 내보내기 (Markdown Export)</span>
      </h2>
      <p class="text-xs text-slate-500 mt-0.5">
        저장된 모든 일기와 타임라인 기록을 Obsidian 호환 Markdown(.md) 파일 묶음(ZIP)으로 내려받습니다.
      </p>
    </div>

    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/70 dark:border-slate-800">
        <div class="space-y-1">
          <p class="text-sm font-bold text-slate-800 dark:text-slate-100">전체 일기 Markdown ZIP 다운로드</p>
          <p class="text-slate-500 dark:text-slate-400 text-xs">
            각 날짜별 <code>YYYY-MM-DD.md</code> 파일에 YAML Frontmatter(날짜, 장소, 총 지출 등)와 일기 본문을 포함해 압축합니다.
          </p>
        </div>

        <UButton
          size="md"
          color="primary"
          variant="solid"
          icon="i-lucide-download"
          :loading="isExporting"
          @click="exportMarkdownAll"
        >
          MD 내보내기 (.zip)
        </UButton>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
        <div class="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 space-y-1">
          <p class="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-file-text" class="text-primary-500" />
            <span>Obsidian 바로 호환</span>
          </p>
          <p class="text-slate-500 dark:text-slate-400">
            ZIP 압축을 풀어 Obsidian Vault 폴더에 넣으면 Frontmatter 속성과 본문이 그대로 인식됩니다.
          </p>
        </div>

        <div class="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 space-y-1">
          <p class="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-calendar-check" class="text-emerald-500" />
            <span>날짜별 개별 파일</span>
          </p>
          <p class="text-slate-500 dark:text-slate-400">
            기록이 존재하는 모든 날짜가 <code>YYYY-MM-DD.md</code> 규칙으로 정리되어 백업·검색이 쉽습니다.
          </p>
        </div>

        <div class="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 space-y-1">
          <p class="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-shield-check" class="text-indigo-500" />
            <span>UTF-8 순수 텍스트</span>
          </p>
          <p class="text-slate-500 dark:text-slate-400">
            특정 플랫폼에 종속되지 않는 표준 Markdown 형식으로 로컬 영구 소장이 가능합니다.
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
const { isExporting, exportMarkdownAll } = useMarkdownExport();
</script>
