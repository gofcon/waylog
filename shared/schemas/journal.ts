import { z } from 'zod'

export const saveJournalSchema = z.object({
  title: z.string().max(300).default(''),
  content: z.string().max(200_000).default(''),
  weather: z.string().max(40).default('sunny'),
  mood: z.string().max(40).default('good'),
  tags: z.string().max(1000).default('')
})
