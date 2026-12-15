<template>
  <UContainer as="section" class="space-y-6">
    <GBlockSectionHeader
      :title="$t('settings.geocoding.title')"
      :tooltip="$t('settings.geocoding.description', { myCustom: $t('settings.geocoding.scope.personal') })"
      icon="i-lucide-navigation"
      icon-class="text-gof-600 dark:text-gof-300"
    >
      <template #actions>
        <UBadge
          v-if="isAdmin"
          color="info"
          variant="subtle"
          size="sm"
          class="shrink-0"
          :title="$t('settings.geocoding.adminBadgeTitle')"
        >
          {{ $t('settings.geocoding.adminBadge') }}
        </UBadge>
        <UBadge
          v-else-if="isAuthenticated"
          color="primary"
          variant="subtle"
          size="sm"
          class="shrink-0"
          :title="$t('settings.geocoding.personalBadgeTitle')"
        >
          {{ $t('settings.geocoding.personalBadge') }}
        </UBadge>
        <UButton
          size="sm"
          color="primary"
          :variant="showManualAddForm ? 'solid' : 'outline'"
          icon="i-lucide-plus"
          class="shrink-0"
          :title="$t('settings.geocoding.actions.addTitle')"
          @click="showManualAddForm = !showManualAddForm"
        >
          <span class="hidden lg:inline">{{ $t('settings.geocoding.actions.addLocation') }}</span>
          <span class="lg:hidden">{{ $t('settings.geocoding.actions.addShort') }}</span>
        </UButton>
      </template>
    </GBlockSectionHeader>

    <USeparator />

    <!-- 검색 · 필터 · 액션 툴바 -->
    <UCard variant="subtle" :ui="{ body: 'p-3! space-y-2.5 text-xs' }">
      <!-- 1줄: 검색 입력 + 목록/지도 보기 전환 탭 -->
      <div class="flex items-center gap-2">
        <UInput
          v-model="cacheSearchQuery"
          icon="i-lucide-search"
          size="xs"
          class="flex-1 min-w-0"
          :placeholder="$t('settings.geocoding.searchPlaceholder')"
        />

        <UTabs
          v-model="viewMode"
          :items="viewModeTabItems"
          :content="false"
          size="xs"
          class="shrink-0"
          :ui="{ root: 'gap-0' }"
          @update:model-value="handleViewModeChange"
        >
          <template #default="{ item }">
            <template v-if="item.value === 'table'">
              <span class="hidden lg:inline" :title="$t('settings.geocoding.view.tableTitle')">{{ $t('settings.geocoding.view.table') }}</span>
              <span class="lg:hidden" :title="$t('settings.geocoding.view.tableTitle')">{{ $t('settings.geocoding.view.list') }}</span>
            </template>
            <span v-else :title="$t('settings.geocoding.view.mapTitle')">{{ $t('settings.geocoding.view.map') }}</span>
          </template>
        </UTabs>
      </div>

      <!-- 2줄: 필터 셀렉트 + 액션 버튼 -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <!-- 필터 셀렉트 그룹 -->
        <div class="flex items-center gap-1.5 flex-1 lg:flex-initial min-w-0">
          <div v-if="isAuthenticated && !isAdmin" class="relative group/scopefilter flex-1 lg:flex-initial min-w-0">
            <USelect
              v-model="cacheScopeFilter"
              :items="scopeFilterItems"
              size="xs"
              :aria-label="$t('settings.geocoding.filter.scopeAria')"
              class="w-full lg:w-auto min-w-24"
              @update:model-value="cacheCurrentPage = 1"
            />
            <div
              role="tooltip"
              class="hidden lg:block pointer-events-none absolute bottom-full left-0 mb-2 w-60 rounded-xl bg-inverted text-inverted px-3 py-2 text-[11px] leading-relaxed shadow-lg border border-default opacity-0 invisible group-hover/scopefilter:opacity-100 group-hover/scopefilter:visible transition-all duration-150 z-30"
            >
              <p class="font-bold text-primary-400 mb-0.5">
                {{ $t('settings.geocoding.filter.scopeTooltipTitle') }}
              </p>
              <i18n-t keypath="settings.geocoding.filter.scopeTooltipDesc" tag="p" class="opacity-90">
                <template #personal>
                  <strong>{{ $t('settings.geocoding.scope.personal') }}</strong>
                </template>
                <template #system>
                  <strong>{{ $t('settings.geocoding.filter.scopeSystemShort') }}</strong>
                </template>
              </i18n-t>
            </div>
          </div>

          <div class="relative group/sourcefilter flex-1 lg:flex-initial min-w-0">
            <USelect
              v-model="cacheSourceFilter"
              :items="sourceFilterOptions"
              size="xs"
              :aria-label="$t('settings.geocoding.filter.sourceAria')"
              class="w-full lg:w-auto min-w-28"
              @update:model-value="cacheCurrentPage = 1"
            />
            <div
              role="tooltip"
              class="hidden lg:block pointer-events-none absolute bottom-full left-0 mb-2 w-56 rounded-xl bg-inverted text-inverted px-3 py-2 text-[11px] leading-relaxed shadow-lg border border-default opacity-0 invisible group-hover/sourcefilter:opacity-100 group-hover/sourcefilter:visible transition-all duration-150 z-30"
            >
              <p class="font-bold text-gof-300 mb-0.5">
                {{ $t('settings.geocoding.filter.sourceTooltipTitle') }}
              </p>
              <p class="opacity-90">
                {{ $t('settings.geocoding.filter.sourceTooltipDesc') }}
              </p>
            </div>
          </div>

          <USelect
            v-model="cachePageLimit"
            :items="pageLimitItems"
            size="xs"
            :aria-label="$t('settings.geocoding.filter.pageLimitAria')"
            class="w-24 shrink-0"
          />
        </div>

        <!-- 액션 그룹 -->
        <div class="flex items-center gap-1.5 shrink-0">
          <!-- 모바일(< lg) 전용: 보조·일괄 작업 더보기 드롭다운 -->
          <UDropdownMenu :items="mobileActionMenuItems" class="lg:hidden">
            <UButton
              size="xs"
              :color="selectedCacheIds.length > 0 ? 'primary' : 'neutral'"
              :variant="selectedCacheIds.length > 0 ? 'soft' : 'outline'"
              icon="i-lucide-ellipsis-vertical"
              class="h-7 w-7 justify-center lg:hidden"
              square
              :loading="isReGeocoding || isDeletingSelectedCache"
              :aria-label="$t('settings.geocoding.actions.bulkMenuAria')"
              :title="$t('settings.geocoding.actions.bulkMenuTitle')"
            />
          </UDropdownMenu>

          <!-- 데스크톱(lg 이상) 전용: 개별 액션 버튼 -->
          <div class="hidden lg:flex items-center gap-1.5">
            <UButton
              v-if="viewMode === 'table' && hasAnyGroupedRows"
              size="xs"
              color="neutral"
              variant="ghost"
              :icon="areAllGroupsExpanded ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down'"
              class="h-7"
              :title="$t('settings.geocoding.actions.toggleTreeTitle')"
              @click="toggleExpandAllGroups"
            >
              <span>{{ areAllGroupsExpanded ? $t('settings.geocoding.actions.collapseTree') : $t('settings.geocoding.actions.expandTree') }}</span>
            </UButton>

            <div class="relative group/regeocode">
              <UButton
                size="xs"
                color="primary"
                variant="outline"
                icon="i-lucide-map-pinned"
                class="h-7"
                :loading="isReGeocoding"
                @click="runReGeocode"
              >
                <span>{{ $t('settings.geocoding.actions.reGeocode') }}</span>
              </UButton>
              <div
                role="tooltip"
                class="pointer-events-none absolute bottom-full right-0 mb-2 w-72 rounded-xl bg-inverted text-inverted px-3 py-2.5 text-[11px] leading-relaxed shadow-lg border border-default opacity-0 invisible group-hover/regeocode:opacity-100 group-hover/regeocode:visible group-focus-within/regeocode:opacity-100 group-focus-within/regeocode:visible transition-all duration-150 z-30"
              >
                <p class="font-bold text-gof-300 mb-1">
                  {{ $t('settings.geocoding.actions.reGeocodeTooltipTitle') }}
                </p>
                <i18n-t keypath="settings.geocoding.actions.reGeocodeTooltipDesc" tag="p" class="opacity-90">
                  <template #savedLocations>
                    <strong>{{ $t('settings.geocoding.actions.reGeocodeSavedLocationsHighlight') }}</strong>
                  </template>
                </i18n-t>
              </div>
            </div>

            <UButton
              size="xs"
              color="error"
              variant="outline"
              icon="i-lucide-trash-2"
              class="h-7"
              :disabled="selectedCacheIds.length === 0"
              :loading="isDeletingSelectedCache"
              :title="$t('settings.geocoding.actions.deleteSelectedTitle')"
              @click="deleteSelectedCacheRows"
            >
              <span>{{ selectedCacheIds.length > 0 ? $t('settings.geocoding.actions.deleteSelectedCount', { count: selectedCacheIds.length }) : $t('settings.geocoding.actions.deleteSelected') }}</span>
            </UButton>

            <UButton
              size="xs"
              color="primary"
              variant="solid"
              icon="i-lucide-download"
              class="h-7"
              :disabled="selectedCacheIds.length === 0"
              :title="$t('settings.geocoding.actions.exportTitle')"
              @click="exportSelectedCacheToOwnTracks"
            >
              <span>{{ $t('settings.geocoding.actions.export') }}</span>
            </UButton>
          </div>
        </div>
      </div>
    </UCard>

    <UAlert
      v-if="reGeocodeMsg"
      color="primary"
      variant="subtle"
      icon="i-lucide-map-pinned"
      :description="reGeocodeMsg"
      :close="{ ariaLabel: $t('settings.geocoding.closeResultAria') }"
      @update:open="reGeocodeMsg = ''"
    />

    <!-- 저장된 위치 직접 추가 폼 (순번 ID 자동 채번) -->
    <GBlockSection
      v-if="showManualAddForm"
      variant="card"
      as="h3"
      :title="$t('settings.geocoding.manualForm.title')"
      :tooltip="$t('settings.geocoding.manualForm.hint')"
      icon="i-lucide-map-pin-plus"
      icon-class="text-gof-600 dark:text-gof-300"
      :ui="{ header: 'p-3!', body: 'p-3! space-y-3 text-xs' }"
    >
      <div class="grid grid-cols-1 lg:grid-cols-6 gap-2">
        <UInput
          v-model="manualForm.title"
          size="xs"
          class="lg:col-span-2"
          :placeholder="$t('settings.geocoding.manualForm.namePlaceholder')"
        />
        <UInput
          v-model="manualForm.address"
          size="xs"
          class="lg:col-span-2"
          :placeholder="$t('settings.geocoding.manualForm.addressPlaceholder')"
        />
        <UInput
          v-model="manualForm.lat"
          type="number"
          step="0.00001"
          size="xs"
          class="font-mono"
          :placeholder="$t('settings.geocoding.manualForm.latPlaceholder')"
        />
        <UInput
          v-model="manualForm.lng"
          type="number"
          step="0.00001"
          size="xs"
          class="font-mono"
          :placeholder="$t('settings.geocoding.manualForm.lngPlaceholder')"
        />
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <UFormField
          :label="$t('settings.geocoding.manualForm.radiusLabel')"
          :ui="{
            root: 'flex flex-wrap items-center gap-2',
            label: 'text-[11px] font-semibold text-toned',
            container: 'mt-0 flex flex-wrap items-center gap-2'
          }"
        >
          <UInput
            v-model.number="manualForm.radius"
            type="number"
            min="10"
            max="1000"
            step="10"
            size="xs"
            class="w-20 font-mono"
          />
          <span class="text-[11px] text-muted">{{ $t('settings.geocoding.manualForm.radiusHint') }}</span>
        </UFormField>

        <div class="flex items-center gap-1.5">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            @click="showManualAddForm = false"
          >
            {{ $t('settings.geocoding.actions.cancel') }}
          </UButton>
          <UButton
            size="xs"
            color="primary"
            icon="i-lucide-check"
            :loading="isAddingManualLocation"
            @click="createManualLocation"
          >
            {{ isAdmin ? $t('settings.geocoding.manualForm.submitSystem') : $t('settings.geocoding.manualForm.submitPersonal') }}
          </UButton>
        </div>
      </div>
    </GBlockSection>

    <!-- 지도 편집 뷰 -->
    <section v-if="viewMode === 'map'" :aria-label="$t('settings.geocoding.view.map')">
      <ClientOnly>
        <SettingsLocationGeofenceMap
          :items="mapLocationsData?.list || []"
          :loading="isMapLoading"
          :is-admin="isAdmin"
          :focus-id="mapFocusId"
          @refresh="handleMapDataRefresh"
          @clear-focus="mapFocusId = null"
        />
        <template #fallback>
          <GLoading
            variant="block"
            size="sm"
            :label="$t('settings.geocoding.loadingMap')"
            class="h-[520px] bg-muted border border-default rounded-xl py-0"
          />
        </template>
      </ClientOnly>
    </section>

    <!-- 저장된 위치 목록 (모바일: 컴팩트 리스트 + 아코디언 편집 / 데스크톱: 7컬럼 테이블) -->
    <section v-else class="text-xs" :aria-label="$t('settings.geocoding.view.table')">
      <!-- 모바일(< lg) 전용: 컴팩트 읽기 전용 행 + 탭/편집 아코디언 -->
      <div class="lg:hidden border border-default rounded-xl overflow-hidden bg-default">
        <!-- 모바일 전체 선택 헤더 -->
        <header class="px-3 py-2 bg-muted border-b border-default flex items-center justify-between text-xs">
          <UCheckbox
            :model-value="isAllCacheSelected"
            :label="$t('settings.geocoding.table.selectAll')"
            size="sm"
            :ui="{ label: 'font-semibold text-xs text-default' }"
            @update:model-value="toggleAllCacheSelection"
          />
          <span class="text-[11px] text-muted">
            {{ $t('settings.geocoding.table.tapToEditHint') }}
          </span>
        </header>

        <GLoading
          v-if="isCacheLoading"
          size="sm"
          :label="$t('settings.geocoding.table.loading')"
          class="p-8"
        />

        <div v-else-if="!cacheTableData?.list || cacheTableData.list.length === 0" class="p-8 text-center text-xs text-muted">
          <UIcon name="i-lucide-map-pin-off" class="text-2xl inline-block mb-1 text-dimmed" />
          <p>{{ $t('settings.geocoding.table.empty') }}</p>
        </div>

        <div v-else class="divide-y divide-default">
          <template v-for="row in cacheTableData.list" :key="`mobile-${row.id}`">
            <!-- 대표(부모) 위치 요약 + 아코디언 편집 -->
            <article
              :class="[
                'transition-colors',
                selectedCacheIds.includes(row.id) ? 'bg-gof-50/40 dark:bg-gof-900/20' : ''
              ]"
            >
              <div
                class="px-3 py-2.5 flex items-start gap-2.5 cursor-pointer"
                @click="toggleMobileEdit(row.id)"
              >
                <UCheckbox
                  :model-value="selectedCacheIds.includes(row.id)"
                  size="sm"
                  class="mt-0.5 shrink-0"
                  :aria-label="getRowEditTitle(row.id, row.title) || $t('settings.geocoding.table.untitled')"
                  @click.stop
                  @update:model-value="toggleSelectCacheRow(row.id)"
                />

                <div class="flex-1 min-w-0 space-y-1">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="font-bold text-xs text-highlighted truncate">
                      {{ getRowEditTitle(row.id, row.title) || $t('settings.geocoding.table.untitled') }}
                    </span>
                    <span class="text-[10px] font-mono text-muted shrink-0">
                      {{ getRowRadius(row.id, row.radius) }}m
                    </span>
                    <GBadge
                      :value="getLocationSourceBadgeKey(row)"
                      :map="locationSourceBadges"
                      size="xs"
                      class="shrink-0"
                    />
                    <UButton
                      v-if="row.children && row.children.length > 0"
                      size="xs"
                      color="info"
                      variant="subtle"
                      class="shrink-0 px-1.5 py-0.5 text-[10px]"
                      @click.stop="toggleGroupExpand(row.id)"
                    >
                      +{{ row.children.length }}
                    </UButton>
                  </div>

                  <p class="text-[11px] text-muted truncate">
                    {{ row.address || $t('settings.geocoding.table.noAddress') }}
                  </p>
                </div>

                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  :icon="mobileEditingId === row.id ? 'i-lucide-chevron-up' : 'i-lucide-pencil'"
                  class="shrink-0"
                  :aria-label="mobileEditingId === row.id ? $t('settings.geocoding.table.closeEditAria') : $t('settings.geocoding.table.editLocationAria')"
                  @click.stop="toggleMobileEdit(row.id)"
                />
              </div>

              <!-- 펼쳐진 인라인 편집 영역 -->
              <div
                v-if="mobileEditingId === row.id"
                class="px-3 pb-3 pt-2 bg-muted/90 border-t border-default space-y-2.5 text-xs"
              >
                <UFormField :label="$t('settings.geocoding.table.titleWithId', { id: row.id })">
                  <UInput
                    :model-value="getRowEditTitle(row.id, row.title)"
                    size="xs"
                    class="w-full"
                    :placeholder="$t('settings.geocoding.table.titlePlaceholder')"
                    @update:model-value="setRowEditTitle(row.id, String($event ?? ''))"
                  />
                </UFormField>

                <div class="flex items-center justify-between gap-2">
                  <UFormField
                    :label="$t('settings.geocoding.table.radiusShort')"
                    :ui="{
                      root: 'flex items-center gap-1.5',
                      label: 'text-[11px] font-semibold text-toned shrink-0',
                      container: 'mt-0'
                    }"
                  >
                    <UInput
                      type="number"
                      min="10"
                      max="1000"
                      step="10"
                      size="xs"
                      :model-value="getRowRadius(row.id, row.radius)"
                      class="w-20 font-mono"
                      @update:model-value="setRowRadius(row.id, parseInt(String($event ?? ''), 10) || DEFAULT_RADIUS_METERS)"
                    />
                  </UFormField>

                  <UButton
                    size="xs"
                    color="neutral"
                    variant="link"
                    icon="i-lucide-map-pin"
                    class="p-0 font-mono text-[11px] text-gof-600 dark:text-gof-300 truncate"
                    :ui="{ leadingIcon: 'size-3 shrink-0' }"
                    @click="openLocationOnMap(row.id)"
                  >
                    {{ row.lat.toFixed(5) }}, {{ row.lng.toFixed(5) }}
                  </UButton>
                </div>

                <div class="flex items-center justify-between gap-2 pt-1">
                  <UButton
                    size="xs"
                    color="error"
                    variant="ghost"
                    icon="i-lucide-trash"
                    :disabled="!canDeleteRow(row)"
                    @click="deleteSingleCacheRow(row)"
                  >
                    {{ $t('settings.geocoding.actions.delete') }}
                  </UButton>

                  <div class="flex items-center gap-1.5">
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="outline"
                      icon="i-lucide-copy-plus"
                      @click="prefillManualFromRow(row)"
                    >
                      {{ $t('settings.geocoding.actions.duplicate') }}
                    </UButton>
                    <UButton
                      size="xs"
                      color="primary"
                      variant="solid"
                      icon="i-lucide-save"
                      :loading="cacheSavingId === row.id"
                      @click="saveCacheTitle(row)"
                    >
                      {{ $t('settings.geocoding.actions.save') }}
                    </UButton>
                  </div>
                </div>
              </div>
            </article>

            <!-- 모바일 인접(자식) 위치 행 -->
            <article
              v-for="child in (row.children && isGroupExpanded(row.id) ? row.children : [])"
              :key="`mobile-child-${child.id}`"
              :class="[
                'pl-6 bg-muted/60 border-l-2 border-gof-300 dark:border-gof-700',
                selectedCacheIds.includes(child.id) ? 'bg-gof-50/50 dark:bg-gof-900/30' : ''
              ]"
            >
              <div
                class="px-3 py-2 flex items-start gap-2 cursor-pointer"
                @click="toggleMobileEdit(child.id)"
              >
                <UCheckbox
                  :model-value="selectedCacheIds.includes(child.id)"
                  size="sm"
                  class="mt-0.5 shrink-0"
                  :aria-label="getRowEditTitle(child.id, child.title) || $t('settings.geocoding.table.untitled')"
                  @click.stop
                  @update:model-value="toggleSelectCacheRow(child.id)"
                />

                <div class="flex-1 min-w-0 space-y-0.5">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <UBadge
                      color="neutral"
                      variant="soft"
                      size="xs"
                      class="font-mono shrink-0"
                    >
                      {{ child.distance_from_parent ?? 0 }}m
                    </UBadge>
                    <span class="font-semibold text-xs text-highlighted truncate">
                      {{ getRowEditTitle(child.id, child.title) || $t('settings.geocoding.table.untitled') }}
                    </span>
                    <GBadge
                      :value="getLocationSourceBadgeKey(child)"
                      :map="locationSourceBadges"
                      size="xs"
                      class="shrink-0"
                    />
                  </div>
                  <p class="text-[11px] text-muted truncate">
                    {{ child.address || $t('settings.geocoding.table.noAddress') }}
                  </p>
                </div>

                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  :icon="mobileEditingId === child.id ? 'i-lucide-chevron-up' : 'i-lucide-pencil'"
                  class="shrink-0"
                  :aria-label="mobileEditingId === child.id ? $t('settings.geocoding.table.closeEditAria') : $t('settings.geocoding.table.editLocationAria')"
                  @click.stop="toggleMobileEdit(child.id)"
                />
              </div>

              <div
                v-if="mobileEditingId === child.id"
                class="px-3 pb-3 pt-2 bg-elevated/70 border-t border-default space-y-2.5 text-xs"
              >
                <UFormField :label="$t('settings.geocoding.table.titleWithId', { id: child.id })">
                  <UInput
                    :model-value="getRowEditTitle(child.id, child.title)"
                    size="xs"
                    class="w-full"
                    :placeholder="$t('settings.geocoding.table.titlePlaceholder')"
                    @update:model-value="setRowEditTitle(child.id, String($event ?? ''))"
                  />
                </UFormField>
                <div class="flex items-center justify-between gap-2">
                  <UFormField
                    :label="$t('settings.geocoding.table.radiusShort')"
                    :ui="{
                      root: 'flex items-center gap-1.5',
                      label: 'text-[11px] font-semibold text-toned shrink-0',
                      container: 'mt-0'
                    }"
                  >
                    <UInput
                      type="number"
                      min="10"
                      max="1000"
                      step="10"
                      size="xs"
                      :model-value="getRowRadius(child.id, child.radius)"
                      class="w-20 font-mono"
                      @update:model-value="setRowRadius(child.id, parseInt(String($event ?? ''), 10) || DEFAULT_RADIUS_METERS)"
                    />
                  </UFormField>
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="link"
                    icon="i-lucide-map-pin"
                    class="p-0 font-mono text-[11px] text-gof-600 dark:text-gof-300"
                    :ui="{ leadingIcon: 'size-3 shrink-0' }"
                    @click="openLocationOnMap(child.id)"
                  >
                    {{ child.lat.toFixed(5) }}, {{ child.lng.toFixed(5) }}
                  </UButton>
                </div>
                <div class="flex items-center justify-between gap-2 pt-1">
                  <UButton
                    size="xs"
                    color="error"
                    variant="ghost"
                    icon="i-lucide-trash"
                    :disabled="!canDeleteRow(child)"
                    @click="deleteSingleCacheRow(child)"
                  >
                    {{ $t('settings.geocoding.actions.delete') }}
                  </UButton>
                  <div class="flex items-center gap-1.5">
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="outline"
                      icon="i-lucide-copy-plus"
                      @click="prefillManualFromRow(child)"
                    >
                      {{ $t('settings.geocoding.actions.duplicate') }}
                    </UButton>
                    <UButton
                      size="xs"
                      color="primary"
                      variant="solid"
                      icon="i-lucide-save"
                      :loading="cacheSavingId === child.id"
                      @click="saveCacheTitle(child)"
                    >
                      {{ $t('settings.geocoding.actions.save') }}
                    </UButton>
                  </div>
                </div>
              </div>
            </article>
          </template>
        </div>
      </div>

      <!-- 데스크톱(lg 이상) 전용: 7컬럼 테이블 -->
      <div class="hidden lg:block overflow-x-auto border border-default rounded-xl">
        <table class="w-full text-left text-xs divide-y divide-default">
          <thead class="bg-muted text-toned font-semibold">
            <tr>
              <th class="px-2 py-2.5 w-9 text-center">
                <UCheckbox
                  :model-value="isAllCacheSelected"
                  size="sm"
                  class="inline-flex justify-center"
                  :aria-label="$t('settings.geocoding.table.selectAll')"
                  @update:model-value="toggleAllCacheSelection"
                />
              </th>
              <th class="px-2 py-2.5 w-12 text-center">
                {{ $t('settings.geocoding.table.colId') }}
              </th>
              <th class="px-2.5 py-2.5 min-w-[180px]">
                {{ $t('settings.geocoding.table.colTitle') }}
              </th>
              <th class="px-2.5 py-2.5 min-w-[200px]">
                {{ $t('settings.geocoding.table.colAddressCoords') }}
              </th>
              <th class="px-2 py-2.5 w-20 text-center whitespace-nowrap">
                {{ $t('settings.geocoding.table.colRadius') }}
              </th>
              <th class="px-2 py-2.5 w-20 text-center whitespace-nowrap">
                {{ $t('settings.geocoding.table.colSource') }}
              </th>
              <th class="px-2 py-2.5 w-24 text-center whitespace-nowrap">
                {{ $t('settings.geocoding.table.colActions') }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-muted bg-default">
            <tr v-if="isCacheLoading">
              <td colspan="7" class="p-8">
                <GLoading
                  size="sm"
                  :label="$t('settings.geocoding.table.loading')"
                  class="py-0"
                />
              </td>
            </tr>
            <tr v-else-if="!cacheTableData?.list || cacheTableData.list.length === 0">
              <td colspan="7" class="p-8 text-center text-muted">
                <UIcon name="i-lucide-map-pin-off" class="text-2xl inline-block mb-1 text-dimmed" />
                <p>{{ $t('settings.geocoding.table.empty') }}</p>
              </td>
            </tr>
            <template
              v-for="row in cacheTableData.list"
              v-else
              :key="row.id"
            >
              <!-- 대표(부모) 위치 행 -->
              <tr
                :class="[
                  'hover:bg-muted/80 transition-colors',
                  selectedCacheIds.includes(row.id) ? 'bg-gof-50/40 dark:bg-gof-900/20' : ''
                ]"
              >
                <td class="px-2 py-2.5 text-center">
                  <UCheckbox
                    :model-value="selectedCacheIds.includes(row.id)"
                    size="sm"
                    class="inline-flex justify-center"
                    :aria-label="getRowEditTitle(row.id, row.title) || $t('settings.geocoding.table.untitled')"
                    @update:model-value="toggleSelectCacheRow(row.id)"
                  />
                </td>

                <td class="px-2 py-2.5 text-center font-mono text-[11px] text-muted whitespace-nowrap">
                  #{{ row.id }}
                </td>

                <td class="px-2.5 py-2.5">
                  <div class="flex items-center gap-1.5">
                    <UButton
                      v-if="row.children && row.children.length > 0"
                      size="xs"
                      color="info"
                      variant="subtle"
                      square
                      :icon="isGroupExpanded(row.id) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                      class="shrink-0"
                      :title="isGroupExpanded(row.id) ? $t('settings.geocoding.table.collapseChildrenTitle') : $t('settings.geocoding.table.expandChildrenTitle', { count: row.children.length })"
                      @click="toggleGroupExpand(row.id)"
                    />

                    <UInput
                      :model-value="getRowEditTitle(row.id, row.title)"
                      size="xs"
                      class="w-full min-w-0"
                      :ui="{ base: 'font-semibold' }"
                      :placeholder="$t('settings.geocoding.table.titlePlaceholder')"
                      @update:model-value="setRowEditTitle(row.id, String($event ?? ''))"
                    />

                    <UButton
                      v-if="row.children && row.children.length > 0"
                      size="xs"
                      color="info"
                      variant="subtle"
                      class="shrink-0 px-1.5 py-0.5 text-[10px]"
                      :title="$t('settings.geocoding.table.childrenCountTitle', { count: row.children.length })"
                      @click="toggleGroupExpand(row.id)"
                    >
                      +{{ row.children.length }}
                    </UButton>
                  </div>
                </td>

                <td class="px-2.5 py-2.5 max-w-[260px]">
                  <p class="text-xs text-default truncate" :title="row.address">
                    {{ row.address || $t('settings.geocoding.table.noAddress') }}
                  </p>
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="link"
                    icon="i-lucide-map-pin"
                    class="mt-0.5 p-0 font-mono text-[11px] text-muted hover:text-gof-600 dark:hover:text-gof-300 whitespace-nowrap"
                    :ui="{ leadingIcon: 'size-3 text-gof-600 dark:text-gof-300' }"
                    :title="$t('settings.geocoding.table.openOnMapTitle', { lat: row.lat, lng: row.lng })"
                    @click="openLocationOnMap(row.id)"
                  >
                    <span class="underline decoration-dotted underline-offset-2">{{ row.lat.toFixed(5) }}, {{ row.lng.toFixed(5) }}</span>
                  </UButton>
                </td>

                <td class="px-2 py-2.5 text-center">
                  <UInput
                    type="number"
                    min="10"
                    max="1000"
                    step="10"
                    size="xs"
                    :model-value="getRowRadius(row.id, row.radius)"
                    class="w-16 font-mono"
                    :ui="{ base: 'text-center' }"
                    :title="$t('settings.geocoding.table.radiusInputTitle')"
                    @update:model-value="setRowRadius(row.id, parseInt(String($event ?? ''), 10) || DEFAULT_RADIUS_METERS)"
                  />
                </td>

                <td class="px-2 py-2.5 text-center whitespace-nowrap">
                  <GBadge
                    :value="getLocationSourceBadgeKey(row)"
                    :map="locationSourceBadges"
                    size="xs"
                  />
                </td>

                <td class="px-2 py-2.5 text-center whitespace-nowrap">
                  <div class="flex items-center justify-center gap-0.5">
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-save"
                      :loading="cacheSavingId === row.id"
                      :title="getSaveButtonTooltip(row)"
                      @click="saveCacheTitle(row)"
                    />
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-copy-plus"
                      :title="$t('settings.geocoding.table.duplicateRowTitle')"
                      @click="prefillManualFromRow(row)"
                    />
                    <UButton
                      size="xs"
                      color="error"
                      variant="ghost"
                      icon="i-lucide-trash"
                      :disabled="!canDeleteRow(row)"
                      :title="canDeleteRow(row) ? $t('settings.geocoding.table.deleteRowTitle') : $t('settings.geocoding.table.deleteAdminOnlyTitle')"
                      @click="deleteSingleCacheRow(row)"
                    />
                  </div>
                </td>
              </tr>

              <!-- 반경 내 인접(자식) 위치 트리 행 -->
              <tr
                v-for="child in (row.children && isGroupExpanded(row.id) ? row.children : [])"
                :key="child.id"
                :class="[
                  'bg-muted/70 hover:bg-elevated/70 transition-colors',
                  selectedCacheIds.includes(child.id) ? 'bg-gof-50/50 dark:bg-gof-900/30' : ''
                ]"
              >
                <td class="px-2 py-2 text-center">
                  <UCheckbox
                    :model-value="selectedCacheIds.includes(child.id)"
                    size="sm"
                    class="inline-flex justify-center"
                    :aria-label="getRowEditTitle(child.id, child.title) || $t('settings.geocoding.table.untitled')"
                    @update:model-value="toggleSelectCacheRow(child.id)"
                  />
                </td>

                <td class="px-2 py-2 text-center font-mono text-[11px] text-muted whitespace-nowrap">
                  #{{ child.id }}
                </td>

                <td class="px-2.5 py-2 pl-5">
                  <div class="flex items-center gap-1.5">
                    <span class="text-dimmed font-mono select-none shrink-0">└</span>
                    <UBadge
                      color="neutral"
                      variant="soft"
                      size="xs"
                      class="font-mono shrink-0"
                      :title="$t('settings.geocoding.table.distanceFromParentTitle', { id: row.id, distance: child.distance_from_parent ?? 0 })"
                    >
                      {{ child.distance_from_parent ?? 0 }}m
                    </UBadge>
                    <UInput
                      :model-value="getRowEditTitle(child.id, child.title)"
                      size="xs"
                      class="w-full min-w-0"
                      :placeholder="$t('settings.geocoding.table.titlePlaceholder')"
                      @update:model-value="setRowEditTitle(child.id, String($event ?? ''))"
                    />
                  </div>
                </td>

                <td class="px-2.5 py-2 max-w-[260px]">
                  <p class="text-xs text-toned truncate" :title="child.address">
                    {{ child.address || $t('settings.geocoding.table.noAddress') }}
                  </p>
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="link"
                    icon="i-lucide-map-pin"
                    class="mt-0.5 p-0 font-mono text-[11px] text-muted hover:text-gof-600 dark:hover:text-gof-300 whitespace-nowrap"
                    :ui="{ leadingIcon: 'size-3 text-gof-600 dark:text-gof-300' }"
                    :title="$t('settings.geocoding.table.openOnMapTitle', { lat: child.lat, lng: child.lng })"
                    @click="openLocationOnMap(child.id)"
                  >
                    <span class="underline decoration-dotted underline-offset-2">{{ child.lat.toFixed(5) }}, {{ child.lng.toFixed(5) }}</span>
                  </UButton>
                </td>

                <td class="px-2 py-2 text-center">
                  <UInput
                    type="number"
                    min="10"
                    max="1000"
                    step="10"
                    size="xs"
                    :model-value="getRowRadius(child.id, child.radius)"
                    class="w-16 font-mono"
                    :ui="{ base: 'text-center' }"
                    @update:model-value="setRowRadius(child.id, parseInt(String($event ?? ''), 10) || DEFAULT_RADIUS_METERS)"
                  />
                </td>

                <td class="px-2 py-2 text-center whitespace-nowrap">
                  <GBadge
                    :value="getLocationSourceBadgeKey(child)"
                    :map="locationSourceBadges"
                    size="xs"
                  />
                </td>

                <td class="p-2.5 text-center whitespace-nowrap">
                  <div class="flex items-center justify-center gap-0.5">
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-save"
                      :loading="cacheSavingId === child.id"
                      :title="getSaveButtonTooltip(child)"
                      @click="saveCacheTitle(child)"
                    />
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-copy-plus"
                      :title="$t('settings.geocoding.table.duplicateRowTitle')"
                      @click="prefillManualFromRow(child)"
                    />
                    <UButton
                      size="xs"
                      color="error"
                      variant="ghost"
                      icon="i-lucide-trash"
                      :disabled="!canDeleteRow(child)"
                      :title="canDeleteRow(child) ? $t('settings.geocoding.table.deleteRowTitle') : $t('settings.geocoding.table.deleteAdminOnlyTitle')"
                      @click="deleteSingleCacheRow(child)"
                    />
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 하단 페이지네이션 컨트롤 -->
    <template v-if="viewMode === 'table' && cacheTableData && cacheTableData.totalPages > 1">
      <USeparator />

      <nav
        :aria-label="$t('settings.geocoding.view.table')"
        class="flex flex-wrap items-center justify-between gap-3 text-xs"
      >
        <p class="text-muted text-[11px]">
          {{ $t('settings.geocoding.pagination.summary', {
            total: f.number(cacheTableData.total),
            groups: f.number(cacheTableData.totalGroups ?? cacheTableData.total),
            from: f.number((cacheTableData.page - 1) * cacheTableData.limit + 1),
            to: f.number(Math.min(cacheTableData.page * cacheTableData.limit, cacheTableData.totalGroups ?? cacheTableData.total))
          }) }}
        </p>

        <div class="flex items-center gap-1.5">
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-chevron-left"
            :disabled="cacheTableData.page <= 1"
            @click="cacheCurrentPage--"
          >
            {{ $t('settings.geocoding.pagination.prev') }}
          </UButton>
          <UBadge
            color="neutral"
            variant="soft"
            size="sm"
            class="font-mono"
          >
            {{ cacheTableData.page }} / {{ cacheTableData.totalPages }}
          </UBadge>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-chevron-right"
            :disabled="cacheTableData.page >= cacheTableData.totalPages"
            @click="cacheCurrentPage++"
          >
            {{ $t('settings.geocoding.pagination.next') }}
          </UButton>
        </div>
      </nav>
    </template>
  </UContainer>
