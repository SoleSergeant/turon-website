// What goes on the wire. denomailer 1.6's own quoted-printable encoder writes a space at the end
// of a line twice ("=3D20"), so readers show "=20", and breaks subjects with non-English letters.
// Base64 has neither problem, and no line can start with a "." (which SMTP treats specially).

const base64 = (s: string) => {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
};

/** The email's words, for readers that don't show HTML. */
export function plainText(html: string): string {
  return html
    .replace(/<(head|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<a\b[^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>/gi, (_, url, label) => (url.replace(/^https?:\/\//, '') === label ? label : `${label}: ${url}`))
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/tr>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const part = (type: string, content: string) => ({
  mimeType: `${type}; charset="utf-8"`,
  content: base64(content).replace(/.{76}(?=.)/g, '$&\r\n'),
  transferEncoding: 'base64',
});

export const mimeParts = (html: string, text?: string) => [part('text/plain', text?.trim() || plainText(html)), part('text/html', html)];

/** Plain English stays as it is; anything else becomes encoded words of at most 75 characters. */
export function encodeSubject(subject: string): string {
  if (/^[\x20-\x7e]*$/.test(subject) && !subject.includes('=?')) return subject;
  const words: string[] = [];
  let chunk = '';
  for (const ch of subject) {
    if (new TextEncoder().encode(chunk + ch).length > 45) { words.push(chunk); chunk = ''; }
    chunk += ch;
  }
  words.push(chunk);
  // The space in front keeps denomailer from encoding it again; readers drop it.
  return ' ' + words.map(w => `=?utf-8?B?${base64(w)}?=`).join(' ');
}
