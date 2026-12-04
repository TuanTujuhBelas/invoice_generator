import { getCloudflareContext } from '@opennextjs/cloudflare'
import { headers } from 'next/headers'
import { DEV_USER_EMAIL } from '@/lib/config'
import { AppError } from '@/lib/errors'
import { toAccessIdentity, verifyAccessJwt, type AccessIdentity } from './access-jwt'

export type CurrentUser = {
  email: string
}

const ACCESS_JWT_HEADER = 'cf-access-jwt-assertion'

/** Server-only. Verifies the Cloudflare Access JWT once and says who is calling. */
async function getAccessIdentity(): Promise<AccessIdentity | null> {
  if (process.env.NODE_ENV === 'development') {
    return { kind: 'user', email: DEV_USER_EMAIL }
  }

  const token = (await headers()).get(ACCESS_JWT_HEADER)
  if (!token) return null

  const { env } = await getCloudflareContext({ async: true })
  // Widened from the literal types wrangler generates for vars.
  const teamDomain: string = env.ACCESS_TEAM_DOMAIN
  const audience: string = env.ACCESS_AUD
  const serviceClientId: string = env.ACCESS_SERVICE_CLIENT_ID
  if (!teamDomain || !audience) {
    // Fail closed: production without Access config must not serve data.
    console.error(JSON.stringify({ event: 'auth.config_missing' }))
    return null
  }

  const payload = await verifyAccessJwt(token, { teamDomain, audience })
  return payload ? toAccessIdentity(payload, serviceClientId) : null
}

/** Server-only. Returns the signed-in person, or null. Service tokens are never a user. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const identity = await getAccessIdentity()
  return identity?.kind === 'user' ? { email: identity.email } : null
}

/** Use on the first line of every Server Action, Route Handler, and data read. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) {
    throw new AppError('UNAUTHORIZED', 'Sesi tidak valid. Silakan masuk kembali.')
  }
  return user
}

/**
 * Only for the print page that Browser Rendering opens to make a PDF. Accepts a signed-in user
 * or the configured Access service token. Returns the actor name for logs.
 */
export async function requirePrintAccess(): Promise<string> {
  const identity = await getAccessIdentity()
  if (!identity) throw new AppError('UNAUTHORIZED', 'Sesi tidak valid.')
  return identity.kind === 'user' ? identity.email : 'system:pdf'
}
