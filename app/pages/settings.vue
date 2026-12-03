<template>
  <div class="max-w-7xl mx-auto space-y-6">
    <!-- 상단 페이지 헤더 -->
    <div class="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
      <div>
        <h1 class="text-xl sm:text-2xl font-bold flex items-center gap-2.5 text-slate-800 dark:text-slate-100">
          <UIcon name="i-lucide-settings-2" class="text-primary-500" />
          <span>환경 설정 (Settings)</span>
        </h1>
        <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
          가족 계정 및 OwnTracks 기기, 24시 GPS 수집기, 주소 매핑 및 로컬 데이터베이스를 관리합니다.
        </p>
      </div>

      <UButton
        color="primary"
        icon="i-lucide-check"
        :loading="isSavingSettings"
        @click="saveSettings"
      >
        설정 저장
      </UButton>
    </div>

    <!-- GitHub 스타일 2열 레이아웃: 좌측 사이드바 + 우측 컨텐츠 -->
    <div class="flex flex-col md:flex-row gap-6 lg:gap-8 items-start">
      <!-- 1. 좌측 사이드바 (GitHub 스타일 네비게이션) -->
      <aside class="w-full md:w-64 shrink-0 space-y-4 md:sticky md:top-20">
        <!-- 모바일 가로 스크롤 탭 바 -->
        <div class="md:hidden flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
          <button
            v-for="item in allNavItems"
            :key="item.id"
            type="button"
            @click="setTab(item.id)"
            :class="[
              'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-colors cursor-pointer',
              activeTab === item.id
                ? 'bg-primary-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            ]"
          >
            <UIcon :name="item.icon" class="text-xs" />
            <span>{{ item.label }}</span>
          </button>
        </div>

        <!-- 데스크톱 사이드바 메뉴 그룹 (GitHub UI) -->
        <nav class="hidden md:block space-y-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-xs">
          <div v-for="group in navGroups" :key="group.title" class="space-y-1">
            <h3 class="px-3 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
              {{ group.title }}
            </h3>
            <div class="space-y-0.5">
              <button
                v-for="item in group.items"
                :key="item.id"
                type="button"
                @click="setTab(item.id)"
                :class="[
                  'w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all text-left cursor-pointer',
                  activeTab === item.id
                    ? 'bg-slate-100 dark:bg-slate-800 text-primary-600 dark:text-primary-400 font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-850 hover:text-slate-900 dark:hover:text-slate-200'
                ]"
              >
                <div class="flex items-center gap-2.5 truncate">
                  <UIcon :name="item.icon" :class="activeTab === item.id ? 'text-primary-500' : 'text-slate-400'" class="text-base shrink-0" />
                  <span class="truncate">{{ item.label }}</span>
                </div>
                <span
                  v-if="item.badge"
                  class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary-100 dark:bg-primary-950 text-primary-600 dark:text-primary-400 shrink-0"
                >
                  {{ item.badge }}
                </span>
                <span
                  v-else-if="item.tag"
                  class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 shrink-0"
                >
                  {{ item.tag }}
                </span>
              </button>
            </div>
          </div>
        </nav>
      </aside>

      <!-- 2. 우측 메인 설정 컨텐츠 영역 -->
      <main class="flex-1 min-w-0 w-full space-y-6">
        <!-- ======================================================== -->
        <!-- TAB 1: 가족 및 OwnTracks 기기 식별자 연동 -->
        <!-- ======================================================== -->
        <div v-if="activeTab === 'family'" class="space-y-6">
          <div class="pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <UIcon name="i-lucide-building-2" class="text-primary-500" />
                <span>조직 & 멤버 관리 (Organizations)</span>
              </h2>
              <p class="text-xs text-slate-500 mt-0.5">
                GitHub 스타일로 최대 3개의 조직을 생성하고, 이메일로 구성원을 초대하여 위치 기기 및 타임라인을 공유합니다.
              </p>
            </div>
            <AuthUserMenu />
          </div>

          <!-- 0. 나에게 도착한 조직 초대장 알림 (Received Invitations) -->
          <div
            v-if="orgDetails.receivedInvitations && orgDetails.receivedInvitations.length > 0"
            class="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 shadow-xs space-y-3"
          >
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-xs">
                <UIcon name="i-lucide-mail" class="text-base text-amber-600 dark:text-amber-400" />
                <span>나에게 도착한 조직 초대장이 있습니다 (총 {{ orgDetails.receivedInvitations.length }}건)</span>
              </div>
              <span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-200 dark:bg-amber-900 text-amber-800 dark:text-amber-100 font-semibold">
                수락 대기 중
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div
                v-for="inv in orgDetails.receivedInvitations"
                :key="inv.id"
                class="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/60 shadow-2xs space-y-2.5"
              >
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2">
                    <div class="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-xs">
                      {{ inv.organization_name ? inv.organization_name.slice(0, 1) : 'O' }}
                    </div>
                    <div>
                      <h4 class="font-bold text-xs text-slate-800 dark:text-slate-100">{{ inv.organization_name }}</h4>
                      <p class="text-[10px] text-slate-400 font-mono">@{{ inv.organization_slug }}</p>
                    </div>
                  </div>
                  <span class="text-[10px] px-2 py-0.5 rounded-full font-mono uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    {{ inv.role || 'member' }}
                  </span>
                </div>

                <div class="text-[11px] text-slate-500 dark:text-slate-400">
                  초대자: <strong>{{ inv.inviter_name || inv.inviter_email }}</strong>
                </div>

                <div class="flex items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <UButton
                    size="xs"
                    color="primary"
                    variant="solid"
                    icon="i-lucide-check"
                    class="flex-1 justify-center"
                    @click="handleAcceptInvitation(inv.id)"
                  >
                    초대 수락
                  </UButton>
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-x"
                    class="flex-1 justify-center"
                    @click="handleRejectInvitation(inv.id)"
                  >
                    거절
                  </UButton>
                </div>
              </div>
            </div>
          </div>

          <!-- 1. 활성 조직 개요 및 전환 카드 (Active Organization & Switcher) -->
          <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center font-bold text-base shadow-sm">
                  {{ orgDetails.activeOrg ? orgDetails.activeOrg.name.slice(0, 1) : '🏢' }}
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="font-bold text-sm sm:text-base text-slate-800 dark:text-slate-100">
                      {{ orgDetails.activeOrg ? orgDetails.activeOrg.name : '생성된 조직 없음' }}
                    </h3>
                    <span
                      v-if="orgDetails.myRole"
                      class="text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase"
                      :class="[
                        orgDetails.myRole === 'owner' ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300' :
                        orgDetails.myRole === 'admin' ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300' :
                        'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      ]"
                    >
                      {{ orgDetails.myRole === 'owner' ? '👑 소유자 (Owner)' : orgDetails.myRole === 'admin' ? '🛡️ 관리자 (Admin)' : '👤 멤버 (Member)' }}
                    </span>
                  </div>
                  <p class="text-xs text-slate-400 font-mono mt-0.5">
                    {{ orgDetails.activeOrg ? `@${orgDetails.activeOrg.slug} • 멤버 ${orgDetails.members.length}명 • 기기 ${allFamilyDevices.length}대` : '새 조직을 만들어 가족 및 팀원과 라이프로그를 공유하세요.' }}
                  </p>
                </div>
              </div>

              <!-- 우측: 조직 생성 쿼터 및 전환 셀렉터 / 생성 버튼 -->
              <div class="flex flex-wrap items-center gap-2.5">
                <!-- 조직 생성 한도 (최대 3개) 표시 배지 -->
                <div class="text-right">
                  <span class="text-[11px] text-slate-400 block">조직 생성 한도</span>
                  <span class="text-xs font-bold font-mono" :class="orgDetails.createdCount >= 3 ? 'text-rose-500' : 'text-primary-600 dark:text-primary-400'">
                    {{ orgDetails.createdCount }} / 3개 생성됨
                  </span>
                </div>

                <!-- 다른 조직으로 전환 셀렉터 (2개 이상 소속 시) -->
                <div v-if="orgDetails.organizations && orgDetails.organizations.length > 1" class="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                  <span class="text-slate-400 text-[11px]">조직 전환:</span>
                  <select
                    :value="orgDetails.activeOrgId"
                    @change="handleSwitchOrganization(($event.target as HTMLSelectElement).value)"
                    class="bg-transparent border-none text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option v-for="o in orgDetails.organizations" :key="o.id" :value="o.id">
                      {{ o.name }} ({{ o.role }})
                    </option>
                  </select>
                </div>

                <!-- 새 조직 만들기 버튼 -->
                <UButton
                  size="sm"
                  :color="orgDetails.createdCount >= 3 ? 'neutral' : 'primary'"
                  :variant="orgDetails.createdCount >= 3 ? 'outline' : 'solid'"
                  icon="i-lucide-plus"
                  :disabled="orgDetails.createdCount >= 3"
                  @click="showCreateOrgForm = !showCreateOrgForm"
                  :title="orgDetails.createdCount >= 3 ? '조직은 최대 3개까지만 생성할 수 있습니다.' : '새 조직 만들기'"
                >
                  <span>{{ orgDetails.createdCount >= 3 ? '한도 도달 (3/3)' : '새 조직 만들기' }}</span>
                </UButton>
              </div>
            </div>

            <!-- 새 조직 만들기 입력 폼 (접이식) -->
            <div
              v-if="showCreateOrgForm && orgDetails.createdCount < 3"
              class="p-4 rounded-xl bg-slate-50 dark:bg-slate-850/70 border border-slate-200 dark:border-slate-700/80 space-y-3 text-xs"
            >
              <div class="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                <h4 class="font-bold text-xs text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <UIcon name="i-lucide-plus-circle" class="text-primary-500" />
                  <span>새 조직 생성 (최대 3개까지 생성 가능)</span>
                </h4>
                <button
                  type="button"
                  @click="showCreateOrgForm = false"
                  class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                >
                  <UIcon name="i-lucide-x" />
                </button>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    조직 이름 <span class="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    v-model="newOrg.name"
                    placeholder="예: 우리 가족, Antigravity Lab"
                    class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    조직 식별자 (Slug, 영문/숫자/하이픈)
                  </label>
                  <input
                    type="text"
                    v-model="newOrg.slug"
                    placeholder="예: my-family, team-alpha (비워두면 자동)"
                    class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </div>
              </div>

              <div class="flex items-center justify-end gap-2 pt-2">
                <UButton
                  size="sm"
                  color="neutral"
                  variant="outline"
                  @click="showCreateOrgForm = false"
                >
                  취소
                </UButton>
                <UButton
                  size="sm"
                  color="primary"
                  variant="solid"
                  icon="i-lucide-check"
                  :loading="isCreatingOrg"
                  @click="handleCreateOrganization"
                >
                  조직 생성 완료
                </UButton>
              </div>
            </div>
          </div>

          <!-- 2. 활성 조직의 멤버 목록 (Organization Members) -->
          <div v-if="orgDetails.activeOrg" class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <div class="flex items-center justify-between">
              <h4 class="font-bold text-sm text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <UIcon name="i-lucide-users" class="text-primary-500" />
                <span>조직 멤버 목록 (총 {{ orgDetails.members.length }}명)</span>
              </h4>
              <button
                type="button"
                @click="refreshOrgData"
                class="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <UIcon name="i-lucide-refresh-cw" />
                <span>새로고침</span>
              </button>
            </div>

            <!-- 멤버 카드 그리드 -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div
                v-for="member in orgDetails.members"
                :key="member.id"
                class="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/50 flex items-center justify-between gap-3 shadow-2xs"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <img
                    v-if="member.image"
                    :src="member.image"
                    class="w-9 h-9 rounded-xl object-cover shrink-0"
                  />
                  <div
                    v-else
                    class="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-violet-600 text-white flex items-center justify-center font-bold text-xs shrink-0"
                  >
                    {{ member.name ? member.name.slice(0, 1) : 'U' }}
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="font-bold text-xs text-slate-800 dark:text-slate-100 truncate">{{ member.name }}</span>
                      <span
                        class="text-[9px] px-1.5 py-0.2 rounded-full font-mono uppercase"
                        :class="[
                          member.role === 'owner' ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-bold' :
                          member.role === 'admin' ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold' :
                          'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        ]"
                      >
                        {{ member.role }}
                      </span>
                    </div>
                    <div class="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                      {{ member.email }} • 연동 기기: <strong>{{ member.device_count || 0 }}</strong>대
                    </div>
                  </div>
                </div>

                <!-- 추방 버튼 (소유자/관리자 권한 및 본인이 아니며 상대방이 소유자가 아닐 때) -->
                <button
                  v-if="(orgDetails.myRole === 'owner' || orgDetails.myRole === 'admin') && member.id !== currentUser?.id && member.role !== 'owner'"
                  type="button"
                  @click="handleRemoveMember(member.id, member.name)"
                  class="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0 cursor-pointer"
                  title="조직에서 제외"
                >
                  <UIcon name="i-lucide-user-minus" class="text-sm" />
                </button>
              </div>
            </div>

            <!-- 3. 멤버 초대하기 (소유자 또는 관리자 전용) -->
            <div
              v-if="orgDetails.myRole === 'owner' || orgDetails.myRole === 'admin'"
              class="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3"
            >
              <h5 class="font-bold text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <UIcon name="i-lucide-user-plus" class="text-primary-500" />
                <span>새 구성원 초대 (이메일 발송)</span>
              </h5>

              <div class="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="email"
                  v-model="inviteEmail"
                  placeholder="초대할 구성원의 이메일 주소 (예: user@example.com)"
                  class="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
                <select
                  v-model="inviteRole"
                  class="bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="member">일반 멤버 (Member)</option>
                  <option value="admin">관리자 (Admin)</option>
                </select>
                <UButton
                  size="sm"
                  color="primary"
                  variant="solid"
                  icon="i-lucide-send"
                  :loading="isInviting"
                  @click="handleInviteMember"
                >
                  초대장 보내기
                </UButton>
              </div>

              <!-- 보낸 대기 중인 초대장 목록 (Sent Invitations) -->
              <div v-if="orgDetails.sentInvitations && orgDetails.sentInvitations.length > 0" class="pt-2 space-y-2">
                <h6 class="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  발송된 대기 중인 초대 ({{ orgDetails.sentInvitations.length }}건)
                </h6>
                <div class="space-y-1.5">
                  <div
                    v-for="sent in orgDetails.sentInvitations"
                    :key="sent.id"
                    class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-xs"
                  >
                    <div class="flex items-center gap-2 truncate">
                      <UIcon name="i-lucide-clock" class="text-amber-500 text-sm shrink-0" />
                      <span class="font-mono text-slate-700 dark:text-slate-200 truncate">{{ sent.email }}</span>
                      <span class="text-[10px] px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 uppercase font-mono">
                        {{ sent.role || 'member' }}
                      </span>
                    </div>
                    <button
                      type="button"
                      @click="handleCancelInvitation(sent.id)"
                      class="text-[11px] text-rose-500 hover:underline px-2 py-1 cursor-pointer shrink-0"
                    >
                      초대 취소
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 4. 스마트폰 OwnTracks 기기 식별자 등록 폼 -->
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <div class="flex items-center justify-between">
              <h4 class="font-bold text-sm text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <UIcon name="i-lucide-plus-circle" class="text-primary-500" />
                <span>새 스마트폰 OwnTracks 기기 식별자 등록 (현재 조직 소속)</span>
              </h4>
              <button
                type="button"
                @click="refreshSignals"
                :disabled="isLoadingSignals"
                class="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
                title="OCI 중계 서버의 최신 신호를 다시 조회합니다"
              >
                <UIcon name="i-lucide-refresh-cw" :class="{ 'animate-spin': isLoadingSignals }" />
                <span>신호 다시 조회</span>
              </button>
            </div>

            <!-- 중계 서버 실시간 수신 신호 칩 (원클릭 자동 완성) -->
            <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 space-y-2">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <UIcon name="i-lucide-radio" class="text-emerald-500 animate-pulse" />
                  <span>중계 서버 최근 감지 신호 (스마트폰 발신 신호)</span>
                </div>
                <span class="text-[10px] text-slate-400">클릭 시 아래 양식에 자동 입력됩니다</span>
              </div>

              <div v-if="detectedSignals.length === 0" class="text-xs text-slate-400 py-1">
                최근 48시간 내 수신된 신호가 없습니다. 스마트폰 OwnTracks 앱에서 "위치 전송" 버튼을 눌러보세요.
              </div>

              <div v-else class="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  v-for="sig in detectedSignals"
                  :key="sig.key"
                  type="button"
                  @click="applyDetectedSignal(sig)"
                  class="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:border-emerald-400 dark:hover:border-emerald-700 transition-all text-xs cursor-pointer shadow-2xs group"
                  title="클릭하면 이 스마트폰의 TID 및 기기 식별자가 자동 입력됩니다"
                >
                  <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span class="font-mono font-bold">TID: {{ sig.tidUpper }}</span>
                  <span class="text-[11px] opacity-75 font-mono">({{ sig.username }}/{{ sig.deviceId }})</span>
                  <span v-if="sig.battery !== null" class="text-[10px] px-1 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50">🔋{{ sig.battery }}%</span>
                  <span class="text-[10px] text-emerald-600/80 dark:text-emerald-400/80">{{ sig.timeAgo }}</span>
                  <span class="text-[10px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-medium group-hover:bg-emerald-700">원클릭 입력</span>
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  기기 표시명 <span class="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  v-model="newDevice.device_name"
                  placeholder="예: 아빠 갤럭시 S24"
                  class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
              </div>

              <div>
                <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  OwnTracks 사용자 이름 (Username) <span class="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  v-model="newDevice.owntracks_username"
                  placeholder="예: dad, mom, user"
                  class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
              </div>

              <div>
                <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  기기 ID (Device ID)
                </label>
                <input
                  type="text"
                  v-model="newDevice.device_id"
                  placeholder="예: galaxy, phone, me"
                  class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
              </div>

              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="block font-semibold text-slate-600 dark:text-slate-300">
                    트래커 ID (TID) <span class="text-[10px] text-slate-400 font-normal">(대소문자 무관)</span>
                  </label>
                  <span class="text-[10px] text-slate-400 font-mono">예: me = ME</span>
                </div>
                <div class="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxlength="2"
                    v-model="newDevice.tracker_id"
                    placeholder="예: ME, 24"
                    class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono uppercase focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                  <UButton
                    size="xs"
                    color="gray"
                    variant="soft"
                    icon="i-lucide-activity"
                    :loading="isCheckingSignal"
                    @click="handleCheckSignal"
                    class="shrink-0 whitespace-nowrap"
                    title="입력한 TID의 위치 신호가 중계 서버에 수신되고 있는지 실시간 확인합니다"
                  >
                    신호 확인
                  </UButton>
                </div>
                <!-- 신호 진단 피드백 -->
                <div v-if="signalCheckResult" class="mt-1 text-[11px] flex items-center gap-1">
                  <UIcon
                    :name="signalCheckResult.found ? 'i-lucide-check-circle-2' : 'i-lucide-alert-circle'"
                    :class="signalCheckResult.found ? 'text-emerald-500' : 'text-amber-500'"
                    class="shrink-0"
                  />
                  <span :class="signalCheckResult.found ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400'">
                    {{ signalCheckResult.message }}
                  </span>
                </div>
              </div>
            </div>

            <!-- 색상 선택 및 등록 버튼 -->
            <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div class="flex items-center gap-2.5 text-xs">
                <span class="font-medium text-slate-500">지도/활동 구분 색상:</span>
                <div class="flex items-center gap-1.5">
                  <button
                    v-for="color in colorPresets"
                    :key="color.hex"
                    type="button"
                    @click="newDevice.color = color.hex"
                    :style="{ backgroundColor: color.hex }"
                    :class="[
                      'w-6 h-6 rounded-full transition-transform cursor-pointer',
                      newDevice.color === color.hex ? 'ring-2 ring-offset-2 ring-slate-400 scale-110' : 'hover:scale-105 opacity-80 hover:opacity-100'
                    ]"
                    :title="color.name"
                  />
                </div>
              </div>

              <UButton
                size="sm"
                color="primary"
                variant="solid"
                icon="i-lucide-check"
                :loading="isSavingDevice"
                @click="handleSaveDevice"
              >
                기기 연동 등록
              </UButton>
            </div>
          </div>

          <!-- 등록된 가족 기기 목록 리스트 -->
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <div class="flex items-center justify-between">
              <h4 class="font-bold text-sm text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <UIcon name="i-lucide-smartphone" class="text-primary-500" />
                <span>등록된 가족 기기 목록 (총 {{ allFamilyDevices.length }}대)</span>
              </h4>
              <button
                type="button"
                @click="refreshDevices"
                class="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <UIcon name="i-lucide-refresh-cw" />
                <span>새로고침</span>
              </button>
            </div>

            <div v-if="allFamilyDevices.length === 0" class="text-center py-8 text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl text-xs">
              등록된 기기가 없습니다. 위 양식에서 첫 번째 스마트폰을 등록해주세요.
            </div>

            <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div
                v-for="dev in allFamilyDevices"
                :key="dev.id"
                class="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/50 flex items-center justify-between gap-3 shadow-2xs"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <div
                    class="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 font-bold text-xs shadow-xs"
                    :style="{ backgroundColor: dev.color || '#4f46e5' }"
                  >
                    {{ (dev.tracker_id || dev.owntracks_username || 'D').slice(0, 2).toUpperCase() }}
                  </div>
                  <div class="min-w-0 space-y-0.5">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="font-bold text-xs text-slate-800 dark:text-slate-100 truncate">{{ dev.device_name }}</span>
                      <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono">
                        TID: {{ dev.tracker_id || '없음' }}
                      </span>
                      <!-- 실시간 신호 상태 뱃지 -->
                      <span
                        v-if="getDeviceSignal(dev)"
                        class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"
                        :title="`최근 신호: ${getDeviceSignal(dev)?.timeAgo} (${getDeviceSignal(dev)?.timestampKst}) / 배터리 ${getDeviceSignal(dev)?.battery ?? '?'}%`"
                      >
                        <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span>신호 정상 ({{ getDeviceSignal(dev)?.timeAgo }})</span>
                      </span>
                      <span
                        v-else
                        class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-200 dark:border-slate-700"
                        title="최근 48시간 내 중계 서버에 수신된 신호가 없습니다. 스마트폰 OwnTracks 앱의 Tracker ID 설정을 확인해주세요."
                      >
                        <span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                        <span>신호 대기</span>
                      </span>
                    </div>
                    <div class="flex items-center gap-2 text-[11px] text-slate-400 font-mono truncate">
                      <span>user: <strong>{{ dev.owntracks_username || dev.user_name || '미지정' }}</strong></span>
                      <span>•</span>
                      <span>device: <strong>{{ dev.device_id || 'me' }}</strong></span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  @click="handleDeleteDevice(dev.id, dev.device_name)"
                  class="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0 cursor-pointer"
                  title="기기 삭제"
                >
                  <UIcon name="i-lucide-trash-2" class="text-sm" />
                </button>
              </div>
            </div>
          </div>

          <!-- 스마트폰 OwnTracks 앱 설정 안내 가이드 -->
          <div class="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 space-y-2 text-xs text-indigo-900 dark:text-indigo-200">
            <p class="font-bold flex items-center gap-1.5 text-xs">
              <UIcon name="i-lucide-help-circle" class="text-indigo-500 text-sm" />
              <span>가족 스마트폰 OwnTracks 앱 설정 방법</span>
            </p>
            <ul class="list-disc pl-4 space-y-1 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              <li><strong>모드 (Mode)</strong>: HTTP 모드로 설정</li>
              <li><strong>호스트 URL (Host URL)</strong>: <code class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 font-mono text-primary-600 dark:text-primary-400 font-bold select-all">{{ (settings.relay_url || 'http://your-relay-server:8001').replace(/\/+$/, '') }}/api/owntracks?token=&lt;YOUR_AUTH_TOKEN&gt;</code></li>
              <li><strong>인증(Identification) 설정</strong>:
                <ul class="list-circle pl-4 mt-0.5 space-y-0.5">
                  <li><strong>사용자 이름 (Username)</strong>: 위에서 등록한 가족 영문 이름(예: <code class="font-mono font-bold text-primary-500">dad</code>, <code class="font-mono font-bold text-primary-500">mom</code>)</li>
                  <li><strong>기기 ID (Device ID)</strong>: 스마트폰 모델 또는 고유명(예: <code class="font-mono font-bold text-primary-500">galaxy</code>, <code class="font-mono font-bold text-primary-500">iphone</code>)</li>
                  <li><strong>Tracker ID (TID)</strong>: 2자리 식별자(예: <code class="font-mono font-bold text-primary-500">FA</code>, <code class="font-mono font-bold text-primary-500">MO</code>)</li>
                </ul>
              </li>
            </ul>
          </div>
        </div>

        <!-- ======================================================== -->
        <!-- TAB 2: 화면 및 테마 설정 (Appearance) -->
        <!-- ======================================================== -->
        <div v-else-if="activeTab === 'appearance'" class="space-y-5">
          <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <UIcon name="i-lucide-palette" class="text-violet-500" />
              <span>화면 및 테마 설정 (Appearance)</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">
              타임라인 이동 구간(Activity)의 강조 색상 및 앱 전체 다크/라이트 테마를 변경합니다.
            </p>
          </div>

          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-5">
            <!-- 1) 이동 구간 노드 색상 선택 -->
            <div>
              <label class="block font-semibold text-xs text-slate-700 dark:text-slate-200 mb-1">
                이동 구간(Activity) 노드 강조 색상
              </label>
              <p class="text-[11px] text-slate-400 mb-3">
                차량, 도보 등 이동 노드에 적용되는 고대비 색상을 선택하세요.
              </p>

              <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                <button
                  v-for="preset in activityTheme.presets"
                  :key="preset.id"
                  type="button"
                  @click="activityTheme.setColor(preset.id)"
                  :class="[
                    'flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-all text-center cursor-pointer',
                    activityTheme.selectedColorId.value === preset.id
                      ? 'border-slate-900 dark:border-white ring-2 ring-slate-900/10 dark:ring-white/20 bg-slate-50 dark:bg-slate-800'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  ]"
                >
                  <div
                    class="w-7 h-7 rounded-full flex items-center justify-center text-white shadow-xs text-xs font-bold"
                    :style="{ backgroundColor: preset.color }"
                  >
                    <UIcon v-if="activityTheme.selectedColorId.value === preset.id" name="i-lucide-check" class="text-xs stroke-[3]" />
                  </div>
                  <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {{ preset.name.split(' ')[0] }}
                  </span>
                </button>
              </div>

              <!-- 실시간 미리보기 바 -->
              <div class="mt-3.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="text-[11px] text-slate-400 font-medium">선택된 색상 적용 미리보기:</span>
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
                <span class="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                  WCAG AA 기준 준수 (대조비 4.5:1+)
                </span>
              </div>
            </div>

            <!-- 2) 다크 모드 / 라이트 모드 테마 선택 -->
            <div class="pt-4 border-t border-slate-100 dark:border-slate-800">
              <label class="block font-semibold text-xs text-slate-700 dark:text-slate-200 mb-2">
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
          </div>
        </div>

        <!-- ======================================================== -->
        <!-- TAB 3: 24시 GPS 수집기 (OCI Relay) -->
        <!-- ======================================================== -->
        <div v-else-if="activeTab === 'relay'" class="space-y-5">
          <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <UIcon name="i-lucide-satellite" class="text-amber-500" />
              <span>스마트폰 24시 GPS 실시간 수집기 (OCI Relay)</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">
              스마트폰 OwnTracks에서 OCI 클라우드 중계기로 수집된 24시간 실시간 위치 좌표를 로컬 타임라인/일기로 당겨옵니다.
            </p>
          </div>

          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">OCI 중계기 서버 주소 (URL)</label>
                <input
                  type="text"
                  v-model="settings.relay_url"
                  placeholder="http://your-relay-server:8001"
                  class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
              </div>
              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="block font-semibold text-slate-600 dark:text-slate-300">보안 인증 토큰 (AUTH_TOKEN)</label>
                  <span
                    v-if="secretStatus.relay_token"
                    class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 font-semibold"
                  >
                    {{ envStatus.relay_token ? '.env 설정됨' : '저장됨 (보호됨)' }}
                  </span>
                </div>
                <input
                  type="password"
                  v-model="settings.relay_token"
                  :placeholder="secretStatus.relay_token ? '저장된 토큰 유지 (변경 시에만 새로 입력)' : '중계 서버 인증 토큰 입력'"
                  class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div class="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <UIcon name="i-lucide-clock" class="text-xs text-slate-400" />
                <span>마지막 동기화 시각: <strong class="text-slate-700 dark:text-slate-200">{{ formatKstTime(settings.relay_last_synced_at) }}</strong></span>
                <span v-if="settings.relay_last_sync_count" class="text-indigo-600 dark:text-indigo-400 font-bold">({{ settings.relay_last_sync_count }}건)</span>
              </div>

              <div class="flex items-center gap-2">
                <UButton
                  size="sm"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-wifi"
                  :loading="isTestingRelay"
                  @click="testRelayConnection"
                >
                  연결 테스트
                </UButton>
                <UButton
                  size="sm"
                  color="primary"
                  variant="solid"
                  icon="i-lucide-cloud-download"
                  :loading="isSyncingRelay"
                  @click="syncRelayLocations"
                >
                  지금 GPS 동기화
                </UButton>
              </div>
            </div>

            <!-- 결과 메시지 알림 배너 -->
            <div v-if="relayMsg" :class="[
              'p-3 rounded-xl text-xs flex items-center justify-between gap-2',
              relayMsgSuccess
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
            ]">
              <div class="flex items-center gap-2">
                <UIcon :name="relayMsgSuccess ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'" class="text-sm shrink-0" />
                <span>{{ relayMsg }}</span>
              </div>
              <button type="button" @click="relayMsg = ''" class="text-xs hover:opacity-80">
                <UIcon name="i-lucide-x" />
              </button>
            </div>
          </div>
        </div>

        <!-- ======================================================== -->
        <!-- TAB 4: 위치 주소 & 역지오코딩 -->
        <!-- ======================================================== -->
        <div v-else-if="activeTab === 'geocoding'" class="space-y-5">
          <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <UIcon name="i-lucide-navigation" class="text-teal-500" />
              <span>위치 주소 & 가게명 매핑 (역지오코딩)</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">
              GPS 좌표를 실제 도로명 주소 및 국내 상호명(가게/건물 이름)으로 자동 변환합니다.
            </p>
          </div>

          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4 text-xs">
            <!-- 일괄 변환 실행 -->
            <div class="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
              <div>
                <p class="font-semibold text-slate-700 dark:text-slate-200">기존 타임라인 장소명 일괄 변환</p>
                <p class="text-slate-400 text-[11px] mt-0.5">DB에 저장된 모든 '방문 장소' 좌표를 주소 및 상호명으로 일괄 변환합니다.</p>
              </div>
              <UButton
                size="sm"
                color="primary"
                variant="outline"
                icon="i-lucide-map-pinned"
                :loading="isReGeocoding"
                @click="runReGeocode"
              >
                장소명 일괄 변환 실행
              </UButton>
            </div>

            <div v-if="reGeocodeMsg" class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
              {{ reGeocodeMsg }}
            </div>

            <!-- 로컬 DB 위치 캐시 및 외부 장소 가져오기 -->
            <div class="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3.5">

              <!-- 외부 장소 가져오기 (네이버 / 구글 지도 링크 & 파일) -->
              <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <div class="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xs">
                      <UIcon name="i-lucide-map-pin-plus" />
                    </div>
                    <span class="text-xs font-bold text-slate-800 dark:text-slate-200">
                      외부 지도 장소 가져오기 (Import)
                    </span>
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                      네이버 MY플레이스 폴더 / 개별 장소 / 구글 지도 / 파일
                    </span>
                  </div>

                  <!-- 파일 업로드 숨김 인풋 & 버튼 -->
                  <div class="flex items-center gap-2">
                    <input
                      ref="fileInputRef"
                      type="file"
                      accept=".json,.csv,.geojson"
                      class="hidden"
                      @change="handleFileUpload"
                    />
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="outline"
                      icon="i-lucide-file-up"
                      :loading="isImportingFile"
                      @click="triggerFileInput"
                      title="구글 테이크아웃(저장된 장소.json) 또는 CSV 파일 업로드"
                    >
                      Google Takeout / CSV 파일
                    </UButton>
                  </div>
                </div>

                <!-- 링크 입력 및 가져오기 버튼 -->
                <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div class="relative flex-1">
                    <UIcon name="i-lucide-link-2" class="absolute left-3 top-2.5 text-slate-400 text-xs" />
                    <input
                      type="text"
                      v-model="importUrlInput"
                      @keyup.enter="importPlacesFromUrl"
                      placeholder="네이버 지도 공유 링크(naver.me) 또는 구글 지도 링크를 붙여넣으세요..."
                      class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
                    />
                  </div>
                  <UButton
                    size="xs"
                    color="primary"
                    icon="i-lucide-download-cloud"
                    :loading="isImportingUrl"
                    :disabled="!importUrlInput.trim()"
                    @click="importPlacesFromUrl"
                  >
                    장소 가져오기
                  </UButton>
                </div>

                <!-- 안내 툴팁 / 가이드 -->
                <p class="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <UIcon name="i-lucide-info" class="text-xs text-primary-500 shrink-0" />
                  <span>
                    <strong>네이버 지도 팁:</strong> 네이버 지도 앱 > <strong>[MY플레이스 > 저장]</strong>에서 폴더 우측의 <strong>[공유] ➡️ [링크 복사]</strong>를 붙여넣으면 해당 폴더의 모든 장소가 한 번에 등록됩니다.
                  </span>
                </p>
              </div>

              <!-- 검색 및 필터 바 -->
              <div class="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 text-xs">
                <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                  <div class="relative flex-1 max-w-sm">
                    <UIcon name="i-lucide-search" class="absolute left-3 top-2.5 text-slate-400 text-xs" />
                    <input
                      type="text"
                      v-model="cacheSearchQuery"
                      placeholder="장소명 또는 주소 검색..."
                      class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
                    />
                  </div>

                  <!-- 출처 필터 -->
                  <div class="flex items-center gap-1 bg-white dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px]">
                    <button
                      type="button"
                      v-for="src in [
                        { id: 'all', label: '전체' },
                        { id: 'naver', label: '네이버' },
                        { id: 'kakao', label: '카카오' },
                        { id: 'google', label: '구글' },
                        { id: 'osm', label: 'OSM' }
                      ]"
                      :key="src.id"
                      @click="cacheSourceFilter = src.id; cacheCurrentPage = 1"
                      :class="[
                        'px-2.5 py-1 rounded-md font-medium transition-colors',
                        cacheSourceFilter === src.id
                          ? 'bg-primary-500 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      ]"
                    >
                      {{ src.label }}
                    </button>
                  </div>
                </div>

                <!-- 액션 버튼 및 페이지당 보기 -->
                <div class="flex items-center gap-2 shrink-0">
                  <UButton
                    size="xs"
                    color="error"
                    variant="outline"
                    icon="i-lucide-trash-2"
                    :disabled="selectedCacheKeys.length === 0"
                    :loading="isDeletingSelectedCache"
                    @click="deleteSelectedCacheRows"
                    title="선택한 장소들을 위치 캐시에서 삭제"
                  >
                    <span>선택 {{ selectedCacheKeys.length > 0 ? selectedCacheKeys.length + '개 ' : '' }}삭제</span>
                  </UButton>

                  <UButton
                    size="xs"
                    color="primary"
                    variant="solid"
                    icon="i-lucide-download"
                    :disabled="selectedCacheKeys.length === 0"
                    @click="exportSelectedCacheToOwnTracks"
                    title="선택한 장소들을 스마트폰 OwnTracks 지오펜스(Regions) 가져오기 파일(.otrw)로 다운로드"
                  >
                    <span>내보내기</span>
                  </UButton>

                  <select
                    v-model.number="cachePageLimit"
                    class="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none"
                  >
                    <option :value="10">10개씩</option>
                    <option :value="25">25개씩</option>
                    <option :value="50">50개씩</option>
                    <option :value="100">100개씩</option>
                  </select>
                </div>
              </div>

              <!-- 위치 캐시 테이블 -->
              <div class="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table class="w-full text-left text-xs divide-y divide-slate-200 dark:divide-slate-800">
                  <thead class="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 font-semibold">
                    <tr>
                      <th class="p-3 w-10 text-center">
                        <input
                          type="checkbox"
                          :checked="isAllCacheSelected"
                          @change="toggleAllCacheSelection"
                          class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                        />
                      </th>
                      <th class="p-3 min-w-[220px]">표시명 (지오펜스 이름 / 수정 가능)</th>
                      <th class="p-3 min-w-[260px]">상세 도로명 주소</th>
                      <th class="p-3 w-32">좌표 (위도, 경도)</th>
                      <th class="p-3 w-24 text-center">반경 (m)</th>
                      <th class="p-3 w-20 text-center">출처</th>
                      <th class="p-3 w-20 text-center">관리</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-900">
                    <tr v-if="isCacheLoading">
                      <td colspan="7" class="p-8 text-center text-slate-400">
                        <UIcon name="i-lucide-loader" class="animate-spin text-xl inline-block mb-1" />
                        <p>위치 캐시 목록을 불러오는 중...</p>
                      </td>
                    </tr>
                    <tr v-else-if="!cacheTableData?.list || cacheTableData.list.length === 0">
                      <td colspan="7" class="p-8 text-center text-slate-400">
                        <UIcon name="i-lucide-map-pin-off" class="text-2xl inline-block mb-1 text-slate-300 dark:text-slate-600" />
                        <p>검색 조건에 일치하는 위치 캐시가 없습니다.</p>
                      </td>
                    </tr>
                    <tr
                      v-else
                      v-for="row in cacheTableData.list"
                      :key="row.coord_key"
                      :class="[
                        'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors',
                        selectedCacheKeys.includes(row.coord_key) ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                      ]"
                    >
                      <!-- 1. 선택 체크박스 -->
                      <td class="p-3 text-center">
                        <input
                          type="checkbox"
                          :checked="selectedCacheKeys.includes(row.coord_key)"
                          @change="toggleSelectCacheRow(row.coord_key)"
                          class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
                        />
                      </td>

                      <!-- 2. 표시명 인풋 (기본값 세팅 + 변경 가능) -->
                      <td class="p-3">
                        <div class="flex items-center gap-1.5">
                          <input
                            type="text"
                            :value="getRowEditTitle(row.coord_key, row.title)"
                            @input="setRowEditTitle(row.coord_key, ($event.target as HTMLInputElement).value)"
                            placeholder="지오펜스 표시명 입력..."
                            class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
                          />
                        </div>
                      </td>

                      <!-- 3. 상세 주소 -->
                      <td class="p-3">
                        <p class="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[280px]" :title="row.address">
                          {{ row.address || '주소 정보 없음' }}
                        </p>
                      </td>

                      <!-- 4. 좌표 -->
                      <td class="p-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <span class="inline-flex items-center gap-1" :title="`위도: ${row.lat}, 경도: ${row.lng}`">
                          <UIcon name="i-lucide-navigation" class="text-[10px] text-slate-400" />
                          {{ row.lat.toFixed(4) }}, {{ row.lng.toFixed(4) }}
                        </span>
                      </td>

                      <!-- 5. 반경 (m) -->
                      <td class="p-3 text-center">
                        <input
                          type="number"
                          min="30"
                          max="1000"
                          step="10"
                          :value="getRowRadius(row.coord_key)"
                          @input="setRowRadius(row.coord_key, parseInt(($event.target as HTMLInputElement).value, 10) || 100)"
                          class="w-16 text-center bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                          title="OwnTracks 지오펜스 반경 (m 단위)"
                        />
                      </td>

                      <!-- 6. 출처 배지 -->
                      <td class="p-3 text-center whitespace-nowrap">
                        <span
                          v-if="row.source === 'naver'"
                          class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                        >
                          네이버
                        </span>
                        <span
                          v-else-if="row.source === 'google'"
                          class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                        >
                          구글
                        </span>
                        <span
                          v-else-if="row.source === 'kakao'"
                          class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                        >
                          카카오
                        </span>
                        <span
                          v-else
                          class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                        >
                          {{ row.source ? row.source.toUpperCase() : '기타' }}
                        </span>
                      </td>

                      <!-- 7. DB 영구 저장 및 개별 삭제 버튼 -->
                      <td class="p-3 text-center whitespace-nowrap">
                        <div class="flex items-center justify-center gap-1">
                          <UButton
                            size="xs"
                            color="neutral"
                            variant="ghost"
                            icon="i-lucide-save"
                            :loading="cacheSavingKey === row.coord_key"
                            @click="saveCacheTitle(row)"
                            title="변경된 표시명을 DB 위치 캐시에 영구 저장"
                          />
                          <UButton
                            size="xs"
                            color="error"
                            variant="ghost"
                            icon="i-lucide-trash"
                            @click="deleteSingleCacheRow(row)"
                            title="이 항목을 위치 캐시에서 삭제"
                          />
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <!-- 하단 페이지네이션 컨트롤 -->
              <div v-if="cacheTableData && cacheTableData.totalPages > 1" class="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
                <span class="text-slate-400 text-[11px]">
                  총 {{ cacheTableData.total }}개 중 {{ (cacheTableData.page - 1) * cacheTableData.limit + 1 }} ~ {{ Math.min(cacheTableData.page * cacheTableData.limit, cacheTableData.total) }}번째 표시
                </span>

                <div class="flex items-center gap-1.5">
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-chevron-left"
                    :disabled="cacheTableData.page <= 1"
                    @click="cacheCurrentPage--"
                  >
                    이전
                  </UButton>
                  <span class="px-2 font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {{ cacheTableData.page }} / {{ cacheTableData.totalPages }}
                  </span>
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-chevron-right"
                    :disabled="cacheTableData.page >= cacheTableData.totalPages"
                    @click="cacheCurrentPage++"
                  >
                    다음
                  </UButton>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ======================================================== -->
        <!-- TAB 5: 외부 데이터 연동 (Chrome, 웹훅, JSON) -->
        <!-- ======================================================== -->
        <div v-else-if="activeTab === 'integrations'" class="space-y-5">
          <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <UIcon name="i-lucide-plug" class="text-blue-500" />
              <span>외부 데이터 연동 (Chrome, 웹훅, 타임라인)</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">
              Chrome 브라우저 방문 기록, Google Maps Timeline JSON 파일, 카드 결제 문자 웹훅을 연동합니다.
            </p>
          </div>

          <!-- 1. Google Chrome 방문 기록 설정 -->
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2.5">
                <div class="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-500 flex items-center justify-center">
                  <UIcon name="i-lucide-globe" class="text-lg" />
                </div>
                <div>
                  <h3 class="font-bold text-sm">Chrome 브라우저 히스토리</h3>
                  <p class="text-xs text-slate-400">로컬 PC의 Chrome History SQLite 파일을 직접 읽어 당일 방문 사이트를 동기화합니다.</p>
                </div>
              </div>
              <input
                type="checkbox"
                v-model="settings.chrome_enabled"
                class="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 cursor-pointer"
              />
            </div>

            <div v-if="settings.chrome_enabled" class="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Chrome History 파일 경로</label>
                <div class="flex gap-2">
                  <input
                    type="text"
                    v-model="settings.chrome_path"
                    placeholder="C:\Users\<사용자명>\AppData\Local\Google\Chrome\User Data\Default\History"
                    class="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                  <UButton
                    size="sm"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-refresh-cw"
                    :loading="isTestingChrome"
                    @click="testSyncChrome"
                  >
                    동기화 테스트
                  </UButton>
                </div>
                <p class="text-[11px] text-slate-400 mt-1">
                  * 파일 잠금 회피를 위해 자동으로 임시 디렉터리로 복사한 후 안전하게 읽습니다.
                </p>
              </div>
            </div>
          </div>

          <!-- 2. Google Timeline JSON 가져오기 -->
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-500 flex items-center justify-center">
                <UIcon name="i-lucide-map-pin" class="text-lg" />
              </div>
              <div>
                <h3 class="font-bold text-sm">Google Maps Timeline JSON 가져오기</h3>
                <p class="text-xs text-slate-400">구글 지도 앱에서 내보낸 타임라인 JSON 파일을 업로드하여 위치/경로를 불러옵니다.</p>
              </div>
            </div>

            <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div class="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-5 text-center hover:border-primary-400 transition-colors">
                <UIcon name="i-lucide-upload-cloud" class="text-3xl text-slate-400 mb-1.5" />
                <p class="font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Google Timeline JSON 파일을 선택하세요 (.json)
                </p>
                <p class="text-[11px] text-slate-400 mb-3">
                  E7 형식 및 온디바이스(semanticSegments) 데이터를 자동으로 파싱하며, 중복은 자동으로 건너뜁니다.
                </p>
                <input
                  type="file"
                  accept=".json"
                  @change="handleTimelineFileUpload"
                  class="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-600 hover:file:bg-primary-100 cursor-pointer"
                />
              </div>

              <div v-if="timelineUploadMsg" class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
                {{ timelineUploadMsg }}
              </div>
            </div>
          </div>

          <!-- 3. 카드 결제 / 문자 웹훅 (Webhook) 설정 -->
          <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-500 flex items-center justify-center">
                <UIcon name="i-lucide-credit-card" class="text-lg" />
              </div>
              <div>
                <h3 class="font-bold text-sm">카드 결제 / 지출 웹훅 (Webhook)</h3>
                <p class="text-xs text-slate-400">스마트폰(Tasker, 문자 전달 앱)에서 결제 문자가 오면 내 로컬 서버로 실시간 POST 전송합니다.</p>
              </div>
            </div>

            <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">웹훅 엔드포인트 URL</label>
                <div class="flex items-center gap-2">
                  <input
                    type="text"
                    readonly
                    :value="webhookEndpointUrl"
                    class="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-xs text-slate-600 dark:text-slate-300 select-all"
                  />
                  <UButton size="sm" color="neutral" variant="subtle" icon="i-lucide-copy" @click="copyWebhookUrl">
                    복사
                  </UButton>
                </div>
              </div>

              <div>
                <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">웹훅 보안 토큰 (Secret Token)</label>
                <input
                  type="text"
                  v-model="settings.expense_webhook_token"
                  class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
              </div>

              <div class="p-3.5 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-200/70 dark:border-slate-800">
                <p class="font-semibold text-slate-700 dark:text-slate-200 mb-1">전송할 JSON 포맷 예시 (HTTP POST):</p>
                <pre class="bg-slate-900 text-slate-200 p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{
  "merchant": "스타벅스 강남점",
  "amount": 5500,
  "payMethod": "현대카드",
  "timestamp": "2026-09-06T15:30:00",
  "category": "expense"
}</code></pre>
              </div>
            </div>
          </div>
        </div>

        <!-- ======================================================== -->
        <!-- TAB 6: 데이터베이스 및 백업 관리 -->
        <!-- ======================================================== -->
        <div v-else-if="activeTab === 'database'" class="space-y-5">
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
                @click="exportMarkdownAll"
              >
                전체 내보내기
              </UButton>
            </div>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { authClient } from '~/utils/auth-client';

