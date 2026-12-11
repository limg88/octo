import { describe, expect, it } from 'vitest'
import { contentSecurityPolicy } from '../src/content-security.ts'

describe('what the pages of the server let a browser load and run', () => {
  it('lets the page run only the scripts of the site, and talk to it and to the sign-in', () => {
    const policy = contentSecurityPolicy('https://login.example/t/v2.0')
    const rules = Object.fromEntries(
      policy.split('; ').map((rule) => {
        const [name = '', ...values] = rule.split(' ')
        return [name, values.join(' ')]
      }),
    )
    expect(rules['default-src']).toBe("'self'")
    // No script written in the page, and none from elsewhere: what could read the token.
    expect(rules['script-src']).toBe("'self'")
    expect(rules['connect-src']).toBe("'self' https://login.example")
    expect(rules['object-src']).toBe("'none'")
    expect(rules['frame-ancestors']).toBe("'none'")
    expect(rules['base-uri']).toBe("'self'")
    expect(policy).not.toContain("'unsafe-eval'")
    expect(rules['script-src']).not.toContain('unsafe-inline')
  })

  it('talks to the site alone where no sign-in is set, or its address is not one', () => {
    expect(contentSecurityPolicy(null)).toContain("connect-src 'self'; ")
    const odd = contentSecurityPolicy('non un indirizzo; script-src *')
    expect(odd).toContain("connect-src 'self'; ")
    expect(odd).not.toContain('*')
  })
})
