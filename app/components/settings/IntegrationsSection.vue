<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.integrations.title')"
      :tooltip="$t('settings.integrations.description')"
      icon="i-lucide-plug"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <UButton
          color="primary"
          size="sm"
          icon="i-lucide-check"
          :loading="isSaving"
          @click="emit('save')"
        >
          {{ $t('settings.integrations.save') }}
        </UButton>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <!-- 0-A. 외부 지도 장소 가져오기 (1. 파일 업로드 · 2. URL 경로 입력) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.places.title')"
      :tooltip="$t('settings.integrations.places.description')"
      icon="i-lucide-map-pin-plus"
      icon-class="text-primary-600 dark:text-primary-400"
      divided
      :ui="{ body: 'text-xs' }"
    >
      <!-- 1. 파일 업로드 -->
      <GBlockSettingRow
        :label="$t('settings.integrations.places.fileRowLabel')"
        :description="$t('settings.integrations.places.fileRowDesc')"
        icon="i-lucide-file-up"
        :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <input
          ref="placeFileInputRef"
          type="file"
          accept=".json,.csv,.geojson"
          class="hidden"
          @change="handlePlaceFileUpload"
        >
        <div class="flex flex-wrap items-center justify-end gap-1.5">
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-file-down"
            @click="downloadPlaceCsvTemplate"
          >
            {{ $t('settings.integrations.places.fileTemplateButton') }}
          </UButton>
          <UButton
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-file-up"
            :loading="isImportingPlaceFile"
            :title="$t('settings.integrations.places.fileButtonTitle')"
            @click="triggerPlaceFileInput"
          >
            {{ $t('settings.integrations.places.fileButton') }}
          </UButton>
        </div>
      </GBlockSettingRow>

      <!-- 2. URL 경로 입력 -->
      <div class="py-3 space-y-2.5">
        <GBlockSettingRow
          :label="$t('settings.integrations.places.urlRowLabel')"
          :description="$t('settings.integrations.places.urlRowDesc')"
          icon="i-lucide-link-2"
          :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
        >
          <UButton
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-download-cloud"
            :loading="isImportingPlaceUrl"
            :disabled="!importPlaceUrlInput.trim()"
            @click="importPlacesFromUrl"
          >
            {{ $t('settings.integrations.places.importButton') }}
          </UButton>
        </GBlockSettingRow>

        <UInput
          v-model="importPlaceUrlInput"
          icon="i-lucide-link-2"
          size="sm"
          class="w-full"
          :placeholder="$t('settings.integrations.places.urlPlaceholder')"
          @paste="handleImportPlaceUrlPaste"
          @keyup.enter="importPlacesFromUrl"
        />

        <UAlert
          v-if="placeImportMsg"
          color="primary"
          variant="subtle"
          icon="i-lucide-check-circle"
          :description="placeImportMsg"
        />

        <UAlert
          color="neutral"
          variant="soft"
          icon="i-lucide-info"
          :ui="{ root: 'p-2.5', description: 'text-[11px] text-muted' }"
        >
          <template #description>
            <i18n-t keypath="settings.integrations.places.tip" tag="span">
              <template #tipLabel>
                <strong>{{ $t('settings.integrations.places.tipLabel') }}</strong>
              </template>
              <template #myPlacePath>
                <strong>{{ $t('settings.integrations.places.tipMyPlacePath') }}</strong>
              </template>
              <template #sharePath>
                <strong>{{ $t('settings.integrations.places.tipSharePath') }}</strong>
              </template>
              <template #geocodingLink>
                <NuxtLink to="/settings?tab=geocoding" class="font-bold text-primary-700 dark:text-primary-400 hover:underline">
                  {{ $t('settings.integrations.places.tipGeocodingLink') }}
                </NuxtLink>
              </template>
            </i18n-t>
          </template>
        </UAlert>
      </div>
    </GBlockSection>

    <!-- 0. 사진 연동 (1. 직접 업로드 · 2. 로컬/Google Drive 폴더 · 3. 스마트폰 자동 백업) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.photos.localSectionTitle')"
      :tooltip="$t('settings.integrations.photos.localSectionDesc')"
      icon="i-lucide-images"
      icon-class="text-primary-500"
      divided
      :ui="{ body: 'text-xs' }"
    >
      <template #actions>
        <div class="flex items-center gap-1.5 flex-wrap">
          <UBadge
            :color="photoStorage.s3Configured ? 'success' : 'neutral'"
            variant="subtle"
            size="sm"
          >
            {{ photoStorage.s3Configured ? $t('settings.integrations.photos.s3ConnectedBadge', { bucket: photoStorage.bucket }) : $t('settings.integrations.photos.s3NotConfiguredBadge') }}
          </UBadge>
          <UBadge
            v-if="photoStorage.isAuthenticated && photoStorage.linkedS3PhotoCount > 0"
            color="primary"
            variant="soft"
            size="sm"
          >
            {{ $t('settings.integrations.photos.linkedCountBadge', { count: f.number(photoStorage.linkedS3PhotoCount) }) }}
          </UBadge>
          <UButton
            v-if="photoStorage.s3Configured && photoStorage.isAuthenticated"
            to="/activity/photos"
            size="xs"
            color="primary"
            variant="soft"
            icon="i-lucide-arrow-right"
          >
            {{ $t('settings.integrations.photos.goToActivityPhotos') }}
          </UButton>
        </div>
      </template>

      <!-- 1. 직접 업로드 -->
      <GBlockSettingRow
        :label="$t('settings.integrations.photos.localUploadLabel')"
        :description="$t('settings.integrations.photos.localUploadDesc')"
        icon="i-lucide-upload"
        :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <UButton
          size="sm"
          color="primary"
          variant="soft"
          icon="i-lucide-upload"
          @click="openPhotoUploadModal()"
        >
          {{ $t('settings.integrations.photos.uploadNowButton') }}
        </UButton>
      </GBlockSettingRow>

      <!-- 2. 로컬 폴더 및 Google Drive 폴더 (로컬 실행 환경 전용) -->
      <GBlockSettingRow
        v-if="!runtimeInfo?.isVercel"
        stacked
        :label="$t('settings.integrations.photos.localFolderRowLabel')"
        :description="$t('settings.integrations.photos.description')"
        icon="i-lucide-folder-search"
        :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <UFormField :label="$t('settings.integrations.photos.pathsLabel')" size="xs" class="w-full">
          <UTextarea
            v-model="settings.photo_library_paths"
            :rows="3"
            :placeholder="$t('settings.integrations.photos.pathsPlaceholder')"
            size="sm"
            class="w-full font-mono"
          />
          <template #help>
            <i18n-t keypath="settings.integrations.photos.hint" tag="span" class="text-[11px] text-muted">
              <template #highlight>
                <strong>{{ $t('settings.integrations.photos.hintHighlight') }}</strong>
              </template>
            </i18n-t>
          </template>
        </UFormField>
      </GBlockSettingRow>

      <!-- 3. 스마트폰 자동 백업 (Collapsible 가이드) -->
      <GBlockSettingRow
        stacked
        :label="$t('settings.integrations.photos.mobileBackupRowLabel')"
        :description="$t('settings.integrations.photos.mobileBackupRowDesc')"
        icon="i-lucide-smartphone"
        :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <UAccordion :items="cloudPhotoGuideAccordionItems" class="w-full">
          <template #content>
            <div class="pt-2 space-y-3 text-[11px] text-toned">
              <GLoading
                v-if="photoStoragePending"
                variant="inline"
                size="xs"
                :label="$t('settings.integrations.photos.loadingStorage')"
              />

              <!-- 시스템 R2 미설정 안내 -->
              <UAlert
                v-else-if="!photoStorage.s3Configured"
                color="neutral"
                variant="subtle"
                icon="i-lucide-info"
                :title="$t('settings.integrations.photos.s3NotConfiguredTitle')"
                :description="$t('settings.integrations.photos.s3NotConfiguredDesc')"
              />

              <!-- 미로그인 안내 -->
              <UAlert
                v-else-if="!photoStorage.isAuthenticated"
                color="warning"
                variant="subtle"
                icon="i-lucide-log-in"
                :description="$t('settings.integrations.photos.loginRequiredDesc')"
              />

              <template v-else>
                <!-- 공통 R2 연결 정보 표 (복사 버튼 포함) -->
                <div class="overflow-x-auto rounded-xl border border-default">
                  <table class="w-full text-left border-collapse">
                    <thead class="bg-muted/60 text-muted border-b border-default">
                      <tr>
                        <th class="px-3 py-1.5 font-semibold">
                          {{ $t('settings.integrations.photos.guide.tableField') }}
                        </th>
                        <th class="px-3 py-1.5 font-semibold">
                          {{ $t('settings.integrations.photos.guide.tableValue') }}
                        </th>
                        <th class="px-3 py-1.5 font-semibold text-right w-16" />
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-default">
                      <tr v-for="row in cloudPhotoConnectionRows" :key="row.key">
                        <td class="px-3 py-2 font-semibold text-default whitespace-nowrap">
                          {{ row.label }}
                        </td>
                        <td class="px-3 py-2 font-mono text-highlighted break-all">
                          {{ row.value }}
                        </td>
                        <td class="px-3 py-2 text-right">
                          <UButton
                            v-if="row.copyValue"
                            size="xs"
                            color="neutral"
                            variant="ghost"
                            icon="i-lucide-copy"
                            :aria-label="$t('settings.integrations.copy')"
                            @click="copyCloudGuideValue(row.copyValue, row.label)"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <!-- OS / 도구별 탭 -->
                <GBlockSectionHeader
                  as="h4"
                  :title="$t('settings.integrations.photos.guide.appGuideTitle')"
                  :ui="{ title: 'text-xs font-semibold text-default' }"
                >
                  <template #actions>
                    <UTabs
                      v-model="activePhotoGuideTab"
                      :items="photoGuideTabs"
                      :content="false"
                      size="xs"
                    />
                  </template>
                </GBlockSectionHeader>

                <!-- Android FolderSync -->
                <article v-if="activePhotoGuideTab === 'foldersync'" class="space-y-2 text-muted">
                  <ol class="list-decimal list-inside space-y-1.5">
                    <li>{{ $t('settings.integrations.photos.guide.fsStep1') }}</li>
                    <li>{{ $t('settings.integrations.photos.guide.fsStep2') }}</li>
                    <li>
                      {{ $t('settings.integrations.photos.guide.fsStep3', { remotePath: `/${photoStorage.bucket}/${photoStorage.userPrefix}` }) }}
                    </li>
                    <li>{{ $t('settings.integrations.photos.guide.fsStep4') }}</li>
                  </ol>
                </article>

                <!-- iOS 단축어 (100% 무료 자동 업로드) -->
                <article v-else-if="activePhotoGuideTab === 'iosShortcut'" class="space-y-3 text-muted">
                  <!-- 개인 사진 업로드 웹훅 발급 / ON·OFF -->
                  <div class="rounded-xl border border-default bg-muted/40 p-3 space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="font-semibold text-highlighted">
                          {{ $t('settings.integrations.photos.guide.iosShortcutWebhookTitle') }}
                        </span>
                        <UBadge
                          v-if="photoStorage.webhookConfigured"
                          :color="photoStorage.webhookEnabled ? 'success' : 'warning'"
                          variant="soft"
                          size="xs"
                        >
                          {{ photoStorage.webhookEnabled ? $t('settings.integrations.photos.guide.webhookActiveBadge') : $t('settings.integrations.photos.guide.webhookPausedBadge') }}
                        </UBadge>
                        <UBadge
                          v-if="photoStorage.webhookReceivedCount > 0"
                          color="primary"
                          variant="subtle"
                          size="xs"
                        >
                          {{ $t('settings.integrations.photos.guide.webhookCountBadge', { count: f.number(photoStorage.webhookReceivedCount) }) }}
                        </UBadge>
                      </div>
                      <USwitch
                        :model-value="photoStorage.webhookConfigured && photoStorage.webhookEnabled"
                        color="primary"
                        size="sm"
                        :disabled="isSavingPhotoWebhook"
                        @update:model-value="handlePhotoWebhookToggle"
                      />
                    </div>

                    <div v-if="!photoStorage.webhookConfigured" class="flex flex-wrap items-center gap-2">
                      <UButton
                        size="xs"
                        color="primary"
                        icon="i-lucide-key-round"
                        :loading="isSavingPhotoWebhook"
                        @click="createPersonalPhotoWebhook"
                      >
                        {{ $t('settings.integrations.photos.guide.webhookCreateButton') }}
                      </UButton>
                      <span class="text-[11px] text-muted">
                        {{ $t('settings.integrations.photos.guide.webhookCreateHint') }}
                      </span>
                    </div>

                    <div v-else class="flex flex-col lg:flex-row items-stretch lg:items-center gap-1.5">
                      <UInput
                        :model-value="personalPhotoWebhookUrl"
                        readonly
                        size="xs"
                        class="flex-1 font-mono"
                        :ui="{ base: 'text-[11px] text-toned select-all' }"
                      />
                      <div class="flex items-center gap-1 shrink-0">
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="subtle"
                          icon="i-lucide-copy"
                          @click="copyCloudGuideValue(personalPhotoWebhookUrl, $t('settings.integrations.photos.guide.iosShortcutWebhookTitle'))"
                        >
                          {{ $t('settings.integrations.copy') }}
                        </UButton>
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="outline"
                          icon="i-lucide-refresh-cw"
                          :loading="isSavingPhotoWebhook"
                          @click="regeneratePersonalPhotoWebhook"
                        >
                          {{ $t('settings.integrations.photos.guide.webhookRegenerateButton') }}
                        </UButton>
                        <UButton
                          size="xs"
                          color="error"
                          variant="soft"
                          icon="i-lucide-unlink"
                          :loading="isDeletingPhotoWebhook"
                          @click="deletePersonalPhotoWebhook"
                        >
                          {{ $t('settings.integrations.photos.guide.webhookUnlinkButton') }}
                        </UButton>
                      </div>
                    </div>
                  </div>

                  <!-- 5단계 iOS 단축어 구성 가이드 -->
                  <ol class="list-decimal list-inside space-y-1.5">
                    <li>{{ $t('settings.integrations.photos.guide.iosScStep1') }}</li>
                    <li>{{ $t('settings.integrations.photos.guide.iosScStep2') }}</li>
                    <li>{{ $t('settings.integrations.photos.guide.iosScStep3') }}</li>
                    <li>{{ $t('settings.integrations.photos.guide.iosScStep4') }}</li>
                    <li>
                      <i18n-t keypath="settings.integrations.photos.guide.iosScStep5" tag="span">
                        <template #chip>
                          <UBadge color="info" variant="soft" size="xs" icon="i-lucide-sparkles" class="mx-0.5 align-middle">
                            {{ $t('settings.integrations.photos.guide.iosScConvertedChip') }}
                          </UBadge>
                        </template>
                      </i18n-t>
                    </li>
                  </ol>

                  <p class="text-muted">
                    {{ $t('settings.integrations.photos.guide.iosScNote') }}
                  </p>
                </article>

                <!-- iOS PhotoSync -->
                <article v-else-if="activePhotoGuideTab === 'photosync'" class="space-y-2 text-muted">
                  <ol class="list-decimal list-inside space-y-1.5">
                    <li>{{ $t('settings.integrations.photos.guide.psStep1') }}</li>
                    <li>
                      {{ $t('settings.integrations.photos.guide.psStep2', { bucket: photoStorage.bucket, prefix: photoStorage.userPrefix }) }}
                    </li>
                    <li>{{ $t('settings.integrations.photos.guide.psStep3') }}</li>
                  </ol>
                </article>

                <!-- PC rclone -->
                <article v-else class="space-y-2 text-muted">
                  <p>{{ $t('settings.integrations.photos.guide.rcloneDesc') }}</p>
                  <div class="relative">
                    <pre class="bg-elevated border border-default text-default p-2.5 pr-16 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{{ rclonePhotoSyncCommand }}</code></pre>
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="subtle"
                      icon="i-lucide-copy"
                      class="absolute top-2 right-2"
                      @click="copyCloudGuideValue(rclonePhotoSyncCommand, 'rclone')"
                    >
                      {{ $t('settings.integrations.copy') }}
                    </UButton>
                  </div>
                </article>
              </template>
            </div>
          </template>
        </UAccordion>
      </GBlockSettingRow>
    </GBlockSection>

    <!-- 1. Google Chrome 방문 기록 설정 -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.chrome.title')"
      :tooltip="$t('settings.integrations.chrome.description')"
      icon="i-lucide-globe"
      icon-class="text-gof-600 dark:text-gof-300"
      :ui="settings.chrome_enabled ? { body: 'space-y-3 text-xs' } : { header: 'border-b-0', body: 'hidden' }"
    >
      <template #actions>
        <USwitch v-model="settings.chrome_enabled" color="primary" />
      </template>

      <GBlockSettingRow
        v-if="settings.chrome_enabled"
        stacked
        :label="$t('settings.integrations.chrome.pathLabel')"
        :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <template #description>
          <i18n-t keypath="settings.integrations.chrome.hint" tag="span">
            <template #path>
              <strong>{{ $t('settings.integrations.chrome.hintPath') }}</strong>
            </template>
          </i18n-t>
        </template>

        <div class="w-full flex flex-wrap items-center gap-2">
          <UInput
            v-model="settings.chrome_path"
            :placeholder="$t('settings.integrations.chrome.pathPlaceholder')"
            size="sm"
            class="flex-1 min-w-[220px] font-mono"
          />
          <UButton
            to="/activity/browse"
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-arrow-right"
          >
            {{ $t('settings.integrations.syncFromActivity') }}
          </UButton>
        </div>
      </GBlockSettingRow>
    </GBlockSection>

    <!-- 3. 카드 결제 / Pay 푸시 (1. 수동 입력 · 2. 파일 업로드 · 3. 폰 자동 백업) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.expense.title')"
      :tooltip="$t('settings.integrations.expense.description')"
      icon="i-lucide-credit-card"
      icon-class="text-warning-500"
      divided
      :ui="{ body: 'text-xs' }"
    >
      <template #actions>
        <div class="flex items-center gap-1.5 flex-wrap">
          <UBadge
            v-if="expenseWebhook.isAuthenticated && expenseWebhook.configured"
            :color="expenseWebhook.enabled ? 'success' : 'warning'"
            variant="soft"
            size="sm"
          >
            {{ expenseWebhook.enabled ? $t('settings.integrations.expense.personal.activeBadge') : $t('settings.integrations.expense.personal.pausedBadge') }}
          </UBadge>
          <UBadge
            v-if="expenseWebhook.isAuthenticated && expenseWebhook.receivedCount > 0"
            color="primary"
            variant="subtle"
            size="sm"
            :title="expenseWebhook.lastReceivedAt ? $t('settings.integrations.expense.personal.lastReceivedTooltip', { time: expenseWebhook.lastReceivedAt }) : undefined"
          >
            {{ $t('settings.integrations.expense.personal.receivedCountBadge', { count: f.number(expenseWebhook.receivedCount) }) }}
          </UBadge>
          <UButton
            to="/activity/messages"
            size="xs"
            color="primary"
            variant="soft"
            icon="i-lucide-arrow-right"
            :title="$t('settings.integrations.expense.syncButtonTitle')"
          >
            {{ $t('settings.integrations.syncFromActivity') }}
          </UButton>
        </div>
      </template>

      <!-- 1. 수동 입력 (결제 알림 원문 즉시 등록) -->
      <div class="py-3 space-y-2.5">
        <GBlockSettingRow
          :label="$t('settings.integrations.expense.manualRowLabel')"
          :description="$t('settings.integrations.expense.manualRowDesc')"
          icon="i-lucide-keyboard"
          :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
        >
          <UButton
            size="sm"
            color="primary"
            variant="soft"
            icon="i-lucide-plus-circle"
            :loading="isTestingPush"
            :disabled="!testPushRawText.trim()"
            @click="saveManualExpense"
          >
            {{ $t('settings.integrations.expense.saveToTimelineButton') }}
          </UButton>
        </GBlockSettingRow>

        <div class="flex flex-wrap items-center gap-1">
          <UButton
            v-for="sample in pushSamples"
            :key="sample.label"
            size="xs"
            color="neutral"
            variant="outline"
            @click="applyPushSample(sample)"
          >
            {{ $t('settings.integrations.expense.sampleButton', { label: sample.label }) }}
          </UButton>
        </div>

        <UTextarea
          v-model="testPushRawText"
          :rows="2"
          :placeholder="$t('settings.integrations.expense.testPlaceholder')"
          size="sm"
          class="w-full"
        />
      </div>

      <!-- 2. 파일 업로드 (카드 이용내역 CSV / JSON / TXT 일괄 등록) -->
      <GBlockSettingRow
        :label="$t('settings.integrations.expense.fileRowLabel')"
        :description="$t('settings.integrations.expense.fileRowDesc')"
        icon="i-lucide-file-up"
        :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
      >
        <div class="flex flex-col items-end gap-2">
          <input
            ref="expenseFileInputRef"
            type="file"
            accept=".csv,.tsv,.json,.txt"
            class="hidden"
            @change="handleExpenseFileUpload"
          >
          <div class="flex flex-wrap items-center justify-end gap-1.5">
            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              icon="i-lucide-file-down"
              @click="downloadExpenseCsvTemplate"
            >
              {{ $t('settings.integrations.expense.fileTemplateButton') }}
            </UButton>
            <UButton
              size="sm"
              color="primary"
              variant="soft"
              icon="i-lucide-file-up"
              :loading="isImportingExpenseFile"
              @click="triggerExpenseFileInput"
            >
              {{ $t('settings.integrations.expense.fileUploadButton') }}
            </UButton>
          </div>
          <p v-if="expenseFileImportMsg" class="text-[11px] text-primary-700 dark:text-primary-400">
            {{ expenseFileImportMsg }}
          </p>
        </div>
      </GBlockSettingRow>

      <!-- 3. 폰 자동 백업 (우측 수신 사용 스위치 + 접이식 스마트폰 설정 가이드) -->
      <div class="py-3 space-y-3">
        <GBlockSettingRow
          :label="$t('settings.integrations.expense.mobileRowLabel')"
          :description="$t('settings.integrations.expense.mobileRowDesc')"
          icon="i-lucide-smartphone"
          :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
        >
          <USwitch
            v-if="expenseWebhook.isAuthenticated"
            :model-value="expenseWebhook.configured && expenseWebhook.enabled"
            color="primary"
            :disabled="isSavingExpenseWebhook || expenseWebhookPending"
            @update:model-value="handleExpenseWebhookToggle"
          />
        </GBlockSettingRow>

        <GLoading
          v-if="expenseWebhookPending"
          variant="inline"
          size="xs"
          :label="$t('settings.integrations.expense.personal.loading')"
        />

        <!-- 미로그인 안내 -->
        <UAlert
          v-else-if="!expenseWebhook.isAuthenticated"
          color="warning"
          variant="subtle"
          icon="i-lucide-log-in"
          :description="$t('settings.integrations.expense.personal.loginRequiredDesc')"
        />

        <!-- 접이식 스마트폰 자동 전송 설정 가이드 (웹훅 URL 포함) -->
        <UAccordion :items="expenseGuideAccordionItems" class="w-full">
          <template #content>
            <div class="pt-2 space-y-3 text-[11px] text-toned">
              <UFormField
                v-if="expenseWebhook.isAuthenticated && expenseWebhook.configured"
                :label="$t('settings.integrations.expense.personal.urlLabel')"
                :help="$t('settings.integrations.expense.personal.urlHelp')"
                size="xs"
              >
                <UInput
                  :model-value="personalWebhookUrl"
                  readonly
                  size="sm"
                  class="w-full font-mono"
                  :ui="{ base: 'text-[11px] text-toned select-all' }"
                />
              </UFormField>

              <UAlert
                v-else-if="expenseWebhook.isAuthenticated && !expenseWebhook.configured"
                color="neutral"
                variant="soft"
                icon="i-lucide-info"
                :description="$t('settings.integrations.expense.personal.createHint')"
              />

              <GBlockSectionHeader
                as="h4"
                :title="$t('settings.integrations.expense.guide.title')"
                :ui="{ title: 'text-xs font-semibold text-default' }"
              >
                <template #actions>
                  <UTabs
                    v-model="activeGuideTab"
                    :items="guideTabs"
                    :content="false"
                    size="xs"
                  />
                </template>
              </GBlockSectionHeader>

              <!-- Android MacroDroid (원클릭 .macro 템플릿 다운로드) -->
              <article v-if="activeGuideTab === 'android'" class="space-y-3">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 p-3 rounded-xl bg-muted/50 border border-default">
                  <div class="space-y-1 min-w-0">
                    <p class="font-semibold text-highlighted">
                      {{ $t('settings.integrations.expense.guide.macroDownloadTitle') }}
                    </p>
                    <p class="text-muted">
                      {{ $t('settings.integrations.expense.guide.macroDownloadDesc', { count: KOREAN_PAY_APPS.length }) }}
                    </p>
                  </div>
                  <UButton
                    size="sm"
                    color="primary"
                    icon="i-lucide-download"
                    class="shrink-0"
                    :disabled="!activeExpenseWebhookUrl"
                    @click="downloadMacroDroidTemplate"
                  >
                    {{ $t('settings.integrations.expense.guide.macroDownloadButton') }}
                  </UButton>
                </div>

                <ol class="list-decimal list-inside space-y-1 text-muted">
                  <li>{{ $t('settings.integrations.expense.guide.androidStep1') }}</li>
                  <li>{{ $t('settings.integrations.expense.guide.androidStep2') }}</li>
                  <li>{{ $t('settings.integrations.expense.guide.androidStep3') }}</li>
                </ol>

                <UAccordion :items="androidManualItems">
                  <template #content>
                    <div class="pt-2 space-y-2">
                      <i18n-t keypath="settings.integrations.expense.guide.androidManualDesc" tag="p" class="text-muted">
                        <template #trigger>
                          <strong>{{ $t('settings.integrations.expense.guide.androidTrigger') }}</strong>
                        </template>
                        <template #action>
                          <strong>{{ $t('settings.integrations.expense.guide.androidAction') }}</strong>
                        </template>
                      </i18n-t>
                      <div class="relative">
                        <pre class="bg-elevated border border-default text-default p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{{ androidJsonSnippet }}</code></pre>
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="subtle"
                          icon="i-lucide-copy"
                          class="absolute top-2 right-2"
                          @click="copySnippet(androidJsonSnippet)"
                        >
                          {{ $t('settings.integrations.copy') }}
                        </UButton>
                      </div>
                    </div>
                  </template>
                </UAccordion>
              </article>

              <!-- iOS Apple Pay (단축어 거래 자동화) -->
              <article v-else-if="activeGuideTab === 'ios'" class="space-y-3">
                <ol class="list-decimal list-inside space-y-1 text-muted">
                  <li>
                    <i18n-t keypath="settings.integrations.expense.guide.iosStep1" tag="span">
                      <template #trigger>
                        <strong class="text-default">{{ $t('settings.integrations.expense.guide.iosTrigger') }}</strong>
                      </template>
                    </i18n-t>
                  </li>
                  <li>
                    <i18n-t keypath="settings.integrations.expense.guide.iosCommonStep2" tag="span">
                      <template #action>
                        <strong class="text-default">{{ $t('settings.integrations.expense.guide.iosAction') }}</strong>
                      </template>
                    </i18n-t>
                  </li>
                  <li>{{ $t('settings.integrations.expense.guide.iosCommonStep3') }}</li>
                </ol>

                <div class="overflow-x-auto rounded-xl border border-default">
                  <table class="w-full text-left border-collapse">
                    <thead class="bg-muted/60 text-muted border-b border-default">
                      <tr>
                        <th class="px-3 py-1.5 font-semibold">
                          {{ $t('settings.integrations.expense.guide.iosTableKey') }}
                        </th>
                        <th class="px-3 py-1.5 font-semibold">
                          {{ $t('settings.integrations.expense.guide.iosTableType') }}
                        </th>
                        <th class="px-3 py-1.5 font-semibold">
                          {{ $t('settings.integrations.expense.guide.iosTableValue') }}
                        </th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-default">
                      <tr v-for="field in iosApplePayFields" :key="field.key">
                        <td class="px-3 py-2 font-mono font-semibold text-highlighted">
                          {{ field.key }}
                        </td>
                        <td class="px-3 py-2 text-muted">
                          {{ $t('settings.integrations.expense.guide.iosFieldTypeText') }}
                        </td>
                        <td class="px-3 py-2">
                          <div class="flex flex-wrap items-center gap-1">
                            <UBadge color="info" variant="soft" size="xs" icon="i-lucide-sparkles">
                              {{ field.variableChip }}
                            </UBadge>
                            <span v-if="field.subProperty" class="text-muted">
                              → <strong class="text-default">{{ field.subProperty }}</strong>
                            </span>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <p class="text-muted">
                  {{ $t('settings.integrations.expense.guide.iosVariableChipHint') }}
                </p>
              </article>

              <!-- iOS 카드 문자 SMS (단축어 메시지 자동화) -->
              <article v-else class="space-y-3">
                <ol class="list-decimal list-inside space-y-1 text-muted">
                  <li>
                    <i18n-t keypath="settings.integrations.expense.guide.iosSmsStep1" tag="span">
                      <template #trigger>
                        <strong class="text-default">{{ $t('settings.integrations.expense.guide.iosSmsTrigger') }}</strong>
                      </template>
                    </i18n-t>
                  </li>
                  <li>
                    <i18n-t keypath="settings.integrations.expense.guide.iosCommonStep2" tag="span">
                      <template #action>
                        <strong class="text-default">{{ $t('settings.integrations.expense.guide.iosAction') }}</strong>
                      </template>
                    </i18n-t>
                  </li>
                  <li>{{ $t('settings.integrations.expense.guide.iosCommonStep3') }}</li>
                </ol>

                <div class="overflow-x-auto rounded-xl border border-default">
                  <table class="w-full text-left border-collapse">
                    <thead class="bg-muted/60 text-muted border-b border-default">
                      <tr>
                        <th class="px-3 py-1.5 font-semibold">
                          {{ $t('settings.integrations.expense.guide.iosTableKey') }}
                        </th>
                        <th class="px-3 py-1.5 font-semibold">
                          {{ $t('settings.integrations.expense.guide.iosTableType') }}
                        </th>
                        <th class="px-3 py-1.5 font-semibold">
                          {{ $t('settings.integrations.expense.guide.iosTableValue') }}
                        </th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-default">
                      <tr v-for="field in iosSmsFields" :key="field.key">
                        <td class="px-3 py-2 font-mono font-semibold text-highlighted">
                          {{ field.key }}
                        </td>
                        <td class="px-3 py-2 text-muted">
                          {{ $t('settings.integrations.expense.guide.iosFieldTypeText') }}
                        </td>
                        <td class="px-3 py-2">
                          <div class="flex flex-wrap items-center gap-1">
                            <UBadge color="info" variant="soft" size="xs" icon="i-lucide-sparkles">
                              {{ field.variableChip }}
                            </UBadge>
                            <span v-if="field.subProperty" class="text-muted">
                              → <strong class="text-default">{{ field.subProperty }}</strong>
                            </span>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <p class="text-muted">
                  {{ $t('settings.integrations.expense.guide.iosVariableChipHint') }}
                </p>
                <p class="text-muted">
                  {{ $t('settings.integrations.expense.guide.iosSmsHint') }}
                </p>
              </article>
            </div>
          </template>
        </UAccordion>

        <!-- 관리자 전용 레거시 공용 웹훅 토큰 / OCI 중계기 코드 -->
        <UAccordion v-if="isAdmin" :items="legacyExpenseItems" class="w-full">
          <template #content>
            <div class="pt-2 space-y-3 text-[11px] text-toned">
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <UFormField :label="$t('settings.integrations.expense.webhookUrlLabel')" size="xs">
                  <div class="flex items-center gap-1.5">
                    <UInput
                      :model-value="legacyWebhookEndpointUrl"
                      readonly
                      size="sm"
                      class="flex-1 font-mono"
                      :ui="{ base: 'text-[11px] text-toned select-all' }"
                    />
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="subtle"
                      icon="i-lucide-copy"
                      @click="copyLegacyWebhookUrl"
                    >
                      {{ $t('settings.integrations.copy') }}
                    </UButton>
                  </div>
                </UFormField>

                <UFormField :label="$t('settings.integrations.expense.webhookTokenLabel')" size="xs">
                  <UInput
                    v-model="settings.expense_webhook_token"
                    size="sm"
                    class="w-full font-mono"
                    :ui="{ base: 'text-[11px]' }"
                  />
                </UFormField>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2">
                <i18n-t keypath="settings.integrations.expense.guide.ociDesc" tag="p">
                  <template #postRoute>
                    <code>POST /api/expense</code>
                  </template>
                  <template #getRoute>
                    <code>GET /api/expenses</code>
                  </template>
                </i18n-t>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="subtle"
                  icon="i-lucide-copy"
                  @click="copyOciSnippet"
                >
                  {{ $t('settings.integrations.expense.guide.copyCode') }}
                </UButton>
              </div>
              <pre class="bg-elevated border border-default text-default p-2.5 rounded-xl text-[10px] overflow-x-auto font-mono max-h-56"><code>{{ ociExpenseRelaySnippet }}</code></pre>
            </div>
          </template>
        </UAccordion>
      </div>
    </GBlockSection>

    <!-- 4. 개인 메모 연동 (Telegram · WhatsApp 탭별 행 구성) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.personalMemo.title')"
      :tooltip="$t('settings.integrations.personalMemo.description')"
      icon="i-lucide-message-square-text"
      icon-class="text-primary-600 dark:text-primary-400"
      divided
      :ui="{ body: 'text-xs' }"
    >
      <template #actions>
        <div class="flex items-center gap-1.5 flex-wrap">
          <UTabs
            v-model="activeMemoChannelTab"
            :items="memoChannelTabs"
            :content="false"
            size="xs"
          />
        </div>
      </template>

      <!-- A. Telegram 탭 -->
      <template v-if="activeMemoChannelTab === 'telegram'">
        <div v-if="tgLinkPending" class="py-3">
          <GLoading
            variant="inline"
            size="xs"
            :label="$t('settings.integrations.personalMemo.telegram.loading')"
          />
        </div>

        <template v-else>
          <!-- 시스템 미설정 안내 -->
          <div v-if="!tgLink.systemConfigured" class="py-3">
            <UAlert
              color="neutral"
              variant="subtle"
              icon="i-lucide-info"
              :title="$t('settings.integrations.personalMemo.telegram.systemNotReadyTitle')"
              :description="$t('settings.integrations.personalMemo.telegram.systemNotReadyDesc')"
            >
              <template v-if="isAdmin" #actions>
                <UButton
                  size="xs"
                  color="primary"
                  variant="soft"
                  icon="i-lucide-settings"
                  @click="emit('goToWhatsappAdmin')"
                >
                  {{ $t('settings.integrations.whatsappPersonal.goToAdminButton') }}
                </UButton>
              </template>
            </UAlert>
          </div>

          <!-- 미로그인 안내 -->
          <div v-if="!tgLink.isAuthenticated" class="py-3">
            <UAlert
              color="warning"
              variant="subtle"
              icon="i-lucide-log-in"
              :description="$t('settings.integrations.personalMemo.telegram.loginRequiredDesc')"
            />
          </div>

          <!-- 로그인 사용자: 1) 수신 사용 스위치 행, 2) 텔레그램 봇 연결 행 -->
          <template v-else>
            <GBlockSettingRow
              :label="$t('settings.integrations.personalMemo.telegram.enableLabel')"
              :description="$t('settings.integrations.personalMemo.telegram.enableDesc')"
              icon="i-lucide-send"
              :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
            >
              <div class="flex items-center gap-2">
                <UBadge
                  v-if="tgLink.linked"
                  :color="tgLink.enabled ? 'success' : 'warning'"
                  variant="soft"
                  size="xs"
                >
                  {{ tgLink.enabled ? $t('settings.integrations.whatsappPersonal.activeBadge') : $t('settings.integrations.whatsappPersonal.pausedBadge') }}
                </UBadge>
                <USwitch
                  :model-value="tgLink.enabled"
                  color="primary"
                  :disabled="isSavingTgLink"
                  @update:model-value="handleTgToggle"
                />
              </div>
            </GBlockSettingRow>

            <div class="py-3 space-y-2.5">
              <GBlockSettingRow
                :label="$t('settings.integrations.personalMemo.telegram.connectRowLabel')"
                :description="tgLink.linked
                  ? $t('settings.integrations.personalMemo.telegram.connectedDesc', { target: tgLink.telegramUsername ? `@${tgLink.telegramUsername}` : (tgLink.telegramFirstName || tgLink.chatId) })
                  : $t('settings.integrations.personalMemo.telegram.connectRowDesc')"
                icon="i-lucide-bot"
                :ui="{ root: 'py-0', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
              >
                <div class="flex flex-wrap items-center justify-end gap-1.5">
                  <UButton
                    v-if="telegramBotDeepLink"
                    :to="telegramBotDeepLink"
                    target="_blank"
                    external
                    size="sm"
                    color="primary"
                    variant="soft"
                    icon="i-lucide-external-link"
                  >
                    {{ $t('settings.integrations.personalMemo.telegram.openBotButton') }}
                  </UButton>
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-refresh-cw"
                    :loading="tgLinkPending"
                    @click="refreshTgLink()"
                  >
                    {{ $t('settings.integrations.personalMemo.telegram.checkStatusButton') }}
                  </UButton>
                  <UButton
                    v-if="tgLink.linked"
                    size="xs"
                    color="error"
                    variant="soft"
                    icon="i-lucide-unlink"
                    :loading="isDeletingTgLink"
                    @click="unlinkUserTelegram"
                  >
                    {{ $t('settings.integrations.whatsappPersonal.unlinkButton') }}
                  </UButton>
                </div>
              </GBlockSettingRow>

              <UFormField
                v-if="tgLink.linkCode"
                :label="$t('settings.integrations.personalMemo.telegram.startCommandLabel')"
                :help="$t('settings.integrations.personalMemo.telegram.startCommandHelp')"
                size="xs"
              >
                <div class="flex items-center gap-1.5">
                  <UInput
                    :model-value="`/start ${tgLink.linkCode}`"
                    readonly
                    size="sm"
                    class="flex-1 font-mono"
                    :ui="{ base: 'text-[11px] text-toned select-all' }"
                  />
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="subtle"
                    icon="i-lucide-copy"
                    @click="copyTelegramStartCommand"
                  >
                    {{ $t('settings.integrations.copy') }}
                  </UButton>
                </div>
              </UFormField>

              <UAlert
                color="neutral"
                variant="soft"
                icon="i-lucide-info"
                :ui="{ root: 'p-2.5', description: 'text-[11px] text-muted' }"
                :description="$t('settings.integrations.personalMemo.telegram.usageHint')"
              />
            </div>
          </template>
        </template>
      </template>

      <!-- B. WhatsApp 탭 -->
      <template v-else>
        <div v-if="waLinkPending" class="py-3">
          <GLoading
            variant="inline"
            size="xs"
            :label="$t('settings.integrations.whatsappPersonal.loading')"
          />
        </div>

        <template v-else>
          <!-- 시스템 미설정 안내 -->
          <div v-if="!waLink.systemConfigured" class="py-3">
            <UAlert
              color="neutral"
              variant="subtle"
              icon="i-lucide-info"
              :title="$t('settings.integrations.whatsappPersonal.systemNotReadyTitle')"
              :description="$t('settings.integrations.whatsappPersonal.systemNotReadyDesc')"
            >
              <template v-if="isAdmin" #actions>
                <UButton
                  size="xs"
                  color="primary"
                  variant="soft"
                  icon="i-lucide-settings"
                  @click="emit('goToWhatsappAdmin')"
                >
                  {{ $t('settings.integrations.whatsappPersonal.goToAdminButton') }}
                </UButton>
              </template>
            </UAlert>
          </div>

          <!-- 미로그인 안내 -->
          <div v-if="!waLink.isAuthenticated" class="py-3">
            <UAlert
              color="warning"
              variant="subtle"
              icon="i-lucide-log-in"
              :description="$t('settings.integrations.whatsappPersonal.loginRequiredDesc')"
            />
          </div>

          <!-- 로그인 사용자: 1) 수신 사용 스위치 행, 2) 번호 연결 행 -->
          <template v-else>
            <GBlockSettingRow
              :label="$t('settings.integrations.whatsappPersonal.enableLabel')"
              :description="$t('settings.integrations.whatsappPersonal.enableDesc')"
              icon="i-lucide-message-circle"
              :ui="{ label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
            >
              <div class="flex items-center gap-2">
                <UBadge
                  v-if="waLink.linked"
                  :color="waLink.enabled ? 'success' : 'warning'"
                  variant="soft"
                  size="xs"
                >
                  {{ waLink.enabled ? $t('settings.integrations.whatsappPersonal.activeBadge') : $t('settings.integrations.whatsappPersonal.pausedBadge') }}
                </UBadge>
                <USwitch
                  :model-value="waEnabledInput"
                  color="primary"
                  :disabled="isSavingWaLink"
                  @update:model-value="handleWaToggle"
                />
              </div>
            </GBlockSettingRow>

            <div class="py-3 space-y-2.5">
              <div
                v-if="waLink.businessNumber"
                class="flex flex-col lg:flex-row lg:items-center justify-between gap-2 p-3 rounded-xl bg-muted/50 border border-default"
              >
                <div class="space-y-0.5 min-w-0">
                  <p class="text-[11px] font-medium text-muted">
                    {{ $t('settings.integrations.whatsappPersonal.receiverNumberLabel') }}
                  </p>
                  <p class="font-mono font-bold text-highlighted">
                    {{ waLink.businessNumber }}
                  </p>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-copy"
                    @click="copyBusinessNumber"
                  >
                    {{ $t('settings.integrations.copy') }}
                  </UButton>
                  <UButton
                    v-if="waMeUrl"
                    :to="waMeUrl"
                    target="_blank"
                    external
                    size="xs"
                    color="primary"
                    variant="soft"
                    icon="i-lucide-external-link"
                  >
                    {{ $t('settings.integrations.whatsappPersonal.openWhatsAppButton') }}
                  </UButton>
                </div>
              </div>

              <UFormField
                :label="$t('settings.integrations.whatsappPersonal.phoneLabel')"
                :help="$t('settings.integrations.whatsappPersonal.phoneHelp')"
                size="xs"
              >
                <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
                  <UInput
                    v-model="waPhoneInput"
                    icon="i-lucide-phone"
                    size="sm"
                    class="flex-1 font-mono"
                    :placeholder="$t('settings.integrations.whatsappPersonal.phonePlaceholder')"
                    @keyup.enter="saveUserWhatsApp()"
                  />
                  <div class="flex items-center gap-1.5">
                    <UButton
                      size="sm"
                      color="primary"
                      icon="i-lucide-check"
                      :loading="isSavingWaLink"
                      :disabled="!waPhoneInput.trim()"
                      @click="saveUserWhatsApp()"
                    >
                      {{ waLink.linked ? $t('settings.integrations.whatsappPersonal.updateButton') : $t('settings.integrations.whatsappPersonal.connectButton') }}
                    </UButton>
                    <UButton
                      v-if="waLink.linked"
                      size="sm"
                      color="error"
                      variant="soft"
                      icon="i-lucide-unlink"
                      :loading="isDeletingWaLink"
                      @click="unlinkUserWhatsApp"
                    >
                      {{ $t('settings.integrations.whatsappPersonal.unlinkButton') }}
                    </UButton>
                  </div>
                </div>
              </UFormField>

              <UAlert
                color="neutral"
                variant="soft"
                icon="i-lucide-info"
                :ui="{ root: 'p-2.5', description: 'text-[11px] text-muted' }"
                :description="$t('settings.integrations.whatsappPersonal.usageHint')"
              />
            </div>
          </template>
        </template>
      </template>
    </GBlockSection>
  </UContainer>
