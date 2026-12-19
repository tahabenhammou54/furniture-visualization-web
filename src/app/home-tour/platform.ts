/**
 * What differs between the website and the phone app. The app keeps its own copy of this file;
 * every other file in this folder is the same in both.
 */

/** A finger is the main pointer (phones and tablets): the help shows touch gestures instead of keys. */
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** There is a plans page to send people to when their tours for the month are used. */
export const CAN_UPGRADE = true;

/** The page can go full screen (not on iPhones). */
export const CAN_FULLSCREEN = typeof document !== 'undefined' && typeof document.documentElement.requestFullscreen === 'function';

/** The browser can print (the floor plan's PDF export prints to PDF). */
export const CAN_PRINT = true;

/** Hands a file to the person: 'saved' when it was downloaded, 'shared' when it went to a share sheet. */
export async function saveFile(blob: Blob, name: string): Promise<'saved' | 'shared'> {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return 'saved';
}
