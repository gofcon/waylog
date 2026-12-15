<template>
  <GBlockSection
    :title="$t('settings.organization.title')"
    :tooltip="$t('settings.organization.description')"
    icon="i-lucide-building-2"
    variant="plain"
    :ui="{ title: 'text-xl', header: 'pb-3 border-b border-default', body: 'gap-6' }"
  >
    <template #actions>
      <AppUserMenu />
    </template>

    <!-- 0. 나에게 도착한 조직 초대장 알림 -->
    <UAlert
      v-if="orgDetails.receivedInvitations && orgDetails.receivedInvitations.length > 0"
      color="warning"
      variant="subtle"
      icon="i-lucide-mail"
    >
      <template #title>
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-xs">
            {{ $t('settings.organization.receivedInvitationsTitle', { count: orgDetails.receivedInvitations.length }) }}
          </span>
          <UBadge color="warning" variant="soft" size="xs">
            {{ $t('settings.organization.pendingAcceptance') }}
          </UBadge>
        </div>
      </template>

      <template #description>
        <UPageList divide class="mt-2.5 text-xs">
          <article
            v-for="inv in orgDetails.receivedInvitations"
            :key="inv.id"
            class="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="w-8 h-8 rounded-lg bg-gof-100 dark:bg-gof-900 text-gof-700 dark:text-gof-300 flex items-center justify-center font-bold text-xs shrink-0">
                {{ inv.organization_name ? inv.organization_name.slice(0, 1) : 'O' }}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <h3 class="font-bold text-xs text-highlighted truncate">
                    {{ inv.organization_name }}
                  </h3>
                  <GBadge
                    :value="inv.role || 'member'"
                    :map="orgRoleBadges"
                    size="xs"
                    class="uppercase shrink-0"
                  />
                </div>
                <p class="text-[11px] text-muted truncate mt-0.5">
                  <span class="font-mono">@{{ inv.organization_slug }}</span>
                  • {{ $t('settings.organization.inviterLabel') }}
                  <strong class="text-default">{{ inv.inviter_name || inv.inviter_email }}</strong>
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <UButton
                size="xs"
                color="primary"
                variant="solid"
                icon="i-lucide-check"
                @click="handleAcceptInvitation(inv.id)"
              >
                {{ $t('settings.organization.acceptButton') }}
              </UButton>
              <UButton
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-x"
                @click="handleRejectInvitation(inv.id)"
              >
                {{ $t('settings.organization.rejectButton') }}
              </UButton>
            </div>
          </article>
        </UPageList>
      </template>
    </UAlert>

    <!-- 1. 활성 조직 개요 및 전환 -->
    <GBlockSection variant="plain">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div v-if="orgDetails.activeOrg" class="flex items-center gap-3 min-w-0">
          <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-gof-500 to-gof-700 text-white flex items-center justify-center font-bold text-base shadow-sm shrink-0">
            {{ orgDetails.activeOrg.name.slice(0, 1) }}
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h3 class="font-bold text-sm lg:text-base text-highlighted truncate">
                {{ orgDetails.activeOrg.name }}
              </h3>
              <GBadge
                v-if="orgDetails.myRole"
                :value="orgDetails.myRole"
                :map="orgRoleBadges"
                size="xs"
                class="uppercase shrink-0"
              />
            </div>
            <p class="text-xs text-muted font-mono mt-0.5 truncate">
              @{{ orgDetails.activeOrg.slug }} • {{ $t('settings.organization.activeOrgStats', { members: orgDetails.members.length, devices: deviceCount }) }}
            </p>
          </div>
        </div>

        <UAlert
          v-else
          color="neutral"
          variant="subtle"
          icon="i-lucide-building-2"
          :title="$t('settings.organization.noOrgTitle')"
          :description="$t('settings.organization.noOrgDesc')"
          class="flex-1 min-w-0"
        />

        <!-- 우측: 조직 생성 쿼터 및 전환 셀렉터 / 생성 버튼 -->
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-1.5">
            <span class="text-[11px] text-muted">{{ $t('settings.organization.quotaLabel') }}</span>
            <UBadge
              :color="orgDetails.createdCount >= 3 ? 'error' : 'primary'"
              variant="subtle"
              size="sm"
              class="font-mono"
            >
              {{ $t('settings.organization.quotaValue', { count: orgDetails.createdCount, max: 3 }) }}
            </UBadge>
          </div>

          <div
            v-if="orgDetails.organizations && orgDetails.organizations.length > 1"
            class="flex items-center gap-1.5 text-xs"
          >
            <span class="text-muted text-[11px] shrink-0">{{ $t('settings.organization.switchLabel') }}</span>
            <USelect
              :model-value="orgDetails.activeOrgId ?? undefined"
              :items="organizationSwitchItems"
              :disabled="isSwitchingOrg"
              :loading="isSwitchingOrg"
              size="sm"
              :aria-label="$t('settings.organization.switchAria')"
              class="min-w-36"
              @update:model-value="(val) => { if (val) handleSwitchOrganization(String(val)) }"
            />
          </div>

          <UButton
            size="sm"
            :color="orgDetails.createdCount >= 3 ? 'neutral' : 'primary'"
            :variant="orgDetails.createdCount >= 3 ? 'outline' : 'solid'"
            icon="i-lucide-plus"
            :disabled="orgDetails.createdCount >= 3"
            :title="orgDetails.createdCount >= 3 ? $t('settings.organization.limitReachedTooltip') : $t('settings.organization.createButton')"
            @click="showCreateOrgForm = !showCreateOrgForm"
          >
            {{ orgDetails.createdCount >= 3 ? $t('settings.organization.limitReachedButton') : $t('settings.organization.createButton') }}
          </UButton>
        </div>
      </div>
    </GBlockSection>

    <!-- 새 조직 만들기 입력 폼 -->
    <GBlockSection
      v-if="showCreateOrgForm && orgDetails.createdCount < 3"
      variant="card"
      as="h3"
      :title="$t('settings.organization.createFormTitle')"
      icon="i-lucide-plus-circle"
      :actions="createOrgFormActions"
    >
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <UFormField :label="$t('settings.organization.orgNameLabel')" required>
          <UInput
            v-model="newOrg.name"
            size="sm"
            class="w-full"
            :placeholder="$t('settings.organization.orgNamePlaceholder')"
          />
        </UFormField>
        <UFormField :label="$t('settings.organization.orgSlugLabel')">
          <UInput
            v-model="newOrg.slug"
            size="sm"
            class="w-full font-mono"
            :placeholder="$t('settings.organization.orgSlugPlaceholder')"
          />
        </UFormField>
      </div>

      <template #footer>
        <UButton
          size="sm"
          color="neutral"
          variant="outline"
          @click="showCreateOrgForm = false"
        >
          {{ $t('settings.organization.cancelButton') }}
        </UButton>
        <UButton
          size="sm"
          color="primary"
          variant="solid"
          icon="i-lucide-check"
          :loading="isCreatingOrg"
          @click="handleCreateOrganization"
        >
          {{ $t('settings.organization.submitCreateButton') }}
        </UButton>
      </template>
    </GBlockSection>

    <!-- 2. 활성 조직의 멤버 목록 -->
    <template v-if="orgDetails.activeOrg">
      <GBlockSection
        variant="card"
        as="h3"
        :title="$t('settings.organization.membersTitle', { count: orgDetails.members.length })"
        icon="i-lucide-users"
        :actions="memberSectionActions"
        divided
      >
        <article
          v-for="member in orgDetails.members"
          :key="member.id"
          class="py-3 flex items-center justify-between gap-3 text-xs"
        >
          <div class="flex items-center gap-3 min-w-0">
            <UAvatar
              :src="member.image || undefined"
              :alt="member.name || 'U'"
              size="md"
              class="rounded-xl shrink-0"
            />
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="font-bold text-xs text-highlighted truncate">{{ member.name }}</span>
                <GBadge
                  :value="member.role"
                  :map="orgRoleBadges"
                  size="xs"
                  class="uppercase shrink-0"
                />
              </div>
              <p class="text-[11px] text-toned font-mono truncate mt-0.5">
                {{ member.email }} • {{ $t('settings.organization.linkedDevices', { count: member.device_count || 0 }) }}
              </p>
            </div>
          </div>

          <UButton
            v-if="(orgDetails.myRole === 'owner' || orgDetails.myRole === 'admin') && member.id !== currentUser?.id && member.role !== 'owner'"
            size="xs"
            color="error"
            variant="ghost"
            icon="i-lucide-user-minus"
            class="shrink-0"
            :title="$t('settings.organization.removeMemberTooltip')"
            @click="handleRemoveMember(member.id, member.name)"
          />
        </article>
      </GBlockSection>

      <!-- 3. 멤버 초대하기 -->
      <GBlockSection
        v-if="orgDetails.myRole === 'owner' || orgDetails.myRole === 'admin'"
        variant="card"
        as="h3"
        :title="$t('settings.organization.inviteTitle')"
        icon="i-lucide-user-plus"
      >
        <div class="space-y-4">
          <div class="flex flex-col lg:flex-row gap-2.5">
            <UInput
              v-model="inviteEmail"
              type="email"
              size="sm"
              class="flex-1"
              :placeholder="$t('settings.organization.inviteEmailPlaceholder')"
            />
            <USelect
              v-model="inviteRole"
              :items="inviteRoleItems"
              size="sm"
              :aria-label="$t('settings.organization.inviteRoleAria')"
              class="lg:w-36"
            />
            <UButton
              size="sm"
              color="primary"
              variant="solid"
              icon="i-lucide-send"
              :loading="isInviting"
              @click="handleInviteMember"
            >
              {{ $t('settings.organization.sendInviteButton') }}
            </UButton>
          </div>

          <!-- 보낸 대기 중인 초대장 목록 -->
          <div v-if="orgDetails.sentInvitations && orgDetails.sentInvitations.length > 0" class="pt-3 border-t border-default space-y-2">
            <h4 class="text-[11px] font-bold text-muted uppercase tracking-wider">
              {{ $t('settings.organization.sentInvitationsTitle', { count: orgDetails.sentInvitations.length }) }}
            </h4>
            <div class="divide-y divide-default text-xs">
              <article
                v-for="sent in orgDetails.sentInvitations"
                :key="sent.id"
                class="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <GIconText
                    icon="i-lucide-clock"
                    icon-class="text-warning-500 text-sm"
                    label-class="font-mono text-default"
                    class="gap-2"
                  >
                    {{ sent.email }}
                  </GIconText>
                  <GBadge
                    :value="sent.role || 'member'"
                    :map="orgRoleBadges"
                    size="xs"
                    class="uppercase shrink-0"
                  />
                </div>
                <UButton
                  size="xs"
                  color="error"
                  variant="link"
                  class="shrink-0"
                  @click="handleCancelInvitation(sent.id)"
                >
                  {{ $t('settings.organization.cancelInviteButton') }}
                </UButton>
              </article>
            </div>
          </div>
        </div>
      </GBlockSection>
    </template>
  </GBlockSection>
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

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()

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

