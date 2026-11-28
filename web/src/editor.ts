import { html, nothing } from 'lit'
import type { TemplateResult } from 'lit'

import { get, message, post } from './api.ts'
import type { Cell, EditorBootstrap, Row } from './api.ts'
import { cascade, choiceLabels, combinationKeys } from './choices.ts'
import type { Selection } from './choices.ts'
import { alert, display, PageElement, pager, select, tabBar, textField } from './ui.ts'

const sections = [
  'Overview', 'Queue Patterns', 'Samples', 'QC Layouts Well', 'QC Layouts Tip', 'Instrument Config',
  'Tech Area Defaults', 'Formatting', 'Position', 'Methods', 'All Combinations'
]
const numeric = new Set(['level', 'inj_vol', 'col', 'position_start', 'position_end'])

function properties (data: object | undefined): Row[] {
  return Object.entries(data ?? {}).map(([key, value]) => ({
    Property: key.replaceAll('_', ' '),
    Value: Array.isArray(value) ? value.join(', ') : String(value)
  }))
}

export class ConfigEditor extends PageElement {
  static override properties = { data: {attribute: false} }
  data!: EditorBootstrap
  private section = sections[0]
  private choice: Selection = {}
  private instrument = ''
  private description = ''
  private saving = false
  private dirty = false
  private error = ''
  private result = ''
  private mergeRequest = ''
  private page = 0

  private changed (): void {
    this.dirty = true
    this.result = ''
    this.error = ''
    this.mergeRequest = ''
    this.requestUpdate()
  }

  private chooseSection (section: string): void {
    this.section = section
    this.page = 0
    this.requestUpdate()
  }

  private async action (name: 'validate' | 'save' | 'review' | 'reload'): Promise<void> {
    if (this.saving) return
    if (name === 'reload' && this.dirty && !window.confirm('Reload the configuration and discard your unsaved edits?')) return
    this.saving = true
    this.result = ''
    this.error = ''
    this.mergeRequest = ''
    this.requestUpdate()
    try {
      if (name === 'reload') {
        this.data = await get<EditorBootstrap>('api/bootstrap')
        this.dirty = false
        this.page = 0
        this.result = 'Reloaded the current configuration.'
      } else {
        const result = await post<{ message: string, revision?: string, url?: string }>(`api/editor/${name}`, {
          revision: this.data.revision, tables: this.data.tables, toml: this.data.toml,
          methods: this.data.methods, description: this.description
        })
        if (result.revision) {
          this.data.revision = result.revision
          this.dirty = false
        }
        this.result = result.message
        this.mergeRequest = result.url ?? ''
      }
    } catch (error) {
      this.error = message(error)
    } finally {
      this.saving = false
      this.requestUpdate()
    }
  }

  private toml (key: string, label: string): TemplateResult {
    return html`<label class="control editor-text">${label}
      <textarea spellcheck="false" rows="18" .value=${this.data.toml[key] ?? ''} @input=${(event: Event) => {
        this.data.toml[key] = (event.currentTarget as HTMLTextAreaElement).value
        this.changed()
      }}></textarea>
    </label>`
  }

  private table (label: string, rows: Row[], columns: string[]): TemplateResult {
    const size = 15
    const page = Math.min(this.page, Math.max(0, Math.ceil(rows.length / size) - 1))
    return html`<div class="result-bar table-header"><h3>${label}</h3><button @click=${() => {
      rows.push(Object.fromEntries(columns.map(key => [key, null])))
      this.page = Math.floor((rows.length - 1) / size)
      this.changed()
    }}>Add row</button></div>
    <div class="table-wrap"><table class="editor-table"><thead><tr>
      ${columns.map(key => html`<th scope="col">${key}</th>`)}<th scope="col">Actions</th>
    </tr></thead><tbody>${rows.slice(page * size, (page + 1) * size).map((row, index) => html`<tr>
      ${columns.map(key => html`<td><input aria-label="${key}, row ${page * size + index + 1}" .value=${display(row[key])}
        @change=${(event: Event) => {
          const value = (event.currentTarget as HTMLInputElement).value
          const typed: Cell = value === '' ? null : numeric.has(key) && Number.isFinite(Number(value)) ? Number(value) : value
          row[key] = typed
          this.changed()
        }}></td>`)}
      <td><button class="plain" aria-label="Delete row ${page * size + index + 1}" @click=${() => {
        rows.splice(page * size + index, 1)
        this.changed()
      }}>Delete</button></td>
    </tr>`)}</tbody></table></div>
    ${rows.length ? nothing : html`<p class="muted">No entries.</p>`}
    ${pager(page, size, rows.length, next => { this.page = next; this.requestUpdate() })}`
  }

  private dataTable (key: string, label: string): TemplateResult {
    return this.table(label, this.data.tables[key], this.data.table_columns[key])
  }

  private methods (): TemplateResult {
    const configured = this.data.tables.instruments
      .filter(row => row.tech_area && row.instrument).map(row => `${row.tech_area}/${row.instrument}`)
    const options = [...new Set([...this.data.method_options, ...configured])].sort()
    const current = options.includes(this.instrument) ? this.instrument : options[0] ?? ''
    const rows = this.data.methods[current]
    return html`${select('Technology and instrument', current, options, value => {
      this.instrument = value; this.page = 0; this.requestUpdate()
    })}
    ${rows ? this.table('Acquisition methods', rows, this.data.method_columns) : current
      ? html`<button @click=${() => { this.data.methods[current] = []; this.changed() }}>Create methods table</button>` : nothing}`
  }

