<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
      <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
        <UIcon name="i-lucide-database" class="text-purple-500" />
        <span>로컬 SQLite 데이터베이스 & 백업</span>
      </h2>
      <p class="text-xs text-slate-500 mt-0.5">
        모든 일기와 타임라인 메타데이터는 로컬 PC 내 단일 SQLite 파일에 안전하게 보관됩니다.
      </p>
    </div>

    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4 text-xs">
      <div class="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/70 dark:border-slate-800">
        <div>
          <p class="font-semibold text-slate-700 dark:text-slate-200">SQLite DB 파일 경로</p>
          <p class="font-mono text-slate-400 text-[11px] mt-0.5">./data/lifelog.db</p>
        </div>
        <span class="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
          정상 연결됨 (WAL Mode)
        </span>
      </div>

      <div class="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/70 dark:border-slate-800">
        <div>
          <p class="font-semibold text-slate-700 dark:text-slate-200">Obsidian 호환 Markdown 내보내기</p>
          <p class="text-slate-400 text-[11px] mt-0.5">DB의 모든 일기를 Frontmatter(시간, 장소, 지출)가 포함된 개별 .md 파일들로 다운로드합니다.</p>
        </div>
        <UButton
          size="sm"
          color="primary"
          variant="subtle"
          icon="i-lucide-download"
          :loading="isExporting"
          @click="exportMarkdownAll"
        >
          전체 내보내기
        </UButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
const { isExporting, exportMarkdownAll } = useMarkdownExport();
</script>
