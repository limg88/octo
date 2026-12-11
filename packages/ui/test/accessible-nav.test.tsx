// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from '../src/App.tsx'
import { messages } from '../src/messages.ts'
import { aurora, fakeApi, ok } from './support/fake-api.ts'

afterEach(cleanup)

describe('the sections of a project, for who does not see the screen', () => {
  it('each section names the panel it shows, and the panel names the section in use', async () => {
    const { api } = fakeApi({ listProjects: async () => ok([aurora]) })
    render(<App api={api} />)
    await screen.findByRole('heading', { name: aurora.name })

    const panel = screen.getByRole('tabpanel', { name: new RegExp(`^${messages.todayTab}`) })
    for (const tab of screen.getAllByRole('tab')) {
      if (tab.closest('.section-nav')) expect(tab.getAttribute('aria-controls')).toBe(panel.id)
    }

    fireEvent.click(screen.getByRole('tab', { name: messages.ask }))
    expect(screen.getByRole('tabpanel', { name: messages.ask })).toBe(panel)
  })

  it('offers a way past the menu, straight to the page', async () => {
    const { api } = fakeApi({ listProjects: async () => ok([aurora]) })
    render(<App api={api} />)
    await screen.findByRole('heading', { name: aurora.name })

    const skip = screen.getByRole('link', { name: messages.skipToContent })
    fireEvent.click(skip)
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })
})
