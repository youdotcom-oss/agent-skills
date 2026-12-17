import { describe, expect, test } from 'bun:test'
import { catalogDrift } from '../check-pi-models.ts'

const page = (rows: string) => `
  <a href="/product/inference-router/models/featured">Featured</a>
  <table><thead><tr><th>Model</th><th>Context</th>
    <th>Input<span>($/1M tokens)</span></th><th>Cached<span>($/1M tokens)</span></th><th>Output<span>($/1M tokens)</span></th>
  </tr></thead><tbody>${rows}</tbody></table>`
const row = (id: string) => `<tr><th><a href="/product/inference-router/models/${id}">Model</a></th>
  <td>1M</td><td>$0.00</td><td>$0.015</td><td>$1.00</td></tr>`
const model = { id: 'demo-1.0', cost: { input: 0, cacheRead: 0.015, output: 1 } }

describe('Pi public model catalog', () => {
  test('compares IDs and prices from the table only, including zero and fractional prices', () => {
    expect(catalogDrift(page(row(model.id)), [model])).toEqual([])
    const html = page(row('new') + row(model.id).replace('$0.015', '$0.025'))
    expect(catalogDrift(html, [model, { ...model, id: 'retired' }])).toEqual([
      'Add new',
      'Update demo-1.0 cacheRead: 0.015 -> 0.025',
      'Remove retired',
    ])
  })

  test('reads the effective price from a promotional "Was ..., now ..." cell', () => {
    const promo = page(row(model.id).replace('$0.015', 'Was $0.025, now $0.015'))
    expect(catalogDrift(promo, [model])).toEqual([])
    expect(catalogDrift(promo, [{ ...model, cost: { input: 0, cacheRead: 0.025, output: 1 } }])).toEqual([
      'Update demo-1.0 cacheRead: 0.025 -> 0.015',
    ])
  })

  test.each([
    ['missing', '<html>Unavailable</html>'],
    ['empty', page('')],
    ['truncated', page(row(model.id)).split('</tbody>')[0] ?? ''],
    ['duplicate', page(row(model.id) + row(model.id))],
    ['renamed columns', page(row(model.id)).replace('Cached', 'Output')],
    ['invalid price', page(row(model.id)).replace('$0.00', 'N/A')],
    ['overflowing price', page(row(model.id)).replace('$0.00', `$${'9'.repeat(400)}`)],
    ['invalid discounted price', page(row(model.id)).replace('$0.015', 'Was $0.025, now N/A')],
    ['invalid link', page(row('../other'))],
  ])('rejects malformed catalog data (%s) instead of reporting drift', (_name, html) => {
    expect(() => catalogDrift(html, [model])).toThrow()
  })
})