const route = useRoute();
const router = useRouter();

const activityTheme = useActivityTheme();
const colorMode = useColorMode();

const session = authClient.useSession();
const currentUser = computed(() => session.value?.data?.user || null);

// 조직 상세 정보 및 초대장 상태 조회
const { data: orgData, refresh: refreshOrgData } = await useFetch<any>('/api/organization/details');
const orgDetails = computed(() => orgData.value || {
  isLoggedIn: false,
  currentUser: null,
  activeOrgId: null,
  activeOrg: null,
  myRole: null,
  organizations: [],
  createdCount: 0,
  maxLimit: 3,
  members: [],
  sentInvitations: [],
  receivedInvitations: []
});

// 가족 기기 목록 로드
const { data: devicesData, refresh: refreshDevices } = await useFetch<{
  currentUser: any;
  myDevices: any[];
  allDevices: any[];
  familyMembers: any[];
}>('/api/user/devices');

const allFamilyDevices = computed(() => devicesData.value?.allDevices || []);
const myRegisteredDevices = computed(() => devicesData.value?.myDevices || []);

// 실시간 스마트폰 신호 조회 (TID 및 중계 서버 수신 상태)
const { data: signalsData, refresh: refreshSignals, status: signalsStatus } = await useFetch<{
  success: boolean;
  count: number;
  signals: any[];
}>('/api/user/devices/signals');

