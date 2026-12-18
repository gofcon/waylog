import {
  chunkAiExportRecords,
  parseAiExportJson,
  toAiExportRecords,
  type AiExportRecord
} from '#shared/utils/aiExport'
import { readZipTextEntries } from '#shared/utils/zipReader'

type ParsedConversation = ReturnType<typeof parseAiExportJson>[number]

export interface AiExportPreview {
  conversations: number
  claude: number
  chatgpt: number
  records: number
  from: string
  to: string
}

export interface AiExportResult {
  inserted: number
  updated: number
  from: string
  to: string
}

/** 고른 파일 오류 (i18n 키 activity.ai.import.errors.<값>) */
export type AiExportErrorKey = 'noConversations' | 'manifest' | 'zipInvalid' | 'zipUnsupported' | 'readFailed'

const isJsonName = (name: string) => name.toLowerCase().endsWith('.json')

/**
 * Claude · ChatGPT 내보내기 파일 가져오기
 * - 브라우저에서 zip 을 풀고(.json 만) 대화 × 날짜 기록으로 바꾼 뒤 묶음으로 나눠 /api/ai/import 로 전송
 * - 파일은 서버로 올리지 않음 (Vercel 요청 크기 제한 · 첨부 원본 불필요)
 */
export function useAiExportImport() {
  const files = ref<File[]>([])
  const isReading = ref(false)
  const isImporting = ref(false)
  const errorKey = ref<AiExportErrorKey | null>(null)
  const preview = ref<AiExportPreview | null>(null)
  const progress = ref({ done: 0, total: 0 })
  const result = ref<AiExportResult | null>(null)
  let records: AiExportRecord[] = []

  const reset = () => {
    files.value = []
    errorKey.value = null
    preview.value = null
    result.value = null
    progress.value = { done: 0, total: 0 }
    records = []
  }

  async function readJsonTexts(file: File): Promise<string[]> {
    if (isJsonName(file.name)) return [await file.text()]
    const entries = await readZipTextEntries(await file.arrayBuffer(), isJsonName)
    return entries.map(entry => entry.text)
  }

  async function analyze(selected: File[]) {
    errorKey.value = null
    preview.value = null
    result.value = null
    records = []
    if (!selected.length) return

    isReading.value = true
    try {
      // 같은 대화가 여러 파일에 있으면 메시지가 많은 쪽(더 최근 내보내기)을 씀
      const conversations = new Map<string, ParsedConversation>()
      let sawManifest = false
      for (const file of selected) {
        for (const text of await readJsonTexts(file)) {
          let json: unknown
          try {
            json = JSON.parse(text)
          } catch {
            continue
          }
          if (json && typeof json === 'object' && 'data_files' in json) sawManifest = true
          for (const conversation of parseAiExportJson(json)) {
            const key = `${conversation.service}:${conversation.id}`
            const prev = conversations.get(key)
            if (!prev || prev.messages.length < conversation.messages.length) conversations.set(key, conversation)
          }
        }
      }

      const list = Array.from(conversations.values())
      records = toAiExportRecords(list)
      if (!records.length) {
        errorKey.value = sawManifest ? 'manifest' : 'noConversations'
        return
      }
      preview.value = {
        conversations: list.length,
        claude: list.filter(c => c.service === 'claude').length,
        chatgpt: list.filter(c => c.service === 'chatgpt').length,
        records: records.length,
        from: records[0]!.date,
        to: records.reduce((max, r) => (r.date > max ? r.date : max), records[0]!.date)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : ''
      errorKey.value = message === 'zip_invalid' ? 'zipInvalid' : message === 'zip_unsupported' ? 'zipUnsupported' : 'readFailed'
    } finally {
      isReading.value = false
    }
  }

  watch(files, selected => analyze(selected ?? []))

  /** 묶음을 차례로 보냄. 중간에 실패하면 그때까지 저장된 개수와 함께 오류를 던짐 */
  async function importAll(): Promise<AiExportResult | null> {
    if (!records.length || !preview.value) return null
    const chunks = chunkAiExportRecords(records)
    isImporting.value = true
    progress.value = { done: 0, total: records.length }
    const total = { inserted: 0, updated: 0 }
    try {
      for (const chunk of chunks) {
        const res = await $fetch<{ inserted: number, updated: number }>('/api/ai/import', {
          method: 'POST',
          body: { records: chunk }
        })
        total.inserted += res.inserted
        total.updated += res.updated
        progress.value = { done: progress.value.done + chunk.length, total: records.length }
      }
      result.value = { ...total, from: preview.value.from, to: preview.value.to }
      return result.value
    } finally {
      isImporting.value = false
    }
  }

  return {
    files,
    isReading,
    isImporting,
    errorKey,
    preview,
    progress,
    result,
    reset,
    importAll
  }
}
