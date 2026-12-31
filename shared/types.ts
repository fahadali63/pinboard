import type { Alert, Partner } from './dates-data.ts';

export type Repeat = {
  freq: 'hourly' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';
  interval?: number;
  /** weekly only: 0 = Sunday … 6 = Saturday */
  days?: number[];
  /** local date YYYY-MM-DD after which it stops */
  until?: string | null;
};

export type Folder = { id: string; name: string; parent_id: string | null; sort: number; created_at: string };

export type Note = {
  id: string;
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
  /** Ids of files used in this note, kept outside the (possibly encrypted) content so they can be cleaned up. */
  files?: string[];
  paper: string;
  preview: import('./doc.ts').NotePreview | null;
  /** What it is about, when the person or Gemini said so. Without it the app reads it from the words. */
  kind?: string | null;
  created_at: string;
  updated_at: string;
};

/** Set by the server on a list that several people use. */
export type Sharing = { owner: string; members: { id: string; name: string; avatar?: import('./avatar.ts').Avatar | null }[] };
export type ReminderList = { id: string; name: string; color: string; sort: number; created_at: string; shared?: Sharing | null };

export type Reminder = {
  id: string;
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
  source: 'app' | 'voice';
  /** A habit: repeats, keeps the days it was done in `log`, and stays out of the to-do counts. */
  habit?: boolean;
  log?: string[];
  sort: number;
  created_at: string;
  updated_at: string;
};

export type KeepDate = {
  id: string;
  title: string;
  type: string;
  date: string;
  yearly: boolean;
  know_year: boolean;
  notes: string | null;
  alerts: Alert[] | null;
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
  /** The picture people in shared lists see. Letters from the name when there is none. */
  avatar?: import('./avatar.ts').Avatar | null;
  /** Things fade instead of sliding. */
  calm?: boolean;
  theme?: 'system' | 'light' | 'dark';
  /** Pure black dark theme for OLED screens. */
  amoled?: boolean;
  notesView?: 'list' | 'grid';
  appIcon?: 'ink' | 'paper' | 'volt';
  pushReminders?: boolean;
  /** "HH:mm" used when a day is given without a time. */
  defaultTime?: string;
  snoozeMinutes?: number;
  quiet?: { on: boolean; from: string; to: string };
  /** Alerts for the person's own dates and for special days. On unless set to false. */
  dateAlerts?: boolean;
  specialAlerts?: boolean;
  dates?: Partial<DatesSettings>;
  /** AES-GCM verifier for the notes password */
  lockCheck?: { salt: string; iv: string; data: string } | null;
  /** Token of the private calendar link (the server stores only its hash). */
  calendarFeed?: string | null;
  /** Calendars shown in Pinboard: private iCal addresses of the person's own calendars. */
  calendars?: { id: string; name: string; url: string; color?: string }[];
  /** Money: a monthly limit for a category of spending, in whole rupees. */
  limits?: Record<string, number>;
  /** The notifications onboarding was shown (turned on or Not now). */
  notifyAsked?: boolean;
};

export type Profile = {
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

/** Things that sync between devices, one collection per kind. */
export type Table = 'folders' | 'notes' | 'reminders' | 'lists' | 'dates' | 'profile' | MoneyTable;
/** Added in 3.2. Older apps stop syncing when they get a kind they don't know, so these only go to apps that ask. */
export type MoneyTable = 'people' | 'entries' | 'expenses';
export const MONEY: readonly MoneyTable[] = ['people', 'entries', 'expenses'];
export const TABLES: readonly Table[] = ['folders', 'notes', 'reminders', 'lists', 'dates', 'profile', ...MONEY];

export type Change = { t: Table; id: string; op: 'set' | 'del'; patch?: Record<string, unknown> };
export type SyncRow = { t: Table; id: string; rev: number; deleted?: boolean; data?: Record<string, unknown> };