const detectedSignals = computed(() => signalsData.value?.signals || []);
const isLoadingSignals = computed(() => signalsStatus.value === 'pending');

// 탭 상태 및 URL 쿼리 연동
const validTabs = ['family', 'appearance', 'relay', 'geocoding', 'integrations', 'database'] as const;
type TabId = typeof validTabs[number];

const activeTab = ref<TabId>(
  validTabs.includes(route.query.tab as TabId) ? (route.query.tab as TabId) : 'family'
);

watch(
  () => route.query.tab,
  (newTab) => {
    if (newTab && validTabs.includes(newTab as TabId)) {
      activeTab.value = newTab as TabId;
    }
  }
);

const setTab = (tabId: TabId) => {
  activeTab.value = tabId;
  router.replace({ query: { ...route.query, tab: tabId } });
};

// 사이드바 네비게이션 정의
const navGroups = computed(() => [
  {
    title: '조직 및 계정',
    items: [
      {
        id: 'family' as TabId,
        label: '조직 & 멤버 관리',
        icon: 'i-lucide-building-2',
        badge: orgDetails.value.organizations?.length ? `${orgDetails.value.organizations.length}개 조직` : undefined
      }
    ]
  },
  {
    title: '환경 설정',
    items: [
      {
        id: 'appearance' as TabId,
        label: '화면 및 테마',
        icon: 'i-lucide-palette'
      }
    ]
  },
  {
    title: '위치 및 동기화',
    items: [
      {
        id: 'relay' as TabId,
        label: '24시 GPS 수집기 (OCI)',
        icon: 'i-lucide-satellite',
        tag: '24h'
      },
      {
        id: 'geocoding' as TabId,
        label: '위치 주소 & 역지오코딩',
        icon: 'i-lucide-navigation'
      },
      {
        id: 'integrations' as TabId,
        label: '외부 데이터 연동',
        icon: 'i-lucide-plug'
      }
    ]
  },
  {
    title: '시스템',
    items: [
      {
        id: 'database' as TabId,
        label: '데이터베이스 및 백업',
        icon: 'i-lucide-database'
      }
    ]
  }
]);

