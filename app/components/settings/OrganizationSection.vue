<template>
  <div class="space-y-6">
    <div class="pb-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
      <div>
        <h2 class="text-lg font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
          <UIcon name="i-lucide-building-2" class="text-primary-500" />
          <span>조직 & 멤버 관리 (Organizations)</span>
        </h2>
        <p class="text-xs text-zinc-500 mt-0.5">
          GitHub 스타일로 최대 3개의 조직을 생성하고, 이메일로 구성원을 초대하여 위치 기기 및 타임라인을 공유합니다.
        </p>
      </div>
      <AppUserMenu />
    </div>

    <!-- 0. 나에게 도착한 조직 초대장 알림 -->
    <div
      v-if="orgDetails.receivedInvitations && orgDetails.receivedInvitations.length > 0"
      class="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 shadow-xs space-y-3"
    >
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-xs">
          <UIcon name="i-lucide-mail" class="text-base text-amber-700 dark:text-amber-300" />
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
          class="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-amber-200/80 dark:border-amber-800/60 shadow-2xs space-y-2.5"
        >
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <div class="w-7 h-7 rounded-lg bg-gof-100 dark:bg-gof-900 text-gof-700 dark:text-gof-300 flex items-center justify-center font-bold text-xs">
                {{ inv.organization_name ? inv.organization_name.slice(0, 1) : 'O' }}
              </div>
              <div>
                <h4 class="font-bold text-xs text-zinc-800 dark:text-zinc-100">
                  {{ inv.organization_name }}
                </h4>
                <p class="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono">
                  @{{ inv.organization_slug }}
                </p>
              </div>
            </div>
            <span class="text-[10px] px-2 py-0.5 rounded-full font-mono uppercase bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
              {{ inv.role || 'member' }}
            </span>
          </div>

          <div class="text-[11px] text-zinc-500 dark:text-zinc-400">
            초대자: <strong>{{ inv.inviter_name || inv.inviter_email }}</strong>
          </div>

          <div class="flex items-center gap-2 pt-1 border-t border-zinc-100 dark:border-zinc-800">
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

    <!-- 1. 활성 조직 개요 및 전환 카드 -->
    <div class="pb-6 border-b border-zinc-200 dark:border-zinc-800 last:border-b-0 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-gof-500 to-gof-700 text-white flex items-center justify-center font-bold text-base shadow-sm">
            {{ orgDetails.activeOrg ? orgDetails.activeOrg.name.slice(0, 1) : '🏢' }}
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h3 class="font-bold text-sm sm:text-base text-zinc-800 dark:text-zinc-100">
                {{ orgDetails.activeOrg ? orgDetails.activeOrg.name : '생성된 조직 없음' }}
              </h3>
              <span
                v-if="orgDetails.myRole"
                class="text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase"
                :class="[
                  orgDetails.myRole === 'owner' ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                  : orgDetails.myRole === 'admin' ? 'bg-gof-100 dark:bg-gof-900 text-gof-700 dark:text-gof-300'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                ]"
              >
                {{ orgDetails.myRole === 'owner' ? '👑 소유자 (Owner)' : orgDetails.myRole === 'admin' ? '🛡️ 관리자 (Admin)' : '👤 멤버 (Member)' }}
              </span>
            </div>
            <p class="text-xs text-zinc-500 dark:text-zinc-400 font-mono mt-0.5">
              {{ orgDetails.activeOrg ? `@${orgDetails.activeOrg.slug} • 멤버 ${orgDetails.members.length}명 • 기기 ${deviceCount}대` : '새 조직을 만들어 가족 및 팀원과 라이프로그를 공유하세요.' }}
            </p>
          </div>
        </div>

        <!-- 우측: 조직 생성 쿼터 및 전환 셀렉터 / 생성 버튼 -->
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="text-right">
            <span class="text-[11px] text-zinc-500 dark:text-zinc-400 block">조직 생성 한도</span>
            <span class="text-xs font-bold font-mono" :class="orgDetails.createdCount >= 3 ? 'text-rose-500' : 'text-primary-700 dark:text-primary-400'">
              {{ orgDetails.createdCount }} / 3개 생성됨
            </span>
          </div>

          <div v-if="orgDetails.organizations && orgDetails.organizations.length > 1" class="flex items-center gap-1.5 bg-zinc-50 dark:bg-zinc-800 px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs">
            <span class="text-zinc-500 dark:text-zinc-400 text-[11px]">조직 전환:</span>
            <select
              :value="orgDetails.activeOrgId"
              :disabled="isSwitchingOrg"
              class="bg-transparent border-none text-xs font-semibold text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
              @change="handleSwitchOrganization(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="o in orgDetails.organizations" :key="o.id" :value="o.id">
                {{ o.name }} ({{ o.role }})
              </option>
            </select>
          </div>

          <UButton
            size="sm"
            :color="orgDetails.createdCount >= 3 ? 'neutral' : 'primary'"
            :variant="orgDetails.createdCount >= 3 ? 'outline' : 'solid'"
            icon="i-lucide-plus"
            :disabled="orgDetails.createdCount >= 3"
            :title="orgDetails.createdCount >= 3 ? '조직은 최대 3개까지만 생성할 수 있습니다.' : '새 조직 만들기'"
            @click="showCreateOrgForm = !showCreateOrgForm"
          >
            <span>{{ orgDetails.createdCount >= 3 ? '한도 도달 (3/3)' : '새 조직 만들기' }}</span>
          </UButton>
        </div>
      </div>

      <!-- 새 조직 만들기 입력 폼 -->
      <div
        v-if="showCreateOrgForm && orgDetails.createdCount < 3"
        class="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 space-y-3 text-xs"
      >
        <div class="flex items-center justify-between pb-2 border-b border-zinc-200 dark:border-zinc-800">
          <h4 class="font-bold text-xs text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-plus-circle" class="text-primary-500" />
            <span>새 조직 생성 (최대 3개까지 생성 가능)</span>
          </h4>
          <button
            type="button"
            class="text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1"
            @click="showCreateOrgForm = false"
          >
            <UIcon name="i-lucide-x" />
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
              조직 이름 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="newOrg.name"
              type="text"
              placeholder="예: 우리 가족, Antigravity Lab"
              class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
          </div>
          <div>
            <label class="block font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
              조직 식별자 (Slug, 영문/숫자/하이픈)
            </label>
            <input
              v-model="newOrg.slug"
              type="text"
              placeholder="예: my-family, team-alpha (비워두면 자동)"
              class="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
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

    <!-- 2. 활성 조직의 멤버 목록 -->
    <div v-if="orgDetails.activeOrg" class="pb-6 border-b border-zinc-200 dark:border-zinc-800 last:border-b-0 space-y-4">
      <div class="flex items-center justify-between">
        <h4 class="font-bold text-sm text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
          <UIcon name="i-lucide-users" class="text-primary-500" />
          <span>조직 멤버 목록 (총 {{ orgDetails.members.length }}명)</span>
        </h4>
        <button
          type="button"
          class="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 flex items-center gap-1 cursor-pointer"
          @click="emit('refreshOrg')"
        >
          <UIcon name="i-lucide-refresh-cw" />
          <span>새로고침</span>
        </button>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div
          v-for="member in orgDetails.members"
          :key="member.id"
          class="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80 flex items-center justify-between gap-3"
        >
          <div class="flex items-center gap-3 min-w-0">
            <img
              v-if="member.image"
              :src="member.image"
              class="w-9 h-9 rounded-xl object-cover shrink-0"
            >
            <div
              v-else
              class="w-9 h-9 rounded-xl bg-gradient-to-tr from-gof-500 to-gof-700 text-white flex items-center justify-center font-bold text-xs shrink-0"
            >
              {{ member.name ? member.name.slice(0, 1) : 'U' }}
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="font-bold text-xs text-zinc-800 dark:text-zinc-100 truncate">{{ member.name }}</span>
                <span
                  class="text-[9px] px-1.5 py-0.5 rounded-full font-mono uppercase"
                  :class="[
                    member.role === 'owner' ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 font-bold'
                    : member.role === 'admin' ? 'bg-gof-100 dark:bg-gof-800 text-gof-700 dark:text-gof-200 font-bold'
                      : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200'
                  ]"
                >
                  {{ member.role }}
                </span>
              </div>
              <div class="text-[11px] text-zinc-600 dark:text-zinc-300 font-mono truncate mt-0.5">
                {{ member.email }} • 연동 기기: <strong class="text-zinc-800 dark:text-zinc-100">{{ member.device_count || 0 }}</strong>대
              </div>
            </div>
          </div>

          <button
            v-if="(orgDetails.myRole === 'owner' || orgDetails.myRole === 'admin') && member.id !== currentUser?.id && member.role !== 'owner'"
            type="button"
            class="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0 cursor-pointer"
            title="조직에서 제외"
            @click="handleRemoveMember(member.id, member.name)"
          >
            <UIcon name="i-lucide-user-minus" class="text-sm" />
          </button>
        </div>
      </div>

      <!-- 3. 멤버 초대하기 -->
      <div
        v-if="orgDetails.myRole === 'owner' || orgDetails.myRole === 'admin'"
        class="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3"
      >
        <h5 class="font-bold text-xs text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
          <UIcon name="i-lucide-user-plus" class="text-primary-500" />
          <span>새 구성원 초대 (이메일 발송)</span>
        </h5>

        <div class="flex flex-col sm:flex-row gap-2.5">
          <input
            v-model="inviteEmail"
            type="email"
            placeholder="초대할 구성원의 이메일 주소 (예: user@example.com)"
            class="flex-1 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
          >
          <select
            v-model="inviteRole"
            class="bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none cursor-pointer"
          >
            <option value="member">
              일반 멤버 (Member)
            </option>
            <option value="admin">
              관리자 (Admin)
            </option>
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

        <!-- 보낸 대기 중인 초대장 목록 -->
        <div v-if="orgDetails.sentInvitations && orgDetails.sentInvitations.length > 0" class="pt-2 space-y-2">
          <h6 class="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
            발송된 대기 중인 초대 ({{ orgDetails.sentInvitations.length }}건)
          </h6>
          <div class="space-y-1.5">
            <div
              v-for="sent in orgDetails.sentInvitations"
              :key="sent.id"
              class="flex items-center justify-between p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 text-xs"
            >
              <div class="flex items-center gap-2 truncate">
                <UIcon name="i-lucide-clock" class="text-amber-500 text-sm shrink-0" />
                <span class="font-mono text-zinc-700 dark:text-zinc-200 truncate">{{ sent.email }}</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-700 text-zinc-500 uppercase font-mono">
                  {{ sent.role || 'member' }}
                </span>
              </div>
              <button
                type="button"
                class="text-[11px] text-rose-500 hover:underline px-2 py-1 cursor-pointer shrink-0"
                @click="handleCancelInvitation(sent.id)"
              >
                초대 취소
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { OrganizationDetails } from '#shared/types/domain'