</template>

<script setup lang="ts">
import type { DropdownMenuItem, TabsItem } from '@nuxt/ui'
import type { LocationCacheItem, LocationCachePageResponse, LocationCacheStats } from '#shared/types/domain'
import { getTodayKst } from '#shared/utils/date'

const { t } = useI18n()
const notify = useNotify()
const confirm = useConfirm()
const f = useFormat()

const DEFAULT_RADIUS_METERS = 30

const scopeFilterItems = computed(() => [
  { value: 'all', label: t('settings.geocoding.filter.scopeAll') },
  { value: 'personal', label: t('settings.geocoding.scope.personal') },
  { value: 'system', label: t('settings.geocoding.scope.system') }
])

const sourceFilterOptions = computed(() => [
  { value: 'all', label: t('settings.geocoding.sources.all') },
  { value: 'custom', label: t('settings.geocoding.sources.custom') },
  { value: 'naver', label: t('settings.geocoding.sources.naver') },
  { value: 'kakao', label: t('settings.geocoding.sources.kakao') },
  { value: 'google', label: t('settings.geocoding.sources.google') },
  { value: 'osm', label: t('settings.geocoding.sources.osm') }
])

const pageLimitItems = computed(() => [10, 25, 50, 100].map(count => ({
  value: count,
  label: t('settings.geocoding.filter.countOption', { count })
})))

