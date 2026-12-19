// 작은 zip 읽기 (AI 대화 내보내기 파일 등을 브라우저에서 풀기)
// - 저장(0) · deflate(8) 방식만 지원, 압축 해제는 표준 DecompressionStream('deflate-raw') 사용
// - 중앙 디렉터리 기준으로 읽으므로 데이터 디스크립터를 쓰는 zip 도 크기를 알 수 있음
// - ZIP64(4GB 이상 · 항목 65535개 이상)는 지원하지 않음

export interface ZipTextEntry {
  name: string
  text: string
}

const EOCD_SIG = 0x06054B50
const CENTRAL_SIG = 0x02014B50
const LOCAL_SIG = 0x04034B50

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function findEndOfCentralDirectory(view: DataView): number {
  // 주석이 붙으면 끝에서 최대 65535 + 22 바이트 앞까지 있을 수 있음
  const min = Math.max(0, view.byteLength - 65557)
  for (let i = view.byteLength - 22; i >= min; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) return i
  }
  return -1
}

/**
 * zip 안에서 이름이 filter 를 통과한 파일을 텍스트(UTF-8)로 읽음
 * @throws Error('zip_invalid' | 'zip_unsupported')
 */
export async function readZipTextEntries(
  input: ArrayBuffer | Uint8Array,
  filter: (name: string) => boolean = () => true
): Promise<ZipTextEntry[]> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = findEndOfCentralDirectory(view)
  if (eocd < 0) throw new Error('zip_invalid')

  const entryCount = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true)
  if (entryCount === 0xFFFF || offset === 0xFFFFFFFF) throw new Error('zip_unsupported')

  const decoder = new TextDecoder('utf-8')
  const result: ZipTextEntry[] = []

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(offset, true) !== CENTRAL_SIG) throw new Error('zip_invalid')
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    offset += 46 + nameLength + extraLength + commentLength

    if (name.endsWith('/') || !filter(name)) continue
    if (compressedSize === 0xFFFFFFFF || localOffset === 0xFFFFFFFF) throw new Error('zip_unsupported')
    if (view.getUint32(localOffset, true) !== LOCAL_SIG) throw new Error('zip_invalid')

    // 로컬 헤더의 이름 · extra 길이는 중앙 디렉터리와 다를 수 있어 따로 읽음
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true)
    const raw = bytes.subarray(dataStart, dataStart + compressedSize)

    let data: Uint8Array
    if (method === 0) data = raw
    else if (method === 8) data = await inflateRaw(raw)
    else throw new Error('zip_unsupported')

    result.push({ name, text: decoder.decode(data) })
  }
  return result
}