const props = defineProps<{
  orgDetails: OrganizationDetails
  currentUser: { id: string, name?: string, email?: string } | null
  deviceCount: number
}>()

const emit = defineEmits<{
  refreshOrg: []
  refreshDevices: []
}>()

const { notifySuccess, notifyError, notifyWarning, confirmAction } = useAppFeedback()

const showCreateOrgForm = ref(false)
const newOrg = reactive({
  name: '',
  slug: ''
})
const isCreatingOrg = ref(false)
const isSwitchingOrg = ref(false)

const inviteEmail = ref('')
const inviteRole = ref<'member' | 'admin'>('member')
const isInviting = ref(false)

const getErrorMessage = (err: unknown): string => {
  const e = err as { data?: { statusMessage?: string, message?: string }, message?: string }
  return e?.data?.statusMessage || e?.data?.message || e?.message || '요청 처리 중 오류가 발생했습니다.'
}

const handleCreateOrganization = async () => {
  if (!newOrg.name.trim()) {
    notifyWarning('입력 확인', '조직 이름을 입력해주세요.')
    return
  }
  isCreatingOrg.value = true
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'create',
        name: newOrg.name.trim(),
        slug: newOrg.slug.trim()
      }
    })
    notifySuccess('조직 생성 완료', res.message)
    newOrg.name = ''
    newOrg.slug = ''
    showCreateOrgForm.value = false
    emit('refreshOrg')
    emit('refreshDevices')
  } catch (err) {
    notifyError('조직 생성 실패', getErrorMessage(err))
  } finally {
    isCreatingOrg.value = false
  }
}

