import { describe, it, expect } from 'vitest'
import { toImageSrc } from '@/lib/logo'

describe('toImageSrc', () => {
    it('rejects what next/image would throw on', () => {
        expect(toImageSrc('logo.png')).toBeNull()
        expect(toImageSrc('//cdn.example.com/a.png')).toBeNull()
        expect(toImageSrc('not a url')).toBeNull()
        expect(toImageSrc('javascript:alert(1)')).toBeNull()
        expect(toImageSrc('')).toBeNull()
        expect(toImageSrc(null)).toBeNull()
    })

    it('optimizes local paths and configured hosts only', () => {
        expect(toImageSrc('/tokens/kub.png')).toEqual({
            src: '/tokens/kub.png',
            unoptimized: false,
        })
        expect(toImageSrc('https://raw.githubusercontent.com/a/b.png')?.unoptimized).toBe(false)
        expect(toImageSrc('https://pub-123.r2.dev/x.png')?.unoptimized).toBe(false)
        expect(toImageSrc('https://unknown.example.com/x.png')?.unoptimized).toBe(true)
        expect(toImageSrc('http://raw.githubusercontent.com/a/b.png')?.unoptimized).toBe(true)
    })

    it('resolves ipfs logos through the gateway', () => {
        expect(toImageSrc('ipfs://QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG')?.src).toMatch(
            /^https:\/\/cmswap\.mypinata\.cloud\/ipfs\/Qm/
        )
    })
})
