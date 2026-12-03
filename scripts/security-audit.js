import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

// Remove an entry once the affected package is updated (cross-spawn is planned for 5 Dec 2026).
const ALLOWED_ADVISORIES = new Set([
  'https://github.com/advisories/GHSA-ghv9-86vm-4v8m'
])

const runNpmAudit = () => {
  try {
    return execFileSync('npm', ['audit', '--json'], {
      encoding: 'utf8',
      shell: process.platform === 'win32'
    })
  } catch (error) {
    // npm audit exits non-zero when it finds vulnerabilities but still prints the report.
    if (error.stdout) {
      return error.stdout
    }
    throw error
  }
}

export const findBlockingCriticalAdvisories = (audit) =>
  Object.values(audit.vulnerabilities ?? {})
    .filter((vulnerability) => vulnerability.severity === 'critical')
    .flatMap((vulnerability) => vulnerability.via)
    .filter(
      (advisory) =>
        typeof advisory === 'object' &&
        advisory.severity === 'critical' &&
        !ALLOWED_ADVISORIES.has(advisory.url)
    )
    .map((advisory) => `${advisory.name}: ${advisory.title} (${advisory.url})`)

export const main = () => {
  const audit = JSON.parse(runNpmAudit())
  if (audit.error) {
    console.error(
      `npm audit failed: ${audit.error.summary ?? audit.error.code}`
    )
    process.exitCode = 1
    return
  }

  const blocking = findBlockingCriticalAdvisories(audit)
  if (blocking.length > 0) {
    console.error('Critical vulnerabilities found:')
    blocking.forEach((advisory) => console.error(`- ${advisory}`))
    process.exitCode = 1
    return
  }

  console.log('No unallowed critical vulnerabilities found.')
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main()
}