const organizationSwitchItems = computed(() =>
  (props.orgDetails.organizations || []).map(o => ({
    value: o.id,
    label: `${o.name} (${o.role})`
  }))
)

const inviteRoleItems = computed(() => [
  { value: 'member', label: t('settings.organization.roleOptionMember') },
  { value: 'admin', label: t('settings.organization.roleOptionAdmin') }
])

const createOrgFormActions = computed(() => [
  {
    'size': 'xs' as const,
    'color': 'neutral' as const,
    'variant': 'ghost' as const,
    'icon': 'i-lucide-x',
    'aria-label': t('settings.organization.closeForm'),
    'onClick': () => {
      showCreateOrgForm.value = false
    }
  }
])

const memberSectionActions = computed(() => [
  {
    label: t('settings.organization.refreshButton'),
    size: 'xs' as const,
    color: 'neutral' as const,
    variant: 'ghost' as const,
    icon: 'i-lucide-refresh-cw',
    onClick: () => emit('refreshOrg')
  }
])

const handleCreateOrganization = async () => {
  if (!newOrg.name.trim()) {
    notify.warning(t('settings.organization.inputCheckTitle'), t('settings.organization.orgNameRequired'))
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
    notify.success(t('settings.organization.createSuccessTitle'), res.message)
    newOrg.name = ''
    newOrg.slug = ''
    showCreateOrgForm.value = false
    emit('refreshOrg')
    emit('refreshDevices')
  } catch (err) {
    notify.fromError(err, t('settings.organization.createFailedTitle'))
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
    notify.success(t('settings.organization.switchSuccessTitle'), t('settings.organization.switchSuccessDesc'))
    emit('refreshOrg')
    emit('refreshDevices')
  } catch (err) {
    notify.fromError(err, t('settings.organization.switchFailedTitle'))
  } finally {
    isSwitchingOrg.value = false
  }
}

