import { describe, expect, it } from 'vitest';
import type { GamaLead } from '../../shared/gama-types';
import {
  buildDedupeKeys,
  computeSearchGate,
  isBusinessHoursSaoPaulo,
  isPendingDossier,
  normalizeInstagram,
  normalizePhone,
  normalizeText,
} from './rules';

function makeLead(id: string, dossierStatus?: 'pendente' | 'assumido' | 'adiado' | 'descartado'): GamaLead {
  const now = Date.parse('2026-12-28T12:00:00Z');
  return {
    id,
    dedupeKeys: [`name:santos:lead ${id}`],
    businessName: `Lead ${id}`,
    niche: 'barbearia',
    city: 'Santos',
    presence: 'sem_site',
    contacts: { whatsapp: `1399999${id.padStart(4, '0')}` },
    stage: dossierStatus ? 'dossie' : 'busca',
    preview: { status: 'nao_iniciada', updatedAt: now },
    doNotContact: false,
    createdAt: now,
    updatedAt: now,
    messages: [],
    history: [],
    ...(dossierStatus
      ? {
          dossier: {
            status: dossierStatus,
            owner: dossierStatus === 'assumido' ? 'lucas' : null,
            updatedAt: now,
          },
        }
      : {}),
  };
}

describe('regras de negócio da Gama (rules.ts)', () => {
  it('respeita a janela comercial seg–sex 8h–17h em America/Sao_Paulo (UTC-3)', () => {
    // Segunda 2026-12-28
    expect(isBusinessHoursSaoPaulo(Date.parse('2026-12-28T10:59:59Z'))).toBe(false); // 07:59:59 BRT
    expect(isBusinessHoursSaoPaulo(Date.parse('2026-12-28T11:00:00Z'))).toBe(true); // 08:00 BRT
    // Quarta 2026-12-30 12:30 BRT
    expect(isBusinessHoursSaoPaulo(Date.parse('2026-12-30T15:30:00Z'))).toBe(true);
    // Sexta 2027-01-01
    expect(isBusinessHoursSaoPaulo(Date.parse('2027-01-01T19:59:00Z'))).toBe(true); // 16:59 BRT
    expect(isBusinessHoursSaoPaulo(Date.parse('2027-01-01T20:00:00Z'))).toBe(false); // 17:00 BRT
    // Sábado 2027-01-02 10:00 BRT e Domingo 2027-01-03 14:00 BRT
    expect(isBusinessHoursSaoPaulo(Date.parse('2027-01-02T13:00:00Z'))).toBe(false);
    expect(isBusinessHoursSaoPaulo(Date.parse('2027-01-03T17:00:00Z'))).toBe(false);
  });

  it('normaliza texto, telefone e Instagram para deduplicação consistente', () => {
    expect(normalizeText('  Barbearia São José!!  ')).toBe('barbearia sao jose');
    expect(normalizePhone('+55 (13) 99999-1234')).toBe('5513999991234');
    expect(normalizePhone('1234')).toBe('');
    expect(normalizeInstagram('https://www.instagram.com/@Gama.SSD/?hl=pt-br')).toBe('gama.ssd');

    const k1 = buildDedupeKeys({
      businessName: 'Salão  Beleza & Cia',
      city: 'São Vicente',
      instagram: '@salaobeleza',
      whatsapp: '(13) 98888-7777',
    });
    const k2 = buildDedupeKeys({
      businessName: 'salao beleza cia',
      city: 'sao vicente',
      instagram: 'https://instagram.com/salaobeleza/',
      phone: '13988887777',
    });
    expect(k1).toEqual(k2);
  });

  it('conta apenas dossiês com status pendente para a trava de 10/10', () => {
    const mon0900 = Date.parse('2026-12-28T12:00:00Z');
    const leads: GamaLead[] = [];
    for (let i = 0; i < 9; i++) leads.push(makeLead(String(i), 'pendente'));
    // Assumido, adiado e descartado NÃO devem ocupar vaga na fila.
    leads.push(makeLead('a1', 'assumido'));
    leads.push(makeLead('a2', 'adiado'));
    leads.push(makeLead('a3', 'descartado'));

    expect(isPendingDossier(leads[0])).toBe(true);
    expect(isPendingDossier(leads[9])).toBe(false);

    const gate9 = computeSearchGate(leads, mon0900, 'Santos');
    expect(gate9.pendingDossiers).toBe(9);
    expect(gate9.canSearch).toBe(true);

    // Ao chegar no 10º pendente, pausa automaticamente.
    leads.push(makeLead('10', 'pendente'));
    const gate10 = computeSearchGate(leads, mon0900, 'Santos');
    expect(gate10.pendingDossiers).toBe(10);
    expect(gate10.canSearch).toBe(false);
    expect(gate10.reason).toBe('queue_limit');
  });
});