const isReGeocoding = ref(false)
const reGeocodeMsg = ref('')

const { refresh: refreshCacheStats } = useLazyFetch<LocationCacheStats>('/api/settings/cache-stats', {
  immediate: false
})

const cacheSearchQuery = ref('')
const cacheSourceFilter = ref('all')
const cacheScopeFilter = ref<'all' | 'personal' | 'system'>('all')
const viewMode = ref<'table' | 'map'>('table')
const viewModeTabItems = computed<TabsItem[]>(() => [
  {
    label: t('settings.geocoding.view.table'),
    value: 'table',
    icon: 'i-lucide-table-2'
  },
  {
    label: t('settings.geocoding.view.map'),
    value: 'map',
    icon: 'i-lucide-map'
  }
])
const mapFocusId = ref<number | null>(null)
const cacheCurrentPage = ref(1)
const cachePageLimit = ref(25)
const selectedCacheIds = ref<number[]>([])
const cacheSavingId = ref<number | null>(null)

const showManualAddForm = ref(false)
const isAddingManualLocation = ref(false)
const manualForm = reactive({
  title: '',
  address: '',
  lat: '' as string | number,
  lng: '' as string | number,
  radius: DEFAULT_RADIUS_METERS
})

const isDeletingSelectedCache = ref(false)

