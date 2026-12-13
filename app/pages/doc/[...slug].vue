<template>
  <div class="max-w-4xl mx-auto p-3 sm:p-5 lg:p-6">
    <!-- Left 패널: 2단계 문서 트리 사이드바 -->
    <ClientOnly>
      <Teleport v-if="leftTarget" :to="leftTarget">
        <div class="p-3 space-y-4">
        <!-- 문서 헤더 타이틀 -->
        <div class="flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800 pb-3">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-xl bg-gof-50 dark:bg-gof-900/70 text-gof-700 dark:text-gof-300 flex items-center justify-center">
              <UIcon name="i-lucide-book-open" class="text-base" />
            </div>
            <div>
              <h2 class="text-sm font-bold text-zinc-900 dark:text-zinc-100">Technical Docs</h2>
              <p class="text-[11px] text-zinc-500 dark:text-zinc-400">시스템 설계 & API 레퍼런스</p>
            </div>
          </div>
          <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
            v1.0
          </span>
        </div>

        <!-- 문서 검색 필터 입력창 -->
        <div class="relative">
          <UIcon name="i-lucide-search" class="absolute left-3 top-2.5 text-zinc-500 dark:text-zinc-400 text-xs" />
          <input
            type="text"
            v-model="searchQuery"
            placeholder="문서 제목 검색..."
            class="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700/80 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-primary-500 text-zinc-800 dark:text-zinc-200 placeholder-zinc-400"
          />
          <button
            v-if="searchQuery"
            @click="searchQuery = ''"
            class="absolute right-2.5 top-2.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-xs"
          >
            <UIcon name="i-lucide-x" class="text-xs" />
          </button>
        </div>

        <!-- 2단계 트리 네비게이션 목록 -->
        <nav class="space-y-4">
          <div
            v-for="group in filteredCategories"
            :key="group.key"
            class="space-y-1"
          >
            <!-- 1단계: 카테고리 헤더 (대분류 폴더) -->
            <button
              @click="group.isOpen = !group.isOpen"
              class="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-zinc-800 transition-colors group cursor-pointer"
            >
              <div class="flex items-center gap-2 truncate">
                <UIcon :name="group.icon" class="text-gof-500 dark:text-gof-400 text-sm shrink-0" />
                <span class="truncate">{{ group.title }}</span>
              </div>
              <div class="flex items-center gap-1 shrink-0 text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-600 dark:group-hover:text-zinc-200">
                <span class="text-[10px] px-1.5 py-0.2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-mono">
                  {{ group.items.length }}
                </span>
                <UIcon
                  :name="group.isOpen ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                  class="text-xs transition-transform"
                />
              </div>
            </button>

            <!-- 2단계: 카테고리 내부 문서 링크 목록 -->
            <div v-show="group.isOpen" class="pl-2 space-y-0.5 border-l-2 border-zinc-200/70 dark:border-zinc-800/80 ml-3 mt-1">
              <NuxtLink
                v-for="item in group.items"
                :key="item.id"
                :to="item.path"
                @click="isMobileMenuOpen = false"
                :class="[
                  'flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all',
                  isCurrentDoc(item.path)
                    ? 'bg-white dark:bg-zinc-900 text-primary-700 dark:text-primary-400 font-bold border-l-2 border-primary-500 -ml-[2px] shadow-2xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-white/60 dark:hover:bg-zinc-800/60'
                ]"
              >
                <UIcon
                  :name="isCurrentDoc(item.path) ? 'i-lucide-file-check' : 'i-lucide-file-text'"
                  :class="[
                    'text-xs shrink-0',
                    isCurrentDoc(item.path) ? 'text-primary-500' : 'text-zinc-500 dark:text-zinc-400'
                  ]"
                />
                <span class="truncate">{{ item.title }}</span>
              </NuxtLink>
            </div>
          </div>
        </nav>
      </div>
      </Teleport>
    </ClientOnly>

    <!-- Main 영역: 마크다운 문서 본문 -->
    <main class="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-8 shadow-sm">
        <!-- 상단 빵부스러기(Breadcrumb) 네비게이션 -->
        <div class="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 mb-4 flex-wrap">
          <NuxtLink to="/doc" class="hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors">
            기술 문서
          </NuxtLink>
          <UIcon name="i-lucide-chevron-right" class="text-[10px]" />
          <span class="font-medium text-zinc-600 dark:text-zinc-300">
            {{ currentCategoryTitle }}
          </span>
          <UIcon name="i-lucide-chevron-right" class="text-[10px]" />
          <span class="font-semibold text-primary-700 dark:text-primary-400">
            {{ page?.title }}
          </span>
        </div>

        <!-- 로딩 상태 -->
        <div v-if="pageStatus === 'pending'" class="py-16 text-center text-zinc-500 dark:text-zinc-400">
          <UIcon name="i-lucide-loader" class="animate-spin text-2xl mb-2" />
          <p class="text-xs font-medium">문서를 불러오는 중입니다...</p>
        </div>

        <!-- 404 상태 -->
        <div v-else-if="!page" class="py-16 text-center text-zinc-500 dark:text-zinc-400 space-y-3">
          <UIcon name="i-lucide-file-x" class="text-4xl text-zinc-300 dark:text-zinc-600" />
          <p class="font-bold text-sm text-zinc-700 dark:text-zinc-300">요청하신 문서를 찾을 수 없습니다.</p>
          <p class="text-xs text-zinc-500 dark:text-zinc-400">좌측 메뉴에서 다른 문서를 선택해주세요.</p>
          <NuxtLink to="/doc/overview/introduction">
            <UButton size="xs" color="primary" variant="subtle" icon="i-lucide-arrow-left">
              첫 문서로 이동
            </UButton>
          </NuxtLink>
        </div>

        <!-- 문서 본문 렌더링 -->
        <article v-else class="space-y-6">
          <!-- 문서 머리말 배너 -->
          <div class="border-b border-zinc-100 dark:border-zinc-800 pb-5">
            <div class="flex items-center gap-2 mb-2">
              <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gof-50 dark:bg-gof-900/70 text-gof-700 dark:text-gof-300 border border-gof-200 dark:border-gof-700/60">
                {{ currentCategoryTitle }}
              </span>
              <span class="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                {{ currentDocPath }}
              </span>
            </div>
            <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100">
              {{ page.title }}
            </h1>
            <p v-if="page.description" class="text-sm text-zinc-500 dark:text-zinc-400 mt-2 leading-relaxed">
              {{ page.description }}
            </p>
          </div>

          <!-- Nuxt Content 렌더러 -->
          <div class="doc-markdown min-h-[300px]">
            <ContentRenderer :value="page" />
          </div>

          <!-- 하단 이전 / 다음 문서 네비게이션 카드 -->
          <div class="pt-8 mt-10 border-t border-zinc-100 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <NuxtLink
              v-if="prevDoc"
              :to="prevDoc.path"
              class="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-primary-500 dark:hover:border-primary-500 bg-zinc-50/50 dark:bg-zinc-800/30 transition-all flex flex-col items-start gap-1 group"
            >
              <div class="flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 group-hover:text-primary-600 dark:group-hover:text-primary-400">
                <UIcon name="i-lucide-arrow-left" class="text-xs" />
                <span>이전 문서</span>
              </div>
              <span class="text-xs font-bold text-zinc-800 dark:text-zinc-200 group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate w-full">
                {{ prevDoc.title }}
              </span>
            </NuxtLink>
            <div v-else class="hidden sm:block"></div>

            <NuxtLink
              v-if="nextDoc"
              :to="nextDoc.path"
              class="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-primary-500 dark:hover:border-primary-500 bg-zinc-50/50 dark:bg-zinc-800/30 transition-all flex flex-col items-end gap-1 group text-right ml-auto w-full"
            >
              <div class="flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 group-hover:text-primary-600 dark:group-hover:text-primary-400">
                <span>다음 문서</span>
                <UIcon name="i-lucide-arrow-right" class="text-xs" />
              </div>
              <span class="text-xs font-bold text-zinc-800 dark:text-zinc-200 group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate w-full">
                {{ nextDoc.title }}
              </span>
            </NuxtLink>
          </div>
        </article>
      </main>

    <!-- Right 패널: Table of Contents (TOC 목차 영역) -->
    <ClientOnly>
      <Teleport v-if="rightTarget" :to="rightTarget">
        <div class="p-3 space-y-3">
        <!-- TOC 헤더 -->
        <div class="flex items-center gap-2 pb-2.5 border-b border-zinc-200/80 dark:border-zinc-800">
          <UIcon name="i-lucide-align-left" class="text-primary-500 text-sm" />
          <h3 class="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
            이 페이지의 목차
          </h3>
        </div>

        <!-- 빈 TOC 안내 -->
        <div v-if="tocLinks.length === 0" class="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
          <p>문서에 하위 섹션이 없습니다.</p>
        </div>

        <!-- TOC 링크 네비게이션 -->
        <nav v-else class="space-y-1">
          <template v-for="link in tocLinks" :key="link.id">
            <!-- H2 대제목 링크 -->
            <a
              :href="`#${link.id}`"
              @click.prevent="scrollToHeading(link.id)"
              :class="[
                'block py-1.5 px-2 rounded-lg text-xs transition-all truncate',
                activeHeadingId === link.id
                  ? 'font-bold text-primary-700 dark:text-primary-400 bg-white dark:bg-zinc-900 border-l-2 border-primary-500 shadow-2xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white/60 dark:hover:bg-zinc-800/60'
              ]"
              :title="link.text"
            >
              {{ link.text }}
            </a>

            <!-- H3 소제목 링크 (들여쓰기) -->
            <div
              v-if="link.children && link.children.length > 0"
              class="pl-2 space-y-0.5 border-l border-zinc-200/70 dark:border-zinc-800 ml-2 my-0.5"
            >
              <a
                v-for="sub in link.children"
                :key="sub.id"
                :href="`#${sub.id}`"
                @click.prevent="scrollToHeading(sub.id)"
                :class="[
                  'block py-1 px-2 rounded-md text-[11px] transition-all truncate',
                  activeHeadingId === sub.id
                    ? 'font-bold text-primary-700 dark:text-primary-400 bg-white dark:bg-zinc-900'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-white/50 dark:hover:bg-zinc-800/50'
                ]"
                :title="sub.text"
              >
                {{ sub.text }}
              </a>
            </div>
          </template>
        </nav>
      </div>
      </Teleport>
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  panels: {
    left: { open: true, component: 'WaylogLeftPanel' },
    right: { open: true, component: 'WaylogRightPanel' }
  }
});

