import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OplogReplayService } from './oplog-replay.service'
import { clearFieldCache } from './oplog-utils'
import type { OplogEvent } from './oplog.types'

let prisma: any

vi.mock('../../prisma', () => ({
  getPrisma: () => prisma,
  runWithoutOplogTracking: (fn: () => Promise<unknown>) => fn(),
}))

const FIELDS = ['id', 'name', 'blurClear', 'loopStart', 'updatedAt']
const upsert = (seq: number, data: Record<string, unknown>, entityId = '1'): OplogEvent => ({
  id: `op-${seq}`, seq, deviceId: 'mac', timestamp: seq, entityType: 'themes', entityId, op: 'upsert', data,
})

describe('recoverNewFields', () => {
  const service = new OplogReplayService()
  let row: Record<string, unknown>

  beforeEach(() => {
    clearFieldCache()
    row = { id: 1, name: 'Local', blurClear: false, loopStart: 0, updatedAt: new Date(5) }
    prisma = {
      _runtimeDataModel: {
        models: { Themes: { fields: FIELDS.map((name) => ({ name, kind: 'scalar' })) } },
      },
      themes: {
        findMany: vi.fn(async () => [row]),
        update: vi.fn(),
        upsert: vi.fn(),
      },
    }
  })

  // El último op es de un equipo atrasado: no trae ninguno de los campos nuevos.
  const ops = [
    upsert(1, { id: 1, name: 'A', updatedAt: 1 }),
    upsert(2, { id: 1, name: 'B', updatedAt: 2, blurClear: true }),
    upsert(3, { id: 1, name: 'C', updatedAt: 3, blurClear: true, loopStart: 5.6 }),
    upsert(4, { id: 1, name: 'D', updatedAt: 4 }),
  ]
  const expected = { where: { id: 1 }, data: { blurClear: true, loopStart: 5.6, updatedAt: new Date(5) } }

  it('recupera campos de varias versiones aunque el último op no los traiga', async () => {
    const result = await service.recoverNewFields(ops, { themes: ['id', 'name', 'updatedAt'] })
    expect(prisma.themes.update.mock.calls).toEqual([[expected]])
    expect(result).toEqual({ entityTypes: ['themes'], recovered: 1, errors: [] })
  })

  it('sin registro previo deduce los campos nuevos de los ops antiguos', async () => {
    await service.recoverNewFields(ops, undefined)
    expect(prisma.themes.update.mock.calls).toEqual([[expected]])
  })

  it('no escribe si el registro ya coincide', async () => {
    row = { ...row, blurClear: true, loopStart: 5.6 }
    const result = await service.recoverNewFields(ops, undefined)
    expect(prisma.themes.update).not.toHaveBeenCalled()
    expect(result.entityTypes).toEqual([])
  })

  it('no hereda valores de un registro borrado con el mismo id', async () => {
    const deleted: OplogEvent = { ...upsert(5, {}), op: 'delete' }
    await service.recoverNewFields([...ops, deleted, upsert(6, { id: 1, name: 'Otro' })], undefined)
    expect(prisma.themes.update).not.toHaveBeenCalled()
  })

  it('reaplica los ops de una entidad que la versión anterior no conocía', async () => {
    await service.recoverNewFields(ops, { song: ['id'] })
    expect(prisma.themes.upsert).toHaveBeenCalledTimes(ops.length)
  })

  it('informa del error para que se reintente', async () => {
    prisma.themes.update.mockRejectedValueOnce(new Error('bloqueada'))
    const result = await service.recoverNewFields(ops, undefined)
    expect(result.errors).toHaveLength(1)
  })
})
