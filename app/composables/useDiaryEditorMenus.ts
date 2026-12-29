import type { Editor } from '@tiptap/core'
import type { DropdownMenuItem, EditorCustomHandlers, EditorSuggestionMenuItem, EditorToolbarItem } from '@nuxt/ui'
import { mapEditorItems } from '@nuxt/ui/utils/editor'

type NodeJson = { type?: string } & Record<string, unknown>

/** 일기 편집기의 메뉴 구성: `/` 명령 · 글자 선택 도구 · 표 도구 · 왼쪽 손잡이 메뉴 */
export function useDiaryEditorMenus(customHandlers: EditorCustomHandlers) {
  const { t } = useI18n()
  const label = (key: string) => t(`diary.editor.toolbar.${key}`)
  const tool = (key: string, item: Record<string, unknown>) =>
    ({ ...item, tooltip: { text: label(key) } }) as unknown as EditorToolbarItem

  /** 문단 종류 (검색용 영어 낱말 포함) */
  const blockTypes = computed(() => [
    { kind: 'paragraph', label: label('paragraph'), icon: 'i-lucide-type', keywords: ['text', 'paragraph'] },
    { kind: 'heading', level: 2, label: label('heading2'), icon: 'i-lucide-heading-2', keywords: ['heading', 'h2'] },
    { kind: 'heading', level: 3, label: label('heading3'), icon: 'i-lucide-heading-3', keywords: ['heading', 'h3'] },
    { kind: 'bulletList', label: label('bulletList'), icon: 'i-lucide-list', keywords: ['list', 'bullet'] },
    { kind: 'orderedList', label: label('orderedList'), icon: 'i-lucide-list-ordered', keywords: ['list', 'number'] },
    { kind: 'taskList', label: label('taskList'), icon: 'i-lucide-list-checks', keywords: ['todo', 'task', 'check'] },
    { kind: 'blockquote', label: label('blockquote'), icon: 'i-lucide-text-quote', keywords: ['quote'] },
    { kind: 'codeBlock', label: label('codeBlock'), icon: 'i-lucide-square-code', keywords: ['code'] }
  ])

  const suggestionItems = computed(() => [
    [
      { type: 'label', label: label('groupStyle') },
      ...blockTypes.value
    ],
    [
      { type: 'label', label: label('groupInsert') },
      { kind: 'photo', label: label('photo'), icon: 'i-lucide-image', keywords: ['photo', 'image'] },
      { kind: 'table', label: label('table'), icon: 'i-lucide-table', keywords: ['table'] },
      { kind: 'emoji', label: label('emoji'), icon: 'i-lucide-smile-plus', keywords: ['emoji'] },
      { kind: 'horizontalRule', label: label('horizontalRule'), icon: 'i-lucide-separator-horizontal', keywords: ['divider', 'line'] },
      { kind: 'summary', label: t('diary.editor.insertSummary'), icon: 'i-lucide-sparkles', keywords: ['summary'] }
    ]
  ] as unknown as EditorSuggestionMenuItem[][])

  /** 글자를 고르면 뜨는 도구 */
  const bubbleItems = computed(() => [
    [{
      label: label('turnInto'),
      trailingIcon: 'i-lucide-chevron-down',
      activeColor: 'neutral',
      activeVariant: 'ghost',
      content: { align: 'start' },
      ui: { label: 'text-xs' },
      items: blockTypes.value
    } as unknown as EditorToolbarItem],
    [
      tool('bold', { kind: 'mark', mark: 'bold', icon: 'i-lucide-bold' }),
      tool('italic', { kind: 'mark', mark: 'italic', icon: 'i-lucide-italic' }),
      tool('strike', { kind: 'mark', mark: 'strike', icon: 'i-lucide-strikethrough' }),
      tool('code', { kind: 'mark', mark: 'code', icon: 'i-lucide-code' })
    ],
    [{ slot: 'link', icon: 'i-lucide-link' } as unknown as EditorToolbarItem]
  ])

  /** 표 안에 있을 때 뜨는 도구 */
  const getTableItems = (editor: Editor) => {
    const run = (key: string, icon: string, command: 'addRowBefore' | 'addRowAfter' | 'addColumnBefore' | 'addColumnAfter' | 'deleteRow' | 'deleteColumn' | 'deleteTable') =>
      tool(key, { icon, onClick: () => editor.chain().focus()[command]().run() })
    return [
      [
        run('rowAbove', 'i-lucide-between-horizontal-start', 'addRowBefore'),
        run('rowBelow', 'i-lucide-between-horizontal-end', 'addRowAfter'),
        run('columnLeft', 'i-lucide-between-vertical-start', 'addColumnBefore'),
        run('columnRight', 'i-lucide-between-vertical-end', 'addColumnAfter')
      ],
      [
        run('deleteRow', 'i-lucide-rows-3', 'deleteRow'),
        run('deleteColumn', 'i-lucide-columns-3', 'deleteColumn'),
        run('deleteTable', 'i-lucide-trash-2', 'deleteTable')
      ]
    ]
  }

  /** 왼쪽 손잡이가 가리키는 문단 */
  const handleNode = ref<{ node: NodeJson, pos: number }>()
  const TURNABLE = ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock']

  const getHandleItems = (editor: Editor): DropdownMenuItem[][] => {
    const current = handleNode.value
    if (!current?.node.type) return []
    const { pos } = current
    const groups = [
      TURNABLE.includes(current.node.type)
        ? [{ label: label('turnInto'), icon: 'i-lucide-repeat-2', children: blockTypes.value }]
        : [],
      [
        { kind: 'duplicate', pos, label: label('duplicate'), icon: 'i-lucide-copy' },
        { kind: 'moveUp', pos, label: label('moveUp'), icon: 'i-lucide-arrow-up' },
        { kind: 'moveDown', pos, label: label('moveDown'), icon: 'i-lucide-arrow-down' }
      ],
      [{ kind: 'delete', pos, label: label('delete'), icon: 'i-lucide-trash-2', color: 'error' }]
    ].filter(group => group.length)
    return mapEditorItems(editor as never, groups as never, customHandlers) as DropdownMenuItem[][]
  }

  return { suggestionItems, bubbleItems, getTableItems, handleNode, getHandleItems }
}