const { data: cacheTableData, pending: isCacheLoading, refresh: refreshCacheTable } = useLazyFetch<LocationCachePageResponse>(
  () => '/api/settings/location-cache',
  {
    query: {
      search: cacheSearchQuery,
      source: cacheSourceFilter,
      scope: cacheScopeFilter,
      page: cacheCurrentPage,
      limit: cachePageLimit
    },
    watch: [cacheSearchQuery, cacheSourceFilter, cacheScopeFilter, cacheCurrentPage, cachePageLimit]
  }
)

const {
  data: mapLocationsData,
  pending: isMapLoading,
  execute: fetchMapLocations
} = useFetch<LocationCachePageResponse>('/api/settings/location-cache', {
  immediate: false,
  query: {
    search: cacheSearchQuery,
    source: cacheSourceFilter,
    scope: cacheScopeFilter,
    grouped: 'false',
    limit: 'all'
  },
  watch: false
})

const switchToTableView = async () => {
  viewMode.value = 'table'
  editableCacheRows.value.clear()
  await refreshCacheTable()
  syncEditableFromList(cacheTableData.value?.list, true)
}

const switchToMapView = async (focusId?: number) => {
  if (focusId) mapFocusId.value = focusId
  viewMode.value = 'map'
  await fetchMapLocations()
}

