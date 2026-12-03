export type RasterImageType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'

const ascii = (bytes: Uint8Array, start: number, text: string) =>
    [...text].every((ch, i) => bytes[start + i] === ch.charCodeAt(0))

/** Detects the image type from the file's magic bytes; the browser-reported MIME type is client-controlled. */
export function sniffImageType(bytes: Uint8Array): RasterImageType | null {
    if (bytes[0] === 0x89 && ascii(bytes, 1, 'PNG\r\n\x1a\n')) return 'image/png'
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
    if (ascii(bytes, 0, 'GIF87a') || ascii(bytes, 0, 'GIF89a')) return 'image/gif'
    if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) return 'image/webp'
    return null
}
