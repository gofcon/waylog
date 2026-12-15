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

    <!-- 0-A. 외부 지도 장소 가져오기 (네이버 MY플레이스 / 구글 지도 / 파일) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.places.title')"
      :tooltip="$t('settings.integrations.places.description')"
      icon="i-lucide-map-pin-plus"
      icon-class="text-primary-600 dark:text-primary-400"
      :ui="{ body: 'space-y-3 text-xs' }"
    >
      <template #actions>
        <input
          ref="placeFileInputRef"
          type="file"
          accept=".json,.csv,.geojson"
          class="hidden"
          @change="handlePlaceFileUpload"
        >
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          icon="i-lucide-file-up"
          :loading="isImportingPlaceFile"
          :title="$t('settings.integrations.places.fileButtonTitle')"
          @click="triggerPlaceFileInput"
        >
          {{ $t('settings.integrations.places.fileButton') }}
        </UButton>
      </template>

      <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
        <UInput
          v-model="importPlaceUrlInput"
          icon="i-lucide-link-2"
          size="sm"
          class="flex-1"
          :placeholder="$t('settings.integrations.places.urlPlaceholder')"
          @paste="handleImportPlaceUrlPaste"
          @keyup.enter="importPlacesFromUrl"
        />
        <UButton
          size="sm"
          color="primary"
          icon="i-lucide-download-cloud"
          :loading="isImportingPlaceUrl"
          :disabled="!importPlaceUrlInput.trim()"
          @click="importPlacesFromUrl"
        >
          {{ $t('settings.integrations.places.importButton') }}
        </UButton>
      </div>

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
    </GBlockSection>

    <!-- 0. 클라우드 사진 연동 (시스템 공용 R2/S3 사용자별 자동 Prefix + 로컬 폴더 폴백) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.photos.cloudTitle')"
      :tooltip="$t('settings.integrations.photos.cloudDescription')"
      icon="i-lucide-cloud-upload"
      icon-class="text-primary-500"
      :ui="{ body: 'space-y-4 text-xs' }"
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
        </div>
      </template>

      <GLoading
        v-if="photoStoragePending"
        variant="inline"
        size="xs"
        :label="$t('settings.integrations.photos.loadingStorage')"
      />

      <template v-else>
        <!-- 시스템 R2 미설정 안내 -->
        <UAlert
          v-if="!photoStorage.s3Configured"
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

        <!-- 로그인 사용자: 자동 생성 Prefix + 직접 업로드 + R2 스캔 -->
        <template v-else>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <UFormField
              :label="$t('settings.integrations.photos.prefixLabel')"
              :help="$t('settings.integrations.photos.prefixHelp')"
              size="xs"
            >
              <div class="flex items-center gap-1.5">
                <UInput
                  :model-value="photoStorage.userPrefix"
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
                  @click="copyUserPhotoPrefix"
                >
                  {{ $t('settings.integrations.copy') }}
                </UButton>
              </div>
            </UFormField>

            <UFormField
              :label="$t('settings.integrations.photos.bucketInfoLabel')"
              :help="photoStorage.endpointHost ? `${photoStorage.endpointHost} (${photoStorage.region || 'auto'})` : undefined"
              size="xs"
            >
              <div class="flex flex-wrap items-center gap-2 pt-0.5">
                <UButton
                  size="sm"
                  color="primary"
                  icon="i-lucide-upload"
                  @click="openPhotoUploadModal()"
                >
                  {{ $t('settings.integrations.photos.uploadNowButton') }}
                </UButton>
                <UButton
                  size="sm"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-images"
                  @click="showCloudPhotoBrowser = !showCloudPhotoBrowser"
                >
                  {{ showCloudPhotoBrowser ? $t('settings.integrations.photos.hideGalleryButton') : $t('settings.integrations.photos.browseGalleryButton') }}
                </UButton>
                <UButton
                  size="sm"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-scan-search"
                  :loading="isScanningS3Photos"
                  @click="runS3PhotoScan"
                >
                  {{ $t('settings.integrations.photos.scanS3Button') }}
                </UButton>
              </div>
            </UFormField>
          </div>

          <ActivityCloudPhotoBrowser
            v-if="showCloudPhotoBrowser"
            @attached="refreshPhotoStorage()"
          />

          <UAlert
            v-if="s3PhotoScanMsg"
            color="primary"
            variant="subtle"
            icon="i-lucide-check-circle"
            :title="s3PhotoScanMsg"
          />

          <UAlert
            color="neutral"
            variant="soft"
            icon="i-lucide-info"
            :ui="{ root: 'p-2.5', description: 'text-[11px] text-muted' }"
            :description="$t('settings.integrations.photos.cloudSyncHint')"
          />

          <!-- 스마트폰·PC 자동 백업 설정 가이드 (FolderSync / PhotoSync / rclone) -->
          <UAccordion :items="cloudPhotoGuideAccordionItems">
            <template #content>
              <div class="pt-2 space-y-3 text-[11px] text-toned">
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
              </div>
            </template>
          </UAccordion>
        </template>
      </template>

      <!-- 로컬 PC / Google Drive 마운트 폴더 스캔 (로컬 실행 환경 전용 아코디언) -->
      <UAccordion v-if="!runtimeInfo?.isVercel" :items="localPhotoFolderItems">
        <template #content>
          <div class="pt-2 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <p class="text-[11px] text-muted">
                {{ $t('settings.integrations.photos.description') }}
              </p>
              <UButton
                size="xs"
                color="primary"
                variant="soft"
                icon="i-lucide-scan-search"
                class="shrink-0"
                :loading="isScanningPhotoFolder"
                :disabled="!settings.photo_library_paths.trim()"
                @click="runPhotoFolderScan"
              >
                {{ $t('settings.integrations.photos.scanButton') }}
              </UButton>
            </div>

            <UFormField :label="$t('settings.integrations.photos.pathsLabel')" size="xs">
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

            <UAlert
              v-if="photoScanMsg"
              color="primary"
              variant="subtle"
              icon="i-lucide-check-circle"
              :title="photoScanMsg"
            >
              <template v-if="photoScanMissingRoots.length > 0" #description>
                <span class="text-[11px] text-warning-700 dark:text-warning-300">
                  {{ $t('settings.integrations.photos.missingRoots', { paths: photoScanMissingRoots.join(', ') }) }}
                </span>
              </template>
            </UAlert>
          </div>
        </template>
      </UAccordion>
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

    <!-- 3. 카드 결제 / Pay 푸시 자동 연동 (사용자별 개인 웹훅 + MacroDroid .macro 원클릭 + iOS) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.expense.title')"
      :tooltip="$t('settings.integrations.expense.description')"
      icon="i-lucide-credit-card"
      icon-class="text-warning-500"
      :ui="{ body: 'space-y-4 text-xs' }"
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

      <GLoading
        v-if="expenseWebhookPending"
        variant="inline"
        size="xs"
        :label="$t('settings.integrations.expense.personal.loading')"
      />

      <template v-else>
        <!-- 미로그인 안내 -->
        <UAlert
          v-if="!expenseWebhook.isAuthenticated"
          color="warning"
          variant="subtle"
          icon="i-lucide-log-in"
          :description="$t('settings.integrations.expense.personal.loginRequiredDesc')"
        />

        <!-- 로그인 사용자: 본인 전용 웹훅 ON/OFF 및 URL 발급 -->
        <template v-else>
          <GBlockSettingRow
            :label="$t('settings.integrations.expense.personal.enableLabel')"
            :description="$t('settings.integrations.expense.personal.enableDesc')"
            :ui="{ root: 'py-1', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
          >
            <USwitch
              :model-value="expenseWebhook.configured && expenseWebhook.enabled"
              color="primary"
              :disabled="isSavingExpenseWebhook"
              @update:model-value="handleExpenseWebhookToggle"
            />
          </GBlockSettingRow>

          <div v-if="!expenseWebhook.configured" class="flex flex-wrap items-center gap-2">
            <UButton
              size="sm"
              color="primary"
              icon="i-lucide-key-round"
              :loading="isSavingExpenseWebhook"
              @click="createPersonalExpenseWebhook"
            >
              {{ $t('settings.integrations.expense.personal.createButton') }}
            </UButton>
            <span class="text-[11px] text-muted">
              {{ $t('settings.integrations.expense.personal.createHint') }}
            </span>
          </div>

          <UFormField
            v-else
            :label="$t('settings.integrations.expense.personal.urlLabel')"
            :help="$t('settings.integrations.expense.personal.urlHelp')"
            size="xs"
          >
            <div class="flex flex-col lg:flex-row items-stretch lg:items-center gap-1.5">
              <UInput
                :model-value="personalWebhookUrl"
                readonly
                size="sm"
                class="flex-1 font-mono"
                :ui="{ base: 'text-[11px] text-toned select-all' }"
              />
              <div class="flex items-center gap-1.5 shrink-0">
                <UButton
                  size="xs"
                  color="neutral"
                  variant="subtle"
                  icon="i-lucide-copy"
                  @click="copyPersonalWebhookUrl"
                >
                  {{ $t('settings.integrations.copy') }}
                </UButton>
                <UButton
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-refresh-cw"
                  :loading="isSavingExpenseWebhook"
                  :title="$t('settings.integrations.expense.personal.regenerateTitle')"
                  @click="regeneratePersonalExpenseWebhook"
                >
                  {{ $t('settings.integrations.expense.personal.regenerateButton') }}
                </UButton>
                <UButton
                  size="xs"
                  color="error"
                  variant="soft"
                  icon="i-lucide-unlink"
                  :loading="isDeletingExpenseWebhook"
                  @click="deletePersonalExpenseWebhook"
                >
                  {{ $t('settings.integrations.expense.personal.unlinkButton') }}
                </UButton>
              </div>
            </div>
          </UFormField>
        </template>
      </template>

      <USeparator />

      <!-- 기기별 간편 설정 가이드 탭 (Android MacroDroid / iOS Apple Pay / iOS 카드 SMS) -->
      <section class="space-y-3">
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
        <article v-if="activeGuideTab === 'android'" class="space-y-3 text-[11px] text-toned">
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
        <article v-else-if="activeGuideTab === 'ios'" class="space-y-3 text-[11px] text-toned">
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
        <article v-else class="space-y-3 text-[11px] text-toned">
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
      </section>

      <USeparator />

      <!-- Pay 푸시 원문 파싱 테스트 & 즉시 등록 -->
      <section class="space-y-2.5">
        <GBlockSectionHeader
          as="h4"
          :title="$t('settings.integrations.expense.testTitle')"
          icon="i-lucide-sparkles"
          icon-class="text-warning-500"
          :ui="{ title: 'text-xs font-semibold text-default', actions: 'gap-1' }"
        >
          <template #actions>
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
          </template>
        </GBlockSectionHeader>

        <UTextarea
          v-model="testPushRawText"
          :rows="2"
          :placeholder="$t('settings.integrations.expense.testPlaceholder')"
          size="sm"
          class="w-full"
        />

        <div class="flex items-center gap-2">
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-scan-search"
            :loading="isTestingPush"
            :disabled="!testPushRawText.trim()"
            @click="runPushTest('preview')"
          >
            {{ $t('settings.integrations.expense.previewButton') }}
          </UButton>
          <UButton
            size="xs"
            color="primary"
            icon="i-lucide-plus-circle"
            :loading="isTestingPush"
            :disabled="!testPushRawText.trim()"
            @click="runPushTest('save')"
          >
            {{ $t('settings.integrations.expense.saveToTimelineButton') }}
          </UButton>
        </div>

        <dl
          v-if="parsedPushPreview"
          class="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2.5 border-t border-default text-[11px]"
        >
          <div>
            <dt class="text-muted">
              {{ $t('settings.integrations.expense.preview.merchant') }}
            </dt>
            <dd class="font-bold text-highlighted">
              {{ parsedPushPreview.title }}
            </dd>
          </div>
          <div>
            <dt class="text-muted">
              {{ $t('settings.integrations.expense.preview.amount') }}
            </dt>
            <dd class="font-bold text-warning-700 dark:text-warning-300">
              {{ $t('settings.integrations.expense.preview.amountUnit', { amount: f.number(parsedPushPreview.amount) }) }}
            </dd>
          </div>
          <div>
            <dt class="text-muted">
              {{ $t('settings.integrations.expense.preview.methodCategory') }}
            </dt>
            <dd class="font-bold text-default">
              {{ parsedPushPreview.payMethod }} ({{ parsedPushPreview.category }})
            </dd>
          </div>
          <div>
            <dt class="text-muted">
              {{ $t('settings.integrations.expense.preview.timestamp') }}
            </dt>
            <dd class="font-mono font-bold text-default">
              <GTime :value="parsedPushPreview.timestamp" format="dateTime" />
            </dd>
          </div>
        </dl>
      </section>

      <!-- 관리자 전용 레거시 공용 웹훅 토큰 / OCI 중계기 코드 -->
      <UAccordion v-if="isAdmin" :items="legacyExpenseItems">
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
    </GBlockSection>

    <!-- 4. 내 WhatsApp 연동 (개인 번호 연결 및 사용 여부 ON/OFF) -->
    <GBlockSection
      variant="card"
      as="h3"
      :title="$t('settings.integrations.whatsappPersonal.title')"
      :tooltip="$t('settings.integrations.whatsappPersonal.description')"
      icon="i-lucide-message-circle"
      icon-class="text-primary-600 dark:text-primary-400"
      :ui="{ body: 'space-y-4 text-xs' }"
    >
      <template #actions>
        <div class="flex items-center gap-1.5 flex-wrap">
          <UBadge
            :color="waLink.systemConfigured ? 'primary' : 'neutral'"
            variant="subtle"
            size="sm"
          >
            {{ waLink.systemConfigured ? $t('settings.integrations.whatsappPersonal.systemReadyBadge') : $t('settings.integrations.whatsappPersonal.systemNotReadyBadge') }}
          </UBadge>
          <UBadge
            v-if="waLink.isAuthenticated && waLink.linked"
            :color="waLink.enabled ? 'success' : 'warning'"
            variant="soft"
            size="sm"
          >
            {{ waLink.enabled ? $t('settings.integrations.whatsappPersonal.activeBadge') : $t('settings.integrations.whatsappPersonal.pausedBadge') }}
          </UBadge>
        </div>
      </template>

      <GLoading
        v-if="waLinkPending"
        variant="inline"
        size="xs"
        :label="$t('settings.integrations.whatsappPersonal.loading')"
      />

      <template v-else>
        <!-- 시스템 미설정 안내 -->
        <UAlert
          v-if="!waLink.systemConfigured"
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

        <!-- 미로그인 안내 -->
        <UAlert
          v-if="!waLink.isAuthenticated"
          color="warning"
          variant="subtle"
          icon="i-lucide-log-in"
          :description="$t('settings.integrations.whatsappPersonal.loginRequiredDesc')"
        />

        <!-- 로그인 사용자: 본인 사용 여부 및 번호 설정 -->
        <template v-else>
          <!-- GLog 공식 WhatsApp 수신 번호 안내 (관리자가 등록한 경우) -->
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

          <GBlockSettingRow
            :label="$t('settings.integrations.whatsappPersonal.enableLabel')"
            :description="$t('settings.integrations.whatsappPersonal.enableDesc')"
            :ui="{ root: 'py-1', label: 'text-xs font-medium text-default', description: 'text-[11px] text-muted' }"
          >
            <USwitch
              :model-value="waEnabledInput"
              color="primary"
              :disabled="isSavingWaLink"
              @update:model-value="handleWaToggle"
            />
          </GBlockSettingRow>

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
const showCloudPhotoBrowser = ref(false)
const isScanningS3Photos = ref(false)
const s3PhotoScanMsg = ref('')

