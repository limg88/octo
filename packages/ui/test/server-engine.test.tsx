// @vitest-environment jsdom
import type { EngineSettingsView } from '@octo/application'
import type { EngineSettings } from '@octo/domain'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OctoApi, Result } from '../src/api.ts'
import { messages } from '../src/messages.ts'
import { ServerEngineView } from '../src/ServerEngineView.tsx'

const ok = <T,>(value: T): Result<T> => ({ ok: true, value })
const text = messages.serverEngine
type Api = Pick<OctoApi, 'engineSettings' | 'saveEngineSettings'>

const MODELS = ['modello-standard', 'modello-forte']
const view = (more: Partial<EngineSettingsView> = {}): EngineSettingsView => ({
  settings: null,
  editable: true,
  models: MODELS,
  reachable: true,
  ...more,
})

afterEach(cleanup)

const tier = (label: string) => within(screen.getByRole('group', { name: label }))

describe('the model of the server', () => {
  it('starts from the menu of the provider and saves the tiers chosen', async () => {
    const api: Api = {
      engineSettings: vi.fn(async () => ok(view())),
      saveEngineSettings: vi.fn(async (settings: EngineSettings) => ok(view({ settings }))),
    }
    render(<ServerEngineView api={api} />)
    expect(await screen.findByText(text.notSet)).toBeTruthy()
    const standard = tier(text.standard)
    expect(standard.getByLabelText<HTMLSelectElement>(text.model).value).toBe('modello-standard')

    fireEvent.change(tier(text.strong).getByLabelText(text.model), {
      target: { value: 'modello-forte' },
    })
    fireEvent.change(tier(text.strong).getByLabelText(text.effort), { target: { value: 'high' } })
    fireEvent.change(screen.getByLabelText(text.task.ask), { target: { value: 'strong' } })
    fireEvent.change(screen.getByLabelText(text.window), { target: { value: '64000' } })
    fireEvent.click(screen.getByRole('button', { name: text.save }))

    await waitFor(() =>
      expect(api.saveEngineSettings).toHaveBeenCalledWith({
        standard: { model: 'modello-standard', effort: null },
        strong: { model: 'modello-forte', effort: 'high' },
        contextWindow: 64_000,
        prices: {},
        tasks: { ask: 'strong', write: 'strong', review: 'strong' },
      }),
    )
    expect(await screen.findByText(text.saved)).toBeTruthy()
    // The strong tier can go back to being the standard one.
    fireEvent.change(tier(text.strong).getByLabelText(text.model), { target: { value: '' } })
    expect(screen.queryByText(text.saved)).toBeNull()
    expect(tier(text.strong).queryByLabelText(text.effort)).toBeNull()
  })

  it('leaves the window empty while it is being written again, with no zero put in front', async () => {
    const api: Api = {
      engineSettings: vi.fn(async () => ok(view())),
      saveEngineSettings: vi.fn(async (settings: EngineSettings) => ok(view({ settings }))),
    }
    render(<ServerEngineView api={api} />)
    await screen.findByText(text.notSet)
    const field = screen.getByLabelText<HTMLInputElement>(text.window)
    fireEvent.change(field, { target: { value: '' } })
    expect(field.value).toBe('')
  })

  it('shows a kept model the provider no longer lists, read-only for who may not change it', async () => {
    const settings: EngineSettings = {
      standard: { model: 'modello-ritirato', effort: 'low' },
      strong: null,
      contextWindow: 32_000,
      prices: {},
      tasks: { ask: 'standard', write: 'strong', review: 'strong' },
    }
    const api: Api = {
      engineSettings: vi.fn(async () => ok(view({ settings, editable: false }))),
      saveEngineSettings: vi.fn(),
    }
    render(<ServerEngineView api={api} />)
    expect(await screen.findByText(text.readOnly)).toBeTruthy()
    const model = tier(text.standard).getByLabelText<HTMLSelectElement>(text.model)
    expect(model.value).toBe('modello-ritirato')
    expect(screen.queryByRole('button', { name: text.save })).toBeNull()
  })

  it('says when the provider is not there, and explains a refusal', async () => {
    const api: Api = {
      engineSettings: vi.fn(async () => ok(view({ reachable: false, models: [] }))),
      saveEngineSettings: vi.fn(),
    }
    render(<ServerEngineView api={api} />)
    expect(await screen.findByText(text.unreachable)).toBeTruthy()
    cleanup()

    const refusing: Api = {
      engineSettings: vi.fn(async () => ok(view())),
      saveEngineSettings: vi.fn(async () => ({
        ok: false as const,
        code: 'engine_model_not_served' as const,
      })),
    }
    render(<ServerEngineView api={refusing} />)
    fireEvent.click(await screen.findByRole('button', { name: text.save }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/non offre uno dei modelli/)
  })

  it('explains a failure to read', async () => {
    const api: Api = {
      engineSettings: vi.fn(async () => ({ ok: false as const, code: 'not_served' as const })),
      saveEngineSettings: vi.fn(),
    }
    render(<ServerEngineView api={api} />)
    expect(await screen.findByRole('alert')).toBeTruthy()
  })
})
