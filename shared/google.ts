// What the server sends the app about a connected Google account.
export type GoogleTask = { id: string; list: string; listName: string; title: string; /** YYYY-MM-DD */ due: string | null };
export type GoogleMail = { id: string; thread: string; subject: string; from: string; at: string; starred: boolean };
export type GooglePart = 'calendar' | 'tasks' | 'mail';
export type GoogleData = {
  /** This Pinboard can connect Google, for this person. */
  ready: boolean;
  connected: boolean;
  /** Was connected, but Google stopped accepting it. */
  ended?: boolean;
  email?: string;
  /** What the person agreed to. They can leave parts out. */
  parts: GooglePart[];
  events: { calendar: string; color?: string; title: string; start: string; end: string; allDay: boolean; location?: string }[];
  tasks: GoogleTask[];
  mail: GoogleMail[];
  /** Parts that couldn't be read just now. */
  failed: GooglePart[];
};
