<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-zinc-200 dark:border-zinc-800">
      <h2 class="text-lg font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
        <UIcon name="i-lucide-database" class="text-gof-600 dark:text-gof-300" />
        <span>데이터베이스 · 스토리지 & 백업</span>
      </h2>
      <p class="text-xs text-zinc-500 mt-0.5">
        Turso(libSQL) 클라우드 DB 또는 로컬 SQLite, 그리고 S3/R2 클라우드 사진 스토리지 연결 상태를 확인합니다.
      </p>
    </div>

    <div class="pb-6 border-b border-zinc-200 dark:border-zinc-800 last:border-b-0 space-y-4 text-xs">
      <div class="flex items-center justify-between p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800">
        <div>
          <p class="font-semibold text-zinc-700 dark:text-zinc-200">
            데이터베이스 연결 대상
          </p>
          <p class="font-mono text-zinc-500 dark:text-zinc-400 text-[11px] mt-0.5">
            {{ runtimeInfo?.dbTargetLabel || './data/lifelog.db (Local libSQL)' }}
          </p>
        </div>
        <span class="px-2.5 py-1 text-[10px] font-bold rounded-lg bg-primary-100 dark:bg-primary-900/60 text-primary-700 dark:text-primary-300">
          {{ runtimeInfo?.isCloudDb ? 'Turso Cloud 연결됨' : '로컬 libSQL 연결됨' }}
        </span>
      </div>

      <div class="flex items-center justify-between p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800">
        <div>
          <p class="font-semibold text-zinc-700 dark:text-zinc-200">
            클라우드 사진 스토리지 (S3 / R2 / OCI Object Storage)
          </p>
          <p class="font-mono text-zinc-500 dark:text-zinc-400 text-[11px] mt-0.5">
            {{ runtimeInfo?.s3Configured ? `버킷: ${runtimeInfo.s3Bucket} (Pre-signed 직접 업로드 활성화)` : '미설정 (로컬 디스크 ./data/uploads/photos 사용)' }}
          </p>
        </div>
        <span
          :class="[
            'px-2.5 py-1 text-[10px] font-bold rounded-lg',
            runtimeInfo?.s3Configured
              ? 'bg-primary-100 dark:bg-primary-900/60 text-primary-700 dark:text-primary-300'
              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
          ]"
        >
          {{ runtimeInfo?.s3Configured ? 'S3/R2 활성' : '로컬 저장 모드' }}
        </span>
      </div>

      <div class="flex items-center justify-between p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800">
        <div>
          <p class="font-semibold text-zinc-700 dark:text-zinc-200">
            Obsidian 호환 Markdown 내보내기
          </p>
          <p class="text-zinc-500 dark:text-zinc-400 text-[11px] mt-0.5">
            DB의 모든 일기를 Frontmatter(시간, 장소, 지출)가 포함된 개별 .md 파일들로 다운로드합니다.
          </p>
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
import type { RuntimeInfoState } from '#shared/types/domain'

defineProps<{
  runtimeInfo?: RuntimeInfoState
}>()

const { isExporting, exportMarkdownAll } = useMarkdownExport()
</script>