const { leftTarget, rightTarget } = usePanelTargets();
const route = useRoute();

// 1. 대상 문서 경로 산출 (/doc 으로 진입 시 첫 문서 /doc/overview/introduction 로 안내)
const currentDocPath = computed(() => {
  const s = route.params.slug;
  if (!s || (Array.isArray(s) && s.length === 0)) {
    return '/doc/overview/introduction';
  }
  const slugStr = Array.isArray(s) ? s.join('/') : String(s);
  return `/doc/${slugStr}`;
});

// /doc 최상위 진입 시 첫 문서로 리다이렉트
if (route.path === '/doc' || route.path === '/doc/') {
  await navigateTo('/doc/overview/introduction', { replace: true });
}

// 2. 현재 활성 문서 로드
const { data: page, status: pageStatus } = await useAsyncData(
  () => `doc-page-${currentDocPath.value}`,
  () => queryCollection('docs').path(currentDocPath.value).first(),
  { watch: [currentDocPath] }
);

// 3. 2단계 트리 사이드바를 위한 전체 문서 목록 로드
const { data: allDocs } = await useAsyncData('docs-all-list', () => {
  return queryCollection('docs').all();
});

// 검색어 및 모바일 메뉴 상태
const searchQuery = ref('');
const isMobileMenuOpen = ref(false);

