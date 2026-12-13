export {
  GOOGLE_ACTIVITY_MAP,
  GOOGLE_SEMANTIC_TYPE_MAP,
  parseLatLngStr,
  parseGoogleTimelineSegments,
  summarizeTimelineEntries,
  type ParsedTimelineEntry,
  type TimelineParseOptions,
  type TimelineEntrySummary
} from '../lib/googleTimelineCore.mjs';

export declare function generateTimelineEventId(
  source: string,
  timestamp: string,
  title: string,
  lat?: number | null,
  lng?: number | null
): string;
