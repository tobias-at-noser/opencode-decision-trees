import { Plugin } from '@opencode/plugin/tui'
import { pathTo } from '../core/changes.ts'
import { TreeRpc } from './rpc.ts'
import type { TreeCall, TreeInput, TreeInvoke, TreeResult } from './rpc.ts'

type Project = TreeResult<'project'>
// A rebase preview may come from persisted data, whose ID is a plain string.
type Preview = { id: string }
const productName = 'Sessionbaum'

// Render untrusted tree data as plain text, including escaping terminal controls.
const safe = (value: unknown) => String(value ?? '').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
const line = (value: unknown) => safe(value).replace(/\n/g, '\\u000a')
const operationLabels = { create: 'Hinzufügen', edit: 'Bearbeiten', move: 'Verschieben', prune: 'Entfernen' }

function reviewChoices(project: Project) {
  const nodes = new Map([...project.nodes, ...project.provisionalNodes].map(node => [node.id, node]))
  const choices = project.proposals.filter(p => p.status === 'open' || p.status === 'conflict').map(p => {
    const anchor = nodes.get(p.anchorId)
    const title = anchor ? pathTo(nodes, anchor.id).map(node => line(node.title)).join(' / ') : 'Anker fehlt'
    const blocked = !anchor ? 'Der Ankerknoten ist nicht mehr verfügbar.'
      : anchor.provisional ? 'Der Ankerknoten ist vorläufig. Prüfe zuerst den Vorschlag, der ihn anlegt.' : null
    const operations = [...new Set(p.operations.map(op => operationLabels[op.kind]))].join(', ')
    const status = p.status === 'conflict' ? 'Konflikt' : 'Offen'
    const availability = !anchor ? ' · Anker fehlt' : anchor.provisional ? ' · Vorläufiger Anker' : ''
    return { value: p.id, title, description: `${status}${availability} · ${operations}`, blocked }
  })
  const totals = new Map<string, number>()
  const indices = new Map<string, number>()
  for (const { title } of choices) totals.set(title, (totals.get(title) ?? 0) + 1)
  return choices.map(choice => {
    const { title } = choice
    if (totals.get(title) === 1) return choice
    const index = (indices.get(title) ?? 0) + 1
    indices.set(title, index)
    return { ...choice, title: `${index}. ${title}` }
  })
}

function projection(project: Project) {
  const lines = [`Revision ${line(project.revision)}`]
  const nodes = [...(project.nodes ?? []), ...(project.provisionalNodes ?? [])]
  const visit = (parent: string | null, depth: number, seen: Set<string>) => {
    for (const node of nodes.filter(item => item.parentId === parent)) {
      if (seen.has(node.id)) continue
      seen.add(node.id)
      lines.push(`${'  '.repeat(depth)}${line(node.title)} [${line(node.status)}] (${line(node.id)})${node.provisional ? ` · vorläufig, Vorschlag ${line(node.proposalId)}` : ''}${node.missingType ? ` · Typ fehlt: ${line(node.typeId)}` : ''}`)
      visit(node.id, depth + 1, seen)
    }
  }
  visit(null, 0, new Set())
  for (const p of project.proposals ?? []) lines.push(`Vorschlag ${line(p.id)} [${line(p.status)}]${p.provisional ? ' · vorläufiger Anker' : ''}${p.anchorUnavailable ? ' · Anker fehlt' : ''}${p.missingTypeIds?.length ? ` · Typ fehlt: ${line(p.missingTypeIds.join(', '))}` : ''}${p.conflicts?.length ? ` · Konflikte: ${line(JSON.stringify(p.conflicts))}` : ''}`)
  for (const s of project.sessions ?? []) if (s.missingPreset) lines.push(`Arbeitssession ${line(s.sessionId)} · Preset fehlt: ${line(s.presetId)}`)
  for (const issue of project.issues ?? []) lines.push(`Definition: ${line(JSON.stringify(issue))}`)
  return lines.join('\n')
}