const handleViewModeChange = async (next: string | number) => {
  if (next === 'map') {
    await switchToMapView()
  } else {
    await switchToTableView()
  }
}

const openLocationOnMap = async (id: number) => {
  await switchToMapView(id)
}

const handleMapDataRefresh = async () => {
  editableCacheRows.value.clear()
  await Promise.all([
    fetchMapLocations(),
    refreshCacheStats(),
    refreshCacheTable()
  ])
  syncEditableFromList(cacheTableData.value?.list, true)
}

watch([cacheSearchQuery, cacheSourceFilter, cacheScopeFilter], () => {
  if (viewMode.value === 'map') {
    fetchMapLocations()
  }
})

const isAdmin = computed(() => Boolean(cacheTableData.value?.isAdmin))
const isAuthenticated = computed(() => Boolean(cacheTableData.value?.isAuthenticated))

const isPersonalRow = (row: LocationCacheItem) => {
  if (row.scope === 'personal') return true
  if (row.scope === 'system') return false
  return row.owner_admin_yn === 'N'
}

const canDeleteRow = (row: LocationCacheItem) => {
  return isPersonalRow(row) || isAdmin.value
}

const getSaveButtonTooltip = (row: LocationCacheItem) => {
  if (isPersonalRow(row)) return t('settings.geocoding.table.savePersonalTooltip')
  if (isAdmin.value) {
    return t('settings.geocoding.table.saveAdminTooltip')
  }
  return t('settings.geocoding.table.saveOverrideTooltip')
}

