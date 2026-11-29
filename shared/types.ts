import type { Alert, Partner } from './dates-data.ts';

export type Repeat = {
  freq: 'hourly' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';
  interval?: number;
  /** weekly only: 0 = Sunday … 6 = Saturday */
  days?: number[];
  /** local date YYYY-MM-DD after which it stops */
  until?: string | null;
};

export type Folder = { id: string; user_id: string; name: string; parent_id: string | null; sort: number; created_at: string };

export type Note = {
  id: string;
  user_id: string;
  folder_id: string | null;
  title: string;
  content: Doc | null;
  plain: string;
  color: string | null;
  labels: string[];
  pinned: boolean;
  archived: boolean;
  trashed_at: string | null;
  locked: boolean;
  cipher: string | null;
  paper: string;
  preview: import('./doc.ts').NotePreview | null;
  created_at: string;
  updated_at: string;
};

export type Attachment = {
  id: string;
  user_id: string;
  note_id: string | null;
  kind: 'file' | 'image' | 'scan' | 'audio';
  name: string;
  mime: string | null;
  size: number | null;
  path: string;
  text_content: string | null;
  created_at: string;
};

export type ReminderList = { id: string; user_id: string; name: string; color: string; sort: number; created_at: string };

export type Reminder = {
  id: string;
  user_id: string;
  list_id: string | null;
  note_id: string | null;
  parent_id: string | null;
  title: string;
  notes: string | null;
  due_at: string | null;
  all_day: boolean;
  repeat: Repeat | null;
  early_minutes: number;
  priority: number;
  flagged: boolean;
  tags: string[];
  url: string | null;
  completed_at: string | null;
  notified_at: string | null;
  early_notified_at: string | null;
  source: 'app' | 'voice' | 'whatsapp'; // whatsapp: older rows only
  sort: number;
  created_at: string;
  updated_at: string;
};

export type KeepDate = {
  id: string;
  user_id: string;
  title: string;
  type: string;
  date: string;
  yearly: boolean;
  know_year: boolean;
  notes: string | null;
  alerts: Alert[] | null;
  legacy_id: string | null;
  created_at: string;
};

export type DatesSettings = {
  partner: Partner;
  partnerName: string;
  myName: string;
  specialAlerts: Alert[];
  dateAlerts: Alert[];
  disabledSpecial: string[];
  enabledSpecial: string[];
};

export type ProfileSettings = {
  theme?: 'system' | 'light' | 'dark';
  /** Pure black dark theme for OLED screens. */
  amoled?: boolean;
  notesView?: 'list' | 'grid';
  pushReminders?: boolean;
  dates?: Partial<DatesSettings>;
  /** AES-GCM verifier for the notes password */
  lockCheck?: { salt: string; iv: string; data: string } | null;
  /** Token of the private calendar link (only its hash is stored in calendar_links). */
  calendarFeed?: string | null;
  /** Calendars shown in Pinboard: private iCal addresses of the person's own calendars. */
  calendars?: { id: string; name: string; url: string; color?: string }[];
  /** The notifications onboarding was shown (turned on or Not now). */
  notifyAsked?: boolean;
};

export type Profile = {
  id: string;
  display_name: string | null;
  timezone: string;
  settings: ProfileSettings;
};

/** Minimal TipTap / ProseMirror JSON */
export type DocNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};
export type Doc = DocNode & { type: 'doc' };