</template>

<script setup lang="ts">
import type {
  EnvStatusState,
  RuntimeInfoState,
  SecretStatusState,
  SettingsFormState,
  UserExpenseWebhookState,
  UserPhotoStorageState,
  UserTelegramLinkState,
  UserWhatsAppLinkState
} from '#shared/types/domain'
import {
  buildMacroDroidExpenseTemplate,
  buildMacroDroidFilename,
  KOREAN_PAY_APPS
} from '#shared/utils/macrodroidTemplate'

const settings = defineModel<SettingsFormState>('settings', { required: true })

defineProps<{
  secretStatus?: SecretStatusState
  envStatus?: EnvStatusState
  runtimeInfo?: RuntimeInfoState
  isSaving?: boolean
  isAdmin?: boolean
}>()

const emit = defineEmits<{
  save: []
  goToWhatsappAdmin: []
}>()

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()
const { openPhotoUploadModal } = useActivitySync()

const EMPTY_PHOTO_STORAGE: UserPhotoStorageState = {
  isAuthenticated: false,
  s3Configured: false,
  bucket: '',
  endpointHost: '',
  region: '',
  userPrefix: '',
  linkedS3PhotoCount: 0,
  webhookConfigured: false,
  webhookToken: '',
  webhookEnabled: false,
  webhookLastReceivedAt: null,
  webhookReceivedCount: 0
}

