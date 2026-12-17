import { extractExifFromJpegBytes } from '#shared/utils/exifParser'
import { toKstLocalIso } from '#shared/utils/date'
import type { EventPhoto } from '#shared/types/domain'

export interface UploadedPhotoAttachment {
  fileName: string
  eventId: string
  eventTitle: string
  journalDate: string
  matchReason: string
  distanceMeters: number | null
  photo: EventPhoto
}

export interface UnmatchedUploadedPhoto {
  fileName: string
  reason: string
  photoId?: string
  objectKey?: string
  mimeType?: string
  fileSize?: number
  lat?: number | null
  lng?: number | null
  takenAt?: string | null
}

export interface PhotoUploadResponse {
  success: boolean
  attachedCount: number
  unmatchedCount: number
  errorCount?: number
  attached: UploadedPhotoAttachment[]
  unmatched: UnmatchedUploadedPhoto[]
  errors?: { fileName: string, message: string }[]
  message: string
}

async function readClientExif(file: File): Promise<{ lat: number | null, lng: number | null, takenAt: string | null }> {
  const fallbackTakenAt = file.lastModified > 0 ? toKstLocalIso(file.lastModified) : null
  if (!file.type.includes('jpeg') && !file.type.includes('jpg') && !/\.jpe?g$/i.test(file.name)) {
    return { lat: null, lng: null, takenAt: fallbackTakenAt }
  }
  try {
    const slice = file.slice(0, 131072)
    const buf = await slice.arrayBuffer()
    const exif = extractExifFromJpegBytes(new Uint8Array(buf))
    return {
      lat: exif.lat,
      lng: exif.lng,
      takenAt: exif.takenAt || fallbackTakenAt
    }
  } catch {
    return { lat: null, lng: null, takenAt: fallbackTakenAt }
  }
}

export function usePhotoUpload() {
  const { t } = useI18n()

  /**
   * S3/R2 Pre-signed 직접 업로드(Vercel 4.5MB 제한 우회) 우선 시도,
   * S3 미설정 로컬 환경에서는 자동으로 기존 multipart(/api/photos/upload) 폴백
   */
  const uploadPhotos = async (
    files: File[],
    options?: { eventId?: string, date?: string, caption?: string }
  ): Promise<PhotoUploadResponse> => {
    const metas = await Promise.all(
      files.map(async (f) => {
        const exif = await readClientExif(f)
        return {
          file: f,
          fileName: f.name,
          mimeType: f.type || 'image/jpeg',
          fileSize: f.size,
          lat: exif.lat,
          lng: exif.lng,
          takenAt: exif.takenAt
        }
      })
    )

    const presignRes = await $fetch<{
      success: boolean
      mode: 'presigned' | 'multipart'
      s3Configured: boolean
      items: {
        photoId: string
        fileName: string
        objectKey: string
        uploadUrl: string
        contentType: string
      }[]
    }>('/api/photos/presign', {
      method: 'POST',
      body: {
        date: options?.date,
        files: metas.map(m => ({
          fileName: m.fileName,
          mimeType: m.mimeType,
          fileSize: m.fileSize,
          takenAt: m.takenAt
        }))
      }
    })

    if (presignRes.mode === 'presigned' && presignRes.items.length === metas.length) {
      const completedItems: {
        photoId: string
        objectKey: string
        fileName: string
        mimeType: string
        fileSize: number
        lat: number | null
        lng: number | null
        takenAt: string | null
        caption: string
      }[] = []
      const uploadErrors: { fileName: string, message: string }[] = []

      for (let i = 0; i < metas.length; i++) {
        const meta = metas[i]!
        const target = presignRes.items[i]!
        try {
          const putRes = await fetch(target.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': target.contentType },
            body: meta.file
          })
          if (!putRes.ok) {
            uploadErrors.push({
              fileName: meta.fileName,
              message: t('photos.upload.storageHttpFailed', { status: putRes.status })
            })
            continue
          }
          completedItems.push({
            photoId: target.photoId,
            objectKey: target.objectKey,
            fileName: meta.fileName,
            mimeType: target.contentType,
            fileSize: meta.fileSize,
            lat: meta.lat,
            lng: meta.lng,
            takenAt: meta.takenAt,
            caption: options?.caption || ''
          })
        } catch (err: unknown) {
          uploadErrors.push({
            fileName: meta.fileName,
            message: getErrorMessage(err, t('photos.upload.storageNetwork'))
          })
        }
      }

      if (completedItems.length === 0) {
        return {
          success: false,
          attachedCount: 0,
          unmatchedCount: 0,
          errorCount: uploadErrors.length,
          attached: [],
          unmatched: [],
          errors: uploadErrors,
          message: uploadErrors[0]?.message || t('photos.upload.storageFailed')
        }
      }

      const completeRes = await $fetch<PhotoUploadResponse>('/api/photos/complete', {
        method: 'POST',
        body: {
          eventId: options?.eventId,
          date: options?.date,
          items: completedItems
        }
      })

      return {
        ...completeRes,
        errorCount: (completeRes.errorCount || 0) + uploadErrors.length,
        errors: [...(completeRes.errors || []), ...uploadErrors]
      }
    }

    // Fallback: 로컬 디스크 multipart 업로드
    const formData = new FormData()
    const lastModifiedMap: Record<string, number> = {}
    for (const f of files) {
      formData.append('files', f, f.name)
      lastModifiedMap[f.name] = f.lastModified
    }
    if (options?.eventId) formData.append('eventId', options.eventId)
    if (options?.date) formData.append('date', options.date)
    if (options?.caption) formData.append('caption', options.caption)
    formData.append('lastModifiedMap', JSON.stringify(lastModifiedMap))

    return await $fetch<PhotoUploadResponse>('/api/photos/upload', {
      method: 'POST',
      body: formData
    })
  }

  /**
   * 이미 S3에 올라간 미매칭 사진을 사용자가 선택한 이벤트에 재업로드 없이 연결
   */
  const completePresignedPhotoToEvent = async (
    unmatched: UnmatchedUploadedPhoto,
    eventId: string
  ): Promise<PhotoUploadResponse> => {
    return await $fetch<PhotoUploadResponse>('/api/photos/complete', {
      method: 'POST',
      body: {
        eventId,
        items: [
          {
            photoId: unmatched.photoId,
            objectKey: unmatched.objectKey,
            fileName: unmatched.fileName,
            mimeType: unmatched.mimeType || 'image/jpeg',
            fileSize: unmatched.fileSize || 0,
            lat: unmatched.lat ?? null,
            lng: unmatched.lng ?? null,
            takenAt: unmatched.takenAt ?? null
          }
        ]
      }
    })
  }

  return {
    uploadPhotos,
    completePresignedPhotoToEvent
  }
}
