import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const asset = (name: string) => readFileSync(resolve(process.cwd(), 'public', name))

describe('installable app artwork', () => {
  it('provides opaque PNG icons at their declared sizes and links the Apple icon', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).toContain('rel="apple-touch-icon" sizes="180x180" href="/plain-food-180.png"')
    const manifest = JSON.parse(asset('manifest.webmanifest').toString())
    expect(manifest.name).toBe('Plain Food')
    expect(manifest.short_name).toBe('Plain Food')
    expect(html).toContain('<title>Plain Food</title>')
    expect(html).toContain('name="apple-mobile-web-app-title" content="Plain Food"')
    expect(manifest.start_url).toBe('/recipes')
    expect(manifest.id).toBe('/planner') // Preserve the previous installed-app identity.
    for (const [name, size] of [['plain-food-180.png', 180], ['plain-food-192.png', 192], ['plain-food-512.png', 512]] as const) {
      const png = asset(name)
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
      expect(png.readUInt32BE(16)).toBe(size)
      expect(png.readUInt32BE(20)).toBe(size)
      expect(png[25]).toBe(2) // Truecolour RGB: no transparent pixels or pre-cut corners.
      if (size !== 180) expect(manifest.icons).toContainEqual(expect.objectContaining({ src: `/${name}`, sizes: `${size}x${size}`, type: 'image/png' }))
    }
  })

  it('uses the new artwork in the manifest, offline shell and notifications', () => {
    const manifest = JSON.parse(asset('manifest.webmanifest').toString())
    for (const icon of manifest.icons) expect(asset(icon.src.slice(1)).length).toBeGreaterThan(0)
    const worker = asset('service-worker.js').toString()
    expect(worker).toContain('madplanner-shell-v7')
    expect(worker).toContain("icon: '/plain-food-192.png'")
    for (const file of ['plain-food-icon.svg', 'plain-food-180.png', 'plain-food-192.png', 'plain-food-512.png']) expect(worker).toContain(`/${file}`)
  })

  it('uses the Soft Sage fork and check-mark artwork', () => {
    const logo = asset('plain-food-icon.svg').toString()
    expect(logo).toContain('fill="#d9e7da"')
    expect(logo).toContain('d="M42 82v27q0 13 13 13t13-13V82M55 82v92"')
    expect(logo).toContain('points="119,128 136,146 167,110"')
  })
})