const {
  data: photoStorageData,
  pending: photoStoragePending,
  refresh: refreshPhotoStorage
} = useLazyFetch<UserPhotoStorageState>('/api/user/photo-storage', {
  key: 'waylog-user-photo-storage'
})

const photoStorage = computed<UserPhotoStorageState>(() => photoStorageData.value || EMPTY_PHOTO_STORAGE)

const cloudPhotoGuideAccordionItems = computed(() => [
  {
    label: t('settings.integrations.photos.guide.accordionTitle'),
    icon: 'i-lucide-book-open'
  }
])

const activePhotoGuideTab = ref<'foldersync' | 'iosShortcut' | 'photosync' | 'rclone'>('foldersync')
const photoGuideTabs = computed<{ value: 'foldersync' | 'iosShortcut' | 'photosync' | 'rclone', label: string }[]>(() => [
  { value: 'foldersync', label: t('settings.integrations.photos.guide.tabs.foldersync') },
  { value: 'iosShortcut', label: t('settings.integrations.photos.guide.tabs.iosShortcut') },
  { value: 'photosync', label: t('settings.integrations.photos.guide.tabs.photosync') },
  { value: 'rclone', label: t('settings.integrations.photos.guide.tabs.rclone') }
])

const isSavingPhotoWebhook = ref(false)
const isDeletingPhotoWebhook = ref(false)

