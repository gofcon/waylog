<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-100 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="state.isOpen"
        class="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
        @click.self="resolveConfirmDialog(false)"
      >
        <div
          role="dialog"
          aria-modal="true"
          class="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        >
          <div class="p-5 flex items-start gap-3.5">
            <div
              :class="[
                'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                state.destructive
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                  : 'bg-primary-50 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400'
              ]"
            >
              <UIcon
                :name="state.destructive ? 'i-lucide-alert-triangle' : 'i-lucide-help-circle'"
                class="text-xl"
              />
            </div>

            <div class="flex-1 min-w-0">
              <h3 class="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                {{ state.title }}
              </h3>
              <p class="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {{ state.message }}
              </p>
            </div>
          </div>

          <div class="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              @click="resolveConfirmDialog(false)"
            >
              {{ state.cancelLabel }}
            </UButton>
            <UButton
              size="sm"
              :color="state.destructive ? 'error' : 'primary'"
              variant="solid"
              @click="resolveConfirmDialog(true)"
            >
              {{ state.confirmLabel }}
            </UButton>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
const state = useConfirmDialogState();

const handleKeydown = (e: KeyboardEvent) => {
  if (!state.value.isOpen) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    resolveConfirmDialog(false);
  }
};

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>
