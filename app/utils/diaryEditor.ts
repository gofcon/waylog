import { Extension } from '@tiptap/core'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const COMMENT_RE = /<!--.*?-->/g

/** 예전 일기의 활동 표시 주석(`<!-- id:... -->`)을 화면에서만 감춤 (본문에는 그대로 남음) */
const HiddenComments = Extension.create({
  name: 'hiddenComments',
  // Enter 를 처리하는 다른 확장보다 먼저
  priority: 1000,
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        // 줄 끝에서 Enter: 감춘 주석이 다음 줄로 딸려 가지 않게 주석 뒤로 옮긴 다음 나눔
        handleKeyDown(view, event) {
          const { $from, empty } = view.state.selection
          if (event.key !== 'Enter' || !empty || event.isComposing || !$from.parent.isTextblock) return false
          const rest = $from.parent.textBetween($from.parentOffset, $from.parent.content.size)
          if (/^\s*(?:<!--.*?-->\s*)+$/.test(rest)) {
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, $from.end())))
          }
          return false
        },
        decorations(state) {
          const found: Decoration[] = []
          state.doc.descendants((node, pos) => {
            for (const match of node.text?.matchAll(COMMENT_RE) ?? []) {
              found.push(Decoration.inline(pos + match.index, pos + match.index + match[0].length, { class: 'hidden' }))
            }
          })
          return DecorationSet.create(state.doc, found)
        }
      }
    })]
  }
})

/** UEditor 기본 기능에 더하는 것: 표 · 할 일 목록 · 주석 감추기 */
export const diaryEditorExtensions = [
  TableKit.configure({ table: { resizable: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  HiddenComments
]
