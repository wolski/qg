import { html } from 'lit'
import type { PropertyValues, TemplateResult } from 'lit'
import type { CellComponent, ColumnDefinition, Tabulator } from 'tabulator-tables'

import type { Cell, Row } from './api.ts'
import { editorLocations } from './editor-references.ts'
import type { References } from './editor-references.ts'
import { gridColumn, gridKey } from './table.ts'
import { display, PageElement } from './ui.ts'

const numeric = new Set(['level', 'inj_vol', 'col', 'position_start', 'position_end'])
const enumOptions: Record<string, string[]> = {
  queue_type: ['Vial', 'Plate'],
  polarity: ['pos', 'neg']
}

export class ConfigTable extends PageElement {
  static override properties = {
    label: {type: String}, rows: {attribute: false}, fields: {attribute: false},
    references: {attribute: false}, disabled: {type: Boolean}
  }

  label = ''
  rows!: Row[]
  fields!: string[]
  references: References = {}
  disabled = false

  private nextKey = 0
  private draft = new Map<number, Row>()
  private grid: Tabulator | undefined
  private gridRows: Row[] = []
  private columns: ColumnDefinition[] = []
  private source: Row[] | undefined
  private error = ''

  protected override willUpdate (): void {
    if (this.source === this.rows) return
    this.source = this.rows
    this.draft.clear()
    this.gridRows = this.rows.map(row => this.indexed(row))
    this.columns = [this.removeColumn(), ...this.fields.map(field => this.editableColumn(field))]
  }

  protected override updated (changed: PropertyValues<this>): void {
    if (changed.has('references')) {
      for (const row of this.grid?.getRows() ?? []) {
        if (!row.getElement().querySelector('.tabulator-editing')) row.reformat()
      }
    }
  }

  private indexed (row: Row): Row {
    const id = this.nextKey++
    this.draft.set(id, row)
    return { ...row, [gridKey]: id }
  }

  private editableColumn (field: string): ColumnDefinition {
    const base = { ...gridColumn(field), editable: () => !this.disabled }
    if (this.references[field]) {
      const choices = (cell: CellComponent) => this.references[field].choices(cell.getRow().getData() as Row)
      const source = editorLocations[this.references[field].source].label
      const message = (cell: CellComponent): string => {
        const options = choices(cell)
        const value = display(cell.getValue())
        if (!options) return 'Fix the prerequisite TOML to refresh choices.'
        return value && !options.includes(value) ? `Unresolved reference. Check ${source} and the preceding fields.` : ''
      }
      return {
        ...base,
        formatter: cell => {
          const text = document.createElement('span')
          text.textContent = display(cell.getValue())
          const problem = message(cell)
          cell.getElement().classList.toggle('config-reference-missing', Boolean(problem))
          if (problem) text.title = problem
          return text
        },
        tooltip: (_event, cell) => {
          const text = document.createElement('span')
          text.textContent = message(cell) || display(cell.getValue())
          return text
        },
        editor: (cell, onRendered, success, cancel) => {
          const select = document.createElement('select')
          select.setAttribute('aria-label', `Edit ${base.title}`)
          const current = display(cell.getValue())
          const options = choices(cell)
          const placeholder = !options ? 'Fix the prerequisite TOML' : options.length ? 'Choose…' : `Check ${source} first`
          select.add(new Option(!current || !options?.length ? placeholder : 'Clear selection', ''))
          for (const option of options ?? []) select.add(new Option(option, option))
          if (current && !options?.includes(current)) select.add(new Option(options ? `${current} (unresolved)` : current, current))
          select.value = current
          onRendered(() => select.focus({ preventScroll: true }))
          select.addEventListener('change', () => success(select.value))
          select.addEventListener('blur', () => cancel(current))
          select.addEventListener('keydown', event => {
            if (event.key === 'Escape') cancel(current)
          })
          return select
        }
      }
    }
    if (enumOptions[field]) {
      return { ...base, editor: 'list', editorParams: { values: enumOptions[field], autocomplete: true, listOnEmpty: true, allowEmpty: true } }
    }
    return { ...base, editor: 'input' }
  }

  private removeColumn (): ColumnDefinition {
    return {
      title: '', width: 50, frozen: true, headerSort: false, hozAlign: 'center',
      formatter: cell => {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'grid-delete'
        button.setAttribute('aria-label', 'Delete row')
        button.title = 'Delete row'
        button.textContent = '×'
        button.addEventListener('click', () => { void this.deleteRow(cell) })
        return button
      }
    }
  }

  private changed (): void {
    this.error = ''
    this.dispatchEvent(new CustomEvent('config-change', { bubbles: true }))
    this.requestUpdate()
  }

  private edit (cell: CellComponent): void {
    const row = this.draft.get(Number(cell.getRow().getIndex()))
    if (!row) return
    const field = cell.getField()
    const value = String(cell.getValue() ?? '')
    const typed: Cell = value === '' ? null : numeric.has(field) && Number.isFinite(Number(value)) ? Number(value) : value
    row[field] = typed
    cell.getRow().reformat()
    this.changed()
  }

  private async add (): Promise<void> {
    const grid = this.grid
    if (!grid || this.disabled) return
    const row = Object.fromEntries(this.fields.map(field => [field, null]))
    const record = this.indexed(row)
    try {
      grid.clearHeaderFilter()
      grid.clearSort()
      const added = await grid.addRow(record)
      this.rows.push(row)
      this.changed()
      await added.scrollTo('bottom', false)
      added.getCell(this.fields[0]).edit()
    } catch {
      this.error = 'The table could not show the new row.'
      this.requestUpdate()
    }
  }

  private async deleteRow (cell: CellComponent): Promise<void> {
    if (this.disabled) return
    const row = cell.getRow()
    const id = Number(row.getIndex())
    const draft = this.draft.get(id)
    if (!draft) return
    await row.delete()
    this.rows.splice(this.rows.indexOf(draft), 1)
    this.draft.delete(id)
    this.changed()
  }

  protected override render (): TemplateResult {
    return html`<div class="button-row config-table-toolbar">
      <span class="muted">${this.rows.length} rows</span>
      <button type="button" ?disabled=${!this.grid || this.disabled} @click=${() => { void this.add() }}>Add row</button>
    </div>
    <qg-table .rows=${this.gridRows} .columns=${this.columns} .label=${this.label}
      @grid-ready=${(event: CustomEvent<Tabulator>) => { this.grid = event.detail; this.requestUpdate() }}
      @grid-edit=${(event: CustomEvent<CellComponent>) => this.edit(event.detail)}></qg-table>
    ${this.error ? html`<p class="notice error" role="alert">${this.error}</p>` : ''}`
  }
}

customElements.define('qg-config-table', ConfigTable)