const localPhotoFolderItems = computed(() => [
  {
    label: t('settings.integrations.photos.localFolderAccordion'),
    icon: 'i-lucide-folder-search'
  }
])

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

const copyUserPhotoPrefix = () => {
  if (navigator.clipboard && photoStorage.value.userPrefix) {
    navigator.clipboard.writeText(photoStorage.value.userPrefix)
    notify.success(
      t('settings.integrations.toast.copiedTitle'),
      t('settings.integrations.photos.prefixCopiedToast')
    )
  }
}

const runS3PhotoScan = async () => {
  isScanningS3Photos.value = true
  s3PhotoScanMsg.value = ''
  try {
    const res = await $fetch<{
      success: boolean
      message: string
    }>('/api/photos/scan-s3', {
      method: 'POST',
      body: {}
    })
    s3PhotoScanMsg.value = res.message
    await refreshPhotoStorage()
    notify.success(t('settings.integrations.photos.s3ScanCompleteTitle'), res.message)
  } catch (err) {
    notify.fromError(err, t('settings.integrations.photos.s3ScanFailedTitle'))
  } finally {
    isScanningS3Photos.value = false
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

const isScanningPhotoFolder = ref(false)
const photoScanMsg = ref('')
const photoScanMissingRoots = ref<string[]>([])

const runPhotoFolderScan = async () => {
  if (!settings.value.photo_library_paths.trim()) return
  isScanningPhotoFolder.value = true
  photoScanMsg.value = ''
  photoScanMissingRoots.value = []
  try {
    const res = await $fetch<{
      success: boolean
      message: string
      missingRoots?: string[]
    }>('/api/photos/scan-folder', {
      method: 'POST',
      body: {
        paths: settings.value.photo_library_paths,
        savePaths: true
      }
    })
    photoScanMsg.value = res.message
    photoScanMissingRoots.value = res.missingRoots || []
    notify.success(t('settings.integrations.toast.photoScanCompleteTitle'), res.message)
  } catch (err) {
    notify.fromError(err, t('settings.integrations.toast.photoScanFailedTitle'))
  } finally {
    isScanningPhotoFolder.value = false
  }
}

const testPushRawText = ref('')
const testPushAppName = ref('')
const isTestingPush = ref(false)
const parsedPushPreview = ref<{
  title: string
  amount: number
  payMethod: string
  category: string
  timestamp: string
} | null>(null)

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
const isDeletingExpenseWebhook = ref(false)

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

const createPersonalExpenseWebhook = async () => {
  isSavingExpenseWebhook.value = true
  try {
    await $fetch('/api/user/expense-webhook', {
      method: 'PUT',
      body: { enabled: true }
    })
    await refreshExpenseWebhook()
    notify.success(
      t('settings.integrations.expense.personal.toast.createSuccessTitle'),
      t('settings.integrations.expense.personal.toast.createSuccessDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.expense.personal.toast.saveFailedTitle'))
  } finally {
    isSavingExpenseWebhook.value = false
  }
}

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

const regeneratePersonalExpenseWebhook = async () => {
  const ok = await confirm({
    title: t('settings.integrations.expense.personal.confirm.regenerateTitle'),
    message: t('settings.integrations.expense.personal.confirm.regenerateMessage'),
    confirmLabel: t('settings.integrations.expense.personal.regenerateButton'),
    color: 'warning'
  })
  if (!ok) return

  isSavingExpenseWebhook.value = true
  try {
    await $fetch('/api/user/expense-webhook', {
      method: 'PUT',
      body: { regenerate: true }
    })
    await refreshExpenseWebhook()
    notify.success(
      t('settings.integrations.expense.personal.toast.regenerateSuccessTitle'),
      t('settings.integrations.expense.personal.toast.regenerateSuccessDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.expense.personal.toast.saveFailedTitle'))
  } finally {
    isSavingExpenseWebhook.value = false
  }
}

const deletePersonalExpenseWebhook = async () => {
  const ok = await confirm({
    title: t('settings.integrations.expense.personal.confirm.unlinkTitle'),
    message: t('settings.integrations.expense.personal.confirm.unlinkMessage'),
    confirmLabel: t('settings.integrations.expense.personal.unlinkButton'),
    color: 'error'
  })
  if (!ok) return

  isDeletingExpenseWebhook.value = true
  try {
    await $fetch('/api/user/expense-webhook', { method: 'DELETE' })
    await refreshExpenseWebhook()
    notify.success(
      t('settings.integrations.expense.personal.toast.unlinkSuccessTitle'),
      t('settings.integrations.expense.personal.toast.unlinkSuccessDesc')
    )
  } catch (err: unknown) {
    notify.fromError(err, t('settings.integrations.expense.personal.toast.unlinkFailedTitle'))
  } finally {
    isDeletingExpenseWebhook.value = false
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

const copyPersonalWebhookUrl = () => {
  if (navigator.clipboard && personalWebhookUrl.value) {
    navigator.clipboard.writeText(personalWebhookUrl.value)
    notify.success(t('settings.integrations.toast.copiedTitle'), t('settings.integrations.toast.webhookUrlCopied'))
  }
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
  parsedPushPreview.value = null
}

const runPushTest = async (mode: 'preview' | 'save') => {
  if (!testPushRawText.value.trim()) return
  isTestingPush.value = true
  try {
    const res = await $fetch<{
      success: boolean
      parsed: { title: string, amount: number, payMethod: string, category: string, timestamp: string }
      message?: string
    }>('/api/settings/expense-test', {
      method: 'POST',
      body: {
        mode,
        rawText: testPushRawText.value,
        appName: testPushAppName.value
      }
    })
    parsedPushPreview.value = res.parsed
    if (mode === 'save') {
      notify.success(t('settings.integrations.toast.expenseSavedTitle'), res.message || t('settings.integrations.toast.expenseSavedFallback'))
    }
  } catch (err) {
    notify.fromError(
      err,
      mode === 'save' ? t('settings.integrations.toast.expenseSaveFailedTitle') : t('settings.integrations.toast.parseTestFailedTitle')
    )
  } finally {
    isTestingPush.value = false
  }
}
</script>
