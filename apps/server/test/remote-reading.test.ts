import type { CompanyReader } from '@octo/infrastructure'
import { describe, expect, it } from 'vitest'
import { type PublishingServer, publishCompany } from '../src/remote-reading.ts'

function setup(managers: Array<{ code: string; email: string }>) {
  const calls: string[] = []
  const server: PublishingServer = {
    projects: async () => [
      { id: 'aurora', codes: ['PRJ000101', 'PRJ000102'] },
      { id: 'senza-codici', codes: [] },
    ],
    owners: async (id, owners) => {
      calls.push(`owners ${id} ${owners.join(',')}`)
    },
    orders: async (id, orders) => {
      calls.push(`orders ${id} ${orders.map((order) => order.code).join(',')}`)
    },
    timesheets: async (id, month, rows, whole) => {
      calls.push(`timesheets ${id} ${month} ${rows.length} ${whole ? 'whole' : 'running'}`)
    },
    economics: async (id, period, codes) => {
      calls.push(`economics ${id} ${period} ${codes.map((code) => code.code).join(',')}`)
    },
    open: async (id, acquisition, input) => {
      calls.push(`open ${id} ${acquisition} ${input.period}`)
    },
    upload: async (_id, _acquisition, part) => {
      calls.push(`upload ${part.path}`)
    },
    confirm: async (_id, _acquisition, parts) => {
      calls.push(`confirm ${parts.length}`)
    },
  }
  const read: string[] = []
  const warehouse: CompanyReader = {
    managers: async () => managers,
    economics: async (codes, owner) => {
      read.push(`economics ${codes.join(',')} as ${owner}`)
      return codes.map((code) => ({ code, name: '', ordered: 1, invoiced: 0, recognized: 0 }))
    },
    orders: async (codes) =>
      codes.map((code) => ({
        code,
        description: '',
        ordered: 1,
        kind: null,
        startMonth: null,
        invoiced: 0,
        recognized: 0,
      })),
    timesheets: async (_codes, _owner, period) => [{ timesheetdate: period.from }],
    files: async (codes, owner) => {
      read.push(`files ${codes.join(',')} as ${owner}`)
      return [{ path: 'fonti/ordini.md', content: 'ordini' }]
    },
  }
  return { server, warehouse, calls, read }
}

describe('the remote reader of the company system', () => {
  it('says who owns a project and reads nothing more when the warehouse names nobody', async () => {
    const { server, warehouse, calls, read } = setup([])

    expect(await publishCompany(server, warehouse, '2026-11')).toEqual([
      { projectId: 'aurora', outcome: 'no_owner', files: 0 },
    ])
    expect(calls).toEqual(['owners aurora '])
    expect(read).toEqual([])
  })

  it('reads as the first owner only the codes that owner manages, files first and figures last', async () => {
    const { server, warehouse, calls, read } = setup([
      { code: 'PRJ000101', email: 'pm@example.test' },
      { code: 'PRJ000102', email: 'altra@example.test' },
    ])

    const [outcome] = await publishCompany(server, warehouse, '2026-11')

    expect(outcome).toEqual({ projectId: 'aurora', outcome: 'published', files: 1 })
    expect(read).toEqual([
      'economics PRJ000101 as pm@example.test',
      'files PRJ000101 as pm@example.test',
    ])
    expect(calls[0]).toBe('owners aurora pm@example.test,altra@example.test')
    expect(calls[1]).toMatch(/^open aurora dwsi-2026-11-[0-9a-f]{16} 2026-11$/)
    expect(calls.slice(2)).toEqual([
      'upload fonti/ordini.md',
      'confirm 1',
      'economics aurora 2026-11 PRJ000101',
      'orders aurora PRJ000101',
    ])
  })

  it('publishes the timesheets month by month, and says whole only the months that are over', async () => {
    const { server, warehouse, calls } = setup([{ code: 'PRJ000101', email: 'pm@example.test' }])

    await publishCompany(server, warehouse, '2026-11', ['2026-10', '2026-11'])

    expect(calls.filter((call) => call.startsWith('timesheets'))).toEqual([
      'timesheets aurora 2026-10 1 whole',
      'timesheets aurora 2026-11 1 running',
    ])
  })

  it('names the acquisition by what it holds: the same reading is the same acquisition', async () => {
    const managers = [{ code: 'PRJ000101', email: 'pm@example.test' }]
    const one = setup(managers)
    const two = setup(managers)
    await publishCompany(one.server, one.warehouse, '2026-11')
    await publishCompany(two.server, two.warehouse, '2026-11')

    expect(one.calls[1]).toBe(two.calls[1])
  })

  it('goes on with the next project when one fails, and says why', async () => {
    const { server, warehouse } = setup([{ code: 'PRJ000101', email: 'pm@example.test' }])
    const failing = { ...warehouse, files: () => Promise.reject('the warehouse stopped answering') }

    expect(await publishCompany(server, failing, '2026-11')).toEqual([
      {
        projectId: 'aurora',
        outcome: 'failed',
        files: 0,
        error: 'the warehouse stopped answering',
      },
    ])
  })
})
