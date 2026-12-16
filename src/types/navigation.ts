import type { NavigatorScreenParams } from '@react-navigation/native';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  ResetPassword: { email?: string; infoMessage?: string } | undefined;
};

export type MainTabsParamList = {
  MisEventos: { filterAmbito?: 'mios' | 'asistire' } | undefined;
  Explorar: undefined;
  Notificaciones: undefined;
  Calendarios: undefined;
  Perfil: undefined;
};

export type AppStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabsParamList>;
  EventDetail: { eventId: string; remoteId?: number };
  EventForm: { eventId?: string } | undefined;
  CalendarSettings: undefined;
};
