import { retainSaveRequests } from './save-requests';
const PREFIX = 'dropmyinfo:home-draft:v1:';
export type HomeDraft = { text: string; allowed: boolean };
export function readHomeDraft(session?: string): HomeDraft | null {
  if (!session) return null;
  try {
    const value = JSON.parse(
      sessionStorage.getItem(PREFIX + session) || 'null',
    );
    return value?.version === 1 &&
      typeof value.text === 'string' &&
      value.text.length <= 250000 &&
      typeof value.allowed === 'boolean'
      ? { text: value.text, allowed: value.allowed }
      : null;
  } catch {
    return null;
  }
}
export function writeHomeDraft(session: string | undefined, draft: HomeDraft) {
  if (!session) return true;
  try {
    if (draft.text)
      sessionStorage.setItem(
        PREFIX + session,
        JSON.stringify({ version: 1, ...draft }),
      );
    else sessionStorage.removeItem(PREFIX + session);
    return true;
  } catch {
    return false;
  }
}
/** Only our tab-scoped draft keys; never clears original/note storage. */
export function retainHomeDraft(session?: string) {
  retainSaveRequests(session);
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(PREFIX) && key !== (session ? PREFIX + session : ''))
        sessionStorage.removeItem(key);
  } catch {
    /* Keep the in-memory fallback when browser storage is unavailable. */
  }
}
