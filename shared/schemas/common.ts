import { z } from 'zod'

/** YYYY-MM-DD */
export const dateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다.')

const emptyToNull = (v: unknown) => (v === '' || v === null || v === undefined ? null : v)

/** 숫자 또는 숫자 문자열, ''·null 은 null */
export const nullableNumberSchema = z.preprocess(emptyToNull, z.coerce.number().finite().nullable())

export const latSchema = z.coerce.number().finite().min(-90).max(90)
export const lngSchema = z.coerce.number().finite().min(-180).max(180)
export const nullableLatSchema = z.preprocess(emptyToNull, latSchema.nullable())
export const nullableLngSchema = z.preprocess(emptyToNull, lngSchema.nullable())

export const idSchema = z.string().trim().min(1).max(200)

/** 이벤트 ID 배열 (중복·빈 값 제거) */
export const idListSchema = z.array(z.unknown())
  .transform(list => Array.from(new Set(list.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))))
  .pipe(z.array(z.string()).min(1, '유효한 ID가 없습니다.').max(5000))
