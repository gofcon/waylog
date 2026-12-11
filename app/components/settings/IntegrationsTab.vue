<template>
  <div class="space-y-5">
    <div class="pb-3 border-b border-slate-200 dark:border-slate-800">
      <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
        <UIcon name="i-lucide-plug" class="text-blue-500" />
        <span>외부 데이터 연동 (WhatsApp, 웹훅, Chrome, 타임라인)</span>
      </h2>
      <p class="text-xs text-slate-500 mt-0.5">
        외부 지도 장소 가져오기(네이버·구글), Meta WhatsApp Cloud API, 카드/Pay 푸시 웹훅, 사진 폴더 스캔, Chrome, Google Timeline을 연동합니다.
      </p>
    </div>

    <!-- 0-A. 외부 지도 장소 가져오기 (네이버 MY플레이스 / 구글 지도 / 파일) -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <UIcon name="i-lucide-map-pin-plus" class="text-lg" />
          </div>
          <div>
            <h3 class="font-bold text-sm">외부 지도 장소 가져오기 (Import)</h3>
            <p class="text-xs text-slate-400">
              네이버 MY플레이스 공유 폴더/개별 장소, 구글 지도 링크, Google Takeout·CSV 파일을 시스템 공용 저장 위치로 일괄 등록합니다.
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <input
            ref="placeFileInputRef"
            type="file"
            accept=".json,.csv,.geojson"
            class="hidden"
            @change="handlePlaceFileUpload"
          />
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-file-up"
            :loading="isImportingPlaceFile"
            @click="triggerPlaceFileInput"
            title="구글 테이크아웃(저장된 장소.json) 또는 CSV 파일 업로드"
          >
            Google Takeout / CSV 파일
          </UButton>
        </div>
      </div>

      <div class="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div class="relative flex-1">
            <UIcon name="i-lucide-link-2" class="absolute left-3 top-2.5 text-slate-400 text-xs" />
            <input
              type="text"
              v-model="importPlaceUrlInput"
              @paste="handleImportPlaceUrlPaste"
              @keyup.enter="importPlacesFromUrl"
              placeholder="네이버 지도 공유 문구/링크(naver.me) 또는 구글 지도 링크를 붙여넣으세요..."
              class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
          <UButton
            size="sm"
            color="primary"
            icon="i-lucide-download-cloud"
            :loading="isImportingPlaceUrl"
            :disabled="!importPlaceUrlInput.trim()"
            @click="importPlacesFromUrl"
          >
            장소 가져오기
          </UButton>
        </div>

        <div
          v-if="placeImportMsg"
          class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-900 text-xs font-medium"
        >
          {{ placeImportMsg }}
        </div>

        <p class="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <UIcon name="i-lucide-info" class="text-xs text-primary-500 shrink-0" />
          <span>
            <strong>네이버 지도 팁:</strong> 네이버 지도 앱 &gt; <strong>[MY플레이스 &gt; 저장]</strong>에서 폴더 우측의 <strong>[공유] ➡️ [링크 복사]</strong>를 붙여넣으면 해당 폴더의 모든 장소가 한 번에 등록됩니다. 등록된 장소는 <strong>저장된 위치 &amp; 지오펜스</strong> 탭에서 테이블·지도로 관리할 수 있습니다.
          </span>
        </p>
      </div>
    </div>

    <!-- 0. 로컬 / Google Drive 사진 폴더 자동 연동 -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-500 flex items-center justify-center">
            <UIcon name="i-lucide-folder-search" class="text-lg" />
          </div>
          <div>
            <h3 class="font-bold text-sm">로컬 / Google Drive 사진 폴더 자동 연동</h3>
            <p class="text-xs text-slate-400">
              로컬 PC 폴더, Google Drive 데스크톱, OneDrive, NAS 마운트 경로의 사진을 복사 없이 EXIF(GPS·촬영시각)로 자동 연결합니다.
            </p>
          </div>
        </div>

        <UButton
          size="xs"
          color="primary"
          variant="soft"
          icon="i-lucide-scan-search"
          :loading="isScanningPhotoFolder"
          :disabled="!settings.photo_library_paths.trim()"
          @click="runPhotoFolderScan"
        >
          전체 폴더 사진 스캔
        </UButton>
      </div>

      <div class="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div>
          <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
            사진 폴더 경로 (한 줄에 하나씩 입력)
          </label>
          <textarea
            v-model="settings.photo_library_paths"
            rows="3"
            placeholder="G:\내 드라이브\사진&#10;D:\Photos"
            class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
          <p class="text-[11px] text-slate-400 mt-1">
            * 하위 폴더까지 자동 탐색하며, <strong>원본 사진은 복사하거나 삭제하지 않고 경로만 안전하게 참조</strong>합니다.
          </p>
        </div>

        <div
          v-if="photoScanMsg"
          class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-900 text-xs font-medium space-y-1.5"
        >
          <p>{{ photoScanMsg }}</p>
          <p v-if="photoScanMissingRoots.length > 0" class="text-[11px] text-amber-600 dark:text-amber-400">
            접근 불가 경로: {{ photoScanMissingRoots.join(', ') }}
          </p>
        </div>
      </div>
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

    <!-- 3. 카드 결제 / Pay 푸시 연동 (Android · iOS · OCI 중계기) -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-500 flex items-center justify-center">
            <UIcon name="i-lucide-credit-card" class="text-lg" />
          </div>
          <div>
            <h3 class="font-bold text-sm">카드 결제 / Pay 푸시 자동 연동</h3>
            <p class="text-xs text-slate-400">
              삼성페이·네이버페이·토스·애플페이·카드사 푸시 알림을 자동 파싱해 타임라인에 기록하고, 결제 시각 기준 방문 위치와 자동 연결합니다.
            </p>
          </div>
        </div>

        <UButton
          size="xs"
          color="primary"
          variant="soft"
          icon="i-lucide-cloud-download"
          :loading="isSyncingExpenseRelay"
          @click="syncExpenseRelay"
          title="OCI 24시 중계기(/api/expenses)에 쌓인 결제 푸시 내역을 가져옵니다"
        >
          OCI 결제 푸시 동기화
        </UButton>
      </div>

      <div v-if="expenseRelayMsg" class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
        {{ expenseRelayMsg }}
      </div>

      <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">로컬 웹훅 엔드포인트 URL</label>
            <div class="flex items-center gap-1.5">
              <input
                type="text"
                readonly
                :value="webhookEndpointUrl"
                class="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 select-all"
              />
              <UButton size="xs" color="neutral" variant="subtle" icon="i-lucide-copy" @click="copyWebhookUrl">
                복사
              </UButton>
            </div>
          </div>

          <div>
            <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">웹훅 보안 토큰 (Secret Token)</label>
            <input
              type="text"
              v-model="settings.expense_webhook_token"
              class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
        </div>

        <!-- Pay 푸시 원문 파싱 테스트 & 즉시 등록 -->
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <UIcon name="i-lucide-sparkles" class="text-amber-500" />
              Pay 푸시 원문 파싱 테스트 / 수동 등록
            </span>
            <div class="flex flex-wrap items-center gap-1">
              <button
                v-for="sample in pushSamples"
                :key="sample.label"
                type="button"
                @click="applyPushSample(sample)"
                class="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:border-primary-400 cursor-pointer"
              >
                {{ sample.label }} 예시
              </button>
            </div>
          </div>

          <textarea
            v-model="testPushRawText"
            rows="2"
            placeholder="카드사/삼성페이/네이버페이/토스 푸시 알림 문구를 그대로 붙여넣으세요..."
            class="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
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
              파싱 미리보기
            </UButton>
            <UButton
              size="xs"
              color="primary"
              icon="i-lucide-plus-circle"
              :loading="isTestingPush"
              :disabled="!testPushRawText.trim()"
              @click="runPushTest('save')"
            >
              타임라인에 바로 등록
            </UButton>
          </div>

          <div
            v-if="parsedPushPreview"
            class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900/60 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]"
          >
            <div>
              <span class="text-slate-400 block">가맹점</span>
              <strong class="text-slate-800 dark:text-slate-100">{{ parsedPushPreview.title }}</strong>
            </div>
            <div>
              <span class="text-slate-400 block">금액</span>
              <strong class="text-amber-600 dark:text-amber-400">{{ parsedPushPreview.amount.toLocaleString() }}원</strong>
            </div>
            <div>
              <span class="text-slate-400 block">결제수단 · 분류</span>
              <strong class="text-slate-700 dark:text-slate-200">{{ parsedPushPreview.payMethod }} ({{ parsedPushPreview.category }})</strong>
            </div>
            <div>
              <span class="text-slate-400 block">결제 시각 (KST)</span>
              <strong class="font-mono text-slate-700 dark:text-slate-200">{{ parsedPushPreview.timestamp }}</strong>
            </div>
          </div>
        </div>

        <!-- 기기별 연동 가이드 탭 (Android / iOS / OCI 중계기) -->
        <div class="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold text-slate-700 dark:text-slate-200">스마트폰 · 중계기 연동 가이드</span>
            <div class="flex items-center gap-1 bg-white dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px]">
              <button
                v-for="tab in guideTabs"
                :key="tab.id"
                type="button"
                @click="activeGuideTab = tab.id"
                :class="[
                  'px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer',
                  activeGuideTab === tab.id
                    ? 'bg-primary-500 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                ]"
              >
                {{ tab.label }}
              </button>
            </div>
          </div>

          <div v-if="activeGuideTab === 'android'" class="space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
            <p>
              <strong>MacroDroid</strong>(또는 Tasker)에서 트리거를 <strong>[알림 수신] → 삼성월렛·네이버페이·토스·카드사 앱 선택</strong>으로 설정하고,
              동작에 <strong>[HTTP 요청 POST]</strong>로 아래 JSON 원문을 OCI 중계기(<code>{RELAY_URL}/api/expense</code>) 또는 위 웹훅 URL로 전송하세요.
            </p>
            <pre class="bg-slate-900 text-slate-200 p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{
  "appName": "{not_app_name}",
  "notificationTitle": "{not_title}",
  "notificationBody": "{notification}",
  "deviceId": "본인기기ID"
}</code></pre>
          </div>

          <div v-else-if="activeGuideTab === 'ios'" class="space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
            <p>
              iOS <strong>단축어(Shortcuts) → 자동화 → [거래(Transaction)]</strong> (Apple Pay 결제 시 자동 실행, "즉시 실행" 선택)에서
              <strong>[URL 내용 가져오기 (POST JSON)]</strong>으로 아래 필드를 전송하면 됩니다.
            </p>
            <pre class="bg-slate-900 text-slate-200 p-2.5 rounded-xl text-[11px] overflow-x-auto font-mono"><code>{
  "merchant": "[단축어 입력: 판매자]",
  "amount": "[단축어 입력: 금액]",
  "payMethod": "애플페이 · [단축어 입력: 카드/패스]",
  "deviceId": "본인기기ID"
}</code></pre>
          </div>

          <div v-else class="space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
            <div class="flex items-center justify-between">
              <p>외출 중 LTE/5G에서 푸시를 받아두려면 OCI 24시 중계기에 아래 2개 라우트(<code>POST /api/expense</code>, <code>GET /api/expenses</code>)를 추가하세요.</p>
              <UButton size="xs" color="neutral" variant="subtle" icon="i-lucide-copy" @click="copyOciSnippet">
                코드 복사
              </UButton>
            </div>
            <pre class="bg-slate-900 text-slate-200 p-2.5 rounded-xl text-[10px] overflow-x-auto font-mono max-h-56"><code>{{ ociExpenseRelaySnippet }}</code></pre>
          </div>
        </div>
      </div>
    </div>

    <!-- 4. Meta WhatsApp Cloud API 연동 -->
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <UIcon name="i-lucide-message-circle" class="text-lg" />
          </div>
          <div>
            <h3 class="font-bold text-sm">Meta WhatsApp Cloud API 연동</h3>
            <p class="text-xs text-slate-400">
              WhatsApp으로 보낸 메모·지출(#지출)·위치 핀·사진을 수신해 활동 내역(메시지·지출 탭)에 자동 등록합니다.
            </p>
          </div>
        </div>
        <span
          v-if="envStatus?.whatsapp_verify_token || settings.whatsapp_verify_token"
          class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
        >
          연동 설정됨
        </span>
      </div>

      <div class="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Meta 웹훅 콜백 URL
            </label>
            <div class="flex items-center gap-1.5">
              <input
                type="text"
                readonly
                :value="whatsappWebhookUrl"
                class="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 select-all"
              />
              <UButton size="xs" color="neutral" variant="subtle" icon="i-lucide-copy" @click="copyWhatsappWebhookUrl">
                복사
              </UButton>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-slate-600 dark:text-slate-300">
                확인 토큰 (Verify Token)
              </label>
              <span
                v-if="envStatus?.whatsapp_verify_token"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
              >
                ENV 우선 적용
              </span>
            </div>
            <div class="flex items-center gap-1.5">
              <input
                type="text"
                v-model="settings.whatsapp_verify_token"
                :placeholder="envStatus?.whatsapp_verify_token ? 'Vercel ENV에 설정됨 (DB 덮어쓰기 안 됨)' : 'Meta 콘솔 확인 토큰과 동일한 문자열 입력'"
                class="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
              <UButton
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-dices"
                @click="generateWhatsappVerifyToken"
                title="안전한 랜덤 확인 토큰 생성"
              >
                생성
              </UButton>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-slate-600 dark:text-slate-300">
                Meta 앱 시크릿 (App Secret · 서명 검증용)
              </label>
              <span
                v-if="envStatus?.whatsapp_app_secret"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
              >
                ENV 우선 적용
              </span>
              <span
                v-else-if="secretStatus?.whatsapp_app_secret"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              >
                DB 저장됨
              </span>
            </div>
            <input
              type="password"
              v-model="settings.whatsapp_app_secret"
              autocomplete="off"
              :placeholder="secretStatus?.whatsapp_app_secret ? '•••••••• (변경 시에만 새 앱 시크릿 입력)' : 'Meta 앱 설정 > 기본 설정 > 앱 시크릿'"
              class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-slate-600 dark:text-slate-300">
                Meta 액세스 토큰 (사진 자동 첨부용 · 선택)
              </label>
              <span
                v-if="envStatus?.whatsapp_access_token"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
              >
                ENV 우선 적용
              </span>
              <span
                v-else-if="secretStatus?.whatsapp_access_token"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              >
                DB 저장됨
              </span>
            </div>
            <input
              type="password"
              v-model="settings.whatsapp_access_token"
              autocomplete="off"
              :placeholder="secretStatus?.whatsapp_access_token ? '•••••••• (변경 시에만 새 토큰 입력)' : '텍스트·위치만 사용 시 비워두셔도 됩니다'"
              class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-slate-600 dark:text-slate-300">
                허용 발신 전화번호 (화이트리스트 · 선택)
              </label>
              <span
                v-if="envStatus?.whatsapp_allowed_numbers"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
              >
                ENV 우선 적용
              </span>
            </div>
            <input
              type="text"
              v-model="settings.whatsapp_allowed_numbers"
              placeholder="국가코드 포함 숫자, 쉼표 구분 (예: 821012345678,821098765432)"
              class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-semibold text-slate-600 dark:text-slate-300">
                전화번호 → 사용자 매핑 (선택)
              </label>
              <span
                v-if="envStatus?.whatsapp_user_map"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
              >
                ENV 우선 적용
              </span>
            </div>
            <input
              type="text"
              v-model="settings.whatsapp_user_map"
              placeholder="예: 821012345678:hong@gmail.com,821098765432:kim@gmail.com"
              class="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
        </div>

        <p class="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
          <UIcon name="i-lucide-info" class="text-xs text-emerald-500 shrink-0 mt-0.5" />
          <span>
            입력 후 상단 <strong>[설정 저장]</strong> 버튼을 누르면 DB에 저장되어 재배포 없이 즉시 적용됩니다. Vercel 환경변수가 함께 설정된 항목은 환경변수 값이 우선합니다. Meta 개발자 콘솔에서 <strong>WhatsApp → 구성 → 콜백 URL·확인 토큰</strong> 저장 후 <strong>messages</strong> 필드를 구독해 주세요.
          </span>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { EnvStatusState, SecretStatusState, SettingsFormState } from '#shared/types/domain';
import { getTodayKst } from '#shared/utils/date';

const props = defineProps<{
  settings: SettingsFormState;
  secretStatus?: SecretStatusState;
  envStatus?: EnvStatusState;
}>();

const { notifySuccess, notifyError, notifyWarning } = useAppFeedback();

const importPlaceUrlInput = ref('');
const isImportingPlaceUrl = ref(false);
const isImportingPlaceFile = ref(false);
const placeFileInputRef = ref<HTMLInputElement | null>(null);
const placeImportMsg = ref('');

const triggerPlaceFileInput = () => {
  placeFileInputRef.value?.click();
};

const handleImportPlaceUrlPaste = (event: ClipboardEvent) => {
  const pasted = event.clipboardData?.getData('text') || '';
  if (!pasted) return;
  const match = pasted.match(/https?:\/\/[^\s<>"'\]})]+/i);
  if (match && pasted.trim() !== match[0]) {
    event.preventDefault();
    importPlaceUrlInput.value = match[0].replace(/[.,;:!?)\]]+$/, '');
  }
};

const handlePlaceFileUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;

  isImportingPlaceFile.value = true;
  placeImportMsg.value = '';
  try {
    const text = await file.text();
    const res = await $fetch<{
      success: boolean;
      message: string;
      folderName: string;
    }>('/api/settings/import-places', {
      method: 'POST',
      body: {
        fileContent: text,
        fileName: file.name
      }
    });
    placeImportMsg.value = `[${res.folderName}] ${res.message}`;
    notifySuccess(`[${res.folderName}] 가져오기 완료`, res.message);
  } catch (err) {
    notifyError('파일 가져오기 실패', getErrorMessage(err));
  } finally {
    isImportingPlaceFile.value = false;
    if (target) target.value = '';
  }
};

