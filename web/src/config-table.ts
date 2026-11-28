import { html } from 'lit'
import type { TemplateResult } from 'lit'
import type { CellComponent, ColumnDefinition, Tabulator } from 'tabulator-tables'

import type { Cell, Row } from './api.ts'
import { gridColumn, gridKey } from './table.ts'
import { PageElement } from './ui.ts'

const numeric = new Set(['level', 'inj_vol', 'col', 'position_start', 'position_end'])
const enumOptions: Record<string, string[]> = {
  queue_type: ['Vial', 'Plate'],
  polarity: ['pos', 'neg']
}

export class ConfigTable extends PageElement {
  static override properties = { label: {type: String}, rows: {attribute: false}, fields: {attribute: false}, disabled: {type: Boolean} }

  label = ''
  rows!: Row[]
  fields!: string[]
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

  private indexed (row: Row): Row {
    const id = this.nextKey++
    this.draft.set(id, row)
    return { ...row, [gridKey]: id }
  }

  private editableColumn (field: string): ColumnDefinition {
    const base = { ...gridColumn(field), editable: () => !this.disabled }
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
    return html`<div class="result-bar table-header">
      <h3>${this.label}</h3>
      <div class="button-row">
        <span class="muted">${this.rows.length} rows</span>
        <button type="button" ?disabled=${!this.grid || this.disabled} @click=${() => { void this.add() }}>Add row</button>
      </div>
    </div>
    <qg-table .rows=${this.gridRows} .columns=${this.columns} .label=${this.label}
      @grid-ready=${(event: CustomEvent<Tabulator>) => { this.grid = event.detail; this.requestUpdate() }}
      @grid-edit=${(event: CustomEvent<CellComponent>) => this.edit(event.detail)}></qg-table>
    <p class="grid-help muted">Click a cell to edit. Use the column headers to sort or filter.</p>
    ${this.error ? html`<p class="notice error" role="alert">${this.error}</p>` : ''}`
  }
}

customElements.define('qg-config-table', ConfigTable)