const handleInviteMember = async () => {
  if (!inviteEmail.value.trim() || !inviteEmail.value.includes('@')) {
    notify.warning(t('settings.organization.emailCheckTitle'), t('settings.organization.validEmailRequired'))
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
    notify.success(t('settings.organization.inviteSuccessTitle'), res.message)
    inviteEmail.value = ''
    emit('refreshOrg')
  } catch (err) {
    notify.fromError(err, t('settings.organization.inviteFailedTitle'))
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
    notify.success(t('settings.organization.acceptSuccessTitle'), res.message)
    emit('refreshOrg')
    emit('refreshDevices')
  } catch (err) {
    notify.fromError(err, t('settings.organization.acceptFailedTitle'))
  }
}

const handleRejectInvitation = async (invitationId: string) => {
  const ok = await confirm({
    title: t('settings.organization.rejectConfirmTitle'),
    description: t('settings.organization.rejectConfirmMessage'),
    confirmLabel: t('settings.organization.rejectButton'),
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
    notify.success(t('settings.organization.rejectSuccessTitle'), res.message)
    emit('refreshOrg')
  } catch (err) {
    notify.fromError(err, t('settings.organization.rejectFailedTitle'))
  }
}

const handleCancelInvitation = async (invitationId: string) => {
  const ok = await confirm({
    title: t('settings.organization.cancelInviteConfirmTitle'),
    description: t('settings.organization.cancelInviteConfirmMessage'),
    confirmLabel: t('settings.organization.cancelInviteButton'),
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
    notify.success(t('settings.organization.cancelInviteSuccessTitle'), res.message)
    emit('refreshOrg')
  } catch (err) {
    notify.fromError(err, t('settings.organization.cancelInviteFailedTitle'))
  }
}

const handleRemoveMember = async (targetUserId: string, targetName: string) => {
  const ok = await confirm({
    title: t('settings.organization.removeMemberConfirmTitle'),
    description: t('settings.organization.removeMemberConfirmMessage', { name: targetName }),
    confirmLabel: t('settings.organization.removeMemberConfirmLabel'),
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
    notify.success(t('settings.organization.removeMemberSuccessTitle'), res.message)
    emit('refreshOrg')
    emit('refreshDevices')
  } catch (err) {
    notify.fromError(err, t('settings.organization.removeMemberFailedTitle'))
  }
}
</script>
