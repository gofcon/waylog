import { relaySyncSchema } from '#shared/schemas/settings'
import { syncGpsPoints } from '../../utils/gpsSync'
import { readBodyWith } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBodyWith(event, relaySyncSchema)
  return syncGpsPoints(body, {
    userId: session.user.id,
    activeOrgId: session.session?.activeOrganizationId
  })
})