const handleSwitchOrganization = async (orgId: string) => {
  if (orgId === props.orgDetails.activeOrgId) return
  isSwitchingOrg.value = true
  try {
    await $fetch<{ success: boolean, message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'set_active',
        organizationId: orgId
      }
    })
    notifySuccess('조직 전환 완료', '선택한 조직으로 전환되었습니다.')
    emit('refreshOrg')
    emit('refreshDevices')
  } catch (err) {
    notifyError('조직 전환 실패', getErrorMessage(err))
  } finally {
    isSwitchingOrg.value = false
  }
}

const handleInviteMember = async () => {
  if (!inviteEmail.value.trim() || !inviteEmail.value.includes('@')) {
    notifyWarning('이메일 확인', '올바른 이메일 주소를 입력해주세요.')
    return
  }
  isInviting.value = true
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'invite',
        organizationId: props.orgDetails.activeOrgId,
        email: inviteEmail.value.trim(),
        role: inviteRole.value
      }
    })
    notifySuccess('초대 발송 완료', res.message)
    inviteEmail.value = ''
    emit('refreshOrg')
  } catch (err) {
    notifyError('초대 발송 실패', getErrorMessage(err))
  } finally {
    isInviting.value = false
  }
}

const handleAcceptInvitation = async (invitationId: string) => {
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'accept',
        invitationId
      }
    })
    notifySuccess('초대 수락 완료', res.message)
    emit('refreshOrg')
    emit('refreshDevices')
  } catch (err) {
    notifyError('초대 수락 실패', getErrorMessage(err))
  }
}

