import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ResearchMarkdown } from './ResearchNotesView'

describe('safe research Markdown', () => {
  it('renders GFM tables and formats external links without enabling unsafe protocols or raw HTML', () => {
    const markup = renderToStaticMarkup(createElement(ResearchMarkdown, {
      content: '# Vergleich\n\n| Ort | Stärke |\n| --- | --- |\n| Küste | Kurven |\n\n[Quelle](https://example.com) [unsicher](javascript:alert(1))\n\n![remote](https://example.com/pixel.png)\n\n<script>alert(1)</script>',
    }))
    expect(markup).toContain('<div class="table-scroll research-markdown-table"><table>')
    expect(markup).toContain('target="_blank" rel="noopener noreferrer"')
    expect(markup).not.toContain('href="javascript:')
    expect(markup).not.toContain('<img')
    expect(markup).not.toContain('<script>')
  })
})
