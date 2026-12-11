import type { Preset, TypeDefinition } from './types.ts'

const builtins = {
  presets: [{ id: 'builtin.general', name: 'Allgemeine Untersuchung', questions: ['Welche Themen sind relevant?', 'Welche Fragen sind offen?', 'Welche Befunde und Alternativen gibt es?'] }],
  types: [['result', 'Ergebnis'], ['question', 'Frage'], ['selection', 'Selektion'], ['diagram', 'Diagramm']].map(([id, name]) => ({ id: `builtin.${id}`, name })),
}

export const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
export function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message) }

export interface DefinitionInput { presets?: unknown; types?: unknown }
export interface DefinitionIssue { kind: 'presets' | 'types'; id: unknown; source: string; reason: string }
export function resolveDefinitions(custom: DefinitionInput = {}) {
  const result: { issues: DefinitionIssue[]; presets: Map<string, Preset>; types: Map<string, TypeDefinition> } = { issues: [], presets: new Map(), types: new Map() }
  for (const kind of ['presets', 'types'] as const) {
    const index = new Map<string, Preset | TypeDefinition>(builtins[kind].map((entry) => [entry.id, structuredClone(entry)]))
    const candidates = new Map<string, { source: string; value: Preset | TypeDefinition; valid: boolean }[]>()
    const entries = custom[kind]
    for (const [i, raw] of (Array.isArray(entries) ? entries : []).entries()) {
      const entry = raw as { source?: unknown; id?: unknown; name?: unknown; questions?: unknown; description?: unknown } | null
      const source = text(entry?.source) ? entry.source : `${kind}[${i}]`
      const id = entry?.id
      if (!text(id) || id.startsWith('builtin.')) {
        result.issues.push({ kind, id, source, reason: text(id) ? 'reserviert' : 'ungültig' }); continue
      }
      const valid = text(entry?.name) && (kind === 'presets'
        ? Array.isArray(entry.questions) && entry.questions.length > 0 && entry.questions.every(text)
        : entry.description === undefined || text(entry.description))
      const value = (kind === 'presets' ? { id, name: entry?.name, questions: entry?.questions } : { id, name: entry?.name, description: entry?.description }) as Preset | TypeDefinition
      const group = candidates.get(id) ?? []
      group.push({ source, value, valid }); candidates.set(id, group)
    }
    for (const [id, group] of candidates) {
      if (group.length === 1 && group[0].valid) index.set(id, structuredClone(group[0].value))
      else for (const entry of group) result.issues.push({ kind, id, source: entry.source, reason: group.length > 1 ? 'mehrdeutig' : 'ungültig' })
    }
    if (kind === 'presets') result.presets = index as Map<string, Preset>
    else result.types = index as Map<string, TypeDefinition>
  }
  return result
}
