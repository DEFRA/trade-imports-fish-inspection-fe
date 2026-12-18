import { execFileSync } from 'node:child_process'
import { main, findBlockingCriticalAdvisories } from './security-audit.js'

vi.mock('node:child_process', () => ({
  execFileSync: vi.fn()
}))

const ALLOWED_ADVISORY_URL = 'https://github.com/advisories/GHSA-ghv9-86vm-4v8m'

const runAudit = (audit) => {
  execFileSync.mockReturnValue(JSON.stringify(audit))
  main()
}

describe('security audit gate', () => {
  beforeEach(() => {
    process.exitCode = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    process.exitCode = 0
    vi.restoreAllMocks()
  })

  test('allows the configured critical advisory but blocks other critical advisories', () => {
    const audit = {
      vulnerabilities: {
        allowed: {
          severity: 'critical',
          via: [
            {
              severity: 'critical',
              name: 'allowed-package',
              title: 'Allowed advisory',
              url: ALLOWED_ADVISORY_URL
            }
          ]
        },
        unallowed: {
          severity: 'critical',
          via: [
            {
              severity: 'critical',
              name: 'unallowed-package',
              title: 'Unallowed advisory',
              url: 'https://github.com/advisories/GHSA-unallowed'
            }
          ]
        }
      }
    }

    expect(findBlockingCriticalAdvisories(audit)).toEqual([
      'unallowed-package: Unallowed advisory (https://github.com/advisories/GHSA-unallowed)'
    ])
    runAudit(audit)
    expect(process.exitCode).toBe(1)
  })

  test('ignores non-critical and string-valued transitive advisories', () => {
    const audit = {
      vulnerabilities: {
        nonCritical: {
          severity: 'high',
          via: [
            {
              severity: 'high',
              name: 'high-package',
              title: 'High advisory',
              url: 'https://github.com/advisories/GHSA-high'
            }
          ]
        },
        transitive: {
          severity: 'critical',
          via: ['transitive-package']
        }
      }
    }

    expect(findBlockingCriticalAdvisories(audit)).toEqual([])
    runAudit(audit)
    expect(process.exitCode).toBe(0)
  })

  test('sets a failing exit status when npm audit reports an error', () => {
    runAudit({
      error: {
        summary: 'Audit registry unavailable'
      }
    })

    expect(process.exitCode).toBe(1)
    expect(console.error).toHaveBeenCalledWith(
      'npm audit failed: Audit registry unavailable'
    )
  })
})
