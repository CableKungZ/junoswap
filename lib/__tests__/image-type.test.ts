import { describe, expect, it } from 'vitest'
import { sniffImageType } from '../image-type'

const bytes = (...parts: (string | number[])[]) =>
    new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))

describe('sniffImageType', () => {
    it('detects each allowed raster format from its signature', () => {
        expect(sniffImageType(bytes([0x89], 'PNG\r\n\x1a\n', [0]))).toBe('image/png')
        expect(sniffImageType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
        expect(sniffImageType(bytes('GIF89a'))).toBe('image/gif')
        expect(sniffImageType(bytes('GIF87a'))).toBe('image/gif')
        expect(sniffImageType(bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 '))).toBe('image/webp')
    })

    it('rejects SVG, HTML and truncated or lookalike files', () => {
        expect(sniffImageType(bytes('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull()
        expect(sniffImageType(bytes('<!doctype html><script>'))).toBeNull()
        expect(sniffImageType(bytes('RIFF', [1, 2, 3, 4], 'WAVE'))).toBeNull()
        expect(sniffImageType(bytes([0x89], 'PNG'))).toBeNull()
        expect(sniffImageType(new Uint8Array())).toBeNull()
    })
})
