// Sign-in emails over any SMTP account (Gmail with an app password works).
import nodemailer from 'nodemailer';
import { env, optEnv } from './env.ts';

export const mailReady = () => !!(optEnv('SMTP_USER') && optEnv('SMTP_PASS'));

async function post(to: string, subject: string, text: string, inner: string) {
  const port = Number(optEnv('SMTP_PORT', '465'));
  const t = nodemailer.createTransport({
    // Google shows app passwords in groups of four. The spaces are not part of them.
    host: optEnv('SMTP_HOST', 'smtp.gmail.com'), port, secure: port === 465,
    auth: { user: env('SMTP_USER').trim(), pass: optEnv('SMTP_HOST') ? env('SMTP_PASS') : env('SMTP_PASS').replace(/\s/g, '') },
    connectionTimeout: 8000, socketTimeout: 12000,
    ...(optEnv('SMTP_INSECURE') === 'test' ? { secure: false, ignoreTLS: true } : {}),
  });
  await t.sendMail({ from: optEnv('MAIL_FROM') || `Pinboard <${env('SMTP_USER').trim()}>`, to, subject, text,
    html: `<!doctype html><body style="margin:0;background:#f6f6f7;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#111113">
<table role="presentation" align="center" width="100%" style="max-width:440px;background:#fff;border-radius:24px;padding:32px"><tr><td>
<p style="margin:0 0 20px;font-size:20px;font-weight:700;letter-spacing:-.4px">pinboard<span style="color:#ff4a1c">.</span></p>
${inner}
</td></tr></table></body>` });
}
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const button = (href: string, label: string) => `<a href="${esc(href)}" style="display:block;background:#ff4a1c;color:#111113;text-decoration:none;text-align:center;font-weight:600;font-size:15px;padding:14px;border-radius:999px">${label}</a>`;
const small = (t: string) => `<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#5f5f67">${t}</p>`;

export const sendSignIn = (to: string, code: string, link: string) => post(to, `${code} is your Pinboard code`,
  `Your sign-in code is ${code}\n\nOr open this link on the device you want to sign in on:\n${link}\n\nBoth work once and stop working in 15 minutes. If you didn't ask for this, ignore this email.`,
  `<p style="margin:0 0 8px;font-size:15px;color:#5f5f67">Your sign-in code</p>
<p style="margin:0 0 24px;font-size:36px;font-weight:700;letter-spacing:6px">${code}</p>
${button(link, 'Sign in to Pinboard')}${small("Both work once and stop working in 15 minutes. If you didn't ask for this, ignore this email.")}`);

export function sendInvite(to: string, by: string, list: string, link: string) {
  const one = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, 60);
  const who = one(by), what = one(list);
  return post(to, `${who} shared a list with you on Pinboard`, `${who} would like your help with "${what}".\n\nSign in with this address and it waits in your Inbox:\n${link}\n\nDon't know them? Ignore this email.`,
    `<p style="margin:0 0 24px;font-size:20px;line-height:1.4;font-weight:700">${esc(who)} would like your help with “${esc(what)}”</p>
${button(link, 'Open Pinboard')}${small("Sign in with this address and the list waits in your Inbox. Don't know them? Ignore this email.")}`);
}
export const sendTest = (to: string) => post(to, 'Email works on your Pinboard', 'People can now sign in with an email code.', '<p style="margin:0;font-size:20px;line-height:1.4;font-weight:700">Email works. People can now sign in with an email code.</p>');
