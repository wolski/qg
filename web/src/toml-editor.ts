import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { classHighlighter } from '@lezer/highlight'
import { html } from 'lit'
import type { PropertyValues, TemplateResult } from 'lit'

import { PageElement } from './ui.ts'

const tomlLanguage = StreamLanguage.define(toml)

class TomlEditor extends PageElement {
  static override properties = {
    label: { type: String }, value: { type: String }, locked: { type: Boolean }
  }

  label = 'TOML'
  value = ''
  locked = false

  private view: EditorView | undefined
  private readonly readOnly = new Compartment()

  override connectedCallback (): void {
    super.connectedCallback()
    this.requestUpdate()
  }

  override disconnectedCallback (): void {
    this.view?.destroy()
    this.view = undefined
    super.disconnectedCallback()
  }

  protected override updated (changed: PropertyValues<this>): void {
    if (!this.view) {
      this.view = new EditorView({
        parent: this.querySelector<HTMLElement>('.toml-editor-host')!,
        state: this.editorState()
      })
      return
    }

    if (changed.has('label') || (changed.has('value') && this.view.state.doc.toString() !== this.value)) {
      this.view.setState(this.editorState())
    } else if (changed.has('locked')) {
      this.view.dispatch({ effects: this.readOnly.reconfigure(EditorState.readOnly.of(this.locked)) })
    }
  }

  private editorState (): EditorState {
    return EditorState.create({
      doc: this.value,
      extensions: [
        tomlLanguage,
        syntaxHighlighting(classHighlighter),
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        EditorView.lineWrapping,
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        this.readOnly.of(EditorState.readOnly.of(this.locked)),
        EditorView.contentAttributes.of({
          'aria-label': this.label,
          spellcheck: 'false',
          autocorrect: 'off',
          autocapitalize: 'off'
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            this.value = update.state.doc.toString()
            this.dispatchEvent(new CustomEvent<string>('toml-input', { detail: this.value }))
          }
        })
      ]
    })
  }

  protected override render (): TemplateResult {
    return html`<span class="toml-editor-label">${this.label}</span>
      <div class="toml-editor-host"></div>`
  }
}

customElements.define('qg-toml-editor', TomlEditor)
