import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'

const source = new URL('../CHANGELOG.md', import.meta.url)
const webCopy = new URL('../apps/web/CHANGELOG.md', import.meta.url)
const apiCopy = new URL('../apps/api/src/madplanner/release-notes.json', import.meta.url)
// Package release eligibility with the API, without exposing private feedback.
const markdown = readFileSync(source, 'utf8')
const release = /^## (\d+\.\d+\.\d+)[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(markdown)
if (!release) throw new Error('No completed release found')
const releaseNotes = JSON.stringify({ version: release[1], has_changes: /^- \S/m.test(release[2]) }, null, 2) + '\n'

if (process.argv.includes('--check')) {
  const normalize = (text) => text.replaceAll('\r\n', '\n')
  if (normalize(readFileSync(webCopy, 'utf8')) !== normalize(markdown) ||
      normalize(readFileSync(apiCopy, 'utf8')) !== releaseNotes) {
    throw new Error('Release notes are out of sync. Run node scripts/sync-changelog.mjs and commit the updated copies.')
  }
  const project = readFileSync(new URL('../apps/api/pyproject.toml', import.meta.url), 'utf8')
  const apiVersion = /^version\s*=\s*"([^"]+)"/m.exec(project)?.[1]
  if (apiVersion !== release[1]) throw new Error(`API version must match changelog release ${release[1]}.`)
} else {
  copyFileSync(source, webCopy)
  writeFileSync(apiCopy, releaseNotes)
}