const cachedItemMap = new Map<number, LocationCacheItem>()
const editableCacheRows = ref<Map<number, { editTitle: string, radius: number }>>(new Map())
const expandedGroupIds = ref<number[]>([])
const mobileEditingId = ref<number | null>(null)

const toggleMobileEdit = (id: number) => {
  mobileEditingId.value = mobileEditingId.value === id ? null : id
}

const mobileActionMenuItems = computed<DropdownMenuItem[][]>(() => {
  const firstGroup: DropdownMenuItem[] = [
    {
      label: t('settings.geocoding.actions.reGeocode'),
      icon: 'i-lucide-map-pinned',
      disabled: isReGeocoding.value,
      onSelect: () => runReGeocode()
    }
  ]
  if (viewMode.value === 'table' && hasAnyGroupedRows.value) {
    firstGroup.unshift({
      label: areAllGroupsExpanded.value ? t('settings.geocoding.actions.collapseAdjacentTree') : t('settings.geocoding.actions.expandAdjacentTree'),
      icon: areAllGroupsExpanded.value ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down',
      onSelect: () => toggleExpandAllGroups()
    })
  }
  return [
    firstGroup,
    [
      {
        label: t('settings.geocoding.actions.mobileExport', { count: selectedCacheIds.value.length }),
        icon: 'i-lucide-download',
        disabled: selectedCacheIds.value.length === 0,
        onSelect: () => exportSelectedCacheToOwnTracks()
      },
      {
        label: t('settings.geocoding.actions.mobileDelete', { count: selectedCacheIds.value.length }),
        icon: 'i-lucide-trash-2',
        color: 'error',
        disabled: selectedCacheIds.value.length === 0 || isDeletingSelectedCache.value,
        onSelect: () => deleteSelectedCacheRows()
      }
    ]
  ]
})

