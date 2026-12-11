// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OctoApi, Result } from '../src/api.ts'
import { messages } from '../src/messages.ts'
import { ServerUnitsView } from '../src/ServerUnitsView.tsx'

const ok = <T,>(value: T): Result<T> => ({ ok: true, value })
const text = messages.serverUnits
type Api = Pick<OctoApi, 'projectUnits' | 'nameUnit'>

afterEach(cleanup)

describe('the units of the projects of the server', () => {
  it('are said by the administrator, project by project, and saved', async () => {
    const api: Api = {
      projectUnits: vi.fn(async () =>
        ok([
          { id: 'aurora', name: 'Aurora', unit: 'Delivery Nord' },
          { id: 'borea', name: 'Borea', unit: '' },
        ]),
      ),
      nameUnit: vi.fn(async (_id: string, unit: string) => ok({ unit: unit.trim() })),
    }
    render(<ServerUnitsView api={api} />)
    const borea = within(await screen.findByRole('form', { name: 'Borea' }))
    expect(
      (screen.getByRole('form', { name: 'Aurora' }).querySelector('input') as HTMLInputElement)
        .value,
    ).toBe('Delivery Nord')
    const field = borea.getByLabelText(text.label) as HTMLInputElement
    fireEvent.change(field, { target: { value: 'Delivery Sud ' } })
    fireEvent.click(borea.getByRole('button', { name: text.save }))
    await waitFor(() => expect(api.nameUnit).toHaveBeenCalledWith('borea', 'Delivery Sud '))
    expect(await borea.findByText(text.saved)).toBeTruthy()
    expect(field.value).toBe('Delivery Sud')
  })

  it('are not shown to who does not administer the server', async () => {
    const api: Api = {
      projectUnits: vi.fn(async () => ({ ok: false as const, code: 'access_denied' as const })),
      nameUnit: vi.fn(),
    }
    const { container } = render(<ServerUnitsView api={api} />)
    await waitFor(() => expect(api.projectUnits).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })
})