const allNavItems = computed(() => navGroups.value.flatMap(g => g.items));

// 새 조직 생성 상태
const showCreateOrgForm = ref(false);
const newOrg = reactive({
  name: '',
  slug: ''
});
const isCreatingOrg = ref(false);

const handleCreateOrganization = async () => {
  if (!newOrg.name.trim()) {
    alert('조직 이름을 입력해주세요.');
    return;
  }
  isCreatingOrg.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'create',
        name: newOrg.name.trim(),
        slug: newOrg.slug.trim()
      }
    });
    alert(res.message);
    newOrg.name = '';
    newOrg.slug = '';
    showCreateOrgForm.value = false;
    await refreshOrgData();
    await refreshDevices();
  } catch (err: any) {
    alert(`조직 생성 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  } finally {
    isCreatingOrg.value = false;
  }
};

const isSwitchingOrg = ref(false);
const handleSwitchOrganization = async (orgId: string) => {
  if (orgId === orgDetails.value.activeOrgId) return;
  isSwitchingOrg.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'set_active',
        organizationId: orgId
      }
    });
    await refreshOrgData();
    await refreshDevices();
  } catch (err: any) {
    alert(`조직 전환 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  } finally {
    isSwitchingOrg.value = false;
  }
};

// 멤버 초대 상태
const inviteEmail = ref('');
const inviteRole = ref<'member' | 'admin'>('member');
const isInviting = ref(false);