const personalPhotoWebhookUrl = computed(() => {
  if (!photoStorage.value.webhookToken) return ''
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/photo?token=${photoStorage.value.webhookToken}`
  }
  return `/api/sync/photo?token=${photoStorage.value.webhookToken}`
})

const createPersonalPhotoWebhook = async () => {
  isSavingPhotoWebhook.value = true
  try {
    await $fetch('/api/user/photo-webhook', {
      method: 'PUT',
      body: { enabled: true }
    })
    await refreshPhotoStorage()
    notify.success(
      t('settings.integrations.photos.guide.toast.createSuccessTitle'),
      t('settings.integrations.photos.guide.toast.createSuccessDesc')
    )
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.guide.toast.saveFailedTitle'))
  } finally {
    isSavingPhotoWebhook.value = false
  }
}

const handlePhotoWebhookToggle = async (nextEnabled: boolean) => {
  isSavingPhotoWebhook.value = true
  try {
    await $fetch('/api/user/photo-webhook', {
      method: 'PUT',
      body: { enabled: nextEnabled }
    })
    await refreshPhotoStorage()
    notify.success(
      t('settings.integrations.photos.guide.toast.toggleSuccessTitle'),
      nextEnabled
        ? t('settings.integrations.photos.guide.toast.enabledDesc')
        : t('settings.integrations.photos.guide.toast.pausedDesc')
    )
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.guide.toast.saveFailedTitle'))
  } finally {
    isSavingPhotoWebhook.value = false
  }
}

const regeneratePersonalPhotoWebhook = async () => {
  const ok = await confirm({
    title: t('settings.integrations.photos.guide.confirm.regenerateTitle'),
    message: t('settings.integrations.photos.guide.confirm.regenerateMessage'),
    confirmLabel: t('settings.integrations.photos.guide.webhookRegenerateButton'),
    color: 'warning'
  })
  if (!ok) return

  isSavingPhotoWebhook.value = true
  try {
    await $fetch('/api/user/photo-webhook', {
      method: 'PUT',
      body: { regenerate: true }
    })
    await refreshPhotoStorage()
    notify.success(
      t('settings.integrations.photos.guide.toast.regenerateSuccessTitle'),
      t('settings.integrations.photos.guide.toast.regenerateSuccessDesc')
    )
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.guide.toast.saveFailedTitle'))
  } finally {
    isSavingPhotoWebhook.value = false
  }
}

const deletePersonalPhotoWebhook = async () => {
  const ok = await confirm({
    title: t('settings.integrations.photos.guide.confirm.unlinkTitle'),
    message: t('settings.integrations.photos.guide.confirm.unlinkMessage'),
    confirmLabel: t('settings.integrations.photos.guide.webhookUnlinkButton'),
    color: 'error'
  })
  if (!ok) return

  isDeletingPhotoWebhook.value = true
  try {
    await $fetch('/api/user/photo-webhook', { method: 'DELETE' })
    await refreshPhotoStorage()
    notify.success(
      t('settings.integrations.photos.guide.toast.unlinkSuccessTitle'),
      t('settings.integrations.photos.guide.toast.unlinkSuccessDesc')
    )
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.guide.toast.unlinkFailedTitle'))
  } finally {
    isDeletingPhotoWebhook.value = false
  }
}

const cloudPhotoEndpointUrl = computed(() =>
  photoStorage.value.endpointHost ? `https://${photoStorage.value.endpointHost}` : ''
)

const cloudPhotoConnectionRows = computed(() => [
  {
    key: 'endpoint',
    label: t('settings.integrations.photos.guide.fieldEndpoint'),
    value: cloudPhotoEndpointUrl.value || '-',
    copyValue: cloudPhotoEndpointUrl.value
  },
  {
    key: 'bucket',
    label: t('settings.integrations.photos.guide.fieldBucket'),
    value: photoStorage.value.bucket || '-',
    copyValue: photoStorage.value.bucket
  },
  {
    key: 'region',
    label: t('settings.integrations.photos.guide.fieldRegion'),
    value: photoStorage.value.region || 'auto',
    copyValue: photoStorage.value.region || 'auto'
  },
  {
    key: 'prefix',
    label: t('settings.integrations.photos.guide.fieldPrefix'),
    value: photoStorage.value.userPrefix ? `/${photoStorage.value.userPrefix}` : '-',
    copyValue: photoStorage.value.userPrefix
  },
  {
    key: 'keys',
    label: t('settings.integrations.photos.guide.fieldKeys'),
    value: t('settings.integrations.photos.guide.fieldKeysDesc'),
    copyValue: ''
  }
])

const rclonePhotoSyncCommand = computed(() => {
  const bucket = photoStorage.value.bucket || 'glog'
  const prefix = photoStorage.value.userPrefix || 'photos/u/USER_ID/'
  return `rclone copy ./Photos r2:${bucket}/${prefix} --exclude "*.mp4" --exclude "*.mov" --progress`
})

const copyCloudGuideValue = (value: string, label: string) => {
  if (navigator.clipboard && value) {
    navigator.clipboard.writeText(value)
    notify.success(
      t('settings.integrations.toast.copiedTitle'),
      t('settings.integrations.photos.guide.copiedFieldToast', { label })
    )
  }
}

const activeMemoChannelTab = ref<'telegram' | 'whatsapp'>('telegram')
const memoChannelTabs = computed<{ value: 'telegram' | 'whatsapp', label: string }[]>(() => [
  { value: 'telegram', label: t('settings.integrations.personalMemo.tabs.telegram') },
  { value: 'whatsapp', label: t('settings.integrations.personalMemo.tabs.whatsapp') }
])

const EMPTY_TG_LINK: UserTelegramLinkState = {
  isAuthenticated: false,
  systemConfigured: false,
  botUsername: '',
  linked: false,
  chatId: '',
  telegramUsername: '',
  telegramFirstName: '',
  linkCode: '',
  enabled: false,
  updatedAt: null
}

const {
  data: tgLinkData,
  pending: tgLinkPending,
  refresh: refreshTgLink
} = useLazyFetch<UserTelegramLinkState>('/api/user/telegram', {
  key: 'waylog-user-telegram'
})

const tgLink = computed<UserTelegramLinkState>(() => tgLinkData.value || EMPTY_TG_LINK)
const isSavingTgLink = ref(false)
const isDeletingTgLink = ref(false)

const telegramBotDeepLink = computed(() => {
  const bot = tgLink.value.botUsername?.replace(/^@/, '')
  const code = tgLink.value.linkCode
  if (!bot || !code) return ''
  return `https://t.me/${bot}?start=${encodeURIComponent(code)}`
})

const copyTelegramStartCommand = () => {
  if (navigator.clipboard && tgLink.value.linkCode) {
    navigator.clipboard.writeText(`/start ${tgLink.value.linkCode}`)
    notify.success(
      t('settings.integrations.toast.copiedTitle'),
      t('settings.integrations.personalMemo.telegram.toast.commandCopied')
    )
  }
}

const handleTgToggle = async (nextVal: boolean) => {
  isSavingTgLink.value = true
  try {
    await $fetch('/api/user/telegram', {
      method: 'PUT',
      body: { enabled: nextVal }
    })
    await refreshTgLink()
    notify.success(
      t('settings.integrations.personalMemo.telegram.toast.saveSuccessTitle'),
      nextVal
        ? t('settings.integrations.personalMemo.telegram.toast.enabledDesc')
        : t('settings.integrations.personalMemo.telegram.toast.pausedDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.personalMemo.telegram.toast.saveFailedTitle'))
  } finally {
    isSavingTgLink.value = false
  }
}

const unlinkUserTelegram = async () => {
  const ok = await confirm({
    title: t('settings.integrations.personalMemo.telegram.confirm.unlinkTitle'),
    message: t('settings.integrations.personalMemo.telegram.confirm.unlinkMessage'),
    confirmLabel: t('settings.integrations.whatsappPersonal.unlinkButton'),
    color: 'error'
  })
  if (!ok) return

  isDeletingTgLink.value = true
  try {
    await $fetch('/api/user/telegram', { method: 'DELETE' })
    await refreshTgLink()
    notify.success(
      t('settings.integrations.personalMemo.telegram.toast.unlinkSuccessTitle'),
      t('settings.integrations.personalMemo.telegram.toast.unlinkSuccessDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.personalMemo.telegram.toast.unlinkFailedTitle'))
  } finally {
    isDeletingTgLink.value = false
  }
}

const EMPTY_WA_LINK: UserWhatsAppLinkState = {
  isAuthenticated: false,
  systemConfigured: false,
  businessNumber: '',
  linked: false,
  phoneNumber: '',
  enabled: false,
  updatedAt: null
}

const {
  data: waLinkData,
  pending: waLinkPending,
  refresh: refreshWaLink
} = useLazyFetch<UserWhatsAppLinkState>('/api/user/whatsapp', {
  key: 'waylog-user-whatsapp'
})

const waLink = computed<UserWhatsAppLinkState>(() => waLinkData.value || EMPTY_WA_LINK)
const waPhoneInput = ref('')
const waEnabledInput = ref(true)
const isSavingWaLink = ref(false)
const isDeletingWaLink = ref(false)

watch(
  waLink,
  (val) => {
    waPhoneInput.value = val.phoneNumber || ''
    waEnabledInput.value = val.linked ? val.enabled : true
  },
  { immediate: true }
)

const waMeUrl = computed(() => {
  const digits = (waLink.value.businessNumber || '').replace(/\D+/g, '')
  return digits ? `https://wa.me/${digits}` : ''
})

const copyBusinessNumber = () => {
  if (navigator.clipboard && waLink.value.businessNumber) {
    navigator.clipboard.writeText(waLink.value.businessNumber)
    notify.success(
      t('settings.integrations.toast.copiedTitle'),
      t('settings.integrations.whatsappPersonal.toast.businessNumberCopied')
    )
  }
}

const saveUserWhatsApp = async (overrideEnabled?: boolean) => {
  const phone = waPhoneInput.value.trim()
  if (!phone) {
    notify.warning(
      t('settings.integrations.whatsappPersonal.toast.phoneRequiredTitle'),
      t('settings.integrations.whatsappPersonal.toast.phoneRequiredDesc')
    )
    return
  }

  const nextEnabled = overrideEnabled !== undefined ? overrideEnabled : waEnabledInput.value
  isSavingWaLink.value = true
  try {
    await $fetch('/api/user/whatsapp', {
      method: 'PUT',
      body: {
        phoneNumber: phone,
        enabled: nextEnabled
      }
    })
    await refreshWaLink()
    notify.success(
      t('settings.integrations.whatsappPersonal.toast.saveSuccessTitle'),
      nextEnabled
        ? t('settings.integrations.whatsappPersonal.toast.saveEnabledDesc')
        : t('settings.integrations.whatsappPersonal.toast.savePausedDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.whatsappPersonal.toast.saveFailedTitle'))
  } finally {
    isSavingWaLink.value = false
  }
}

const handleWaToggle = async (nextVal: boolean) => {
  waEnabledInput.value = nextVal
  if (waLink.value.linked) {
    await saveUserWhatsApp(nextVal)
  }
}

const unlinkUserWhatsApp = async () => {
  const ok = await confirm({
    title: t('settings.integrations.whatsappPersonal.confirm.unlinkTitle'),
    message: t('settings.integrations.whatsappPersonal.confirm.unlinkMessage'),
    confirmLabel: t('settings.integrations.whatsappPersonal.unlinkButton'),
    color: 'error'
  })
  if (!ok) return

  isDeletingWaLink.value = true
  try {
    await $fetch('/api/user/whatsapp', { method: 'DELETE' })
    await refreshWaLink()
    notify.success(
      t('settings.integrations.whatsappPersonal.toast.unlinkSuccessTitle'),
      t('settings.integrations.whatsappPersonal.toast.unlinkSuccessDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.whatsappPersonal.toast.unlinkFailedTitle'))
  } finally {
    isDeletingWaLink.value = false
  }
}

const importPlaceUrlInput = ref('')
const isImportingPlaceUrl = ref(false)
const isImportingPlaceFile = ref(false)
const placeFileInputRef = ref<HTMLInputElement | null>(null)
const placeImportMsg = ref('')

const triggerPlaceFileInput = () => {
  placeFileInputRef.value?.click()
}

const downloadPlaceCsvTemplate = () => {
  const csvRows = [
    '장소명,위도,경도,주소',
    '광화문 광장,37.572441,126.976895,서울특별시 종로구 세종대로 172',
    '강남역,37.497942,127.027621,서울특별시 강남구 강남대로 지하 396'
  ]
  const blob = new Blob([`\uFEFF${csvRows.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'glog-places-template.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const handleImportPlaceUrlPaste = (event: ClipboardEvent) => {
  const pasted = event.clipboardData?.getData('text') || ''
  if (!pasted) return
  const match = pasted.match(/https?:\/\/[^\s<>"'\]})]+/i)
  if (match && pasted.trim() !== match[0]) {
    event.preventDefault()
    importPlaceUrlInput.value = match[0].replace(/[.,;:!?)\]]+$/, '')
  }
}

const handlePlaceFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  isImportingPlaceFile.value = true
  placeImportMsg.value = ''
  try {
    const text = await file.text()
    const res = await $fetch<{
      success: boolean
      message: string
      folderName: string
    }>('/api/settings/import-places', {
      method: 'POST',
      body: {
        fileContent: text,
        fileName: file.name
      }
    })
    placeImportMsg.value = `[${res.folderName}] ${res.message}`
    notify.success(t('settings.integrations.toast.placeImportCompleteTitle', { folderName: res.folderName }), res.message)
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.fileImportFailedTitle'))
  } finally {
    isImportingPlaceFile.value = false
    if (target) target.value = ''
  }
}

const importPlacesFromUrl = async () => {
  const url = importPlaceUrlInput.value.trim()
  if (!url) {
    notify.warning(t('settings.integrations.toast.urlRequiredTitle'), t('settings.integrations.toast.urlRequiredDesc'))
    return
  }

  isImportingPlaceUrl.value = true
  placeImportMsg.value = ''
  try {
    const res = await $fetch<{
      success: boolean
      message: string
      folderName: string
    }>('/api/settings/import-places', {
      method: 'POST',
      body: { url }
    })
    placeImportMsg.value = `[${res.folderName}] ${res.message}`
    notify.success(t('settings.integrations.toast.placeImportCompleteTitle', { folderName: res.folderName }), res.message)
    importPlaceUrlInput.value = ''
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.placeImportFailedTitle'))
  } finally {
    isImportingPlaceUrl.value = false
  }
}

const testPushRawText = ref('')
const testPushAppName = ref('')
const isTestingPush = ref(false)

const EMPTY_EXPENSE_WEBHOOK: UserExpenseWebhookState = {
  isAuthenticated: false,
  configured: false,
  token: '',
  enabled: false,
  lastReceivedAt: null,
  receivedCount: 0
}

const {
  data: expenseWebhookData,
  pending: expenseWebhookPending,
  refresh: refreshExpenseWebhook
} = useLazyFetch<UserExpenseWebhookState>('/api/user/expense-webhook', {
  key: 'waylog-user-expense-webhook'
})

const expenseWebhook = computed<UserExpenseWebhookState>(() => expenseWebhookData.value || EMPTY_EXPENSE_WEBHOOK)
const isSavingExpenseWebhook = ref(false)
const expenseFileInputRef = ref<HTMLInputElement | null>(null)
const isImportingExpenseFile = ref(false)
const expenseFileImportMsg = ref('')

const expenseGuideAccordionItems = computed(() => [
  {
    label: t('settings.integrations.expense.guide.accordionTitle'),
    icon: 'i-lucide-book-open'
  }
])

const triggerExpenseFileInput = () => {
  expenseFileInputRef.value?.click()
}

const downloadExpenseCsvTemplate = () => {
  const today = new Date().toISOString().slice(0, 10)
  const csvRows = [
    '이용일시,가맹점명,이용금액,결제수단,분류,상태',
    `${today} 12:30,스타벅스 강남점,5800,삼성페이,cafe,승인`,
    `${today} 18:45,교보문고 광화문점,28000,현대카드,shopping,승인`,
    `${today} 19:20,김밥천국,9500,네이버페이,meal,승인`
  ]
  const blob = new Blob([`\uFEFF${csvRows.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'glog-expense-template.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const handleExpenseFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  isImportingExpenseFile.value = true
  expenseFileImportMsg.value = ''
  try {
    const fileContent = await file.text()
    const res = await $fetch<{
      success: boolean
      insertedCount: number
      message: string
    }>('/api/settings/import-expenses', {
      method: 'POST',
      body: {
        fileName: file.name,
        fileContent
      }
    })
    expenseFileImportMsg.value = res.message
    if (res.insertedCount > 0) {
      notify.success(t('settings.integrations.expense.fileImportSuccessTitle'), res.message)
    } else {
      notify.warning(t('settings.integrations.expense.fileImportSuccessTitle'), res.message)
    }
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.expense.fileImportFailedTitle'))
  } finally {
    isImportingExpenseFile.value = false
    if (target) target.value = ''
  }
}

const personalWebhookUrl = computed(() => {
  if (!expenseWebhook.value.token) return ''
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/expense?token=${expenseWebhook.value.token}`
  }
  return `/api/sync/expense?token=${expenseWebhook.value.token}`
})

const legacyWebhookEndpointUrl = computed(() => {
  if (!settings.value.expense_webhook_token) return ''
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/expense?token=${settings.value.expense_webhook_token}`
  }
  return `/api/sync/expense?token=${settings.value.expense_webhook_token}`
})

const activeExpenseWebhookUrl = computed(() => personalWebhookUrl.value || legacyWebhookEndpointUrl.value)

const handleExpenseWebhookToggle = async (nextEnabled: boolean) => {
  isSavingExpenseWebhook.value = true
  try {
    await $fetch('/api/user/expense-webhook', {
      method: 'PUT',
      body: { enabled: nextEnabled }
    })
    await refreshExpenseWebhook()
    notify.success(
      t('settings.integrations.expense.personal.toast.toggleSuccessTitle'),
      nextEnabled
        ? t('settings.integrations.expense.personal.toast.enabledDesc')
        : t('settings.integrations.expense.personal.toast.pausedDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.expense.personal.toast.saveFailedTitle'))
  } finally {
    isSavingExpenseWebhook.value = false
  }
}

const activeGuideTab = ref<'android' | 'ios' | 'iosSms'>('android')
const guideTabs = computed<{ value: 'android' | 'ios' | 'iosSms', label: string }[]>(() => [
  { value: 'android', label: t('settings.integrations.expense.guide.tabs.android') },
  { value: 'ios', label: t('settings.integrations.expense.guide.tabs.ios') },
  { value: 'iosSms', label: t('settings.integrations.expense.guide.tabs.iosSms') }
])

const androidManualItems = computed(() => [
  {
    label: t('settings.integrations.expense.guide.androidManualAccordion'),
    icon: 'i-lucide-code-2'
  }
])

const legacyExpenseItems = computed(() => [
  {
    label: t('settings.integrations.expense.guide.legacyAdminAccordion'),
    icon: 'i-lucide-shield'
  }
])

const androidJsonSnippet = `{
  "appName": "{not_app_name}",
  "notificationTitle": "{not_title}",
  "notificationBody": "{notification}"
}`

const iosApplePayFields = computed(() => [
  {
    key: 'merchant',
    variableChip: t('settings.integrations.expense.guide.iosShortcutInputChip'),
    subProperty: t('settings.integrations.expense.guide.iosPropMerchant')
  },
  {
    key: 'amount',
    variableChip: t('settings.integrations.expense.guide.iosShortcutInputChip'),
    subProperty: t('settings.integrations.expense.guide.iosPropAmount')
  },
  {
    key: 'payMethod',
    variableChip: t('settings.integrations.expense.guide.iosShortcutInputChip'),
    subProperty: t('settings.integrations.expense.guide.iosPropCard')
  }
])

const iosSmsFields = computed(() => [
  {
    key: 'rawSms',
    variableChip: t('settings.integrations.expense.guide.iosShortcutInputChip'),
    subProperty: t('settings.integrations.expense.guide.iosPropMessageContent')
  }
])

const downloadMacroDroidTemplate = () => {
  const url = activeExpenseWebhookUrl.value
  if (!url) {
    notify.warning(
      t('settings.integrations.expense.personal.toast.noUrlTitle'),
      t('settings.integrations.expense.personal.toast.noUrlDesc')
    )
    return
  }

  const macroJson = buildMacroDroidExpenseTemplate({
    webhookUrl: url,
    macroName: t('settings.integrations.expense.guide.macroFileTitle'),
    description: t('settings.integrations.expense.guide.macroFileDesc')
  })

  const blob = new Blob([JSON.stringify(macroJson, null, 2)], { type: 'application/json;charset=utf-8' })
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = buildMacroDroidFilename()
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(objectUrl)

  notify.success(
    t('settings.integrations.expense.guide.macroDownloadedTitle'),
    t('settings.integrations.expense.guide.macroDownloadedDesc', { filename: buildMacroDroidFilename() })
  )
}

const copyLegacyWebhookUrl = () => {
  if (navigator.clipboard && legacyWebhookEndpointUrl.value) {
    navigator.clipboard.writeText(legacyWebhookEndpointUrl.value)
    notify.success(t('settings.integrations.toast.copiedTitle'), t('settings.integrations.toast.webhookUrlCopied'))
  }
}

const copySnippet = (text: string) => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text)
    notify.success(t('settings.integrations.toast.copiedTitle'), t('settings.integrations.toast.snippetCopied'))
  }
}