  private overview (): TemplateResult {
    const all = this.data.overview.filter(row => row.pattern_name && row.qc_layout_name)
    const choices = cascade(all, this.choice, ['Vial', 'Plate'])
    const combo = choices.active
    const qc = combo ? [
      ...this.data.tables.qc_layouts_well, ...this.data.tables.qc_layouts_tip
    ].filter(row => row.tech_area === combo.tech_area && row.qc_layout_name === combo.qc_layout_name &&
      row.plate_layout === combo.plate_layout) : []
    const methods = combo ? this.data.methods[`${combo.tech_area}/${combo.instrument}`] ?? [] : []
    const sampler = combo && this.data.settings.samplers[combo.sampler]
    const pattern = combo && this.data.settings.patterns[combo.tech_area]?.[combo.pattern_name]
    return html`<div class="filters">${combinationKeys.map(key =>
      select(choiceLabels[key], choices.selection[key] ?? '', choices.options[key], value => {
        this.choice = { ...choices.selection, [key]: value }
        this.requestUpdate()
      }))}</div>
    ${combo ? html`<div class="source-grid">
      <div><h3>Sampler</h3><qg-table .rows=${properties(sampler)}></qg-table></div>
      <div><h3>Queue pattern</h3><qg-table .rows=${properties(pattern)}></qg-table></div>
    </div>
    <p>Output format · <strong>${combo.output_format}</strong> · Default pattern · <strong>${combo.default_pattern}</strong></p>
    <h3>QC positions</h3>${qc.length ? html`<qg-table .rows=${qc}></qg-table>` : html`<p class="muted">No positions in this layout.</p>`}
    <h3>Methods</h3>${methods.length ? html`<qg-table .rows=${methods}></qg-table>` : html`<p class="muted">No methods configured.</p>`}
    ` : html`<p class="muted">No matching combination.</p>`}`
  }

  private content (): TemplateResult {
    switch (this.section) {
      case 'Overview': return this.overview()
      case 'Queue Patterns': return this.toml('queue_patterns', 'Queue patterns TOML')
      case 'Samples': return this.dataTable('samples', 'Sample types')
      case 'QC Layouts Well': return this.dataTable('qc_layouts_well', 'Well-plate QC positions')
      case 'QC Layouts Tip': return this.dataTable('qc_layouts_tip', 'Tip-plate QC positions')
      case 'Instrument Config': return this.dataTable('instrument_configs', 'Instrument and sampler defaults')
      case 'Tech Area Defaults': return this.toml('tech_area_defaults', 'Technology defaults TOML')
      case 'Formatting': return html`${this.dataTable('instruments', 'Instrument files and paths')}
        ${this.toml('output_formats', 'Output formats TOML')}`
      case 'Position': return html`${this.dataTable('sampler_plate_layouts', 'Sampler and plate layouts')}
        ${this.toml('samplers', 'Samplers TOML')}${this.toml('plate_layouts', 'Plate layouts TOML')}`
      case 'Methods': return this.methods()
      default: return html`<p class="muted">${this.data.overview.length} configurations</p>
        <qg-table .rows=${this.data.overview}></qg-table>`
    }
  }

  protected override render (): TemplateResult {
    const mode = this.data.editor_mode
    const label = mode === 'preview' ? 'Preview mode' : mode === 'save' ? 'Save mode' : 'GitLab review'
    return html`<header class="masthead"><div class="brand"><strong>qg</strong><span>Configuration Editor</span></div>
      <span class="session">${label}${this.data.login ? ` · ${this.data.login}` : ''}</span>
    </header>
    <main class="editor-workspace">
      <section class="panel output">
        ${tabBar(sections, this.section, section => this.chooseSection(section))}
        <fieldset class="view editor-fields" ?disabled=${this.saving}>
          <h2>${this.section}</h2>${this.content()}
        </fieldset>
      </section>
      <section class="panel editor-actions">
        ${mode === 'review' && !this.data.review_error ? textField('Change description', this.description, value => {
          this.description = value
          this.requestUpdate()
        }, {disabled: this.saving}) : nothing}
        ${this.data.review_error ? html`<p class="notice">GitLab review is unavailable. ${this.data.review_error}</p>` : nothing}
        <div class="button-row">
          <button ?disabled=${this.saving} @click=${() => { void this.action('reload') }}>Reload original</button>
          <button class=${mode === 'preview' ? 'primary' : ''} ?disabled=${this.saving}
            @click=${() => { void this.action('validate') }}>Validate</button>
          ${mode === 'save' ? html`<button class="primary" ?disabled=${this.saving} @click=${() => { void this.action('save') }}>
            Save all</button>` : nothing}
          ${mode === 'review' && !this.data.review_error ? html`<button class="primary" ?disabled=${this.saving || !this.description.trim()}
            @click=${() => { void this.action('review') }}>Submit for review</button>` : nothing}
        </div>
        ${mode === 'preview' ? html`<p class="muted">Preview edits are kept in this browser tab.</p>` : nothing}
        ${this.saving ? html`<p role="status">Working…</p>` : nothing}
        ${alert(this.error)}
        ${this.result ? html`<p class="notice success" role="status">${this.result}
          ${this.mergeRequest ? html`<a href=${this.mergeRequest} target="_blank" rel="noopener">Open merge request</a>` : nothing}</p>` : nothing}
      </section>
    </main>`
  }
}

customElements.define('qg-editor', ConfigEditor)
