import { fetchWorkspaceApi } from './googleAuth';

export interface BusyWindow {
  start: string;
  end: string;
}

/**
 * Queries real busy windows from the authorized user's primary Google Calendar
 * using the FreeBusy API (calendar.freebusy).
 */
export async function fetchGoogleCalendarBusyWindows(
  timeMin: string,
  timeMax: string
): Promise<BusyWindow[]> {
  const data = await fetchWorkspaceApi<{
    calendars?: { primary?: { busy?: BusyWindow[] } };
  }>(
    'https://www.googleapis.com/calendar/v3/freeBusy',
    {
      method: 'POST',
      body: JSON.stringify({
        timeMin,
        timeMax,
        timeZone: 'America/Montevideo',
        items: [{ id: 'primary' }],
      }),
    },
    { interactive: false }
  );
  return data.calendars?.primary?.busy || [];
}

/**
 * Creates a real Google Calendar appointment event on the authorized primary calendar.
 * Must only be invoked from an explicit user confirmation modal action.
 */
export async function createGoogleCalendarEvent(params: {
  summary: string;
  description: string;
  startIso: string;
  endIso: string;
  timeZone: string;
  attendeeEmail: string;
}): Promise<{ id: string; htmlLink: string }> {
  return fetchWorkspaceApi<{ id: string; htmlLink: string }>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all',
    {
      method: 'POST',
      body: JSON.stringify({
        summary: params.summary,
        description: params.description,
        start: { dateTime: params.startIso, timeZone: params.timeZone },
        end: { dateTime: params.endIso, timeZone: params.timeZone },
        attendees: [{ email: params.attendeeEmail }],
        reminders: {
          useDefault: false,
          overrides: [
            { method: 'email', minutes: 120 },
            { method: 'popup', minutes: 30 },
          ],
        },
      }),
    },
    { interactive: true }
  );
}

/**
 * Encodes a UTF-8 RFC 2822 multipart/mixed message with plain text body
 * and a Base64-encoded PDF attachment into base64url for Gmail API messages.send.
 */
export function encodeMultipartEmailWithPdfToBase64Url(params: {
  to: string;
  subject: string;
  bodyText: string;
  pdfFilename: string;
  pdfBase64: string;
}): string {
  const boundary = `convoz_boundary_${Date.now()}`;
  const encodedSubject = `=?UTF-8?B?${utf8ToBase64(params.subject)}?=`;
  const wrappedPdf = params.pdfBase64.replace(/.{1,76}/g, '$&\r\n').trim();

  const mime = [
    `To: ${params.to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    utf8ToBase64(params.bodyText).replace(/.{1,76}/g, '$&\r\n').trim(),
    '',
    `--${boundary}`,
    `Content-Type: application/pdf; name="${params.pdfFilename}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${params.pdfFilename}"`,
    '',
    wrappedPdf,
    '',
    `--${boundary}--`,
  ].join('\r\n');

  return utf8ToBase64(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin);
}

/**
 * Sends confirmation email with PDF attachment via Gmail API (gmail.send).
 * Must only be invoked from an explicit user confirmation modal action.
 */
export async function sendGmailConfirmationWithPdf(params: {
  to: string;
  subject: string;
  bodyText: string;
  pdfFilename: string;
  pdfBase64: string;
}): Promise<{ id: string }> {
  const raw = encodeMultipartEmailWithPdfToBase64Url(params);
  return fetchWorkspaceApi<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      body: JSON.stringify({ raw }),
    },
    { interactive: true }
  );
}

/**
 * Builds a direct "Add to Google Calendar" URL for instant calendar saving
 * even before custom OAuth credentials are configured.
 */
export function buildGoogleCalendarDeepLink(params: {
  title: string;
  details: string;
  startIso: string;
  endIso: string;
}): string {
  const fmt = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const qs = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title,
    details: params.details,
    dates: `${fmt(params.startIso)}/${fmt(params.endIso)}`,
  });
  return `https://calendar.google.com/calendar/render?${qs.toString()}`;
}
