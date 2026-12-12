import { shallowRef } from 'vue';

const leftTarget = shallowRef<HTMLElement | null>(null);
const rightTarget = shallowRef<HTMLElement | null>(null);

/**
 * nuxtbase v1.1.0의 definePageMeta({ panels: { left: { component: 'WaylogLeftPanel' } } })와
 * 각 페이지 상태를 자연스럽게 연결하는 패널 DOM 대상 ref
 */
export function usePanelTargets() {
  return {
    leftTarget,
    rightTarget
  };
}
