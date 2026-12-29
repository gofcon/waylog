/**
 * 지도에 표시할 국내 관광지 목록을 Wikidata(CC0)에서 받아 app/assets/data/attractions.json 으로 저장
 * - 유명한 정도는 Wikidata 문서가 있는 언어 수(links)로 판단
 * - 실행: node scripts/build-attractions.mjs  (목록을 새로 고칠 때만)
 */
import { writeFileSync } from 'node:fs'

const OUT = new URL('../app/assets/data/attractions.json', import.meta.url)

/** 종류별 Wikidata 유형과 최소 언어 수. 앞에 있는 종류가 우선 */
const KINDS = [
  ['nature', 3, ['Q46169']],
  ['beach', 3, ['Q40080']],
  ['temple', 3, ['Q1566035', 'Q5393308', 'Q44539']],
  ['fun', 3, ['Q194195', 'Q2416723', 'Q2281788', 'Q43501', 'Q130003']],
  ['heritage', 3, ['Q16560', 'Q82117', 'Q53060', 'Q488856', 'Q5952771', 'Q57831', 'Q27628430', 'Q16190649', 'Q839954', 'Q1081138', 'Q483275', 'Q486245', 'Q210272', 'Q9259', 'Q697295', 'Q199451', 'Q109607', 'Q3253281', 'Q4989906', 'Q1195705', 'Q57821', 'Q1541002', 'Q35112127']],
  ['museum', 3, ['Q33506', 'Q207694', 'Q17431399']],
  ['market', 3, ['Q132510', 'Q3610510']],
  ['park', 3, ['Q22698', 'Q22746', 'Q1107656', 'Q167346', 'Q272231', 'Q6553474']],
  ['nature', 3, ['Q35509', 'Q2232001', 'Q34038', 'Q23790', 'Q170321', 'Q736917', 'Q12518']],
  ['nature', 6, ['Q8502', 'Q23442', 'Q162602']],
  ['landmark', 4, ['Q570116', 'Q2319498', 'Q11166728', 'Q174782', 'Q2977', 'Q56242215']],
  ['landmark', 12, ['Q11303', 'Q811979', 'Q123705']]
]
/** 위 유형이 함께 붙어 있어도 관광지로 보지 않는 것 */
const EXCLUDED_TYPES = new Set(['Q55488', 'Q928830', 'Q22808403', 'Q22808404', 'Q11670533', 'Q3918', 'Q902104', 'Q483110', 'Q1076486', 'Q490329', 'Q483515', 'Q24024848', 'Q17143371', 'Q29045252', 'Q178561', 'Q55485', 'Q245016', 'Q74539696'])
/** 유형이 특이해 빠지는 곳 */
const EXTRA = [['종묘', 'heritage'], ['전주한옥마을', 'landmark'], ['남산골한옥마을', 'landmark'], ['북촌 한옥마을', 'landmark'], ['순천만', 'nature'], ['코엑스', 'landmark'], ['롯데월드타워', 'landmark'], ['코엑스몰', 'market']]
/** 갈 수 없거나 지도에 띄울 만한 곳이 아닌 것 */
const SKIP_NAMES = /역$|층$|목록$|징비록|조선왕릉$|범종$|동종$|금관|금제|비로자나|금동|대장경판$|조선왕조|실록$|의궤$|타워팰리스|금융센터|르노코리아|텍사스거리|한류월드|^고향마을$|^제주도$/

const query = `SELECT ?item ?ko (SAMPLE(?enLabel) AS ?en) (SAMPLE(?c) AS ?coord) ?links (GROUP_CONCAT(DISTINCT STRAFTER(STR(?type),"entity/");separator="|") AS ?types) WHERE {
  ?item wdt:P17 wd:Q884; wdt:P625 ?c; wikibase:sitelinks ?links; wdt:P31 ?type. FILTER(?links >= 3)
  FILTER NOT EXISTS { ?item wdt:P576 ?gone }
  ?item rdfs:label ?ko. FILTER(LANG(?ko) = "ko")
  OPTIONAL { ?item rdfs:label ?enLabel. FILTER(LANG(?enLabel) = "en") }
} GROUP BY ?item ?ko ?links`

const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
  headers: { 'User-Agent': 'attraction-list-build/1.0', 'Accept': 'application/sparql-results+json' }
})
if (!res.ok) throw new Error(`Wikidata ${res.status}`)
const rows = (await res.json()).results.bindings

const seen = new Map()
for (const row of rows) {
  const name = row.ko.value.replace(/\s*\([^)]*\)$/, '')
  const types = row.types.value.split('|')
  const links = Number(row.links.value)
  const extra = EXTRA.find(([n]) => n === name)
  const kind = extra?.[1] ?? KINDS.find(([, min, ids]) => links >= min && types.some(id => ids.includes(id)))?.[0]
  if (!kind || SKIP_NAMES.test(name) || (!extra && types.some(id => EXCLUDED_TYPES.has(id)))) continue
  const [lng, lat] = row.coord.value.match(/-?[\d.]+/g).map(n => Math.round(Number(n) * 1e5) / 1e5)
  if (lat < 32.9 || lat > 38.7 || lng < 124.5 || lng > 132) continue
  // 같은 이름이 가까이 있으면 더 유명한 하나만
  const key = `${name}|${lat.toFixed(1)}|${lng.toFixed(1)}`
  if ((seen.get(key)?.[4] ?? 0) >= links) continue
  seen.set(key, [name, row.en?.value ?? '', lat, lng, links, kind])
}

const list = [...seen.values()].sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0], 'ko'))
writeFileSync(OUT, `[\n${list.map(item => JSON.stringify(item)).join(',\n')}\n]\n`)
console.log(`${list.length} attractions`)
