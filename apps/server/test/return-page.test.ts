import { describe, expect, it } from 'vitest'
import { returnPage } from '../src/return-page.ts'

describe('the page a service leads back to after a sign-in', () => {
  it('leads back to the settings of the project the sign-in started from, in the same tab', () => {
    const page = returnPage({ done: true, web: true, projectId: 'aurora' })
    expect(page).toContain('Collegamento riuscito.')
    expect(page).toContain('<a href="/progetti/aurora/impostazioni">Torna a Octo</a>')
    // The web app left for the service in this very tab: there is no tab to close.
    expect(page).not.toContain('chiudere questa scheda')
  })

  it('leads to the first page when nobody knows where the sign-in started', () => {
    const page = returnPage({ done: false, web: true, projectId: null })
    expect(page).toContain('non è riuscito')
    expect(page).toContain('<a href="/">Torna a Octo</a>')
  })

  it('says to close the tab where the sign-in was opened from the app on a computer', () => {
    const page = returnPage({ done: true, web: false, projectId: 'aurora' })
    expect(page).toContain('Puoi chiudere questa scheda e tornare a Octo.')
    expect(page).not.toContain('href')
  })

  it('writes no address from an id that is not one of a project', () => {
    const page = returnPage({ done: true, web: true, projectId: '"><script>' })
    expect(page).toContain('<a href="/">Torna a Octo</a>')
    expect(page).not.toContain('<script>')
  })
})
