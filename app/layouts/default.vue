<template>
  <div class="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans antialiased">
    <!-- 상단 헤더 네비게이션 -->
    <header class="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md px-4 lg:px-8 py-3 transition-colors">
      <div class="max-w-7xl mx-auto flex items-center justify-between gap-4">
        <!-- 로고 & 서비스 이름 -->
        <div class="flex items-center gap-3">
          <NuxtLink to="/" class="flex items-center gap-2 group">
            <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-primary-500 to-amber-500 flex items-center justify-center text-white shadow-md shadow-indigo-500/20 group-hover:scale-105 transition-transform">
              <UIcon name="i-lucide-calendar-heart" class="text-xl" />
            </div>
            <div>
              <span class="font-bold text-lg tracking-tight bg-gradient-to-r from-indigo-600 to-violet-600 dark:from-indigo-400 dark:to-violet-400 bg-clip-text text-transparent">
                Lifelog Journal
              </span>
              <span class="ml-1.5 text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700">
                Local-First
              </span>
            </div>
          </NuxtLink>
        </div>

        <!-- 메뉴 및 유틸리티 -->
        <div class="flex items-center gap-2 sm:gap-3">
          <NuxtLink to="/">
            <UButton
              :variant="$route.path === '/' ? 'solid' : 'ghost'"
              color="primary"
              icon="i-lucide-book-open"
              size="sm"
            >
              <span class="hidden sm:inline">일기 & 타임라인</span>
            </UButton>
          </NuxtLink>

          <NuxtLink to="/calendar">
            <UButton
              :variant="$route.path === '/calendar' ? 'solid' : 'ghost'"
              color="neutral"
              icon="i-lucide-calendar-days"
              size="sm"
            >
              <span class="hidden sm:inline">캘린더</span>
            </UButton>
          </NuxtLink>

          <NuxtLink to="/activity">
            <UButton
              :variant="$route.path === '/activity' ? 'solid' : 'ghost'"
              color="neutral"
              icon="i-lucide-activity"
              size="sm"
            >
              <span class="hidden sm:inline">Activity</span>
            </UButton>
          </NuxtLink>

          <NuxtLink to="/doc">
            <UButton
              :variant="$route.path.startsWith('/doc') ? 'solid' : 'ghost'"
              color="neutral"
              icon="i-lucide-file-text"
              size="sm"
            >
              <span class="hidden sm:inline">문서</span>
            </UButton>
          </NuxtLink>

          <NuxtLink to="/settings">
            <UButton
              :variant="$route.path === '/settings' ? 'solid' : 'ghost'"
              color="neutral"
              icon="i-lucide-settings"
              size="sm"
            >
              <span class="hidden sm:inline">설정</span>
            </UButton>
          </NuxtLink>

          <!-- 마크다운 일괄 내보내기 버튼 -->
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-download"
            size="sm"
            @click="exportMarkdown"
            :loading="isExporting"
            title="모든 일기를 Obsidian 호환 Markdown(.md) 파일로 다운로드"
          >
            <span class="hidden md:inline">MD 내보내기</span>
          </UButton>

          <!-- 가족 계정 로그인 및 프로필 메뉴 -->
          <AuthUserMenu />

          <!-- 다크모드 토글 -->
          <UButton
            :icon="colorMode.value === 'dark' ? 'i-lucide-sun' : 'i-lucide-moon'"
            color="neutral"
            variant="ghost"
            size="sm"
            aria-label="Theme"
            @click="toggleColorMode"
          />
        </div>
      </div>
    </header>

    <!-- 메인 컨텐츠 영역 -->
    <main class="flex-1 w-full max-w-7xl mx-auto p-3 sm:p-4 lg:p-6">
      <slot />
    </main>

    <!-- 푸터 -->
    <footer class="border-t border-slate-200 dark:border-slate-800/80 py-4 px-4 text-center text-xs text-slate-400">
      <p>Local-First Lifelog & Markdown Journal | 로컬 SQLite에 안전하게 저장됩니다 (외부 전송 없음)</p>
    </footer>
  </div>
</template>

<script setup lang="ts">
const colorMode = useColorMode();
const isExporting = ref(false);

const toggleColorMode = () => {
  colorMode.preference = colorMode.value === 'dark' ? 'light' : 'dark';
};

const exportMarkdown = async () => {
  isExporting.value = true;
  try {
    const res = await $fetch<{ count: number; files: { filename: string; content: string }[] }>('/api/export/markdown');
    if (!res.files || res.files.length === 0) {
      alert('내보낼 일기가 없습니다.');
      return;
    }

    // 파일들을 순회하며 브라우저에서 다운로드 처리
    for (const f of res.files) {
      const blob = new Blob([f.content], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.filename;
      a.click();
      URL.revokeObjectURL(url);
    }
    alert(`총 ${res.count}개의 마크다운(.md) 파일이 다운로드되었습니다! (Obsidian 호환)`);
  } catch (err: any) {
    alert(`내보내기 중 오류 발생: ${err.message}`);
  } finally {
    isExporting.value = false;
  }
};
</script>
