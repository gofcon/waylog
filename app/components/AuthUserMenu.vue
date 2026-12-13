<template>
  <div class="relative inline-block text-left">
    <!-- 1. 로그인 상태일 때: 조직 스위처 + 프로필 버튼 -->
    <div v-if="user" class="flex items-center gap-2">
      <!-- A. GitHub 스타일 조직 전환기 (Organization Switcher) -->
      <div class="relative inline-block">
        <button
          type="button"
          @click="toggleOrgDropdown"
          class="h-[30px] flex items-center gap-1.5 px-2 lg:px-2.5 rounded-lg bg-white/10 hover:bg-white/20 transition-colors border border-white/20 text-xs font-semibold text-white cursor-pointer"
          :title="activeOrg ? `${activeOrg.name} (${activeOrg.role})` : '조직 선택'"
        >
          <div class="w-4 h-4 rounded bg-primary-500 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
            {{ activeOrg ? activeOrg.name.slice(0, 1) : 'O' }}
          </div>
          <span class="hidden lg:inline max-w-[95px] truncate text-white">
            {{ activeOrg ? activeOrg.name : '조직 없음' }}
          </span>
          <span
            v-if="receivedInvites.length > 0"
            class="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0"
            title="나에게 온 초대장이 있습니다"
          />
          <UIcon name="i-lucide-chevrons-up-down" class="text-xs text-white/70 shrink-0" />
        </button>

        <!-- 닫기용 백드롭 -->
        <div
          v-if="isOrgDropdownOpen"
          class="fixed inset-0 z-40"
          @click="isOrgDropdownOpen = false"
        />

        <!-- 조직 드롭다운 팝오버 -->
        <div
          v-if="isOrgDropdownOpen"
          class="gof-popup absolute top-full right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl p-2.5 z-50 space-y-2 text-xs text-zinc-800 dark:text-zinc-100"
        >
          <div class="px-2 py-1 flex items-center justify-between text-[11px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
            <span>내 조직 목록</span>
            <span class="text-[10px] text-primary-500 font-mono">{{ myOrgs.length }}개</span>
          </div>

          <div class="space-y-1 max-h-48 overflow-y-auto">
            <button
              v-for="org in myOrgs"
              :key="org.id"
              type="button"
              @click="handleSelectOrg(org.id)"
              :class="[
                'w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer',
                org.id === activeOrg?.id
                  ? 'bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-400 font-bold'
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
              ]"
            >
              <div class="flex items-center gap-2 truncate">
                <div class="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center font-bold text-[10px] shrink-0">
                  {{ org.name.slice(0, 1) }}
                </div>
                <span class="truncate">{{ org.name }}</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span class="text-[9px] px-1.5 py-0.5 rounded font-mono uppercase bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                  {{ org.role }}
                </span>
                <UIcon v-if="org.id === activeOrg?.id" name="i-lucide-check" class="text-primary-500 text-sm" />
              </div>
            </button>

            <div v-if="myOrgs.length === 0" class="px-3 py-2 text-center text-zinc-500 dark:text-zinc-400 text-xs">
              소속된 조직이 없습니다.
            </div>
          </div>

          <!-- 나에게 도착한 초대장 안내 배지 -->
          <NuxtLink
            v-if="receivedInvites.length > 0"
            to="/settings?tab=family"
            @click="isOrgDropdownOpen = false"
            class="flex items-center justify-between p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 text-[11px]"
          >
            <span class="flex items-center gap-1.5 font-medium">
              <UIcon name="i-lucide-mail" />
              <span>도착한 초대장</span>
            </span>
            <span class="font-bold px-1.5 py-0.2 rounded-full bg-amber-200 dark:bg-amber-800 text-amber-900 dark:text-amber-100 text-[10px]">
              {{ receivedInvites.length }}건
            </span>
          </NuxtLink>

          <div class="pt-1.5 border-t border-zinc-100 dark:border-zinc-800 space-y-1">
            <NuxtLink
              to="/settings?tab=family"
              @click="isOrgDropdownOpen = false"
              class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <UIcon name="i-lucide-plus" class="text-primary-500" />
              <span>새 조직 만들기 / 멤버 관리</span>
            </NuxtLink>
          </div>
        </div>
      </div>

      <!-- B. 프로필 아바타 및 계정 메뉴 버튼 -->
      <button
        type="button"
        @click="toggleProfileDropdown"
        class="h-[30px] flex items-center gap-1.5 pl-1 pr-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors border border-white/20 text-white cursor-pointer"
      >
        <img
          v-if="user.image"
          :src="user.image"
          alt="Profile"
          class="size-5 rounded-md object-cover ring-1 ring-white/30"
        />
        <div
          v-else
          class="size-5 rounded-md bg-gradient-to-br from-primary-500 to-primary-700 text-white flex items-center justify-center font-bold text-[11px] shadow-sm"
        >
          {{ user.name ? user.name.slice(0, 1) : 'U' }}
        </div>
        <span class="text-xs font-semibold text-white hidden lg:inline max-w-[90px] truncate">
          {{ user.name || user.email?.split('@')[0] }}
        </span>
        <UIcon name="i-lucide-chevron-down" class="text-xs text-white/70" />
      </button>

      <!-- 닫기용 투명 백드롭 -->
      <div
        v-if="isDropdownOpen"
        class="fixed inset-0 z-40"
        @click="isDropdownOpen = false"
      />

      <!-- 사용자 드롭다운 팝오버 -->
      <div
        v-if="isDropdownOpen"
        class="gof-popup absolute top-full right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl p-3 z-50 space-y-3 text-zinc-800 dark:text-zinc-100"
      >
        <div class="flex items-center gap-3 pb-2.5 border-b border-zinc-100 dark:border-zinc-800">
          <img
            v-if="user.image"
            :src="user.image"
            alt="Profile"
            class="w-10 h-10 rounded-xl object-cover"
          />
          <div
            v-else
            class="w-10 h-10 rounded-xl bg-gradient-to-br from-gof-500 to-gof-700 text-white flex items-center justify-center font-bold text-sm"
          >
            {{ user.name ? user.name.slice(0, 1) : 'U' }}
          </div>
          <div class="flex-1 min-w-0">
            <p class="text-xs font-bold text-zinc-800 dark:text-zinc-100 truncate">
              {{ user.name }}
            </p>
            <p class="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              {{ user.email }}
            </p>
            <p v-if="activeOrg" class="text-[10px] text-primary-700 dark:text-primary-400 font-semibold truncate mt-0.5">
              조직: {{ activeOrg.name }} ({{ activeOrg.role }})
            </p>
          </div>
        </div>

        <div class="space-y-1 text-xs">
          <NuxtLink
            to="/settings?tab=family"
            @click="isDropdownOpen = false"
            class="flex items-center justify-between px-2.5 py-2 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-building" class="text-primary-500" />
              <span>조직 및 멤버 관리</span>
            </div>
            <span
              v-if="receivedInvites.length > 0"
              class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
            >
              {{ receivedInvites.length }}
            </span>
          </NuxtLink>

          <NuxtLink
            to="/settings?tab=family"
            @click="isDropdownOpen = false"
            class="flex items-center gap-2 px-2.5 py-2 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <UIcon name="i-lucide-smartphone" class="text-primary-500" />
            <span>OwnTracks 기기 연동</span>
          </NuxtLink>
        </div>

        <div class="pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <button
            type="button"
            @click="handleSignOut"
            :disabled="isSigningOut"
            class="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
          >
            <UIcon name="i-lucide-log-out" class="text-xs" />
            <span>{{ isSigningOut ? '로그아웃 중...' : '로그아웃' }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 2. 미로그인 상태일 때 로그인 버튼 및 팝업창 -->
    <div v-else class="relative inline-block">
      <button
        type="button"
        class="h-[30px] inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold transition-colors cursor-pointer"
        @click="isLoginModalOpen = !isLoginModalOpen"
      >
        <UIcon name="i-lucide-log-in" class="size-3.5" />
        <span class="hidden lg:inline">로그인</span>
      </button>

      <!-- 닫기용 투명 백드롭 -->
      <div
        v-if="isLoginModalOpen"
        class="fixed inset-0 z-40"
        @click="isLoginModalOpen = false"
      />

      <!-- 3. 로그인 팝업창 -->
      <div
        v-if="isLoginModalOpen"
        class="gof-popup absolute top-full right-0 mt-2 w-[340px] sm:w-[400px] max-w-[calc(100vw-2rem)] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-2xl z-50 space-y-4 text-zinc-800 dark:text-zinc-100"
      >
        <!-- 모달 헤더 -->
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-gradient-to-tr from-gof-500 to-gof-700 text-white flex items-center justify-center">
              <UIcon name="i-lucide-users" class="text-lg" />
            </div>
            <div>
              <h3 class="font-bold text-base text-zinc-800 dark:text-zinc-100">가족 계정 로그인</h3>
              <p class="text-xs text-zinc-500 dark:text-zinc-400">Google 또는 계정으로 로그인하여 가족 기기를 연동하세요.</p>
            </div>
          </div>
          <button
            type="button"
            @click="isLoginModalOpen = false"
            class="text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1.5 rounded-lg"
          >
            <UIcon name="i-lucide-x" class="text-lg" />
          </button>
        </div>

        <!-- 탭 버튼 -->
        <div class="flex p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-xl text-xs font-semibold">
          <button
            type="button"
            @click="activeTab = 'google'"
            :class="[
              'flex-1 py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1.5',
              activeTab === 'google'
                ? 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
            ]"
          >
            <UIcon name="i-lucide-mail" />
            <span>Google 소셜 로그인</span>
          </button>
          <button
            type="button"
            @click="activeTab = 'email'"
            :class="[
              'flex-1 py-1.5 rounded-lg transition-colors flex items-center justify-center gap-1.5',
              activeTab === 'email'
                ? 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
            ]"
          >
            <UIcon name="i-lucide-key-round" />
            <span>이메일 / 테스트</span>
          </button>
        </div>

        <!-- 탭 1: Google 로그인 -->
        <div v-if="activeTab === 'google'" class="space-y-4 pt-1">
          <!-- A: Google OAuth가 설정되어 있는 경우 (정식 Google OAuth) -->
          <div v-if="authStatus && authStatus.isGoogleConfigured" class="space-y-4">
            <div class="p-4 rounded-2xl bg-gof-50/50 dark:bg-gof-900/20 border border-gof-100 dark:border-gof-700/40 text-xs text-gof-700 dark:text-gof-300">
              <p class="font-medium mb-1 flex items-center gap-1.5">
                <UIcon name="i-lucide-info" />
                <span>Google (Gmail) 원클릭 소셜 로그인</span>
              </p>
              <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
                Google 계정으로 로그인 후 설정 화면에서 스마트폰 OwnTracks의 <strong>사용자 이름(Username)</strong>을 등록하시면 GPS 데이터가 해당 구성원에게 자동으로 매핑됩니다.
              </p>
            </div>

            <button
              type="button"
              @click="handleGoogleSignIn"
              :disabled="isGoogleLoading"
              class="w-full py-3 px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 font-semibold text-xs flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer"
            >
              <!-- Google 컬러 G 로고 SVG -->
              <svg class="w-4 h-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>{{ isGoogleLoading ? 'Google 연결 중...' : 'Google 계정으로 계속하기' }}</span>
            </button>
          </div>

          <!-- B: Google OAuth가 아직 미설정된 경우 -->
          <div v-else class="space-y-3.5">
            <div class="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200">
              <p class="font-bold mb-1 flex items-center gap-1.5">
                <UIcon name="i-lucide-shield-alert" class="text-amber-500 text-sm" />
                <span>Google OAuth가 아직 설정되지 않았습니다</span>
              </p>
              <p class="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                보안을 위해 비밀번호 없는 자동 로그인은 비활성화되었습니다. <code>.env</code>에 Google OAuth 키를 등록하거나, 우측 <strong>[이메일 로그인]</strong> 탭에서 개별 비밀번호로 계정을 생성해 주세요.
              </p>
            </div>

            <UButton
              size="sm"
              color="primary"
              variant="soft"
              icon="i-lucide-mail"
              class="w-full justify-center"
              @click="activeTab = 'email'"
            >
              이메일 & 비밀번호로 로그인 / 회원가입
            </UButton>

            <!-- 공식 Google Cloud OAuth 가이드 (아코디언) -->
            <div class="pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
              <button
                type="button"
                @click="showOAuthGuide = !showOAuthGuide"
                class="w-full flex items-center justify-between py-1 text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
              >
                <span class="text-[11px] flex items-center gap-1">
                  <UIcon name="i-lucide-help-circle" />
                  <span>실제 Google OAuth 팝업 연동을 원하시나요?</span>
                </span>
                <UIcon :name="showOAuthGuide ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="text-xs" />
              </button>

              <div v-if="showOAuthGuide" class="mt-2 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-[11px] space-y-2 text-zinc-600 dark:text-zinc-300">
                <p class="font-medium text-zinc-700 dark:text-zinc-200">
                  Google Cloud Console에서 OAuth 키를 등록하면 공식 구글 로그인 창이 활성화됩니다:
                </p>
                <ol class="list-decimal list-inside space-y-1 text-zinc-500 dark:text-zinc-400 pl-1">
                  <li>Google Cloud Console &gt; API 및 서비스 &gt; 사용자 인증 정보</li>
                  <li>OAuth 클라이언트 ID 만들기 (웹 애플리케이션)</li>
                  <li>승인된 리디렉션 URI 등록:
                    <div class="mt-1 p-1.5 bg-white dark:bg-zinc-900 rounded font-mono text-[10px] text-primary-700 dark:text-primary-400 select-all break-all">
                      {{ authStatus?.redirectUri || 'http://localhost:3000/api/auth/callback/google' }}
                    </div>
                  </li>
                  <li><code>.env</code> 파일에 <code>GOOGLE_CLIENT_ID</code> 및 <code>GOOGLE_CLIENT_SECRET</code> 입력</li>
                </ol>
              </div>
            </div>
          </div>
        </div>

        <!-- 탭 2: 이메일 로그인 / 회원가입 -->
        <div v-else class="space-y-3 pt-1 text-xs">
          <p class="text-[11px] text-zinc-500 dark:text-zinc-400">
            이메일과 8자리 이상의 비밀번호로 로컬 계정에 로그인하거나 새 계정을 생성합니다.
          </p>

          <div class="pt-1 space-y-2">
            <div>
              <label class="block font-medium text-zinc-600 dark:text-zinc-300 mb-1 text-[11px]">이름 (회원가입 시)</label>
              <input
                type="text"
                v-model="customName"
                placeholder="예: 홍길동"
                class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
            <div>
              <label class="block font-medium text-zinc-600 dark:text-zinc-300 mb-1 text-[11px]">이메일 주소</label>
              <input
                type="email"
                v-model="customEmail"
                placeholder="user@example.com"
                class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
            <div>
              <label class="block font-medium text-zinc-600 dark:text-zinc-300 mb-1 text-[11px]">비밀번호</label>
              <input
                type="password"
                v-model="customPassword"
                placeholder="8자리 이상 비밀번호"
                @keyup.enter="handleEmailSignIn"
                class="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>

            <div class="flex gap-2 pt-1">
              <UButton
                size="sm"
                color="primary"
                variant="solid"
                class="flex-1 justify-center"
                :loading="isEmailLoading"
                @click="handleEmailSignIn"
              >
                로그인
              </UButton>
              <UButton
                size="sm"
                color="neutral"
                variant="outline"
                class="flex-1 justify-center"
                :loading="isEmailLoading"
                @click="handleEmailSignUp"
              >
                회원가입
              </UButton>
            </div>
          </div>
        </div>

        <!-- 에러 메시지 알림 -->
        <div v-if="authError" class="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs">
          {{ authError }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { authClient } from '~/utils/auth-client';

const session = authClient.useSession();
const user = computed(() => session.value?.data?.user || null);

// 조직 상세 정보 및 초대장 상태 조회 (초기 렌더링 비차단, 설정 페이지와 캐시 키 공유)
const { data: orgData, refresh: refreshOrgData } = useLazyFetch<any>('/api/organization/details', {
  key: 'waylog-org-details'
});
const activeOrg = computed(() => orgData.value?.activeOrg || null);
const myOrgs = computed(() => orgData.value?.organizations || []);
const receivedInvites = computed(() => orgData.value?.receivedInvitations || []);

// Google OAuth 설정 여부 및 리디렉션 URI는 로그인 모달을 열 때만 지연 조회
const { data: authStatus, execute: fetchAuthStatus } = useLazyFetch<{ isGoogleConfigured: boolean; redirectUri: string }>('/api/auth/status', {
  key: 'waylog-auth-status',
  immediate: false
});

const isDropdownOpen = ref(false);
const isOrgDropdownOpen = ref(false);
const isLoginModalOpen = ref(false);
const activeTab = ref<'google' | 'email'>('google');

watch(isLoginModalOpen, (open) => {
  if (open && !authStatus.value) {
    fetchAuthStatus();
  }
});

const toggleOrgDropdown = () => {
  isOrgDropdownOpen.value = !isOrgDropdownOpen.value;
  if (isOrgDropdownOpen.value) {
    isDropdownOpen.value = false;
  }
};

const toggleProfileDropdown = () => {
  isDropdownOpen.value = !isDropdownOpen.value;
  if (isDropdownOpen.value) {
    isOrgDropdownOpen.value = false;
  }
};

const { notifyError } = useAppFeedback();

// 조직 전환 핸들러
const handleSelectOrg = async (orgId: string) => {
  if (orgId === activeOrg.value?.id) {
    isOrgDropdownOpen.value = false;
    return;
  }
  try {
    await $fetch('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'set_active',
        organizationId: orgId
      }
    });
    await refreshOrgData();
    isOrgDropdownOpen.value = false;
    window.location.reload();
  } catch (err: any) {
    notifyError('조직 전환 실패', err.data?.message || err.message);
  }
};

