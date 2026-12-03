import IMAGE_HOSTS from './image-hosts.json'

export const PINATA_GATEWAY = 'https://cmswap.mypinata.cloud/ipfs'

export function resolveLaunchpadLogo(logo?: string | null): string {
    const url = logo?.trim()
    if (!url) return ''

    if (url.startsWith('ipfs://')) {
        return `${PINATA_GATEWAY}/${url.slice(7).replace(/^ipfs\//, '')}`
    }

    const marker = url.indexOf('/ipfs/')
    if (/^https?:\/\//i.test(url) && marker !== -1) {
        return `${PINATA_GATEWAY}/${url.slice(marker + 6)}`
    }

    if (/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[A-Za-z2-7]{58,})$/.test(url)) {
        return `${PINATA_GATEWAY}/${url}`
    }

    return url
}

function isOptimizedHost(hostname: string): boolean {
    return IMAGE_HOSTS.some((pattern) =>
        pattern.startsWith('*.') ? hostname.endsWith(pattern.slice(1)) : hostname === pattern
    )
}

/**
 * A token logo in a form `next/image` accepts, or null to show the fallback. `next/image`
 * throws during render on a bare relative path ("logo.png") or an unconfigured host, and
 * logos come from token lists and user imports, so one bad entry took down the whole page.
 */
export function toImageSrc(logo?: string | null): { src: string; unoptimized: boolean } | null {
    const src = resolveLaunchpadLogo(logo)
    if (!src) return null
    if (src.startsWith('/') && !src.startsWith('//')) return { src, unoptimized: false }
    if (src.startsWith('data:image/')) return { src, unoptimized: true }
    let url: URL
    try {
        url = new URL(src)
    } catch {
        return null
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return { src, unoptimized: url.protocol !== 'https:' || !isOptimizedHost(url.hostname) }
}
