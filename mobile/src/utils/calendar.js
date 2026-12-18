// Adds an interview to the user's calendar: the device calendar on phones, an .ics file on the web.
import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar';
import { shareTextFile } from './files';

const pad = (n) => String(n).padStart(2, '0');
const icsDate = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const icsText = (s) => String(s).replace(/[\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

async function writableCalendar() {
  if (Platform.OS === 'ios') {
    try {
      return Calendar.getDefaultCalendarSync();
    } catch {
      // fall through
    }
  }
  const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  return calendars.find((c) => c.allowsModifications && c.isPrimary) || calendars.find((c) => c.allowsModifications) || null;
}

/** Returns { method: 'calendar', eventId } on phones, { method: 'ics' } on the web. */
export async function addInterviewToCalendar({ job, at, durationMinutes = 45, notes = '' }) {
  const start = new Date(at);
  const end = new Date(at + durationMinutes * 60000);
  const title = `Interview: ${job.title} at ${job.company}`;
  const description = [notes, job.url && `Job posting: ${job.url}`].filter(Boolean).join('\n\n');

  if (Platform.OS === 'web') {
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Driftwork//EN', 'BEGIN:VEVENT',
      `UID:${Date.now()}-${Math.random().toString(36).slice(2)}@driftwork`,
      `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`,
      `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(description)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    await shareTextFile(`interview-${job.company.replace(/[^\w]+/g, '-').toLowerCase()}.ics`, ics, 'text/calendar');
    return { method: 'ics' };
  }

  const { granted } = await Calendar.requestCalendarPermissions();
  if (!granted) throw new Error('Allow calendar access in Settings to add interviews.');
  const calendar = await writableCalendar();
  if (!calendar) throw new Error('No calendar on this device can be edited.');
  const event = await calendar.createEvent({ title, startDate: start, endDate: end, notes: description, alarms: [{ relativeOffset: -60 }] });
  return { method: 'calendar', eventId: event.id };
}