const registerEditableItem = (item: LocationCacheItem, force = false) => {
  cachedItemMap.set(item.id, item)
  if (force || !editableCacheRows.value.has(item.id)) {
    editableCacheRows.value.set(item.id, {
      editTitle: item.title || '',
      radius: item.radius ?? DEFAULT_RADIUS_METERS
    })
  }
}

const syncEditableFromList = (list?: LocationCacheItem[], force = false) => {
  if (!list) return
  for (const item of list) {
    registerEditableItem(item, force)
    if (item.children && item.children.length > 0) {
      for (const child of item.children) {
        registerEditableItem(child, force)
      }
    }
  }
}

watch(() => cacheTableData.value?.list, (newList) => {
  syncEditableFromList(newList, false)
}, { immediate: true })

const isGroupExpanded = (id: number) => expandedGroupIds.value.includes(id)

const toggleGroupExpand = (id: number) => {
  const idx = expandedGroupIds.value.indexOf(id)
  if (idx > -1) {
    expandedGroupIds.value.splice(idx, 1)
  } else {
    expandedGroupIds.value.push(id)
  }
}

const groupedRowIdsOnPage = computed(() => {
  const list = cacheTableData.value?.list || []
  return list.filter(item => item.children && item.children.length > 0).map(item => item.id)
})

const hasAnyGroupedRows = computed(() => groupedRowIdsOnPage.value.length > 0)

const areAllGroupsExpanded = computed(() => {
  if (groupedRowIdsOnPage.value.length === 0) return false
  return groupedRowIdsOnPage.value.every(id => expandedGroupIds.value.includes(id))
})

const toggleExpandAllGroups = () => {
  if (areAllGroupsExpanded.value) {
    expandedGroupIds.value = expandedGroupIds.value.filter(id => !groupedRowIdsOnPage.value.includes(id))
  } else {
    expandedGroupIds.value = Array.from(new Set([...expandedGroupIds.value, ...groupedRowIdsOnPage.value]))
  }
}

const getRowEditTitle = (id: number, fallback: string) => {
  return editableCacheRows.value.get(id)?.editTitle ?? fallback
}

const setRowEditTitle = (id: number, val: string) => {
  const current = editableCacheRows.value.get(id) || { editTitle: '', radius: DEFAULT_RADIUS_METERS }
  current.editTitle = val
  editableCacheRows.value.set(id, current)
}

const getRowRadius = (id: number, fallback?: number) => {
  return editableCacheRows.value.get(id)?.radius ?? fallback ?? DEFAULT_RADIUS_METERS
}

const setRowRadius = (id: number, val: number) => {
  const current = editableCacheRows.value.get(id) || { editTitle: '', radius: DEFAULT_RADIUS_METERS }
  current.radius = val
  editableCacheRows.value.set(id, current)
}

const prefillManualFromRow = (row: LocationCacheItem) => {
  manualForm.title = ''
  manualForm.address = row.address || ''
  manualForm.lat = Number(row.lat.toFixed(6))
  manualForm.lng = Number(row.lng.toFixed(6))
  manualForm.radius = row.radius ?? DEFAULT_RADIUS_METERS
  showManualAddForm.value = true
}

const createManualLocation = async () => {
  const title = manualForm.title.trim()
  const lat = Number(manualForm.lat)
  const lng = Number(manualForm.lng)
  if (!title) {
    notify.warning(t('settings.geocoding.toast.titleRequiredTitle'), t('settings.geocoding.toast.titleRequiredPlaceDesc'))
    return
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    notify.warning(t('settings.geocoding.toast.invalidCoordsTitle'), t('settings.geocoding.toast.invalidCoordsDesc'))
    return
  }

  isAddingManualLocation.value = true
  try {
    const res = await $fetch<{ success: boolean, message: string, item?: LocationCacheItem }>('/api/settings/location-cache', {
      method: 'POST',
      body: {
        title,
        address: manualForm.address.trim(),
        lat,
        lng,
        radius: manualForm.radius
      }
    })
    notify.success(t('settings.geocoding.toast.createSuccessTitle'), res.message)
    manualForm.title = ''
    manualForm.address = ''
    manualForm.lat = ''
    manualForm.lng = ''
    manualForm.radius = DEFAULT_RADIUS_METERS
    showManualAddForm.value = false
    cacheCurrentPage.value = 1
    await refreshCacheStats()
    await refreshCacheTable()
  } catch (err) {
    notify.fromError(err, t('settings.geocoding.toast.createFailedTitle'))
  } finally {
    isAddingManualLocation.value = false
  }
}