const handleInviteMember = async () => {
  if (!inviteEmail.value.trim() || !inviteEmail.value.includes('@')) {
    alert('올바른 이메일 주소를 입력해주세요.');
    return;
  }
  isInviting.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'invite',
        organizationId: orgDetails.value.activeOrgId,
        email: inviteEmail.value.trim(),
        role: inviteRole.value
      }
    });
    alert(res.message);
    inviteEmail.value = '';
    await refreshOrgData();
  } catch (err: any) {
    alert(`초대 발송 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  } finally {
    isInviting.value = false;
  }
};

const handleAcceptInvitation = async (invitationId: string) => {
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'accept',
        invitationId
      }
    });
    alert(res.message);
    await refreshOrgData();
    await refreshDevices();
  } catch (err: any) {
    alert(`초대 수락 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  }
};

const handleRejectInvitation = async (invitationId: string) => {
  if (!confirm('이 조직의 초대를 거절하시겠습니까?')) return;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'reject',
        invitationId
      }
    });
    alert(res.message);
    await refreshOrgData();
  } catch (err: any) {
    alert(`초대 거절 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  }
};

const handleCancelInvitation = async (invitationId: string) => {
  if (!confirm('발송된 초대장을 취소하시겠습니까?')) return;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'cancel',
        invitationId
      }
    });
    alert(res.message);
    await refreshOrgData();
  } catch (err: any) {
    alert(`초대 취소 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  }
};