// 카테고리 메타데이터 정의 (1단계 분류)
const categoryMetaMap: Record<string, { title: string; icon: string; order: number }> = {
  overview: { title: '1. 개요 & 아키텍처', icon: 'i-lucide-layout-dashboard', order: 1 },
  pipeline: { title: '2. 위치 데이터 파이프라인', icon: 'i-lucide-satellite', order: 2 },
  'journal-core': { title: '3. 일기 & 타임라인 코어', icon: 'i-lucide-book-open', order: 3 },
  features: { title: '4. 기능 & 조직 관리', icon: 'i-lucide-shield-check', order: 4 },
  'api-reference': { title: '5. API 레퍼런스', icon: 'i-lucide-code-2', order: 5 }
};

interface CategoryGroup {
  key: string;
  title: string;
  icon: string;
  order: number;
  isOpen: boolean;
  items: Array<{
    id: string;
    title: string;
    description?: string;
    path: string;
    stem: string;
  }>;
}

// 전체 문서를 2단계 트리(Category -> Documents) 구조로 그룹화
const categoryGroups = computed<CategoryGroup[]>(() => {
  const docsList = allDocs.value || [];
  const map = new Map<string, CategoryGroup>();

  for (const doc of docsList) {
    const stem = doc.stem || '';
    // 예: doc/01.overview/01.introduction
    const parts = stem.split('/');
    const folderName = parts.length >= 2 ? parts[1] : 'overview';
    const cleanKey = folderName.replace(/^\d+\./, '');

    if (!map.has(cleanKey)) {
      const meta = categoryMetaMap[cleanKey] || {
        title: folderName,
        icon: 'i-lucide-folder',
        order: 99
      };
      map.set(cleanKey, {
        key: cleanKey,
        title: meta.title,
        icon: meta.icon,
        order: meta.order,
        isOpen: true,
        items: []
      });
    }

    map.get(cleanKey)!.items.push({
      id: doc.id,
      title: doc.title || (parts[parts.length - 1] || '제목 없음'),
      description: doc.description,
      path: doc.path,
      stem: doc.stem
    });
  }

  const groups = Array.from(map.values()).sort((a, b) => a.order - b.order);
  for (const g of groups) {
    g.items.sort((a, b) => a.stem.localeCompare(b.stem));
  }
  return groups;
});