const saveCacheTitle = async (row: LocationCacheItem) => {
  const newTitle = getRowEditTitle(row.id, row.title).trim()
  if (!newTitle) {
    notify.warning(t('settings.geocoding.toast.titleRequiredTitle'), t('settings.geocoding.toast.titleRequiredDesc'))
    return
  }
  const rawRadius = getRowRadius(row.id, row.radius)
  const clampedRadius = Math.max(10, Math.min(1000, Math.round(Number(rawRadius) || DEFAULT_RADIUS_METERS)))

  cacheSavingId.value = row.id
  try {
    const res = await $fetch<{
      success: boolean
      overridden?: boolean
      id: number
      title: string
      radius: number
      source: string
      scope?: 'personal' | 'system'
      message?: string
    }>('/api/settings/location-cache', {
      method: 'PUT',
      body: {
        id: row.id,
        title: newTitle,
        radius: clampedRadius
      }
    })

    if (res.overridden) {
      // 시스템 원본 행의 입력값은 원본으로 복원하고, 새로 생성된 내 커스텀 행이 트리의 대표(부모)가 되도록 새로고침
      editableCacheRows.value.set(row.id, {
        editTitle: row.title,
        radius: row.radius ?? DEFAULT_RADIUS_METERS
      })
      notify.success(
        t('settings.geocoding.toast.overrideSavedTitle'),
        res.message || t('settings.geocoding.toast.overrideSavedFallback', { id: res.id, title: res.title, radius: res.radius })
      )
      await refreshCacheStats()
      await refreshCacheTable()
    } else {
      row.title = res.title || newTitle
      row.radius = res.radius ?? clampedRadius
      row.source = res.source || 'custom'
      editableCacheRows.value.set(row.id, {
        editTitle: row.title,
        radius: row.radius
      })
      notify.success(
        t('settings.geocoding.toast.updateSuccessTitle'),
        res.message || t('settings.geocoding.toast.updateSuccessFallback', { id: row.id, title: row.title, radius: row.radius })
      )
      await refreshCacheStats()
    }
  } catch (err) {
    notify.fromError(err, t('settings.geocoding.toast.saveFailedTitle'))
  } finally {
    cacheSavingId.value = null
  }
}

const deleteSelectedCacheRows = async () => {
  if (selectedCacheIds.value.length === 0) return
  const count = selectedCacheIds.value.length
  const ok = await confirm({
    title: t('settings.geocoding.confirm.bulkDeleteTitle'),
    description: t('settings.geocoding.confirm.bulkDeleteMessage', { count }),
    confirmLabel: t('settings.geocoding.actions.delete'),
    destructive: true
  })
  if (!ok) return

  isDeletingSelectedCache.value = true
  try {
    const res = await $fetch<{ success: boolean, deletedCount: number, message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { ids: selectedCacheIds.value }
    })
    notify.success(t('settings.geocoding.toast.deleteSuccessTitle'), res.message)
    selectedCacheIds.value = []
    await refreshCacheStats()
    await refreshCacheTable()
  } catch (err) {
    notify.fromError(err, t('settings.geocoding.toast.deleteFailedTitle'))
  } finally {
    isDeletingSelectedCache.value = false
  }
}

const deleteSingleCacheRow = async (row: LocationCacheItem) => {
  const title = getRowEditTitle(row.id, row.title)
  const ok = await confirm({
    title: t('settings.geocoding.confirm.singleDeleteTitle'),
    description: t('settings.geocoding.confirm.singleDeleteMessage', { id: row.id, title }),
    confirmLabel: t('settings.geocoding.actions.delete'),
    destructive: true
  })
  if (!ok) return

  try {
    const res = await $fetch<{ success: boolean, deletedCount: number, message: string }>('/api/settings/location-cache', {
      method: 'DELETE',
      body: { id: row.id }
    })
    notify.success(t('settings.geocoding.toast.deleteSuccessTitle'), res.message)
    selectedCacheIds.value = selectedCacheIds.value.filter(id => id !== row.id)
    await refreshCacheStats()
    await refreshCacheTable()
  } catch (err) {
    notify.fromError(err, t('settings.geocoding.toast.deleteFailedTitle'))
  }
}

const flattenedPageRows = computed(() => {
  const list = cacheTableData.value?.list || []
  const result: LocationCacheItem[] = []
  for (const item of list) {
    result.push(item)
    if (item.children && item.children.length > 0) {
      result.push(...item.children)
    }
  }
  return result
})

const isAllCacheSelected = computed(() => {
  const rows = flattenedPageRows.value
  if (rows.length === 0) return false
  return rows.every(item => selectedCacheIds.value.includes(item.id))
})

const toggleAllCacheSelection = () => {
  const rows = flattenedPageRows.value
  if (isAllCacheSelected.value) {
    selectedCacheIds.value = selectedCacheIds.value.filter(
      id => !rows.some(item => item.id === id)
    )
  } else {
    const idsToAdd = rows.map(item => item.id)
    selectedCacheIds.value = Array.from(new Set([...selectedCacheIds.value, ...idsToAdd]))
  }
}

const toggleSelectCacheRow = (id: number) => {
  const idx = selectedCacheIds.value.indexOf(id)
  if (idx > -1) {
    selectedCacheIds.value.splice(idx, 1)
  } else {
    selectedCacheIds.value.push(id)
  }
}

const exportSelectedCacheToOwnTracks = () => {
  if (selectedCacheIds.value.length === 0) {
    notify.warning(t('settings.geocoding.toast.noSelectionTitle'), t('settings.geocoding.toast.noSelectionDesc'))
    return
  }

  const selectedItems: LocationCacheItem[] = []
  for (const id of selectedCacheIds.value) {
    const item = cachedItemMap.get(id) || cacheTableData.value?.list?.find(r => r.id === id)
    if (item && item.lat && item.lng) {
      selectedItems.push(item)
    }
  }

  if (selectedItems.length === 0) {
    notify.warning(t('settings.geocoding.toast.noCoordsTitle'), t('settings.geocoding.toast.noCoordsDesc'))
    return
  }

  const waypoints = selectedItems.map((item) => {
    const lat = Number(item.lat)
    const lng = Number(item.lng)
    const tsSource = item.updated_at || item.created_at
    const tst = (tsSource ? Math.floor(new Date(tsSource).getTime() / 1000) : 0) || Math.floor(Date.now() / 1000)
    const title = getRowEditTitle(item.id, item.title).trim() || item.title || t('settings.geocoding.defaultGeofenceName')
    const rad = getRowRadius(item.id, item.radius) || DEFAULT_RADIUS_METERS

    return {
      _type: 'waypoint',
      tst,
      lat,
      lon: lng,
      rad,
      desc: title
    }
  })

  const payload = {
    _type: 'waypoints',
    waypoints
  }

  const jsonStr = JSON.stringify(payload, null, 2)
  const blob = new Blob([jsonStr], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const today = getTodayKst()
  const filename = `owntracks_regions_${today}.otrw`
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)

  notify.success(
    t('settings.geocoding.toast.exportSuccessTitle'),
    t('settings.geocoding.toast.exportSuccessDesc', { count: waypoints.length, filename })
  )
}

const runReGeocode = async () => {
  isReGeocoding.value = true
  reGeocodeMsg.value = t('settings.geocoding.reGeocodeInProgress')
  try {
    const res = await $fetch<{ success: boolean, message: string }>('/api/sync/re-geocode', {
      method: 'POST'
    })
    reGeocodeMsg.value = res.message
    await refreshCacheStats()
    await refreshCacheTable()
    notify.success(t('settings.geocoding.toast.reGeocodeSuccessTitle'), res.message)
  } catch (err) {
    notify.fromError(err, t('settings.geocoding.toast.reGeocodeFailedTitle'))
  } finally {
    isReGeocoding.value = false
  }
}
</script>
