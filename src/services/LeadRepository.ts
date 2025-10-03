import { execute, query, querySingle, generateId } from '../lib/database';
import { Lead } from '../types';

type LeadRow = {
  id: string;
  phone: string;
  name: string | null;
  segment: string | null;
  bank_relation: string;
  estimated_income: number | null;
  activity_level: string | null;
  profitability_level: string | null;
  notes: string | null;
  created_at: string;
};

const mapLead = (row: LeadRow): Lead => ({
  id: row.id,
  phone: row.phone,
  name: row.name ?? undefined,
  segment: row.segment ?? undefined,
  bank_relation: row.bank_relation as Lead['bank_relation'],
  estimated_income: row.estimated_income !== null ? Number(row.estimated_income) : undefined,
  activity_level: (row.activity_level ?? undefined) as Lead['activity_level'],
  profitability_level: (row.profitability_level ?? undefined) as Lead['profitability_level'],
  notes: row.notes ?? undefined,
  created_at: row.created_at,
});

export class LeadRepository {
  async all(): Promise<Lead[]> {
    const rows = await query<LeadRow>(
      'SELECT * FROM leads ORDER BY datetime(created_at) DESC'
    );
    return rows.map(mapLead);
  }

  async findByPhone(phone: string): Promise<Lead | null> {
    const row = await querySingle<LeadRow>(
      'SELECT * FROM leads WHERE phone = ? LIMIT 1',
      [phone]
    );

    return row ? mapLead(row) : null;
  }

  async findById(id: string): Promise<Lead | null> {
    const row = await querySingle<LeadRow>(
      'SELECT * FROM leads WHERE id = ? LIMIT 1',
      [id]
    );

    return row ? mapLead(row) : null;
  }

  async create(lead: Omit<Lead, 'id' | 'created_at'>): Promise<Lead> {
    const id = generateId();
    const createdAt = new Date().toISOString();

    await execute(
      `INSERT INTO leads (id, phone, name, segment, bank_relation, estimated_income, activity_level, profitability_level, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        lead.phone,
        lead.name ?? null,
        lead.segment ?? null,
        lead.bank_relation,
        lead.estimated_income ?? null,
        lead.activity_level ?? null,
        lead.profitability_level ?? null,
        lead.notes ?? null,
        createdAt,
      ]
    );

    return {
      id,
      phone: lead.phone,
      name: lead.name,
      segment: lead.segment,
      bank_relation: lead.bank_relation,
      estimated_income: lead.estimated_income,
      activity_level: lead.activity_level,
      profitability_level: lead.profitability_level,
      notes: lead.notes,
      created_at: createdAt,
    };
  }
}