const importPlacesFromUrl = async () => {
  const url = importPlaceUrlInput.value.trim();
  if (!url) {
    notifyWarning('링크 입력 필요', '네이버 지도 또는 구글 지도 링크를 입력해주세요.');
    return;
  }

  isImportingPlaceUrl.value = true;
  placeImportMsg.value = '';
  try {
    const res = await $fetch<{
      success: boolean;
      message: string;
      folderName: string;
    }>('/api/settings/import-places', {
      method: 'POST',
      body: { url }
    });
    placeImportMsg.value = `[${res.folderName}] ${res.message}`;
    notifySuccess(`[${res.folderName}] 가져오기 완료`, res.message);
    importPlaceUrlInput.value = '';
  } catch (err) {
    notifyError('장소 가져오기 실패', getErrorMessage(err));
  } finally {
    isImportingPlaceUrl.value = false;
  }
};

const isTestingChrome = ref(false);
const timelineUploadMsg = ref('');

const isScanningPhotoFolder = ref(false);
const photoScanMsg = ref('');
const photoScanMissingRoots = ref<string[]>([]);

const runPhotoFolderScan = async () => {
  if (!settings.photo_library_paths.trim()) return;
  isScanningPhotoFolder.value = true;
  photoScanMsg.value = '';
  photoScanMissingRoots.value = [];
  try {
    const res = await $fetch<{
      success: boolean;
      message: string;
      missingRoots?: string[];
    }>('/api/photos/scan-folder', {
      method: 'POST',
      body: {
        paths: settings.photo_library_paths,
        savePaths: true
      }
    });
    photoScanMsg.value = res.message;
    photoScanMissingRoots.value = res.missingRoots || [];
    notifySuccess('사진 폴더 스캔 완료', res.message);
  } catch (err) {
    notifyError('사진 폴더 스캔 실패', getErrorMessage(err));
  } finally {
    isScanningPhotoFolder.value = false;
  }
};

