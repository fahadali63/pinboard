// Every address the server answers, and the function behind it. One bundle serves them all.
import { json } from './lib/env.ts';
import * as ask from './functions/ask.ts';
import * as assist from './functions/assist.ts';
import * as auth from './functions/auth.ts';
import * as calendarEvents from './functions/calendar-events.ts';
import * as calendarFeed from './functions/calendar-feed.ts';
import * as control from './functions/control.ts';
import * as dispatch from './functions/dispatch.ts';
import * as files from './functions/files.ts';
import * as google from './functions/google.ts';
import * as mcp from './functions/mcp.ts';
import * as me from './functions/me.ts';
import * as oauth from './functions/oauth.ts';
import * as organize from './functions/organize.ts';
import * as push from './functions/push.ts';
import * as reminderAction from './functions/reminder-action.ts';
import * as search from './functions/search.ts';
import * as share from './functions/share.ts';
import * as sync from './functions/sync.ts';
import * as vision from './functions/vision.ts';

const routes = [ask, assist, auth, calendarEvents, calendarFeed, control, dispatch, files, google, mcp, me, oauth, organize, push, reminderAction, search, share, sync, vision]
  .flatMap((m) => m.paths.map((p) => ({ test: new RegExp(`^${p.replace(/\./g, '\\.').replace(/:\w+/g, '[^/]+')}$`), run: m.default })));

export async function route(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname;
  return routes.find((r) => r.test.test(path))?.run(req) ?? json({ error: 'Not found' }, 404);
}
