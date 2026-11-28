import { LitElement, html, nothing } from 'lit'
import type { TemplateResult } from 'lit'
import { live } from 'lit/directives/live.js'
import { repeat } from 'lit/directives/repeat.js'

import type { Cell, Row } from './api.ts'

export class PageElement extends LitElement {
  protected override createRenderRoot (): HTMLElement {
    return this
  }
}

export function select (
  label: string, value: string, options: readonly string[], update: (value: string) => void,
  settings: { empty?: string, disabled?: boolean } = {}
): TemplateResult {
  return html`<label class="control">${label}
    <select aria-label=${label} ?disabled=${settings.disabled || options.length === 0}
      @change=${(event: Event) => update((event.currentTarget as HTMLSelectElement).value)}>
      ${settings.empty === undefined ? nothing : html`<option value="" .selected=${live(value === '')}>${settings.empty}</option>`}
      ${repeat(options, option => option, option =>
        html`<option .value=${option} .selected=${live(option === value)}>${option || 'None'}</option>`)}
    </select>
  </label>`
}

export function textField (
  label: string, value: string, update: (value: string) => void,
  settings: { type?: string, placeholder?: string, disabled?: boolean } = {}
): TemplateResult {
  return html`<label class="control">${label}
    <input aria-label=${label} type=${settings.type ?? 'text'} .value=${value} placeholder=${settings.placeholder ?? ''}
      ?disabled=${settings.disabled ?? false}
      @input=${(event: Event) => update((event.currentTarget as HTMLInputElement).value)}>
  </label>`
}

export function alert (error: string): TemplateResult | typeof nothing {
  return error ? html`<p class="notice error" role="alert">${error}</p>` : nothing
}

export function display (value: Cell | undefined): string {
  return value == null ? '' : String(value)
}

export function tabBar (options: readonly string[], active: string, choose: (value: string) => void): TemplateResult {
  return html`<nav class="tabs" aria-label="Views">${options.map(tab =>
    html`<button type="button" aria-current=${tab === active ? 'page' : 'false'}
      @click=${() => choose(tab)}>${tab}</button>`)}
  </nav>`
}

export class ReadTable extends PageElement {
  static override properties = { rows: {attribute: false}, columns: {attribute: false}, page: {state: true} }
  rows: Row[] = []
  columns: string[] = []
  private page = 0

  protected override render (): TemplateResult | typeof nothing {
    const columns = this.columns.length ? this.columns : Object.keys(this.rows[0] ?? {})
    if (!columns.length || !this.rows.length) return nothing
    const size = 25
    const page = Math.min(this.page, Math.ceil(this.rows.length / size) - 1)
    return html`<div class="table-wrap"><table>
      <thead><tr>${columns.map(key => html`<th scope="col">${key}</th>`)}</tr></thead>
      <tbody>${this.rows.slice(page * size, (page + 1) * size).map(row => html`<tr>
        ${columns.map(key => html`<td>${display(row[key])}</td>`)}</tr>`)}</tbody>
    </table></div>${pager(page, size, this.rows.length, next => { this.page = next })}`
  }
}

export function pager (page: number, size: number, total: number, update: (page: number) => void): TemplateResult | typeof nothing {
  if (total <= size) return nothing
  return html`<div class="pager">
    <button type="button" ?disabled=${page === 0} @click=${() => update(page - 1)}>Previous</button>
    <span>${page * size + 1}–${Math.min((page + 1) * size, total)} of ${total}</span>
    <button type="button" ?disabled=${(page + 1) * size >= total} @click=${() => update(page + 1)}>Next</button>
  </div>`
}

customElements.define('qg-table', ReadTable)