const isGoogleLoading = ref(false);
const isEmailLoading = ref(false);
const isSigningOut = ref(false);
const authError = ref('');
const showOAuthGuide = ref(false);

const customName = ref('');
const customEmail = ref('');
const customPassword = ref('');

// Google 소셜 로그인 실행
const handleGoogleSignIn = async () => {
  if (authStatus.value && !authStatus.value.isGoogleConfigured) {
    authError.value = 'Google OAuth 키가 설정되지 않았습니다. .env에 GOOGLE_CLIENT_ID / SECRET을 입력하시거나 [이메일 / 테스트] 탭으로 로그인해주세요.';
    return;
  }
  isGoogleLoading.value = true;
  authError.value = '';
  try {
    const res = await authClient.signIn.social({
      provider: 'google',
      callbackURL: typeof window !== 'undefined' ? window.location.href : '/'
    });
    if (res?.error) {
      if (res.error.message?.includes('provider') || res.error.status === 404) {
        authError.value = '서버에 Google OAuth가 설정되지 않았습니다. .env 파일을 확인해주세요.';
      } else {
        authError.value = res.error.message || 'Google 로그인에 실패했습니다. (.env의 GOOGLE_CLIENT_ID를 확인해주세요)';
      }
    }
  } catch (err: any) {
    authError.value = err.message || 'Google 로그인 중 오류가 발생했습니다.';
  } finally {
    isGoogleLoading.value = false;
  }
};