const isSyncingExpenseRelay = ref(false);
const expenseRelayMsg = ref('');
const testPushRawText = ref('');
const testPushAppName = ref('');
const isTestingPush = ref(false);
const parsedPushPreview = ref<{
  title: string;
  amount: number;
  payMethod: string;
  category: string;
  timestamp: string;
} | null>(null);

const activeGuideTab = ref<'android' | 'ios' | 'oci'>('android');
const guideTabs: { id: 'android' | 'ios' | 'oci'; label: string }[] = [
  { id: 'android', label: 'Android (MacroDroid)' },
  { id: 'ios', label: 'iOS (Apple Pay)' },
  { id: 'oci', label: 'OCI 중계기 코드' }
];

const pushSamples = [
  { label: '삼성페이', appName: 'Samsung Wallet', text: '[삼성페이] 신한카드 5,500원 결제 완료 스타벅스 강남역점' },
  { label: '네이버페이', appName: '네이버페이', text: '[네이버페이] 15,000원 현장결제(을지면옥 평양냉면)' },
  { label: '토스', appName: '토스', text: '토스뱅크 체크카드 8,900원 결제 | GS25 강남역점' },
  { label: '현대카드', appName: '현대카드', text: '현대카드 ZERO 승인 28,000원 일시불 교보문고 강남점' }
];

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
});`;

const webhookEndpointUrl = computed(() => {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/expense?token=${props.settings.expense_webhook_token}`;
  }
  return `/api/sync/expense?token=${props.settings.expense_webhook_token}`;
});

