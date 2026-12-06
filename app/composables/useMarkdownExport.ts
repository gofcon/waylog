import { getTodayKst } from '#shared/utils/date';

export function useMarkdownExport() {
  const isExporting = ref(false);
  const { notifySuccess, notifyWarning, notifyError } = useAppFeedback();

  const exportMarkdownAll = async () => {
    isExporting.value = true;
    try {
      const response = await fetch('/api/export/markdown?format=zip');

      if (response.status === 404) {
        notifyWarning('내보낼 일기 없음', '저장된 일기가 아직 없습니다.');
        return;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const blob = await response.blob();
      const countHeader = response.headers.get('X-Export-Count');
      const today = getTodayKst();
      const filename = `waylog-journals-${today}.zip`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const countDesc = countHeader ? `총 ${countHeader}개의 마크다운 일기가 ` : '모든 일기가 ';
      notifySuccess('ZIP 내보내기 완료', `${countDesc}${filename} 파일로 다운로드되었습니다. (Obsidian 호환)`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '알 수 없는 오류';
      notifyError('내보내기 실패', msg);
    } finally {
      isExporting.value = false;
    }
  };

  return {
    isExporting,
    exportMarkdownAll
  };
}
