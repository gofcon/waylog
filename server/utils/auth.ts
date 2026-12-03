import { randomBytes } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { organization } from 'better-auth/plugins';
import { getDb } from './db';

const db = getDb();

function resolveAuthSecret(): string {
  const envSecret = process.env.BETTER_AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }

  // .env에 시크릿이 없으면 로컬 SQLite에 암호학적 난수 시크릿을 1회 생성·보관하여 재시작 후에도 세션 유지
  const existing = db
    .prepare("SELECT value FROM settings WHERE key = 'internal_auth_secret'")
    .get() as { value?: string } | undefined;

  if (existing?.value && existing.value.length >= 32) {
    return existing.value;
  }

  const generated = randomBytes(32).toString('hex');
  db.prepare(`
    INSERT INTO settings (key, value) VALUES ('internal_auth_secret', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(generated);

  return generated;
}

// Google OAuth 자격증명이 있는 경우에만 소셜 로그인 프로바이더 활성화
const socialProviders: Record<string, any> = {};

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  };
}

export const auth = betterAuth({
  database: db,
  baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:3000',
  secret: resolveAuthSecret(),
  // 이메일 및 비밀번호 인증
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: Object.keys(socialProviders).length > 0 ? socialProviders : undefined,
  plugins: [
    organization({
      // 사용자당 조직 생성 최대 3개 제한
      organizationLimit: 3,
    }),
  ],
});
