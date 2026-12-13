import { createHash } from 'node:crypto';

export {
  GOOGLE_ACTIVITY_MAP,
  GOOGLE_SEMANTIC_TYPE_MAP,
  parseLatLngStr,
  parseGoogleTimelineSegments,
  summarizeTimelineEntries
} from '../lib/googleTimelineCore.mjs';

export function generateTimelineEventId(source, timestamp, title, lat, lng) {
  const raw = `${source}:${timestamp}:${title}:${lat ?? ''}:${lng ?? ''}`;
  return createHash('md5').update(raw).digest('hex');
}
