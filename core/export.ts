export function sourceHint(expected: string[], current: string[] | null | undefined): string | null {
  if (!current || !expected.every((id, index) => current[index] === id)) return 'Die OpenCode-Nachrichten, auf denen dieses Ergebnis beruht, sind nicht mehr verfügbar. Du kannst das Ergebnis deshalb nicht mit den ursprünglichen Nachrichten abgleichen.'
  if (current.length > expected.length) return 'Die ursprünglichen Nachrichten sind weiterhin verfügbar. Neuere Nachrichten aus der Session sind in diesem Ergebnis noch nicht berücksichtigt.'
  return null
}

// Titles and bodies are data, not renderer directives, links, or raw HTML.
const plain = (s: string) => s.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '')
export function markdownExport(payload: { title: string; body: string; notes: string[] }[]) {
  return payload.map(({ title, body, notes }) => {
    const heading = plain(title).replace(/\s+/g, ' ').replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^_`{|}~-]/g, '\\$&')
    const content = plain(body)
    let width = 3
    for (const [ticks] of content.matchAll(/`+/g)) width = Math.max(width, ticks.length + 1)
    const fence = '`'.repeat(width)
    return `## ${heading}\n\n${fence}text\n${content}\n${fence}${notes.length ? `\n\n${notes.join('\n\n')}` : ''}`
  }).join('\n\n') + '\n'
}
