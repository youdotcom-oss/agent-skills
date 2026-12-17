import snapshot from '../packages/pi/models.json' with { type: 'json' }

const url = 'https://you.com/product/inference-router/models'
const prices = ['input', 'cacheRead', 'output'] as const
type Model = { id: string; cost: Record<(typeof prices)[number], number> }

// A price cell is either a plain amount or, during a promotion, "Was $X, now $Y". Compare
// against the effective ("now") price the page advertises. Whitespace is stripped so markup
// changes inside the cell do not alter the value.
const parsePrice = (cell: string): number | undefined => {
  const text = cell.replace(/\s+/g, '')
  const plain = /^\$(\d+(?:\.\d+)?)$/.exec(text)
  const promo = plain ? undefined : /^Was\$\d+(?:\.\d+)?,now\$(\d+(?:\.\d+)?)$/.exec(text)
  const raw = plain?.[1] ?? promo?.[1]
  if (raw === undefined) return undefined
  const amount = Number(raw)
  return Number.isFinite(amount) ? amount : undefined
}

// The public table is keyless. GET /v1/models requires a key and reflects that key's access.
export const catalogDrift = (html: string, models: Model[]) => {
  type Row = { href: string; cells: string[] }
  const rows: Row[] = []
  let row: Row = { href: '', cells: [] }
  let complete = false
  new HTMLRewriter()
    .on('table tbody', {
      element(body) {
        body.onEndTag(() => {
          complete = true
        })
      },
    })
    .on('table tr', {
      element() {
        row = { href: '', cells: [] }
        rows.push(row)
      },
    })
    .on('table th a', {
      element(link) {
        row.href = link.getAttribute('href') ?? ''
      },
    })
    .on('table th, table td', {
      element() {
        row.cells.push('')
      },
      text({ text }) {
        row.cells[row.cells.length - 1] += text
      },
    })
    .transform(html)

  const header = rows
    .shift()
    ?.cells.slice(0, 5)
    .map((cell) => cell.replace(/\s/g, ''))
    .join('|')
  if (!complete || !rows.length || header !== 'Model|Context|Input($/1Mtokens)|Cached($/1Mtokens)|Output($/1Mtokens)') {
    throw new Error('Missing or changed public model table; cannot compare the snapshot')
  }

  const remaining = new Map(models.map(({ id, cost }) => [id, cost]))
  if (remaining.size !== models.length) throw new Error('Duplicate model ID in packages/pi/models.json')
  const seen = new Set<string>()
  const changes: string[] = []
  for (const { href, cells } of rows) {
    const id = /^\/product\/inference-router\/models\/([a-z0-9._-]+)$/i.exec(href)?.[1]
    if (!id || seen.has(id)) throw new Error('Invalid or duplicate public model link')
    seen.add(id)
    const cost = remaining.get(id)
    if (!cost) changes.push(`Add ${id}`)
    for (const [index, field] of prices.entries()) {
      const amount = parsePrice(cells[index + 2] ?? '')
      if (amount === undefined) throw new Error(`Invalid ${field} price for ${id}`)
      if (cost && amount !== cost[field]) changes.push(`Update ${id} ${field}: ${cost[field]} -> ${amount}`)
    }
    remaining.delete(id)
  }
  for (const id of remaining.keys()) changes.push(`Remove ${id}`)
  return changes
}

if (import.meta.main) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) })
  if (response.status !== 200) throw new Error(`Fetching ${url} failed: HTTP ${response.status}`)
  const changes = catalogDrift(await response.text(), snapshot)
  if (changes.length) {
    console.error(`Review packages/pi/models.json against ${url} (USD per 1M tokens):\n${changes.join('\n')}`)
    process.exitCode = 1
  } else {
    console.log(`All ${snapshot.length} Pi model IDs and prices match ${url}`)
  }
}