// 검색어 적용 필터
const filteredCategories = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  if (!query) return categoryGroups.value;

  return categoryGroups.value
    .map(g => {
      const matchedItems = g.items.filter(item =>
        item.title.toLowerCase().includes(query) ||
        (item.description && item.description.toLowerCase().includes(query))
      );
      return {
        ...g,
        isOpen: matchedItems.length > 0,
        items: matchedItems
      };
    })
    .filter(g => g.items.length > 0);
});

// 현재 문서의 카테고리 명칭
const currentCategoryTitle = computed(() => {
  for (const g of categoryGroups.value) {
    if (g.items.some(item => item.path === currentDocPath.value)) {
      return g.title;
    }
  }
  return '기술 문서';
});

// 현재 활성 문서 여부 검사
const isCurrentDoc = (itemPath: string) => {
  return currentDocPath.value === itemPath;
};

// 이전 / 다음 문서 계산
const flattenedDocList = computed(() => {
  const list: Array<{ title: string; path: string }> = [];
  for (const g of categoryGroups.value) {
    for (const item of g.items) {
      list.push({ title: item.title, path: item.path });
    }
  }
  return list;
});

const currentDocIndex = computed(() => {
  return flattenedDocList.value.findIndex(d => d.path === currentDocPath.value);
});

const prevDoc = computed(() => {
  const idx = currentDocIndex.value;
  return idx > 0 ? flattenedDocList.value[idx - 1] : null;
});

const nextDoc = computed(() => {
  const idx = currentDocIndex.value;
  return idx >= 0 && idx < flattenedDocList.value.length - 1
    ? flattenedDocList.value[idx + 1]
    : null;
});

// 4. TOC (Table of Contents) 추출 및 스크롤 연동
const tocLinks = computed(() => {
  return page.value?.body?.toc?.links || [];
});

const activeHeadingId = ref('');

const scrollToHeading = (id: string) => {
  activeHeadingId.value = id;
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', `#${id}`);
  }
};

// 스크롤 시 현재 보이는 제목 자동 감지 (IntersectionObserver)
let observer: IntersectionObserver | null = null;

const setupIntersectionObserver = () => {
  if (typeof window === 'undefined') return;
  if (observer) observer.disconnect();

  const headings = document.querySelectorAll('.doc-markdown h2, .doc-markdown h3');
  if (headings.length === 0) return;

  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          activeHeadingId.value = entry.target.id;
        }
      }
    },
    { rootMargin: '0px 0px -70% 0px', threshold: 0.1 }
  );

  headings.forEach(h => observer?.observe(h));
};

watch(
  () => page.value,
  () => {
    nextTick(() => {
      setupIntersectionObserver();
    });
  }
);

onMounted(() => {
  nextTick(() => {
    setupIntersectionObserver();
  });
});

onBeforeUnmount(() => {
  if (observer) observer.disconnect();
});
</script>
