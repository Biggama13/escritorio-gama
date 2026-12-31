// Regras de negócio puras do Escritório Gama (sem I/O, fáceis de testar e reutilizar).
import {
  GAMA_BUSINESS_HOURS,
  GAMA_CITIES_EXPANSION,
  GAMA_MAX_PENDING_DOSSIERS,
  GAMA_NICHES,
  GAMA_TIMEZONE,
  type DuplicateCheckInput,
  type GamaLead,
  type GamaNiche,
  type SearchGateStatus,
  type SearchGateSummaryItem,
} from '../../shared/gama-types';

const BUSINESS_WEEKDAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);

const SAO_PAULO_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: GAMA_TIMEZONE,
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** Normaliza texto para comparação: minúsculas, sem acentos e espaços colapsados. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Mantém apenas dígitos; retorna string vazia se tiver menos de 8 dígitos válidos. */
export function normalizePhone(s: string): string {
  const digits = s.replace(/\D/g, '');
  return digits.length >= 8 ? digits : '';
}

/** Extrai o handle limpo de um perfil do Instagram (URL ou @usuario). */
export function normalizeInstagram(s: string): string {
  let clean = s.trim().toLowerCase();
  clean = clean.replace(/^https?:\/\/(www\.)?instagram\.com\//, '');
  clean = clean.split(/[?#]/)[0] ?? '';
  clean = clean.replace(/^@+/, '').replace(/\/+$/g, '').trim();
  return clean;
}

/** Gera chaves estáveis de deduplicação para um comércio. */
export function buildDedupeKeys(input: DuplicateCheckInput): string[] {
  const keys = new Set<string>();
  const city = normalizeText(input.city);
  const name = normalizeText(input.businessName);
  if (city && name) keys.add(`name:${city}:${name}`);

  if (input.instagram) {
    const ig = normalizeInstagram(input.instagram);
    if (ig) keys.add(`ig:${ig}`);
  }
  if (input.whatsapp) {
    const wa = normalizePhone(input.whatsapp);
    if (wa) keys.add(`phone:${wa}`);
  }
  if (input.phone) {
    const ph = normalizePhone(input.phone);
    if (ph) keys.add(`phone:${ph}`);
  }
  return [...keys];
}

/**
 * Retorna true se `nowMs` estiver dentro da janela comercial da Gama
 * (segunda a sexta, 8h às 17h) no fuso fixo `America/Sao_Paulo`.
 */
export function isBusinessHoursSaoPaulo(nowMs: number): boolean {
  const parts = SAO_PAULO_FMT.formatToParts(new Date(nowMs));
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '';
  const hour = Number.parseInt(hourStr, 10);
  if (!BUSINESS_WEEKDAYS.has(weekday) || !Number.isFinite(hour)) return false;
  return hour >= GAMA_BUSINESS_HOURS.startHour && hour < GAMA_BUSINESS_HOURS.endHour;
}

/**
 * O limite de 10 dossiês conta APENAS dossiês com status `pendente`.
 * Leads `assumido`, `adiado` ou `descartado` NÃO ocupam vaga na fila.
 */
export function isPendingDossier(lead: GamaLead): boolean {
  return lead.dossier?.status === 'pendente';
}

/** Calcula o gate da busca (sem vazar chaves ilimitadas de leads). */
export function computeSearchGate(
  leads: readonly GamaLead[],
  nowMs: number,
  currentCity: string = GAMA_CITIES_EXPANSION[0],
): SearchGateStatus {
  let pendingDossiers = 0;
  const byCityNiche = new Map<string, SearchGateSummaryItem>();

  for (const lead of leads) {
    const pending = isPendingDossier(lead);
    if (pending) pendingDossiers++;
    const key = `${normalizeText(lead.city)}|${lead.niche}`;
    const existing = byCityNiche.get(key);
    if (existing) {
      existing.totalLeads++;
      if (pending) existing.pendingDossiers++;
    } else {
      byCityNiche.set(key, {
        city: lead.city,
        niche: lead.niche as GamaNiche,
        totalLeads: 1,
        pendingDossiers: pending ? 1 : 0,
      });
    }
  }

  const summaryByCityNiche = [...byCityNiche.values()].sort(
    (a, b) => a.city.localeCompare(b.city, 'pt-BR') || a.niche.localeCompare(b.niche),
  );

  if (pendingDossiers >= GAMA_MAX_PENDING_DOSSIERS) {
    return {
      canSearch: false,
      reason: 'queue_limit',
      timezone: GAMA_TIMEZONE,
      pendingDossiers,
      maxDossiers: GAMA_MAX_PENDING_DOSSIERS,
      currentCity,
      niches: GAMA_NICHES,
      summaryByCityNiche,
    };
  }

  if (!isBusinessHoursSaoPaulo(nowMs)) {
    return {
      canSearch: false,
      reason: 'outside_business_hours',
      timezone: GAMA_TIMEZONE,
      pendingDossiers,
      maxDossiers: GAMA_MAX_PENDING_DOSSIERS,
      currentCity,
      niches: GAMA_NICHES,
      summaryByCityNiche,
    };
  }

  return {
    canSearch: true,
    timezone: GAMA_TIMEZONE,
    pendingDossiers,
    maxDossiers: GAMA_MAX_PENDING_DOSSIERS,
    currentCity,
    niches: GAMA_NICHES,
    summaryByCityNiche,
  };
}
