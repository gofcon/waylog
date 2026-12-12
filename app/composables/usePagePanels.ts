/**
 * 페이지별 좌/우 패널 초기 열림·닫힘 제어
 * - nuxtbase의 useAppPanels() / savePanelState()를 그대로 사용 (레이어 파일 무수정)
 * - 페이지 <script setup>에서 호출하면 자식 <NuxtLayout name="default"> 마운트 전에
 *   쿠키/상태를 먼저 맞춰 첫 프레임부터 깜빡임 없이 열림/닫힘이 적용됨
 * - 사용자가 이후 헤더 버튼(Ctrl+B / Ctrl+Alt+B)으로 자유롭게 다시 열고 닫을 수 있음
 */
export function usePagePanels(options: { left?: boolean; right?: boolean }) {
  const { leftCollapsed, rightCollapsed } = useAppPanels();

  const apply = () => {
    if (options.left !== undefined) {
      const collapsed = !options.left;
      leftCollapsed.value = collapsed;
      savePanelState('left', { collapsed });
    }
    if (options.right !== undefined) {
      const collapsed = !options.right;
      rightCollapsed.value = collapsed;
      savePanelState('right', { collapsed });
    }
  };

  apply();

  onMounted(() => {
    nextTick(apply);
  });
}
