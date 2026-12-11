export const AUTO_REFLECTED_SECTION_HEADER = '### 📌 활동 기록에서 반영된 항목';

export interface JournalSyncEvent {
  id: string;
  timestamp?: string | null;
  source?: string | null;
  category?: string | null;
  title?: string | null;
  custom_title?: string | null;
  description?: string | null;
  amount?: number | null;
}

export function getEventIdMarker(eventId: string): string {
  return `<!-- id:${eventId} -->`;
}

export function formatJournalEventLine(ev: JournalSyncEvent): string {
  const ts = ev.timestamp || '';
  const time = ts.includes('T') ? ts.split('T')[1].substring(0, 5) : '';
  const timeBadge = time ? `**[${time}]** ` : '';
  const displayTitle = (ev.custom_title || ev.title || '').trim();
  const marker = getEventIdMarker(ev.id);

  if (ev.category === 'browse' || ev.source === 'chrome') {
    return `- ${timeBadge}🌐 [${displayTitle}](${ev.description || ''}) ${marker}\n`;
  }
  if (ev.category === 'location') {
    return `- ${timeBadge}📍 **${displayTitle}**${ev.description ? ` (${ev.description})` : ''} ${marker}\n`;
  }
  if (ev.amount) {
    return `- ${timeBadge}💳 **${displayTitle}** (${ev.amount.toLocaleString()}원) ${marker}\n`;
  }
  if (ev.source === 'whatsapp') {
    return `- ${timeBadge}💬 **${displayTitle}**${ev.description ? ` (${ev.description})` : ''} ${marker}\n`;
  }
  return `- ${timeBadge}• **${displayTitle}**${ev.description ? ` (${ev.description})` : ''} ${marker}\n`;
}

export function appendEventLinesToJournalContent(content: string, addedLines: string): string {
  if (!addedLines) return (content || '').trim();
  const base = (content || '').trimEnd();

  if (!base) {
    return `${AUTO_REFLECTED_SECTION_HEADER}\n${addedLines}`.trim();
  }
  if (!base.includes(AUTO_REFLECTED_SECTION_HEADER)) {
    return `${base}\n\n${AUTO_REFLECTED_SECTION_HEADER}\n${addedLines}`.trim();
  }
  return `${base}\n${addedLines}`.trim();
}

const ANY_EVENT_MARKER_RE = /<!--\s*id:[^\s>]+\s*-->/;
const AUTO_BULLET_LINE_RE = /^\s*-\s+\*\*\[(\d{2}:\d{2})\]\*\*\s+(?:📍|🌐|💳|💬|•)\s+/;

/**
 * 일기 본문에서 삭제/반영취소된 이벤트의 자동 반영 라인만 안전하게 제거합니다.
 * - 최우선: `<!-- id:${ev.id} -->` 마커가 포함된 줄 제거
 * - 레거시 호환: ID 마커가 도입되기 전에 자동 생성된 `- **[HH:mm]** 📍 **장소명**` 형식의 줄만 정밀 매칭 제거
 * - 사용자가 직접 작성한 일반 문장은 절대 건드리지 않습니다.
 */
export function removeEventsFromJournalContent(content: string, events: JournalSyncEvent[]): string {
  if (!content || events.length === 0) return content || '';

  const eventIdSet = new Set(events.map(ev => ev.id).filter(Boolean));
  const legacyTargets = events.map(ev => {
    const ts = ev.timestamp || '';
    const evTime = ts.includes('T') ? ts.split('T')[1].substring(0, 5) : '';
    const titles = Array.from(
      new Set([ev.custom_title, ev.title].map(t => (t || '').trim()).filter(Boolean))
    );
    return { evTime, titles };
  });

  const lines = content.split('\n');
  const filteredLines = lines.filter((line: string) => {
    // 1. 명시적 ID 마커가 있는 경우, 해당 ID와 정확히 일치할 때만 제거
    const markerMatch = line.match(/<!--\s*id:([^\s>]+)\s*-->/);
    if (markerMatch) {
      return !eventIdSet.has(markerMatch[1]);
    }

    // 2. ID 마커가 없는 레거시 자동 생성 라인 형식(`- **[HH:mm]** 📍 ...`)인 경우에만 시간+정확한 제목 토큰 일치 시 제거
    if (!ANY_EVENT_MARKER_RE.test(line)) {
      const autoMatch = line.match(AUTO_BULLET_LINE_RE);
      if (autoMatch) {
        const lineTime = autoMatch[1];
        for (const target of legacyTargets) {
          if (!target.evTime || target.evTime !== lineTime) continue;
          const matchedTitle = target.titles.some(
            t => line.includes(`**${t}**`) || line.includes(`[${t}](`)
          );
          if (matchedTitle) return false;
        }
      }
    }

    return true;
  });

  // 자동 반영 섹션 아래에 항목이 하나도 남지 않은 경우 빈 섹션 헤더 정리
  const cleanedLines: string[] = [];
  for (let i = 0; i < filteredLines.length; i++) {
    const trimmed = filteredLines[i].trim();
    if (trimmed === AUTO_REFLECTED_SECTION_HEADER) {
      let j = i + 1;
      while (j < filteredLines.length && filteredLines[j].trim() === '') {
        j++;
      }
      const nextLine = j < filteredLines.length ? filteredLines[j].trim() : '';
      // 섹션 아래가 문서 끝이거나 곧바로 다른 마크다운 헤딩이면 빈 자동 섹션 헤더 제거
      if (!nextLine || /^#{1,6}\s+/.test(nextLine)) {
        continue;
      }
    }
    cleanedLines.push(filteredLines[i]);
  }

  return cleanedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
