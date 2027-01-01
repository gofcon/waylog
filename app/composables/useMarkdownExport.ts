import { getTodayKst } from '#shared/utils/date'

export function useMarkdownExport() {
  const { t } = useI18n()
  const isExporting = ref(false)
  const notify = useNotify()

  const exportMarkdownAll = async () => {
    isExporting.value = true
    try {
      const response = await fetch('/api/export/markdown?format=zip')

      if (response.status === 404) {
        notify.warning(t('settings.export.toast.emptyTitle'), t('settings.export.toast.emptyDesc'))
        return
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const blob = await response.blob()
      const countHeader = response.headers.get('X-Export-Count')
      const today = getTodayKst()
      const filename = `gdiary-journals-${today}.zip`

      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)

      const description = countHeader
        ? t('settings.export.toast.successDescWithCount', { count: countHeader, filename })
        : t('settings.export.toast.successDescAll', { filename })
      notify.success(t('settings.export.toast.successTitle'), description)
    } catch (err: unknown) {
      notify.fromError(err, t('settings.export.toast.failedTitle'))
    } finally {
      isExporting.value = false
    }
  }

  return {
    isExporting,
    exportMarkdownAll
  }
}
