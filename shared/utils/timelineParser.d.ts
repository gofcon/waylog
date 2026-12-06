export declare const GOOGLE_ACTIVITY_MAP: Record<string, string>;
export declare const GOOGLE_SEMANTIC_TYPE_MAP: Record<string, string>;

export interface ParsedTimelineEntry {
  kind: 'visit' | 'activity';
  journalDate: string;
  timestamp: string;
  title: string;
  description: string;
  lat: number | null;
  lng: number | null;
  metadata: Record<string, unknown>;
}

export declare function parseLatLngStr(str?: string | null): { lat: number; lng: number } | null;
export declare function generateTimelineEventId(
  source: string,
  timestamp: string,
  title: string,
  lat?: number | null,
  lng?: number | null
): string;
export declare function parseGoogleTimelineSegments(
  jsonData: unknown,
  targetDate?: string
): ParsedTimelineEntry[];
