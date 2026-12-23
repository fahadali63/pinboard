import type { Repeat } from './types.ts';

/** One thing Capture understood. The same shape comes from Gemini and from the on-device reader. */
export type Action = {
  type:
    | 'create_reminder' | 'complete_reminder' | 'delete_reminder' | 'reschedule_reminder' | 'query_reminders'
    | 'create_note' | 'append_note' | 'search_notes'
    | 'add_date' | 'upcoming_dates' | 'none';
  title?: string | null;
  body?: string | null;
  checklist_items?: string[] | null;
  due_local?: string | null;
  all_day?: boolean | null;
  repeat_freq?: Repeat['freq'] | null;
  repeat_interval?: number | null;
  repeat_days?: number[] | null;
  early_minutes?: number | null;
  priority?: number | null;
  flagged?: boolean | null;
  list_name?: string | null;
  folder_name?: string | null;
  target?: string | null;
  range?: 'today' | 'tomorrow' | 'week' | 'overdue' | 'upcoming' | 'all' | null;
  date?: string | null;
  date_type?: 'birthday' | 'anniversary' | 'milestone' | 'other' | null;
  know_year?: boolean | null;
};
