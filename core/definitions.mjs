const builtins = {
  presets: [{ id: 'builtin.general', name: 'Allgemeine Untersuchung', questions: ['Welche Themen sind relevant?', 'Welche Fragen sind offen?', 'Welche Befunde und Alternativen gibt es?'] }],
  types: [['result', 'Ergebnis'], ['question', 'Frage'], ['selection', 'Selektion'], ['diagram', 'Diagramm']].map(([id, name]) => ({ id: `builtin.${id}`, name })),
}

export const text = (value) => typeof value === 'string' && value.trim().length > 0
export function check(condition, message) { if (!condition) throw new Error(message) }

export function resolveDefinitions(custom = {}) {
  const result = { issues: [] }
  for (const kind of Object.keys(builtins)) {
    const index = new Map(builtins[kind].map((entry) => [entry.id, structuredClone(entry)]))
    const candidates = new Map()
    for (const [i, entry] of (Array.isArray(custom[kind]) ? custom[kind] : []).entries()) {
      const source = text(entry?.source) ? entry.source : `${kind}[${i}]`
      const id = entry?.id
      if (!text(id) || id.startsWith('builtin.')) {
        result.issues.push({ kind, id, source, reason: text(id) ? 'reserviert' : 'ungültig' }); continue
      }
      const valid = text(entry.name) && (kind === 'presets'
        ? Array.isArray(entry.questions) && entry.questions.length > 0 && entry.questions.every(text)
        : entry.description === undefined || text(entry.description))
      const value = kind === 'presets' ? { id, name: entry.name, questions: entry.questions } : { id, name: entry.name, description: entry.description }
      const group = candidates.get(id) ?? []
      group.push({ source, value, valid }); candidates.set(id, group)
    }
    for (const [id, group] of candidates) {
      if (group.length === 1 && group[0].valid) index.set(id, structuredClone(group[0].value))
      else for (const entry of group) result.issues.push({ kind, id, source: entry.source, reason: group.length > 1 ? 'mehrdeutig' : 'ungültig' })
    }
    result[kind] = index
  }
  return result
}
