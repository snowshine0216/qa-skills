// The owner's free text saved in corrections.jsonl (a note or a reason). Pure.
// Line breaks and tabs stay; every other control character (C0, DEL, C1) and every bidi, zero-width or
// line/paragraph separator mark is dropped, so the file and terminal output read as they look.
export const FREE_TEXT_MAX_CHARS = 2000
const DROPPED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g

export const cleanFreeText = (text) => text.replace(/\r\n?/g, '\n').replace(DROPPED, '').trim()
