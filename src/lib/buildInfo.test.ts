/// <reference types="node" />

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('Build-Informationen', () => {
  it('stellt die Paketversion und das lokale Build-Datum bereit', () => {
    const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
    const now = new Date()
    const date = [String(now.getDate()).padStart(2, '0'), String(now.getMonth() + 1).padStart(2, '0'), now.getFullYear()].join('.')

    expect(__APP_VERSION__).toBe(packageJson.version)
    expect(__BUILD_DATE__).toBe(date)
  })

  it('stellt den Git-Commit oder den Fallback bereit', () => {
    let hash = 'dev'
    try {
      hash = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'dev'
    } catch {
      // Git is optional when running from a source archive.
    }

    expect(__COMMIT_HASH__).toBe(hash)
  })
})