export default Plugin.define({
  id: 'session-tree.tui',
  setup(context) {
    const dialog = context.ui.dialog
    const invoke: TreeInvoke = async <A extends TreeCall>(...args: A): Promise<TreeResult<A[0]>> => {
      const [action, data] = args
      // A shared server can have a different default directory than this TUI.
      const location = context.location ?? context.data.location.default()
      const result = await context.client.rpc(TreeRpc).invoke({ action, data: JSON.stringify(data) }, { location }) as { data: string }
      return JSON.parse(result.data) as TreeResult<A[0]>
    }
    const prompt = async (title: string, description = '') => dialog.prompt({ title, description })
    const session = () => {
      const route = context.ui.router.current()
      if (route.type !== 'session') throw new Error('Bitte zuerst eine OpenCode-Session öffnen.')
      return route.sessionID
    }
    const show = (title: string, data: unknown) => dialog.alert({ title, message: safe(JSON.stringify(data, null, 2)) })
    async function run() {
      try {
        const action = await dialog.select({ title: productName, options: [
          ['project', 'Baum anzeigen (schreibgeschützt)'], ['root', 'Wurzel anlegen'], ['bind', 'Aktuelle Session an Knoten binden'],
          ['sessions', 'Arbeitssessions eines Knotens anzeigen'], ['preset', 'Preset für aktuelle Session wählen'],
          ['review', 'Vorschlag prüfen und ggf. annehmen'], ['reject', 'Vorschlag ablehnen'], ['revise', 'Vorschlag ändern'],
          ['consolidate', 'Vorschläge verdichten'], ['edit', 'Inhalt ausdrücklich speichern'], ['undo', 'Annahme zurücknehmen'], ['export', 'Markdown einmalig ausgeben'],
        ].map(([value, title]) => ({ value, title })) })
        if (!action) return
        if (action === 'project') return await dialog.alert({ title: 'Baum · schreibgeschützt', message: projection(await invoke('project', {})) })
        if (action === 'root') {
          const title = await prompt('Wurzeltitel'); if (title === undefined) return
          const body = await prompt('Wurzelbeschreibung'); if (body === undefined) return
          return await show('Wurzel', await invoke('root', { title, body }))
        }
        if (action === 'bind') {
          const sessionId = session(), nodeId = await prompt('Knoten-ID'); if (nodeId === undefined) return
          const presetId = await prompt('Preset-ID', 'Leer für builtin.general'); if (presetId === undefined) return
          return await show('Session gebunden', await invoke('bind', { sessionId, nodeId, presetId: presetId || 'builtin.general' }))
        }
        if (action === 'sessions') {
          const nodeId = await prompt('Knoten-ID'); if (nodeId === undefined) return
          return await show('Arbeitssessions', await invoke('sessions', { nodeId }))
        }
        if (action === 'preset') {
          const sessionId = session(), presetId = await prompt('Preset-ID'); if (presetId === undefined) return
          return await show('Preset gewählt', await invoke('preset', { sessionId, presetId }))
        }
        if (action === 'review') {
          const choices = reviewChoices(await invoke('project', {}))
          if (!choices.length) return await dialog.alert({ title: 'Keine Vorschläge zur Prüfung', message: 'In diesem Workspace gibt es keine offenen oder konflikthaften Vorschläge.' })
          const proposalId = await dialog.select({ title: 'Vorschlag auswählen', options: choices.map(({ value, title, description }) => ({ value, title, description })) })
          if (proposalId === undefined) return
          const blocked = choices.find(choice => choice.value === proposalId)?.blocked
          if (blocked) return await dialog.alert({ title: 'Vorschlag nicht prüfbar', message: blocked })
          let preview: Preview | null = await invoke('preview', { proposalId })
          while (preview) {
            if (!await dialog.confirm({ title: 'Vorschau · ausdrücklich annehmen?', message: safe(JSON.stringify(preview, null, 2)), label: { confirm: 'Annehmen', cancel: 'Abbrechen' } })) return
            const result: TreeResult<'accept'> = await invoke('accept', { previewId: preview.id })
            if (result?.status !== 'conflict') return await show('Ergebnis', result)
            await show('Konflikt · keine Änderung angenommen', { conflicts: result.conflicts, blocked: result.blocked })
            preview = result.nextPreview
          }
          return
        }
        if (action === 'export') {
          const sessionId = session(), ids = await prompt('Knoten-IDs', 'IDs durch Kommas trennen'); if (ids === undefined) return
          const preview = await invoke('exportPreview', { sessionId, nodeIds: ids.split(',').map(s => s.trim()).filter(Boolean) })
          if (!await dialog.confirm({ title: 'Ausgabevorschau · einmalig ausgeben?', message: `Ziel: aktuelle Session ${safe(sessionId)}\n${safe(preview.markdown)}`, label: { confirm: 'Ausgeben', cancel: 'Abbrechen' } })) return
          const result = await invoke('export', { sessionId, previewId: preview.id })
          return await dialog.alert({ title: 'Markdown · einmalige Ausgabe in dieser Session', message: result ? safe(result.markdown) : 'Diese Vorschau wurde bereits ausgegeben.' })
        }
        if (action === 'reject') {
          const proposalId = await prompt('Vorschlag-ID'); if (proposalId === undefined) return
          if (!await dialog.confirm({ title: 'Vorschlag ablehnen?', message: safe(proposalId) })) return
          return await show('Ergebnis', await invoke('reject', { proposalId }))
        }
        if (action === 'undo') {
          const acceptanceId = await prompt('Annahme-ID'); if (acceptanceId === undefined) return
          if (!await dialog.confirm({ title: 'Annahme zurücknehmen?', message: safe(acceptanceId) })) return
          return await show('Ergebnis', await invoke('undo', { acceptanceId }))
        }
        if (action === 'edit') {
          const nodeId = await prompt('Knoten-ID'); if (nodeId === undefined) return
          const raw = await prompt('Inhalt als JSON', '{"title":"...","body":"...","typeId":"builtin.result"}'); if (raw === undefined) return
          if (!await dialog.confirm({ title: 'Inhalt speichern?', message: safe(raw) })) return
          return await show('Ergebnis', await invoke('edit', { nodeId, fields: JSON.parse(raw) as TreeInput<'edit'>['fields'] }))
        }
        if (action === 'revise' || action === 'consolidate') {
          const ids = await prompt(action === 'revise' ? 'Vorschlag-ID' : 'Vorschlag-IDs (Komma)'); if (ids === undefined) return
          const raw = await prompt('Operationen als JSON-Array'); if (raw === undefined) return
          if (!await dialog.confirm({ title: 'Vorschlag ausdrücklich ändern?', message: safe(raw) })) return
          const operations = JSON.parse(raw) as TreeInput<'revise'>['operations']
          const result = action === 'revise'
            ? await invoke('revise', { proposalId: ids, operations })
            : await invoke('consolidate', { proposalIds: ids.split(',').map(s => s.trim()).filter(Boolean), operations })
          return await show('Ergebnis', result)
        }
      } catch (error) { await dialog.alert({ title: `${productName} · Fehler`, message: safe((error as { message?: unknown } | null | undefined)?.message ?? error) }) }
    }
    context.keymap.layer(() => ({ mode: 'global', commands: [{ id: 'session-tree.menu', title: productName, palette: true, slash: { name: 'sessionbaum' }, run }] }))
  },
})
