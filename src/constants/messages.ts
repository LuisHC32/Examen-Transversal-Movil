export const AUTH_MESSAGES = {
  loginTitle: 'Iniciar sesión',
  loginSubtitle: 'Organiza tus eventos y actividades desde cualquier dispositivo.',
  registerTitle: 'Crear cuenta',
  forgotTitle: 'Recuperar contraseña',
  resetTitle: 'Nueva contraseña',
  nameLabel: 'Nombre completo',
  emailLabel: 'Correo electrónico',
  passwordLabel: 'Contraseña',
  newPasswordLabel: 'Nueva contraseña',
  codeLabel: 'Código de 6 dígitos',
  loginButton: 'Iniciar sesión',
  registerButton: 'Crear cuenta',
  forgotButton: 'Enviar código',
  resetButton: 'Actualizar contraseña',
  logoutButton: 'Cerrar sesión',
  goToRegister: '¿No tienes cuenta? Regístrate',
  goToLogin: '¿Ya tienes cuenta? Inicia sesión',
  goToForgot: '¿Olvidaste tu contraseña?',
  goToReset: 'Ya tengo un código',
  sessionExpired: 'Tu sesión expiró. Inicia sesión nuevamente.',
  forgotSent: 'Si el correo está registrado, recibirás un código de recuperación.',
  resetSuccess: 'Contraseña actualizada correctamente. Ya puedes iniciar sesión.',
  nameRequired: 'Ingresa tu nombre.',
  emailInvalid: 'Ingresa un correo electrónico válido.',
  passwordShort: 'La contraseña debe tener al menos 8 caracteres.',
  codeInvalid: 'Ingresa el código de 6 dígitos.',
  pendingLogoutTitle: 'Cambios pendientes sin conexión',
  pendingLogoutBody:
    'Tienes cambios guardados en este dispositivo que aún no se han sincronizado. Se conservarán hasta que vuelvas a iniciar sesión.',
  confirmLogout: 'Cerrar sesión de todas formas',
  cancel: 'Cancelar',
} as const;

export const EVENT_MESSAGES = {
  myEventsTitle: 'Mis eventos',
  exploreTitle: 'Explorar eventos',
  detailTitle: 'Detalle del evento',
  createTitle: 'Nuevo evento',
  editTitle: 'Editar evento',
  savedOffline:
    'Sin conexión. El evento se guardó en este dispositivo y se sincronizará al volver la conexión.',
  saved: 'Evento guardado',
  deleted: 'Evento eliminado',
  undo: 'Deshacer',
  statusChanged: (estado: string) => `El evento ahora está «${estado}»`,
  rsvpConfirmed: 'Confirmaste tu asistencia',
  rsvpMaybe: 'Marcaste que quizás asistas',
  rsvpDeclined: 'Indicaste que no asistirás',
  rsvpRemoved: 'Cancelaste tu respuesta de asistencia',
  conflictResolved:
    'El evento cambió en otro dispositivo; se conservó la versión del servidor.',
  emptyMyEventsTitle: 'Aún no tienes eventos',
  emptyMyEventsBody: 'Crea tu primer evento o confirma asistencia en la pestaña Explorar.',
  emptyExploreTitle: 'No hay eventos públicos disponibles',
  emptyExploreBody: 'Cuando otros usuarios publiquen eventos aparecerán aquí.',
  createButton: 'Crear evento',
  deleteConfirmTitle: 'Eliminar evento',
  deleteConfirmBody: '¿Seguro que deseas eliminar este evento?',
  deleteConfirmAction: 'Eliminar',
  searchPlaceholder: 'Buscar por título o descripción',
  noLocation: 'Sin ubicación especificada',
  readOnlyFinal: 'Este evento está en un estado final y no se puede editar.',
  statusLabels: {
    borrador: 'Borrador',
    publicado: 'Publicado',
    en_curso: 'En curso',
    cancelado: 'Cancelado',
    finalizado: 'Finalizado',
  },
  categoryLabels: {
    general: 'General',
    musica: 'Música',
    deporte: 'Deporte',
    cultura: 'Cultura',
    negocios: 'Negocios',
    educacion: 'Educación',
    comunidad: 'Comunidad',
    otro: 'Otro',
  },
  rsvpLabels: {
    asistire: 'Asistiré',
    quizas: 'Quizás',
    no_asistire: 'No asistiré',
  },
} as const;

