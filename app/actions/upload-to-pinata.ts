'use server'

import { PINATA_GATEWAY } from '@/lib/logo'
import { sniffImageType } from '@/lib/image-type'

const MAX_FILE_SIZE = 1024 * 1024 // 1MB
const PINATA_UPLOAD_URL = 'https://uploads.pinata.cloud/v3/files'
const UPLOAD_FAILED = 'Upload failed. Please try again.'

interface UploadResult {
    success: true
    url: string
}

interface UploadError {
    success: false
    error: string
}

export async function uploadToPinata(formData: FormData): Promise<UploadResult | UploadError> {
    const jwt = process.env.PINATA_JWT
    if (!jwt) {
        console.error('PINATA_JWT is not set')
        return { success: false, error: UPLOAD_FAILED }
    }

    const file = formData.get('file')
    if (!(file instanceof File)) {
        return { success: false, error: 'No file provided.' }
    }

    if (file.size > MAX_FILE_SIZE) {
        return { success: false, error: 'File size must be under 1MB.' }
    }

    // SVG is refused: it can carry script and would be served from our own Pinata gateway.
    const bytes = new Uint8Array(await file.arrayBuffer())
    const type = sniffImageType(bytes)
    if (!type) {
        return {
            success: false,
            error: 'Invalid file type. Please upload a PNG, JPG, GIF, or WebP image.',
        }
    }

    try {
        const pinataForm = new FormData()
        pinataForm.append('network', 'public')
        pinataForm.append('file', new File([bytes], `token-logo-${Date.now()}`, { type }))

        const response = await fetch(PINATA_UPLOAD_URL, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${jwt}`,
            },
            body: pinataForm,
        })

        const text = await response.text()
        if (!response.ok) {
            console.error('Pinata upload failed:', response.status, text)
            return { success: false, error: UPLOAD_FAILED }
        }

        let cid: string | undefined
        try {
            cid = JSON.parse(text)?.data?.cid
        } catch {
            // non-JSON response, handled below
        }
        if (!cid) {
            console.error('Pinata response missing CID:', text)
            return { success: false, error: UPLOAD_FAILED }
        }

        return { success: true, url: `${PINATA_GATEWAY}/${cid}` }
    } catch (err) {
        console.error('Pinata upload error:', err)
        return { success: false, error: UPLOAD_FAILED }
    }
}
