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

export interface TimelineParseOptions {
  targetDate?: string;
  fromDate?: string;
  toDate?: string;
}

export interface TimelineEntrySummary {
  totalCount: number;
  visitCount: number;
  activityCount: number;
  minDate: string;
  maxDate: string;
}

export declare function parseLatLngStr(input?: unknown): { lat: number; lng: number } | null;

export declare function parseGoogleTimelineSegments(
  jsonData: unknown,
  targetDateOrOptions?: string | TimelineParseOptions
): ParsedTimelineEntry[];

export declare function summarizeTimelineEntries(entries: ParsedTimelineEntry[]): TimelineEntrySummary;