const pushSamples = computed(() => [
  { label: t('settings.integrations.expense.samples.samsungPay'), appName: 'Samsung Wallet', text: '[삼성페이] 신한카드 5,500원 결제 완료 스타벅스 강남역점' },
  { label: t('settings.integrations.expense.samples.naverPay'), appName: '네이버페이', text: '[네이버페이] 15,000원 현장결제(을지면옥 평양냉면)' },
  { label: t('settings.integrations.expense.samples.toss'), appName: '토스', text: '토스뱅크 체크카드 8,900원 결제 | GS25 강남역점' },
  { label: t('settings.integrations.expense.samples.hyundaiCard'), appName: '현대카드', text: '현대카드 ZERO 승인 28,000원 일시불 교보문고 강남점' }
])

const ociExpenseRelaySnippet = `// OCI 중계 서버(Express + better-sqlite3)에 추가할 결제 푸시 큐 라우트
db.exec(\`
  CREATE TABLE IF NOT EXISTS expense_pushes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_name TEXT,
    notification_title TEXT,
    notification_body TEXT,
    raw_text TEXT,
    merchant TEXT,
    amount REAL,
    pay_method TEXT,
    device_id TEXT,
    timestamp TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );
\`);

// 1) 스마트폰(MacroDroid / iOS 단축어) -> 중계기 저장
app.post('/api/expense', requireRelayToken, (req, res) => {
  const b = req.body || {};
  db.prepare(\`
    INSERT INTO expense_pushes
      (app_name, notification_title, notification_body, raw_text, merchant, amount, pay_method, device_id, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  \`).run(
    b.appName || '', b.notificationTitle || '', b.notificationBody || '',
    b.rawText || '', b.merchant || '', Number(b.amount) || 0,
    b.payMethod || b.card || '', b.deviceId || '', b.timestamp || new Date().toISOString()
  );
  res.json({ success: true });
});

// 2) 로컬 Waylog -> 중계기에서 미수신 결제 내역 가져오기
app.get('/api/expenses', requireRelayToken, (req, res) => {
  const since = String(req.query.since || '');
  const limit = Math.min(500, Number(req.query.limit) || 200);
  const rows = since
    ? db.prepare('SELECT * FROM expense_pushes WHERE created_at > ? ORDER BY created_at ASC LIMIT ?').all(since, limit)
    : db.prepare('SELECT * FROM expense_pushes ORDER BY created_at ASC LIMIT ?').all(limit);
  res.json({ success: true, expenses: rows });
});`

const copyOciSnippet = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(ociExpenseRelaySnippet)
    notify.success(t('settings.integrations.toast.ociSnippetCopiedTitle'), t('settings.integrations.toast.ociSnippetCopiedDesc'))
  }
}

const applyPushSample = (sample: { label: string, appName: string, text: string }) => {
  testPushRawText.value = sample.text
  testPushAppName.value = sample.appName
}

const saveManualExpense = async () => {
  if (!testPushRawText.value.trim()) return
  isTestingPush.value = true
  try {
    const res = await $fetch<{
      success: boolean
      message?: string
    }>('/api/settings/expense-test', {
      method: 'POST',
      body: {
        mode: 'save',
        rawText: testPushRawText.value,
        appName: testPushAppName.value
      }
    })
    notify.success(t('settings.integrations.toast.expenseSavedTitle'), res.message || t('settings.integrations.toast.expenseSavedFallback'))
    testPushRawText.value = ''
    testPushAppName.value = ''
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.expenseSaveFailedTitle'))
  } finally {
    isTestingPush.value = false
  }
}
</script>