const whatsappWebhookUrl = computed(() => {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/sync/whatsapp`;
  }
  return '/api/sync/whatsapp';
});

const copyWhatsappWebhookUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(whatsappWebhookUrl.value);
    notifySuccess('복사 완료', 'WhatsApp 웹훅 콜백 URL이 클립보드에 복사되었습니다.');
  }
};

const generateWhatsappVerifyToken = () => {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  }
  const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  props.settings.whatsapp_verify_token = `waylog_wa_${token}`;
  notifySuccess('토큰 생성 완료', '확인 토큰이 생성되었습니다. 상단 [설정 저장]을 눌러 반영하세요.');
};

const copyWebhookUrl = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(webhookEndpointUrl.value);
    notifySuccess('복사 완료', '웹훅 URL이 클립보드에 복사되었습니다.');
  }
};

const copyOciSnippet = () => {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(ociExpenseRelaySnippet);
    notifySuccess('코드 복사 완료', 'OCI 중계기 결제 라우트 코드가 클립보드에 복사되었습니다.');
  }
};

const applyPushSample = (sample: { label: string; appName: string; text: string }) => {
  testPushRawText.value = sample.text;
  testPushAppName.value = sample.appName;
  parsedPushPreview.value = null;
};

const runPushTest = async (mode: 'preview' | 'save') => {
  if (!testPushRawText.value.trim()) return;
  isTestingPush.value = true;
  try {
    const res = await $fetch<{
      success: boolean;
      parsed: { title: string; amount: number; payMethod: string; category: string; timestamp: string };
      message?: string;
    }>('/api/settings/expense-test', {
      method: 'POST',
      body: {
        mode,
        rawText: testPushRawText.value,
        appName: testPushAppName.value
      }
    });
    parsedPushPreview.value = res.parsed;
    if (mode === 'save') {
      notifySuccess('결제 내역 등록 완료', res.message || '타임라인에 등록되었습니다.');
    }
  } catch (err) {
    notifyError(mode === 'save' ? '결제 등록 실패' : '파싱 테스트 실패', getErrorMessage(err));
  } finally {
    isTestingPush.value = false;
  }
};

const syncExpenseRelay = async () => {
  isSyncingExpenseRelay.value = true;
  expenseRelayMsg.value = '';
  try {
    const res = await $fetch<{ success: boolean; message: string }>('/api/sync/expense-relay', {
      method: 'POST'
    });
    expenseRelayMsg.value = res.message;
    notifySuccess('OCI 결제 푸시 동기화 완료', res.message);
  } catch (err) {
    notifyError('OCI 결제 동기화 실패', getErrorMessage(err));
  } finally {
    isSyncingExpenseRelay.value = false;
  }
};

const getErrorMessage = (err: unknown): string => {
  const e = err as { data?: { statusMessage?: string; message?: string }; message?: string };
  return e?.data?.statusMessage || e?.data?.message || e?.message || '알 수 없는 오류';
};

const testSyncChrome = async () => {
  isTestingChrome.value = true;
  try {
    const today = getTodayKst();
    const res = await $fetch<{ success: boolean; message: string; importedCount?: number }>('/api/sync/chrome', {
      method: 'POST',
      body: { date: today }
    });
    if (res.success) {
      notifySuccess('Chrome 동기화 완료', res.message);
    } else {
      notifyError('Chrome 동기화 실패', res.message);
    }
  } catch (err) {
    notifyError('Chrome 동기화 실패', getErrorMessage(err));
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
      notifySuccess('타임라인 가져오기 완료', res.message);
    } catch (err) {
      notifyError('타임라인 파일 처리 오류', getErrorMessage(err));
    }
  };

  reader.readAsText(file);
};
</script>
