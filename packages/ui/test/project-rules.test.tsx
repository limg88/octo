// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OctoApi, Result } from '../src/api.ts'
import { errorText, messages } from '../src/messages.ts'
import { ProjectRulesView } from '../src/ProjectRulesView.tsx'

const ok = <T,>(value: T): Result<T> => ({ ok: true, value })
const text = messages.projectRules
type Api = Pick<OctoApi, 'projectRules' | 'saveProjectRules'>

afterEach(cleanup)

describe('the rules of a shared project', () => {
  it('are changed and saved by who configures the project', async () => {
    const api: Api = {
      projectRules: vi.fn(async () => ok({ rules: 'Dai del lei.' })),
      saveProjectRules: vi.fn(async (_id: string, rules: string) => ok({ rules })),
    }
    render(<ProjectRulesView api={api} projectId="aurora" editable />)
    const field = await screen.findByDisplayValue('Dai del lei.')
    fireEvent.change(field, { target: { value: 'Dai del lei. Niente margini.' } })
    fireEvent.click(screen.getByRole('button', { name: text.save }))
    await waitFor(() =>
      expect(api.saveProjectRules).toHaveBeenCalledWith('aurora', 'Dai del lei. Niente margini.'),
    )
    expect(await screen.findByText(text.saved)).toBeTruthy()
  })

  it('are only read by who works on it, and say why a save failed', async () => {
    const api: Api = {
      projectRules: vi.fn(async () => ok({ rules: '' })),
      saveProjectRules: vi.fn(async () => ({ ok: false, code: 'project_rules_invalid' }) as const),
    }
    const { unmount } = render(<ProjectRulesView api={api} projectId="aurora" editable={false} />)
    expect(await screen.findByText(text.readOnly)).toBeTruthy()
    expect(screen.queryByRole('button', { name: text.save })).toBeNull()
    unmount()
    render(<ProjectRulesView api={api} projectId="aurora" editable />)
    fireEvent.click(await screen.findByRole('button', { name: text.save }))
    expect(await screen.findByText(errorText('project_rules_invalid'))).toBeTruthy()
  })
})