const handleRemoveMember = async (targetUserId: string, targetName: string) => {
  if (!confirm(`"${targetName}" 멤버를 조직에서 제외하시겠습니까?`)) return;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'remove_member',
        organizationId: orgDetails.value.activeOrgId,
        userId: targetUserId
      }
    });
    alert(res.message);
    await refreshOrgData();
    await refreshDevices();
  } catch (err: any) {
    alert(`멤버 제외 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  }
};

// 기기 등록 상태
const newDevice = reactive({
  device_name: '',
  owntracks_username: '',
  device_id: '',
  tracker_id: '',
  color: '#4f46e5'
});

const isSavingDevice = ref(false);
const isCheckingSignal = ref(false);
const signalCheckResult = ref<{ found: boolean; message: string; signal?: any } | null>(null);

const colorPresets = [
  { name: '인디고', hex: '#4f46e5' },
  { name: '에메랄드', hex: '#10b981' },
  { name: '로즈', hex: '#f43f5e' },
  { name: '앰버', hex: '#f59e0b' },
  { name: '스카이', hex: '#0284c7' },
  { name: '퍼플', hex: '#9333ea' }
];

const handleCheckSignal = async () => {
  const tid = (newDevice.tracker_id || '').trim();
  if (!tid) {
    alert('확인할 트래커 ID(TID)를 입력해주세요. (예: me, 24)');
    return;
  }
  isCheckingSignal.value = true;
  signalCheckResult.value = null;
  try {
    const res = await $fetch<any>(`/api/user/devices/signals?tid=${encodeURIComponent(tid)}`);
    if (res.queryMatch) {
      signalCheckResult.value = res.queryMatch;
    } else {
      signalCheckResult.value = {
        found: false,
        message: `최근 수신된 신호 중 '${tid.toUpperCase()}' TID를 찾을 수 없습니다.`
      };
    }
    await refreshSignals();
  } catch (err: any) {
    signalCheckResult.value = {
      found: false,
      message: `신호 확인 실패: ${err.message || '서버 응답 없음'}`
    };
  } finally {
    isCheckingSignal.value = false;
  }
};

const applyDetectedSignal = (sig: any) => {
  newDevice.tracker_id = sig.tidUpper || sig.tid || '';
  newDevice.owntracks_username = sig.username || '';
  newDevice.device_id = sig.deviceId || '';
  if (!newDevice.device_name) {
    newDevice.device_name = `${sig.username} 스마트폰 (${sig.deviceId})`;
  }
  signalCheckResult.value = {
    found: true,
    message: `감지된 신호가 자동 입력되었습니다! (${sig.timeAgo} 수신, 배터리 ${sig.battery ?? '?'}%)`,
    signal: sig
  };
};

const getDeviceSignal = (dev: any) => {
  if (!detectedSignals.value || detectedSignals.value.length === 0) return null;
  const devTid = (dev.tracker_id || '').toLowerCase();
  const devUser = (dev.owntracks_username || '').toLowerCase();
  const devDev = (dev.device_id || '').toLowerCase();

  return detectedSignals.value.find(s => {
    if (devTid && s.tid && s.tid.toLowerCase() === devTid) return true;
    if (devUser && devDev && s.username.toLowerCase() === devUser && s.deviceId.toLowerCase() === devDev) return true;
    return false;
  }) || null;
};

const handleSaveDevice = async () => {
  if (!newDevice.owntracks_username && !newDevice.device_id && !newDevice.tracker_id) {
    alert('OwnTracks 사용자 이름(Username) 또는 기기 ID를 입력해주세요.');
    return;
  }

  // 1. TID 신호 사전 확인 (중계 서버에 없는 신호인 경우 사용자에게 확인 경고)
  const enteredTid = (newDevice.tracker_id || '').trim().toLowerCase();
  if (enteredTid && detectedSignals.value.length > 0) {
    const matched = detectedSignals.value.find(s => s.tid.toLowerCase() === enteredTid);
    if (!matched) {
      const activeTids = detectedSignals.value.map(s => s.tidUpper).filter(Boolean).join(', ');
      const proceed = confirm(
        `⚠️ 입력하신 TID '${newDevice.tracker_id.toUpperCase()}'에 대한 위치 신호가 최근 중계 서버에 감지되지 않았습니다.\n\n` +
        `스마트폰 OwnTracks 앱 설정(Preferences > Identification > Tracker ID)과 일치하지 않으면 위치 데이터가 동기화되지 않습니다.\n` +
        (activeTids ? `(현재 중계 서버 감지 TID: ${activeTids})\n\n` : '\n') +
        `그래도 이대로 등록을 진행하시겠습니까?`
      );
      if (!proceed) return;
    }
  }

  isSavingDevice.value = true;
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/user/devices', {
      method: 'POST',
      body: {
        device_name: newDevice.device_name || `${newDevice.owntracks_username} 기기`,
        owntracks_username: newDevice.owntracks_username,
        device_id: newDevice.device_id,
        tracker_id: newDevice.tracker_id,
        color: newDevice.color,
        organization_id: orgDetails.value.activeOrgId || null
      }
    });
    alert(res.message);
    newDevice.device_name = '';
    newDevice.tracker_id = '';
    signalCheckResult.value = null;
    await refreshDevices();
    await refreshOrgData();
    await refreshSignals();
  } catch (err: any) {
    alert(`기기 등록 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  } finally {
    isSavingDevice.value = false;
  }
};

