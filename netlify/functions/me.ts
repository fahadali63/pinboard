// GET /api/me → { owner, allowed } for the signed-in user. Lets the app show owner-only tools
// without baking the owner's email into the public build.
import type { Config } from '@netlify/functions';
import { requireUser, json } from '../lib/env.ts';

export default async (req: Request) => {
  const user = await requireUser(req);
  if (user instanceof Response) return user.status === 403 ? json({ owner: false, allowed: false }) : user;
  return json({ owner: user.owner, allowed: true });
};

export const config: Config = { path: '/api/me' };