const handleRejectInvitation = async (invitationId: string) => {
  const ok = await confirmAction({
    title: '조직 초대 거절',
    message: '이 조직의 초대를 거절하시겠습니까?',
    confirmLabel: '거절',
    destructive: true
  })
  if (!ok) return
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'reject',
        invitationId
      }
    })
    notifySuccess('초대 거절됨', res.message)
    emit('refreshOrg')
  } catch (err) {
    notifyError('초대 거절 실패', getErrorMessage(err))
  }
}

const handleCancelInvitation = async (invitationId: string) => {
  const ok = await confirmAction({
    title: '초대 취소',
    message: '발송된 초대장을 취소하시겠습니까?',
    confirmLabel: '초대 취소',
    destructive: true
  })
  if (!ok) return
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'cancel',
        invitationId
      }
    })
    notifySuccess('초대 취소됨', res.message)
    emit('refreshOrg')
  } catch (err) {
    notifyError('초대 취소 실패', getErrorMessage(err))
  }
}

const handleRemoveMember = async (targetUserId: string, targetName: string) => {
  const ok = await confirmAction({
    title: '멤버 제외',
    message: `"${targetName}" 멤버를 조직에서 제외하시겠습니까?`,
    confirmLabel: '제외',
    destructive: true
  })
  if (!ok) return
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/organization/actions', {
      method: 'POST',
      body: {
        action: 'remove_member',
        organizationId: props.orgDetails.activeOrgId,
        userId: targetUserId
      }
    })
    notifySuccess('멤버 제외 완료', res.message)
    emit('refreshOrg')
    emit('refreshDevices')
  } catch (err) {
    notifyError('멤버 제외 실패', getErrorMessage(err))
  }
}
</script>