export const SYNC_MESSAGES = {
  offline: 'Sin conexión. Tus cambios se enviarán al reconectar.',
  syncing: 'Sincronizando…',
  syncedCount: (count: number) =>
    count === 1 ? '1 cambio sincronizado' : `${count} cambios sincronizados`,
  realtimeActive: 'Tiempo real activo',
  pollingActive: 'Actualizando por sondeo',
  blockedCount: (count: number) =>
    count === 1 ? '1 cambio bloqueado · Reintentar' : `${count} cambios bloqueados · Reintentar`,
  retry: 'Reintentar',
  remoteUpdated: 'Evento actualizado desde otro dispositivo.',
  remoteCreated: 'Nuevo evento recibido desde otro dispositivo.',
  remoteDeleted: 'Un evento se eliminó en otro dispositivo.',
} as const;

export const NOTIFICATION_MESSAGES = {
  title: 'Notificaciones',
  permissionDenied:
    'Las notificaciones están desactivadas. Actívalas en los ajustes para recibir recordatorios.',
  openSettings: 'Abrir ajustes',
  emptyTitle: 'Sin notificaciones',
  emptyBody: 'Aquí verás tus recordatorios de eventos y avisos de cambios de estado.',
  markAllRead: 'Marcar todas como leídas',
  sendTest: 'Enviar notificación de prueba',
  testSent: 'Notificación de prueba enviada.',
  localOnlyNotice:
    'Este dispositivo usa recordatorios locales y el centro de notificaciones en pantalla.',
} as const;

export const CALENDAR_MESSAGES = {
  title: 'Calendarios',
  sandboxConnected: 'Conectado en modo demostración (sin cuenta real).',
  realConnected: 'Conectado con cuenta real.',
  notConnected: 'No conectado',
  connect: 'Conectar',
  disconnect: 'Desconectar',
  syncNow: 'Sincronizar ahora',
  importNow: 'Importar',
  autoSyncLabel: 'Sincronización automática',
  premiumOnly: 'Esta función es solo para el plan premium.',
  availableInPremium: 'Disponible en el plan premium',
  providerUnavailable: (proveedor: string) =>
    `No se pudo sincronizar con ${proveedor}. Lo intentaremos de nuevo.`,
  importIcs: 'Importar archivo .ics',
  exportAllIcs: 'Exportar todos mis eventos (.ics)',
  exportSingleIcs: 'Exportar archivo .ics',
  importSummary: (creados: number, actualizados: number, omitidos: number) =>
    `${creados} creados, ${actualizados} actualizados, ${omitidos} omitidos`,
  syncSummary: (sincronizados: number, errores: number) =>
    errores > 0
      ? `${sincronizados} sincronizados, ${errores} con error`
      : `${sincronizados} eventos sincronizados`,
  providerNames: {
    google: 'Google Calendar',
    outlook: 'Outlook Calendar',
  },
} as const;

export const PROFILE_MESSAGES = {
  title: 'Perfil',
  planSection: 'Tu plan',
  demoPremiumToggle: 'Activar plan premium (modo demo)',
  notificationsSection: 'Preferencias de notificación',
  accessibilitySection: 'Accesibilidad',
  createdCountLabel: 'Eventos creados',
  attendedCountLabel: 'Eventos asistidos',
  editNameLabel: 'Nombre',
  saveName: 'Guardar nombre',
  nameSaved: 'Nombre actualizado',
  preferencesSaved: 'Preferencias guardadas',
} as const;

export const SHARE_MESSAGES = {
  title: 'Compartir evento',
  nativeShare: 'Compartir con otras aplicaciones',
  shareX: 'Compartir en X',
  shareWhatsApp: 'Compartir en WhatsApp',
  shareLinkedIn: 'Compartir en LinkedIn',
  copySummary: 'Copiar resumen',
  copied: 'Resumen copiado al portapapeles',
  privateNotice:
    'Este evento es privado o borrador. Solo puedes copiar el resumen de texto.',
  similarTitle: 'Eventos similares',
  similarOfflineNotice: 'Sugerencias con los datos guardados en tu dispositivo',
  openMap: 'Abrir en el mapa',
} as const;

export const A11Y_LABELS = {
  tabMyEvents: 'Pestaña Mis eventos',
  tabExplore: 'Pestaña Explorar',
  tabNotifications: 'Pestaña Notificaciones',
  tabCalendars: 'Pestaña Calendarios',
  tabProfile: 'Pestaña Perfil',
  newEventFab: 'Nuevo evento',
  editEvent: 'Editar evento',
  deleteEvent: 'Eliminar evento',
  shareEvent: 'Compartir evento',
  changeStatus: 'Cambiar estado del evento',
  searchInput: 'Buscar eventos',
  clearSearch: 'Limpiar búsqueda',
  retrySync: 'Reintentar sincronización',
  closeDialog: 'Cerrar diálogo',
  shortcutsHelp: 'Atajos de teclado',
  openEventHint: 'Abre el detalle del evento',
  changeStatusHint: 'Cambia el estado del evento',
} as const;
