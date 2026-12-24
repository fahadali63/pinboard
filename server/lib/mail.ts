// Sign-in emails over any SMTP account (Gmail with an app password works).
import nodemailer from 'nodemailer';
import { env, optEnv } from './env.ts';

export const mailReady = () => !!(optEnv('SMTP_USER') && optEnv('SMTP_PASS'));

export async function sendSignIn(to: string, code: string, link: string) {
  const port = Number(optEnv('SMTP_PORT', '465'));
  const t = nodemailer.createTransport({
    host: optEnv('SMTP_HOST', 'smtp.gmail.com'), port, secure: port === 465,
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
    connectionTimeout: 8000, socketTimeout: 12000,
    ...(optEnv('SMTP_INSECURE') === 'test' ? { secure: false, ignoreTLS: true } : {}),
  });
  await t.sendMail({
    from: optEnv('MAIL_FROM') || `Pinboard <${env('SMTP_USER')}>`,
    to,
    subject: `${code} is your Pinboard code`,
    text: `Your sign-in code is ${code}\n\nOr open this link on the device you want to sign in on:\n${link}\n\nBoth work once and stop working in 15 minutes. If you didn't ask for this, ignore this email.`,
    html: `<!doctype html><body style="margin:0;background:#f4f5f0;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#141612">
<table role="presentation" align="center" width="100%" style="max-width:440px;background:#fff;border-radius:24px;padding:32px"><tr><td>
<p style="margin:0 0 20px;font-size:20px;font-weight:700;letter-spacing:-.4px">pinboard<span style="color:#8fb327">.</span></p>
<p style="margin:0 0 8px;font-size:15px;color:#686d63">Your sign-in code</p>
<p style="margin:0 0 24px;font-size:36px;font-weight:700;letter-spacing:6px">${code}</p>
<a href="${link}" style="display:block;background:#cbee5b;color:#0c0e0b;text-decoration:none;text-align:center;font-weight:600;font-size:15px;padding:14px;border-radius:999px">Sign in to Pinboard</a>
<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#686d63">Both work once and stop working in 15 minutes. If you didn't ask for this, ignore this email.</p>
</td></tr></table></body>`,
  });
}
