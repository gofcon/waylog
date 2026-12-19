import { scanS3PhotosSchema } from '#shared/schemas/photos'
import { scanUserS3Photos } from '../../utils/photoS3Scan'
import { readBodyWith } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBodyWith(event, scanS3PhotosSchema)
  return scanUserS3Photos(session.user.id, body)
})
