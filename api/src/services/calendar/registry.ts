import { GoogleCalendarProvider } from './googleProvider';
import { OutlookCalendarProvider } from './outlookProvider';
import { SandboxCalendarProvider } from './sandboxProvider';
import type { CalendarProvider, CalendarProviderName } from './types';

const testOverrides = new Map<CalendarProviderName, CalendarProvider>();

export function setCalendarProviderOverrideForTest(
  provider: CalendarProviderName,
  instance: CalendarProvider | null
): void {
  if (instance) {
    testOverrides.set(provider, instance);
  } else {
    testOverrides.delete(provider);
  }
}

export function getCalendarProvider(provider: CalendarProviderName): CalendarProvider {
  const override = testOverrides.get(provider);
  if (override) {
    return override;
  }

  if (provider === 'google') {
    const clientId = (process.env.GOOGLE_CLIENT_ID ?? '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET ?? '').trim();
    const redirectUri = (process.env.GOOGLE_REDIRECT_URI ?? '').trim();
    if (clientId && clientSecret && redirectUri) {
      return new GoogleCalendarProvider({ clientId, clientSecret, redirectUri });
    }
    return new SandboxCalendarProvider('google');
  }

  const clientId = (process.env.MICROSOFT_CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.MICROSOFT_CLIENT_SECRET ?? '').trim();
  const redirectUri = (process.env.MICROSOFT_REDIRECT_URI ?? '').trim();
  if (clientId && clientSecret && redirectUri) {
    return new OutlookCalendarProvider({ clientId, clientSecret, redirectUri });
  }
  return new SandboxCalendarProvider('outlook');
}
