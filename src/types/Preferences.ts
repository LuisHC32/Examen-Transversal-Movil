export type UserPlan = 'free' | 'premium';
export type TextScale = 'normal' | 'grande' | 'muy_grande';

export interface AuthUser {
  id: number;
  nombre: string;
  email: string;
  plan: UserPlan;
  createdAt?: string;
}

export interface UserPreferences {
  pushActivado: boolean;
  canalRecordatorios: boolean;
  canalCambiosEstado: boolean;
  recordatoriosMin: number[];
  silencioDesde: string | null;
  silencioHasta: string | null;
  zonaHoraria: string;
  altoContraste: boolean;
  escalaTexto: TextScale;
  reducirMovimiento: boolean;
  atajosTeclado: boolean;
  updatedAt?: string;
}

export interface PlanCapabilities {
  cambioPlanDemo: boolean;
  maxRecordatoriosPorEvento: number | null;
  maxCalendarios: number;
  autoSyncCalendario: boolean;
  exportacionMasivaIcs: boolean;
  maxRecomendaciones: number;
}

export interface ProfileSummary {
  eventosCreados: number;
  eventosAsistidos: number;
}

export interface ProfileData {
  user: AuthUser;
  plan: UserPlan;
  capacidades: PlanCapabilities;
  preferencias: UserPreferences;
  resumen: ProfileSummary;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  pushActivado: true,
  canalRecordatorios: true,
  canalCambiosEstado: true,
  recordatoriosMin: [60],
  silencioDesde: null,
  silencioHasta: null,
  zonaHoraria: 'America/Santiago',
  altoContraste: false,
  escalaTexto: 'normal',
  reducirMovimiento: false,
  atajosTeclado: true,
};
