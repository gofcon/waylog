import { betterAuth } from 'better-auth';
import { organization } from 'better-auth/plugins';
import { getDb } from './db';

const db = getDb();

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
  secret: process.env.BETTER_AUTH_SECRET || 'dev_only_replace_with_32_char_secret_in_env',
  // 즉시 테스트 및 개발 환경을 위한 이메일 인증 활성화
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