// 로그아웃
const handleSignOut = async () => {
  isSigningOut.value = true;
  try {
    await authClient.signOut();
    isDropdownOpen.value = false;
  } catch (err: any) {
    notifyError('로그아웃 실패', err.message);
  } finally {
    isSigningOut.value = false;
  }
};

// 이메일 로그인
const handleEmailSignIn = async () => {
  if (!customEmail.value.trim() || !customPassword.value) {
    authError.value = '이메일과 비밀번호를 입력해주세요.';
    return;
  }
  isEmailLoading.value = true;
  authError.value = '';
  try {
    const res = await authClient.signIn.email({
      email: customEmail.value.trim(),
      password: customPassword.value
    });
    if (res?.error) {
      authError.value = res.error.message || '이메일 또는 비밀번호가 올바르지 않습니다.';
    } else {
      customPassword.value = '';
      isLoginModalOpen.value = false;
    }
  } catch (err: any) {
    authError.value = err.message || '로그인 실패';
  } finally {
    isEmailLoading.value = false;
  }
};

// 이메일 회원가입
const handleEmailSignUp = async () => {
  if (!customEmail.value.trim() || !customPassword.value) {
    authError.value = '이메일과 비밀번호를 입력해주세요.';
    return;
  }
  if (customPassword.value.length < 8) {
    authError.value = '비밀번호는 최소 8자리 이상이어야 합니다.';
    return;
  }
  isEmailLoading.value = true;
  authError.value = '';
  try {
    const res = await authClient.signUp.email({
      name: customName.value.trim() || customEmail.value.trim().split('@')[0],
      email: customEmail.value.trim(),
      password: customPassword.value
    });
    if (res?.error) {
      authError.value = res.error.message || '회원가입 실패';
    } else {
      customPassword.value = '';
      isLoginModalOpen.value = false;
    }
  } catch (err: any) {
    authError.value = err.message || '회원가입 실패';
  } finally {
    isEmailLoading.value = false;
  }
};

// 외부 클릭 감지 시 드롭다운 닫기
const handleOutsideClick = (e: MouseEvent) => {
  const target = e.target as HTMLElement;
  if (!target.closest('.relative.inline-block')) {
    isDropdownOpen.value = false;
    isOrgDropdownOpen.value = false;
    isLoginModalOpen.value = false;
  }
};

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('click', handleOutsideClick);
  }
});

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('click', handleOutsideClick);
  }
});
</script>
