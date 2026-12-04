import { readFileSync } from 'node:fs'

const imageHosts = JSON.parse(
    readFileSync(new URL('./lib/image-hosts.json', import.meta.url), 'utf8')
)

/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    images: {
        // Shared with lib/logo.ts, which renders any other host unoptimized instead of crashing.
        remotePatterns: imageHosts.map((hostname) => ({ protocol: 'https', hostname })),
        minimumCacheTTL: 2592000,
        dangerouslyAllowSVG: true,
        contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    },
    webpack: (config, { dev }) => {
        if (dev) {
            config.module.rules.push({
                test: /\.(tsx|jsx)$/,
                exclude: /node_modules/,
                use: [{ loader: '@locator/webpack-loader', options: { env: 'development' } }],
            })
        }
        config.resolve.fallback = { fs: false, net: false, tls: false }
        config.externals.push('pino-pretty', 'lokijs', 'encoding')
        config.module.rules.push({
            test: /\.(frag|vert|glsl)$/,
            type: 'asset/source',
        })
        return config
    },
    async headers() {
        return [
            {
                source: '/:path*',
                headers: [
                    { key: 'X-Frame-Options', value: 'DENY' },
                    { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
                    { key: 'X-Content-Type-Options', value: 'nosniff' },
                    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                ],
            },
        ]
    },
    experimental: {
        serverActions: {
            bodySizeLimit: '2mb',
        },
    },
}

export default nextConfig