const handleDeleteDevice = async (id: string, name: string) => {
  if (!confirm(`"${name}" 기기 연동을 해제하시겠습니까?`)) return;
  try {
    const res = await $fetch<{ success: boolean; message: string }>(`/api/user/devices/${id}`, {
      method: 'DELETE'
    });
    alert(res.message);
    await refreshDevices();
    await refreshOrgData();
  } catch (err: any) {
    alert(`삭제 실패: ${err.data?.statusMessage || err.data?.message || err.message}`);
  }
};

const isSavingSettings = ref(false);
const isTestingChrome = ref(false);
const isReGeocoding = ref(false);
const isTestingRelay = ref(false);
const isSyncingRelay = ref(false);
const relayMsg = ref('');
const relayMsgSuccess = ref(true);
const timelineUploadMsg = ref('');
const reGeocodeMsg = ref('');

const settings = reactive({
  chrome_enabled: true,
  chrome_path: '',
  kakao_api_key: '',
  expense_webhook_token: '',
  relay_url: '',
  relay_token: '',
  relay_last_synced_at: '',
  relay_last_sync_count: ''
});

const secretStatus = reactive({
  kakao_api_key: false,
  relay_token: false
});

const envStatus = reactive({
  kakao_api_key: false,
  relay_url: false,
  relay_token: false
});

// 초기 설정 로드
const { data: initialSettings } = await useFetch<{
  settings: Record<string, string>;
  secretStatus?: Record<string, boolean>;
  envStatus?: Record<string, boolean>;
}>('/api/settings');

if (initialSettings.value?.settings) {
  const s = initialSettings.value.settings;
  settings.chrome_path = s.chrome_path || '';
  settings.chrome_enabled = s.chrome_enabled !== 'false';
  settings.kakao_api_key = '';
  settings.expense_webhook_token = s.expense_webhook_token || '';
  settings.relay_url = s.relay_url || '';
  settings.relay_token = '';
  settings.relay_last_synced_at = s.relay_last_synced_at || '';
  settings.relay_last_sync_count = s.relay_last_sync_count || '';
  if (s.activity_color) {
    activityTheme.setColor(s.activity_color, false);
  }
}
if (initialSettings.value?.secretStatus) {
  secretStatus.kakao_api_key = Boolean(initialSettings.value.secretStatus.kakao_api_key);
  secretStatus.relay_token = Boolean(initialSettings.value.secretStatus.relay_token);
}
if (initialSettings.value?.envStatus) {
  envStatus.kakao_api_key = Boolean(initialSettings.value.envStatus.kakao_api_key);
  envStatus.relay_url = Boolean(initialSettings.value.envStatus.relay_url);
  envStatus.relay_token = Boolean(initialSettings.value.envStatus.relay_token);
}

