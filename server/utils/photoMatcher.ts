export interface PhotoMatchEventCandidate {
  id: string;
  journal_date: string;
  timestamp: string;
  title: string;
  custom_title?: string | null;
  lat?: number | null;
  lng?: number | null;
  metadata_json?: string | null;
  radius?: number | null;
  source?: string | null;
  category?: string | null;
}

export interface PhotoMatchInput {
  lat?: number | null;
  lng?: number | null;
  takenAt?: string | null;
  preferredDate?: string | null;
  maxDistanceMeters?: number;
}

export interface PhotoMatchResult {
  event: PhotoMatchEventCandidate;
  distanceMeters: number | null;
  timeDiffMinutes: number | null;
  matchReason: 'gps_and_time' | 'gps_only' | 'time_only';
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseMs(ts?: string | null): number {
  if (!ts) return NaN;
  return Date.parse(ts.includes('T') ? ts : ts.replace(' ', 'T'));
}

function parseMeta(raw?: string | null): Record<string, any> {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/**
 * 사진의 EXIF(GPS 위도·경도 + 촬영 시각)를 기반으로 타임라인 내 동일 위치(방문 장소) 이벤트 자동 매칭
 * 1순위: GPS 반경 이내 + 촬영 시각이 체류 시간대(±20분)와 겹치는 방문지 (gps_and_time)
 * 2순위: GPS 반경 이내의 가장 가까운 방문지 (gps_only)
 * 3순위: GPS가 없을 때 촬영 시각이 체류 구간(또는 ±45분 이내)에 해당하는 방문지 (time_only)
 */
export function matchPhotoToEvent(
  candidates: PhotoMatchEventCandidate[],
  photo: PhotoMatchInput
): PhotoMatchResult | null {
  if (!candidates || candidates.length === 0) return null;

  const hasGps =
    typeof photo.lat === 'number' &&
    typeof photo.lng === 'number' &&
    Number.isFinite(photo.lat) &&
    Number.isFinite(photo.lng) &&
    !(photo.lat === 0 && photo.lng === 0);
  const takenMs = parseMs(photo.takenAt);
  const hasTime = Number.isFinite(takenMs);
  const photoDate = hasTime
    ? photo.takenAt!.slice(0, 10)
    : (photo.preferredDate || null);

  if (!hasGps && !hasTime) return null;

  // 이동/경로 브레드크럼 제외하고 실제 방문/장소 이벤트 우선 선별
  const visitCandidates = candidates.filter(c => {
    const meta = parseMeta(c.metadata_json);
    if (meta.activityType || meta.pathCount) return false;
    return true;
  });

  const pool = visitCandidates.length > 0 ? visitCandidates : candidates;
  const defaultMaxDist = photo.maxDistanceMeters ?? 150;

  // 1) GPS 기반 매칭
  if (hasGps) {
    let bestGpsAndTime: { result: PhotoMatchResult; score: number } | null = null;
    let bestGpsOnly: { result: PhotoMatchResult; score: number } | null = null;

    for (const ev of pool) {
      if (typeof ev.lat !== 'number' || typeof ev.lng !== 'number' || (ev.lat === 0 && ev.lng === 0)) {
        continue;
      }

      const dist = Math.round(haversineMeters(photo.lat!, photo.lng!, ev.lat, ev.lng));
      const allowedRadius = Math.max(ev.radius || 0, defaultMaxDist);
      if (dist > allowedRadius) continue;

      const meta = parseMeta(ev.metadata_json);
      const startMs = parseMs(ev.timestamp);
      const endMs = meta.endTime ? parseMs(meta.endTime) : startMs;

      let timeDiffMin: number | null = null;
      let withinStayWindow = false;
      if (hasTime && Number.isFinite(startMs)) {
        const effEnd = Number.isFinite(endMs) ? Math.max(startMs, endMs) : startMs;
        if (takenMs >= startMs - 20 * 60 * 1000 && takenMs <= effEnd + 20 * 60 * 1000) {
          withinStayWindow = true;
          timeDiffMin = 0;
        } else {
          const minDiffMs = Math.min(Math.abs(takenMs - startMs), Math.abs(takenMs - effEnd));
          timeDiffMin = Math.round(minDiffMs / 60000);
        }
      }

      const sameDate = !photoDate || ev.journal_date === photoDate;

      if (withinStayWindow) {
        const score = dist;
        if (!bestGpsAndTime || score < bestGpsAndTime.score) {
          bestGpsAndTime = {
            score,
            result: {
              event: ev,
              distanceMeters: dist,
              timeDiffMinutes: 0,
              matchReason: 'gps_and_time'
            }
          };
        }
      } else if (sameDate) {
        const score = dist + (timeDiffMin ?? 0) * 1.5;
        if (!bestGpsOnly || score < bestGpsOnly.score) {
          bestGpsOnly = {
            score,
            result: {
              event: ev,
              distanceMeters: dist,
              timeDiffMinutes: timeDiffMin,
              matchReason: 'gps_only'
            }
          };
        }
      }
    }

    if (bestGpsAndTime) return bestGpsAndTime.result;
    if (bestGpsOnly) return bestGpsOnly.result;
  }

  // 2) 시간 기반 매칭 (GPS가 없거나 실내 GPS 오차로 반경 밖일 때)
  if (hasTime) {
    const MAX_TIME_DIFF_MIN = 45;
    let bestTime: { result: PhotoMatchResult; diffMin: number } | null = null;

    for (const ev of pool) {
      if (photoDate && ev.journal_date !== photoDate) continue;
      const meta = parseMeta(ev.metadata_json);
      const startMs = parseMs(ev.timestamp);
      const endMs = meta.endTime ? parseMs(meta.endTime) : startMs;
      if (!Number.isFinite(startMs)) continue;

      const effEnd = Number.isFinite(endMs) ? Math.max(startMs, endMs) : startMs;
      let diffMin: number;
      if (takenMs >= startMs - 10 * 60 * 1000 && takenMs <= effEnd + 10 * 60 * 1000) {
        diffMin = 0;
      } else {
        diffMin = Math.round(Math.min(Math.abs(takenMs - startMs), Math.abs(takenMs - effEnd)) / 60000);
      }

      if (diffMin > MAX_TIME_DIFF_MIN) continue;

      if (!bestTime || diffMin < bestTime.diffMin) {
        const dist =
          hasGps && typeof ev.lat === 'number' && typeof ev.lng === 'number'
            ? Math.round(haversineMeters(photo.lat!, photo.lng!, ev.lat, ev.lng))
            : null;
        bestTime = {
          diffMin,
          result: {
            event: ev,
            distanceMeters: dist,
            timeDiffMinutes: diffMin,
            matchReason: 'time_only'
          }
        };
      }
    }

    if (bestTime) return bestTime.result;
  }

  return null;
}
