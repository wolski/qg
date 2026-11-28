import { html, nothing } from 'lit'
import type { TemplateResult } from 'lit'
import { repeat } from 'lit/directives/repeat.js'

import type { Row } from './api.ts'
import { display, pager, PageElement } from './ui.ts'

export interface Sample {
  key: number
  included: boolean
  position: number
  values: Row
}

export class SampleTable extends PageElement {
  static override properties = {
    rows: {attribute: false}, suffix: {type: String}, portal: {type: Boolean}, page: {state: true}, editing: {state: true}
  }
  rows: Sample[] = []
  suffix = 'none'
  portal = false
  private page = 0
  private editing = false

  private changed (): void {
    this.dispatchEvent(new CustomEvent('samples-change', { bubbles: true }))
    this.requestUpdate()
  }

  private edit (sample: Sample, column: string, value: string): void {
    if (column === 'order') sample.position = Number(value)
    else sample.values[column] = value === '' && column !== 'sample_name' ? null : value
    this.changed()
  }

  protected override render (): TemplateResult {
    const rows = this.editing ? this.rows.filter(sample => sample.included) : this.rows
    const columns = ['sample_name', ...Object.keys(this.rows[0]?.values ?? {}).filter(key => key !== 'sample_name')]
    const size = 25
    const page = Math.min(this.page, Math.max(0, Math.ceil(rows.length / size) - 1))
    return html`<div class="button-row">
      <button aria-pressed=${!this.editing} @click=${() => { this.editing = false; this.page = 0 }}>Sample selection</button>
      <button aria-pressed=${this.editing} @click=${() => { this.editing = true; this.page = 0 }}>Sample editor</button>
    </div>
    ${rows.length === 0 ? html`<p class="muted">No samples selected.</p>` : html`<div class="table-wrap"><table>
      <thead><tr><th scope="col">${this.editing ? 'Order' : html`
        <input type="checkbox" aria-label="Include all samples" .checked=${rows.every(row => row.included)}
          @change=${(event: Event) => {
            for (const row of rows) row.included = (event.currentTarget as HTMLInputElement).checked
            this.changed()
          }}>`}</th>${columns.map(key => html`<th scope="col">${key}</th>`)}</tr></thead>
      <tbody>${repeat(rows.slice(page * size, (page + 1) * size), sample => sample.key, sample => html`<tr>
        <td>${this.editing ? html`<input type="number" aria-label="Order for ${sample.values.sample_name}"
          .value=${String(sample.position)} @change=${(event: Event) => this.edit(sample, 'order', (event.currentTarget as HTMLInputElement).value)}>`
          : html`<input type="checkbox" aria-label="Include ${sample.values.sample_name}" .checked=${sample.included}
            @change=${(event: Event) => {
              sample.included = (event.currentTarget as HTMLInputElement).checked
              this.changed()
            }}>`}
        </td>${columns.map(column => this.cell(sample, column))}
      </tr>`)}</tbody>
    </table></div>${pager(page, size, rows.length, next => { this.page = next })}`}`
  }

  private cell (sample: Sample, column: string): TemplateResult {
    const value = display(sample.values[column])
    const suffix = column === 'sample_name' && this.suffix !== 'none' ? `_${this.suffix}` : ''
    const locked = this.portal && ['sample_id', 'container_id', 'plate_id', 'grid_position'].includes(column)
    if (!this.editing || locked) return html`<td>${value}${suffix}</td>`
    return html`<td><input aria-label="${column} for row ${sample.key + 1}" .value=${value}
      @change=${(event: Event) => this.edit(sample, column, (event.currentTarget as HTMLInputElement).value)}>
      ${suffix ? html`<small>${suffix}</small>` : nothing}</td>`
  }
}

customElements.define('qg-sample-table', SampleTable)