const webhookEndpointUrl = computed(() => {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/expense?token=${settings.expense_webhook_token}`;
  }
  return `/api/sync/expense?token=${settings.expense_webhook_token}`;
});

const copyWebhookUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(webhookEndpointUrl.value);
    alert('웹훅 URL이 클립보드에 복사되었습니다.');
  }
};

const saveSettings = async () => {
  isSavingSettings.value = true;
  try {
    await $fetch('/api/settings', {
      method: 'POST',
      body: {
        chrome_path: settings.chrome_path,
        chrome_enabled: String(settings.chrome_enabled),
        kakao_api_key: settings.kakao_api_key,
        expense_webhook_token: settings.expense_webhook_token,
        activity_color: activityTheme.selectedColorId.value,
        relay_url: settings.relay_url,
        relay_token: settings.relay_token
      }
    });
    if (settings.relay_token.trim()) {
      secretStatus.relay_token = true;
      settings.relay_token = '';
    }
    if (settings.kakao_api_key.trim()) {
      secretStatus.kakao_api_key = true;
      settings.kakao_api_key = '';
    }
    alert('설정이 저장되었습니다.');
  } catch (err: any) {
    alert(`설정 저장 실패: ${err.message}`);
  } finally {
    isSavingSettings.value = false;
  }
};

const testRelayConnection = async () => {
  isTestingRelay.value = true;
  relayMsg.value = '';
  try {
    const res = await $fetch<{ success: boolean; message: string; totalPoints?: number }>('/api/sync/relay-test', {
      method: 'POST',
      body: {
        url: settings.relay_url,
        token: settings.relay_token
      }
    });
    relayMsgSuccess.value = res.success;
    relayMsg.value = res.message;
    if (res.success) {
      alert(res.message);
    }
  } catch (err: any) {
    relayMsgSuccess.value = false;
    relayMsg.value = err.data?.message || err.message || 'OCI 중계기 연결 실패';
    alert(relayMsg.value);
  } finally {
    isTestingRelay.value = false;
  }
};

const syncRelayLocations = async () => {
  isSyncingRelay.value = true;
  relayMsg.value = '';
  try {
    const res = await $fetch<{
      success: boolean;
      totalPoints: number;
      eventsCreated: number;
      visitsCount: number;
      activitiesCount: number;
      latestTimestamp?: string;
      message: string;
    }>('/api/sync/relay', {
      method: 'POST',
      body: {
        url: settings.relay_url,
        token: settings.relay_token
      }
    });
    relayMsgSuccess.value = res.success;
    relayMsg.value = res.message;
    if (res.latestTimestamp) {
      settings.relay_last_synced_at = res.latestTimestamp;
      settings.relay_last_sync_count = String(res.totalPoints);
    }
    alert(res.message);
  } catch (err: any) {
    relayMsgSuccess.value = false;
    relayMsg.value = err.data?.message || err.message || '동기화 중 오류가 발생했습니다.';
    alert(relayMsg.value);
  } finally {
    isSyncingRelay.value = false;
  }
};

const formatKstTime = (ts?: string) => {
  if (!ts) return '동기화 기록 없음';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(d) + ' (한국 시각)';
};

// 위치 캐시 통계 로드
const { data: cacheStats, refresh: refreshCacheStats } = await useFetch<{
  totalCount: number;
  kakaoCount: number;
  osmCount: number;
  recentPlaces: any[];
}>('/api/settings/cache-stats');

// 위치 캐시 테이블 & OwnTracks 지오펜스 내보내기 관리 상태
const cacheSearchQuery = ref('');
const cacheSourceFilter = ref('all');
const cacheCurrentPage = ref(1);
const cachePageLimit = ref(25);
const selectedCacheKeys = ref<string[]>([]);
const cacheSavingKey = ref<string | null>(null);

// 지도 링크 및 파일 가져오기 상태
const importUrlInput = ref('');
const isImportingUrl = ref(false);
const isImportingFile = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

const triggerFileInput = () => {
  fileInputRef.value?.click();
};

const handleFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;

  isImportingFile.value = true;
  try {
    const text = await file.text();
    const res = await $fetch<{
      success: boolean;
      message: string;
      folderName: string;
      count: number;
      places: any[];
    }>('/api/settings/import-places', {
      method: 'POST',
      body: {
        fileContent: text,
        fileName: file.name
      }
    });

    alert(`[${res.folderName}] ${res.message}`);
    await refreshCacheStats();
    await refreshCacheTable();

    if (res.places && res.places.length > 0) {
      const newKeys = res.places.map((p: any) => p.coord_key);
      selectedCacheKeys.value = Array.from(new Set([...selectedCacheKeys.value, ...newKeys]));
    }
  } catch (err: any) {
    alert(`파일 가져오기 실패: ${err.data?.statusMessage || err.message}`);
  } finally {
    isImportingFile.value = false;
    if (target) target.value = '';
  }
};

const importPlacesFromUrl = async () => {
  const url = importUrlInput.value.trim();
  if (!url) {
    alert('네이버 지도 또는 구글 지도 링크를 입력해주세요.');
    return;
  }

  isImportingUrl.value = true;
  try {
    const res = await $fetch<{
      success: boolean;
      message: string;
      folderName: string;
      totalCount: number;
      newCount: number;
      existingCount: number;
      places: any[];
    }>('/api/settings/import-places', {
      method: 'POST',
      body: { url }
    });

    alert(`[${res.folderName}] ${res.message}`);
    importUrlInput.value = '';
    await refreshCacheStats();
    await refreshCacheTable();

    if (res.places && res.places.length > 0) {
      const newKeys = res.places.map((p: any) => p.coord_key);
      selectedCacheKeys.value = Array.from(new Set([...selectedCacheKeys.value, ...newKeys]));
    }
  } catch (err: any) {
    alert(`장소 가져오기 실패: ${err.data?.statusMessage || err.message}`);
  } finally {
    isImportingUrl.value = false;
  }
};

// 위치 캐시 목록 패치
const { data: cacheTableData, pending: isCacheLoading, refresh: refreshCacheTable } = await useFetch<{
  success: boolean;
  list: any[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}>(() => '/api/settings/location-cache', {
  query: {
    search: cacheSearchQuery,
    source: cacheSourceFilter,
    page: cacheCurrentPage,
    limit: cachePageLimit
  },
  watch: [cacheSearchQuery, cacheSourceFilter, cacheCurrentPage, cachePageLimit]
});

// 전체 항목 캐시 맵 (페이징 전환 시에도 선택 항목 보존)
const cachedItemMap = new Map<string, any>();

// 클라이언트 사이드 수정 가능한 행 맵 (표시명, 반경)
const editableCacheRows = ref<Map<string, { editTitle: string; radius: number }>>(new Map());

watch(() => cacheTableData.value?.list, (newList) => {
  if (newList) {
    for (const item of newList) {
      cachedItemMap.set(item.coord_key, item);
      if (!editableCacheRows.value.has(item.coord_key)) {
        editableCacheRows.value.set(item.coord_key, {
          editTitle: item.title || '',
          radius: 100
        });
      }
    }
  }
}, { immediate: true });

const getRowEditTitle = (key: string, fallback: string) => {
  return editableCacheRows.value.get(key)?.editTitle ?? fallback;
};

const setRowEditTitle = (key: string, val: string) => {
  const current = editableCacheRows.value.get(key) || { editTitle: '', radius: 100 };
  current.editTitle = val;
  editableCacheRows.value.set(key, current);
};

const getRowRadius = (key: string) => {
  return editableCacheRows.value.get(key)?.radius ?? 100;
};

const setRowRadius = (key: string, val: number) => {
  const current = editableCacheRows.value.get(key) || { editTitle: '', radius: 100 };
  current.radius = val;
  editableCacheRows.value.set(key, current);
};

// 표시명 DB 영구 저장
const saveCacheTitle = async (row: any) => {
  const newTitle = getRowEditTitle(row.coord_key, row.title).trim();
  if (!newTitle) {
    alert('표시명을 입력해주세요.');
    return;
  }
  cacheSavingKey.value = row.coord_key;
  try {
    await $fetch('/api/settings/location-cache', {
      method: 'PUT',
      body: {
        coord_key: row.coord_key,
        title: newTitle
      }
    });
    row.title = newTitle;
    alert(`"${newTitle}" 표시명이 DB 위치 캐시에 저장되었습니다.`);
    await refreshCacheStats();
  } catch (err: any) {
    alert(`저장 실패: ${err.message}`);
  } finally {
    cacheSavingKey.value = null;
  }
};

// 위치 캐시 항목 삭제 제어
const isDeletingSelectedCache = ref(false);

const deleteSelectedCacheRows = async () => {
  if (selectedCacheKeys.value.length === 0) return;
  const count = selectedCacheKeys.value.length;
  if (!confirm(`선택하신 ${count}개의 위치 캐시 항목을 정말 삭제하시겠습니까?`)) {
    return;
  }

  isDeletingSelectedCache.value = true;
  try {
    const res = await $fetch<{ success: boolean; deletedCount: number; message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { coord_keys: selectedCacheKeys.value }
    });
    alert(res.message);
    selectedCacheKeys.value = [];
    await refreshCacheStats();
    await refreshCacheTable();
  } catch (err: any) {
    alert(`삭제 실패: ${err.data?.statusMessage || err.message}`);
  } finally {
    isDeletingSelectedCache.value = false;
  }
};

const deleteSingleCacheRow = async (row: any) => {
  const title = getRowEditTitle(row.coord_key, row.title);
  if (!confirm(`"${title}" 항목을 위치 캐시에서 삭제하시겠습니까?`)) {
    return;
  }

  try {
    const res = await $fetch<{ success: boolean; deletedCount: number; message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { coord_key: row.coord_key }
    });
    alert(res.message);
    selectedCacheKeys.value = selectedCacheKeys.value.filter(k => k !== row.coord_key);
    await refreshCacheStats();
    await refreshCacheTable();
  } catch (err: any) {
    alert(`삭제 실패: ${err.data?.statusMessage || err.message}`);
  }
};

// 체크박스 선택 제어
const isAllCacheSelected = computed(() => {
  const list = cacheTableData.value?.list || [];
  if (list.length === 0) return false;
  return list.every((item: any) => selectedCacheKeys.value.includes(item.coord_key));
});

const toggleAllCacheSelection = () => {
  const list = cacheTableData.value?.list || [];
  if (isAllCacheSelected.value) {
    selectedCacheKeys.value = selectedCacheKeys.value.filter(
      k => !list.some((item: any) => item.coord_key === k)
    );
  } else {
    const keysToAdd = list.map((item: any) => item.coord_key);
    selectedCacheKeys.value = Array.from(new Set([...selectedCacheKeys.value, ...keysToAdd]));
  }
};

const toggleSelectCacheRow = (key: string) => {
  const idx = selectedCacheKeys.value.indexOf(key);
  if (idx > -1) {
    selectedCacheKeys.value.splice(idx, 1);
  } else {
    selectedCacheKeys.value.push(key);
  }
};

// OwnTracks 지오펜스(Regions/Waypoints) 파일 내보내기 (.otrw)
const exportSelectedCacheToOwnTracks = () => {
  if (selectedCacheKeys.value.length === 0) {
    alert('내보낼 장소를 1개 이상 선택해주세요.');
    return;
  }

  const selectedItems: any[] = [];
  for (const key of selectedCacheKeys.value) {
    const item = cachedItemMap.get(key) || cacheTableData.value?.list?.find((r: any) => r.coord_key === key);
    if (item && item.lat && item.lng) {
      selectedItems.push(item);
    }
  }

  if (selectedItems.length === 0) {
    alert('선택한 항목 중 유효한 GPS 좌표를 찾지 못했습니다.');
    return;
  }

  const waypoints = selectedItems.map((item: any) => {
    const lat = typeof item.lat === 'number' ? item.lat : parseFloat(item.lat);
    const lng = typeof item.lng === 'number' ? item.lng : parseFloat(item.lng);
    const tst = Math.floor(new Date(item.updated_at || item.created_at).getTime() / 1000) || Math.floor(Date.now() / 1000);
    const title = getRowEditTitle(item.coord_key, item.title).trim() || item.title || '지오펜스 장소';
    const rad = getRowRadius(item.coord_key) || 100;

    return {
      _type: 'waypoint',
      tst,
      lat,
      lon: lng,
      rad,
      desc: title
    };
  });

  const payload = {
    _type: 'waypoints',
    waypoints
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const today = new Date().toISOString().split('T')[0];
  a.download = `owntracks_regions_${today}.otrw`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  alert(`선택하신 ${waypoints.length}개 장소가 OwnTracks 지오펜스 파일(owntracks_regions_${today}.otrw)로 다운로드되었습니다!\n스마트폰 OwnTracks 앱(Regions > Import)에서 불러오세요.`);
};

const runReGeocode = async () => {
  isReGeocoding.value = true;
  reGeocodeMsg.value = '좌표 역지오코딩 변환을 진행 중입니다...';
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/sync/re-geocode', {
      method: 'POST'
    });
    reGeocodeMsg.value = res.message;
    await refreshCacheStats();
    alert(res.message);
  } catch (err: any) {
    alert(`장소명 변환 중 오류: ${err.message}`);
  } finally {
    isReGeocoding.value = false;
  }
};

const testSyncChrome = async () => {
  isTestingChrome.value = true;
  try {
    const today = new Date().toISOString().split('T')[0];
    const res = await $fetch<{ success: boolean; message: string; importedCount?: number }>('/api/sync/chrome', {
      method: 'POST',
      body: { date: today }
    });
    alert(res.message);
  } catch (err: any) {
    alert(`크롬 동기화 실패: ${err.message}`);
  } finally {
    isTestingChrome.value = false;
  }
};

const handleTimelineFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  if (!target.files || target.files.length === 0) return;

  const file = target.files[0];
  const reader = new FileReader();

  reader.onload = async (e) => {
    try {
      const content = e.target?.result as string;
      const res = await $fetch<{ success: boolean; message: string }>('/api/sync/timeline', {
        method: 'POST',
        body: { data: content }
      });
      timelineUploadMsg.value = res.message;
      alert(res.message);
    } catch (err: any) {
      alert(`타임라인 파일 처리 오류: ${err.message}`);
    }
  };

  reader.readAsText(file);
};

const exportMarkdownAll = async () => {
  try {
    const res = await $fetch<{ count: number; files: { filename: string; content: string }[] }>('/api/export/markdown');
    if (!res.files || res.files.length === 0) {
      alert('내보낼 일기가 없습니다.');
      return;
    }

    for (const f of res.files) {
      const blob = new Blob([f.content], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.filename;
      a.click();
      URL.revokeObjectURL(url);
    }
    alert(`총 ${res.count}개의 마크다운 파일이 다운로드되었습니다!`);
  } catch (err: any) {
    alert(`내보내기 실패: ${err.message}`);
  }
};
</script>
