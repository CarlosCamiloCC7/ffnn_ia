import { execute, query, querySingle, generateId } from '../lib/database';
import { Conversation, Message, Slots, Lead, ConversationState, EventType, Offer, RiskScore } from '../types';
import { OfferEngine } from './OfferEngine';
import { DEFAULT_RULES } from './rules';
import { LLMAdapter } from './LLMAdapter';
import type { LLMMessage, LLMCompletionOptions, ActionDecision } from './LLMAdapter';
import { MemoryStore, type MemoryEntry } from './MemoryStore';
import { BANK_POLICIES, SLOT_JUSTIFICATIONS } from './bankPolicies';
import { LeadRepository } from './LeadRepository';

const GREETING_TEMPLATES = [
  'Hola {nombre}. Soy Alex, funcionario del Banco Andino. Estoy aquí para acompañarte a simular tu crédito de consumo. ¿Te parece si empezamos?',
  'Hola {nombre}, gracias por tu tiempo. Soy Alex del Banco Andino y te ayudo a ver opciones de crédito en minutos. ¿Comenzamos?',
  '{nombre}, un gusto saludarte. Habla Alex, tu funcionario del Banco Andino. Revisemos juntos qué monto y cuota encajan contigo, ¿te parece?',
  'Hola {nombre}. Alex del Banco Andino por aquí; te acompaño paso a paso para estimar tu crédito de forma simple. ¿Seguimos?',
];

const SLOT_PROMPTS = {
  monto_deseado: [
    'Para empezar, ¿qué monto te gustaría solicitar? (en Bs)',
    '¿Cuánto necesitarías en Bs?',
    'Dime, ¿qué monto tienes en mente? (Bs)',
  ],
  ingreso_mensual: [
    'Perfecto. Ahora, ¿cuál es tu ingreso mensual aproximado? Así ajusto para que la cuota sea cómoda.',
    'Entiendo. ¿Cuál es tu ingreso mensual? Me ayuda a cuidar que la cuota no sea pesada.',
    'Gracias. ¿Cuánto ganas al mes aproximadamente? (para calcular una cuota realista)',
  ],
  tipo_empleo: [
    'Gracias. ¿Trabajas como dependiente o independiente?',
    '¿Eres empleado dependiente o trabajas de forma independiente?',
    'Entendido. ¿Empleo dependiente o independiente?',
  ],
  antiguedad_laboral: [
    'Perfecto. ¿Hace cuántos meses estás en tu empleo actual? (la estabilidad ayuda)',
    '¿Cuántos meses llevas en tu trabajo actual?',
    'Gracias. ¿Hace cuánto tiempo estás en ese empleo? (en meses)',
  ],
  otros_creditos: [
    '¿Pagas otros créditos actualmente? Si es así, ¿cuál es la cuota mensual total aproximada?',
    '¿Tienes otros créditos? Si sí, ¿cuánto pagas al mes en total?',
    'Entiendo. ¿Pagas otras cuotas de crédito? Si es así, ¿cuánto sería en total al mes?',
  ],
};

const SLOT_LABELS: Record<keyof typeof SLOT_PROMPTS, string> = {
  monto_deseado: 'monto que desea solicitar (en bolivianos)',
  ingreso_mensual: 'ingreso mensual aproximado (en bolivianos)',
  tipo_empleo: 'tipo de empleo (dependiente o independiente)',
  antiguedad_laboral: 'antigüedad en el empleo actual (en meses)',
  otros_creditos: 'si paga otros créditos y cuál es la cuota mensual total',
};

type PlannerDecision =
  | { type: 'ask_slot'; slot: keyof typeof SLOT_PROMPTS }
  | { type: 'compute_offer' }
  | { type: 'wait' };

type ConversationRow = {
  id: string;
  lead_id: string | null;
  state: string;
  slots: string | null;
  offer: string | null;
  risk_score: number | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
};

type MessageRow = {
  id: string;
  conversation_id: string;
  role: string;
  text: string;
  tags: string | null;
  created_at: string;
};

const parseJson = <T>(value: string | null): T | undefined => {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as T;
  } catch (error) {
    console.warn('JSON parse error', error);
    return undefined;
  }
};

const mapConversation = (row: ConversationRow): Conversation => ({
  id: row.id,
  lead_id: row.lead_id ?? undefined,
  state: row.state as ConversationState,
  slots: parseJson<Slots>(row.slots) ?? {},
  offer: parseJson<Offer>(row.offer),
  risk_score: row.risk_score !== null ? Number(row.risk_score) : undefined,
  created_at: row.created_at,
  updated_at: row.updated_at,
  closed_at: row.closed_at ?? undefined,
});

const mapMessage = (row: MessageRow): Message => ({
  id: row.id,
  conversation_id: row.conversation_id,
  role: row.role as Message['role'],
  text: row.text,
  tags: parseJson<Record<string, unknown>>(row.tags),
  created_at: row.created_at,
});

export class ConversationOrchestrator {
  private offerEngine: OfferEngine;
  private greetingIndex = 0;
  private llm: LLMAdapter;
  private leadRepo: LeadRepository;

  constructor() {
    this.offerEngine = new OfferEngine();
    this.llm = new LLMAdapter();
    this.leadRepo = new LeadRepository();
  }

  async createConversation(leadId?: string): Promise<Conversation> {
    const id = generateId();
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO conversations (id, lead_id, state, slots, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, leadId ?? null, 'NEW', JSON.stringify({}), now, now]
    );

    await this.logEvent(id, 'contacted', leadId ? { lead_id: leadId } : undefined);

    MemoryStore.bootstrap({
      conversationId: id,
      state: 'NEW',
      slots: {},
      lead: undefined,
      messages: [],
      createdAt: now,
      updatedAt: now,
    });

    return {
      id,
      lead_id: leadId,
      state: 'NEW',
      slots: {},
      created_at: now,
      updated_at: now,
    };
  }

  async getConversation(conversationId: string): Promise<Conversation | null> {
    const row = await querySingle<ConversationRow>(
      'SELECT * FROM conversations WHERE id = ? LIMIT 1',
      [conversationId]
    );

    const conversation = row ? mapConversation(row) : null;
    if (conversation) {
      await this.ensureMemoryLoaded(conversation);
    }
    return conversation;
  }

  async getMessages(conversationId: string): Promise<Message[]> {
    const rows = await query<MessageRow>(
      'SELECT * FROM messages WHERE conversation_id = ? ORDER BY datetime(created_at) ASC',
      [conversationId]
    );

    const messages = rows.map(mapMessage);

    const memory = MemoryStore.get(conversationId);
    if (memory) {
      memory.messages = messages.map(({ role, text, created_at }) => ({ role, text, created_at }));
      if (messages.length > 0) {
        memory.updatedAt = messages[messages.length - 1].created_at;
      }
    }

    return messages;
  }

  async sendMessage(conversationId: string, role: 'agent' | 'user', text: string, tags?: Record<string, unknown>): Promise<Message> {
    const id = generateId();
    const createdAt = new Date().toISOString();

    await execute(
      `INSERT INTO messages (id, conversation_id, role, text, tags, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, conversationId, role, text, tags ? JSON.stringify(tags) : null, createdAt]
    );

    if (role === 'user') {
      await this.logEvent(conversationId, 'replied');
    }

    const messageRecord = {
      id,
      conversation_id: conversationId,
      role,
      text,
      tags: tags ?? undefined,
      created_at: createdAt,
    };

    MemoryStore.addMessage(conversationId, {
      role,
      text,
      created_at: createdAt,
    });

    return messageRecord;
  }

  private async buildLLMHistory(conversationId: string, limit = 12): Promise<LLMMessage[]> {
    const rows = await query<MessageRow>(
      'SELECT * FROM messages WHERE conversation_id = ? ORDER BY datetime(created_at) DESC LIMIT ?',
      [conversationId, limit]
    );

    return rows
      .reverse()
      .map((row) => ({
        role: row.role === 'user' ? 'user' : 'assistant',
        content: row.text,
      }));
  }

  private formatLeadForPrompt(lead?: Lead): string {
    if (!lead) return 'Lead anónimo sin datos adicionales.';

    const parts = [
      `Nombre: ${lead.name ?? 'sin nombre'}`,
      `Teléfono: ${lead.phone}`,
      `Relación: ${lead.bank_relation}`,
    ];

    if (lead.segment) {
      parts.push(`Segmento: ${lead.segment}`);
    }
    if (lead.estimated_income) {
      parts.push(`Ingreso estimado: ${lead.estimated_income} Bs`);
    }

    return parts.join(', ');
  }

  private formatSlotsForPrompt(slots: Slots): string {
    if (!slots || Object.keys(slots).length === 0) {
      return 'Sin datos capturados aún.';
    }

    const parts: string[] = [];

    if (slots.monto_deseado) parts.push(`Monto deseado: ${slots.monto_deseado} Bs`);
    if (slots.ingreso_mensual) parts.push(`Ingreso mensual: ${slots.ingreso_mensual} Bs`);
    if (slots.tipo_empleo) parts.push(`Tipo de empleo: ${slots.tipo_empleo}`);
    if (slots.antiguedad_laboral !== undefined) parts.push(`Antigüedad laboral: ${slots.antiguedad_laboral} meses`);
    if (slots.otros_creditos !== undefined) {
      parts.push(
        slots.otros_creditos
          ? `Otros créditos: Sí (cuota aprox ${slots.otros_creditos_cuota ?? 0} Bs)`
          : 'Otros créditos: No'
      );
    }
    if (slots.relacion_banco) parts.push(`Relación banco: ${slots.relacion_banco}`);

    return parts.join(' | ');
  }

  private composeOfferFallback(offer: Offer, riskScore: RiskScore): string {
    let text = `Con tu información, la estimación es:\n\n`;
    text += `💰 Monto: ${offer.monto_min.toLocaleString()} - ${offer.monto_max.toLocaleString()} Bs\n`;
    text += `📅 Plazo: ${offer.plazo_sugerido} meses\n`;
    text += `📊 Tasa desde: ${offer.tasa_desde}% anual\n`;
    text += `💳 Cuota aprox: ${offer.cuota_estimada.toLocaleString()} Bs/mes\n\n`;

    if (riskScore.adjustments?.explanation) {
      text += `ℹ️ ${riskScore.adjustments.explanation}\n\n`;
    }

    const policyNote = BANK_POLICIES.fairnessNotes?.[0]
      ? ` ${BANK_POLICIES.fairnessNotes[0]}`
      : '';
    text += `⚠️ ${offer.disclaimer}${policyNote}`;
    return text;
  }

  private async respondWithAi(
    conversationId: string,
    instruction: string,
    fallback: string,
    tags?: Record<string, unknown>,
    options?: Partial<LLMCompletionOptions>
  ): Promise<void> {
    let responseText = fallback;

    try {
      const history = await this.buildLLMHistory(conversationId);
      const memory = MemoryStore.get(conversationId);
      const memoryPrompt = memory ? this.composeMemoryPrompt(memory) : this.composeDefaultMemoryPrompt();
      const guidance = [
        memoryPrompt,
        instruction,
        'Habla como un asesor humano del Banco Andino, con calidez natural y sin mencionar que eres un sistema.',
        'Responde siempre en español latino neutro.',
        'No pidas ni aceptes que el usuario fije condiciones formales (plazo, tasa, cuota). Tú defines la oferta según políticas.',
        'Nunca propongas plazos mayores a 60 meses ni hables de tasas fuera de los rangos establecidos.',
        'No prometas condiciones fuera de las políticas (montos, tasas, plazos o DTI). Si el usuario pide algo que excede límites, explícale con tacto y ofrece alternativas.',
        'Usa un máximo de tres oraciones claras con vocabulario cotidiano.',
      ].join('\n\n');

      const aiResponse = await this.llm.complete(history, {
        systemPrompt: guidance,
        ...options,
      });

      if (aiResponse.trim()) {
        responseText = aiResponse.trim();
      }
    } catch (error) {
      console.warn('Falling back to scripted response', error);
    }

    await this.sendMessage(conversationId, 'agent', responseText, tags);
  }

  async startConversation(conversationId: string, lead?: Lead): Promise<void> {
    const conversation = await this.getConversation(conversationId);
    if (!conversation) throw new Error('Conversation not found');

    if (conversation.state !== 'NEW') return;

    if (lead) {
      MemoryStore.updateLead(conversationId, lead);
    }

    const template = GREETING_TEMPLATES[this.greetingIndex % GREETING_TEMPLATES.length];
    this.greetingIndex++;

    const nombre = lead?.name || 'allí';
    const greeting = template.replace('{nombre}', nombre);
    const instruction = [
      'Genera un saludo inicial cálido para iniciar una simulación de crédito.',
      `Contexto del lead: ${this.formatLeadForPrompt(lead)}`,
      'Invita al usuario a comenzar y deja claro que puedes asistirlo durante todo el proceso.',
    ].join('\n');

    await this.respondWithAi(conversationId, instruction, greeting, { intent: 'greeting' });

    const slots: Slots = {};
    if (lead?.estimated_income) {
      slots.ingreso_mensual = lead.estimated_income;
    }
    if (lead?.bank_relation) {
      slots.relacion_banco = lead.bank_relation;
    }

    await this.updateConversationState(conversationId, 'ENGAGED', slots);
  }

  async processUserInput(conversationId: string, userInput: string): Promise<void> {
    const conversation = await this.getConversation(conversationId);
    if (!conversation) throw new Error('Conversation not found');

    await this.sendMessage(conversationId, 'user', userInput);

    let slots = { ...(conversation.slots ?? {}) } as Slots;
    let state = conversation.state;

    if (state === 'ENGAGED') {
      await this.updateConversationState(conversationId, 'SLOTS_IN_PROGRESS', slots);
      state = 'SLOTS_IN_PROGRESS';
    }

    if (state === 'SLOTS_IN_PROGRESS') {
      slots = await this.semanticUpdateSlots(conversationId, slots, userInput);

      const plan = this.planNextStep(state, slots);
      if (plan.type === 'compute_offer') {
        await this.generateOffer(conversationId, slots);
        return;
      }
      if (plan.type === 'ask_slot') {
        await this.askNextSlot(conversationId, slots);
        return;
      }

      return;
    }

    if (state === 'OFFER_SHOWN') {
      const decision = await this.llm.decideAction({
        state,
        slots,
        recentUserMessage: userInput,
        offer: conversation.offer,
      });

      const handled = await this.handleActionDecision(decision, conversationId, slots, userInput);
      if (handled) return;

      await this.respondWithAi(
        conversationId,
        'El usuario respondió tras ver la oferta. Recuerda que puede hablar con un asesor o recalcular la oferta.',
        '¿Prefieres que te contacte un asesor o quieres que intentemos con otros números?',
        { intent: 'offer_followup_reminder' },
        { temperature: 0.6 }
      );
      return;
    }
  }

  private async semanticUpdateSlots(conversationId: string, currentSlots: Slots, userInput: string): Promise<Slots> {
    try {
      const extraction = await this.llm.extractSlots(userInput, currentSlots);
      const nextSlots: Slots = { ...currentSlots };

      const newlyFilled: Array<{ slot: keyof Slots; value: unknown }> = [];

      for (const key of Object.keys(extraction.slots) as (keyof Slots)[]) {
        const rawValue = extraction.slots[key];
        if (
          rawValue === undefined ||
          rawValue === null ||
          (typeof rawValue === 'string' && rawValue.trim() === '')
        ) {
          continue;
        }

        const normalized = this.normalizeSlotValue(key, rawValue);
        if (normalized === undefined) continue;

        const previous = nextSlots[key];
        const changed = previous === undefined || previous === null || previous !== normalized;

        if (changed) {
          nextSlots[key] = normalized as any;
          newlyFilled.push({ slot: key, value: normalized });
        }
      }

      if (nextSlots.otros_creditos === false) {
        nextSlots.otros_creditos_cuota = 0;
      }

      const heuristicFilled = this.applyHeuristicFallback(nextSlots, userInput);
      heuristicFilled.forEach((item) => newlyFilled.push(item));

      await this.updateConversationSlots(conversationId, nextSlots);

      for (const item of newlyFilled) {
        await this.logEvent(conversationId, 'slot_filled', { slot: item.slot, value: item.value });
      }

      if (extraction.notes) {
        await this.logEvent(conversationId, 'slot_filled', { note: extraction.notes });
      }

      return nextSlots;
    } catch (error) {
      console.warn('Falling back to heuristic slot extraction', error);
      const fallbackSlots = { ...currentSlots };
      const fallbackFilled = this.applyHeuristicFallback(fallbackSlots, userInput);
      if (fallbackFilled.length > 0) {
        await this.updateConversationSlots(conversationId, fallbackSlots);
        for (const item of fallbackFilled) {
          await this.logEvent(conversationId, 'slot_filled', { slot: item.slot, value: item.value, source: 'heuristic' });
        }
      }
      return fallbackSlots;
    }
  }

  private applyHeuristicFallback(slots: Slots, userInput: string): Array<{ slot: keyof Slots; value: unknown }> {
    const filled: Array<{ slot: keyof Slots; value: unknown }> = [];
    const lower = userInput.toLowerCase();
    const numberMatches = Array.from(
      userInput.toLowerCase().matchAll(/(\d+[\d.,]*)(\s?(mil|k))?/g)
    );
      const numbers = numberMatches
        .map((match) => {
          const [, rawNumber, , suffix] = match;
          const normalized = rawNumber.replace(/[^0-9.,-]/g, '').replace(/,/g, '.');
          const parsed = Number.parseFloat(normalized);
          if (!Number.isFinite(parsed)) return undefined;
          if (suffix?.includes('mil') || suffix?.includes('k')) {
            return Math.round(parsed * 1000);
          }
          return Math.round(parsed);
        })
        .filter((value): value is number => value !== undefined);

    const pickNumber = (predicate: (value: number) => boolean): number | undefined => {
      for (const value of numbers) {
        if (predicate(value)) return value;
      }
      return undefined;
    };

    if (!slots.ingreso_mensual && (lower.includes('ingreso') || lower.includes('gano') || lower.includes('salario'))) {
      const income = pickNumber((value) => value >= 1000);
      if (income !== undefined) {
        slots.ingreso_mensual = income;
        filled.push({ slot: 'ingreso_mensual', value: income });
      }
    }

    const montoKeywords = ['monto', 'solicitar', 'credito', 'crédito', 'quiero', 'requiere', 'deseo'];
    if (!slots.monto_deseado) {
      const mentionsMonto = montoKeywords.some((keyword) => lower.includes(keyword));
      if (mentionsMonto) {
        const desired = pickNumber((value) => value >= 2000);
        if (desired !== undefined) {
          slots.monto_deseado = desired;
          filled.push({ slot: 'monto_deseado', value: desired });
        }
      }
      if (!slots.monto_deseado && numbers.length === 1 && numbers[0] >= 2000) {
        slots.monto_deseado = numbers[0];
        filled.push({ slot: 'monto_deseado', value: numbers[0] });
      }
    }

    if (!slots.tipo_empleo) {
      if (lower.includes('dependiente') || lower.includes('planilla') || lower.includes('asalariado')) {
        slots.tipo_empleo = 'dependiente';
        filled.push({ slot: 'tipo_empleo', value: 'dependiente' });
      } else if (lower.includes('independiente') || lower.includes('cuenta propia') || lower.includes('freelance')) {
        slots.tipo_empleo = 'independiente';
        filled.push({ slot: 'tipo_empleo', value: 'independiente' });
      }
    }

    if (slots.tipo_empleo && slots.antiguedad_laboral === undefined) {
      if (lower.includes('años') || lower.includes('meses')) {
        const antiguedad = pickNumber((value) => value >= 1);
        if (antiguedad !== undefined) {
          if (lower.includes('año')) {
            const months = antiguedad * 12;
            slots.antiguedad_laboral = months;
            filled.push({ slot: 'antiguedad_laboral', value: months });
          } else {
            slots.antiguedad_laboral = antiguedad;
            filled.push({ slot: 'antiguedad_laboral', value: antiguedad });
          }
        }
      }
    }

    if (slots.otros_creditos === undefined) {
      if (
        lower.includes('no tengo otros') ||
        lower.includes('no pago otros') ||
        lower.includes('sin deudas') ||
        lower.includes('sin otros credit')
      ) {
        slots.otros_creditos = false;
        slots.otros_creditos_cuota = 0;
        filled.push({ slot: 'otros_creditos', value: false });
      } else if (
        lower.includes('otros credit') ||
        lower.includes('otros crédito') ||
        lower.includes('otras cuotas') ||
        lower.includes('deuda') ||
        lower.includes('pago una cuota') ||
        lower.includes('pago otra') ||
        lower.includes('tengo deuda') ||
        lower.includes('tengo otro credit')
      ) {
        slots.otros_creditos = true;
        const cuota = pickNumber((value) => value >= 100);
        slots.otros_creditos_cuota = cuota ?? 0;
        filled.push({ slot: 'otros_creditos', value: true });
        if (cuota !== undefined) {
          filled.push({ slot: 'otros_creditos_cuota', value: cuota });
        }
      }
    }

    return filled;
  }

  private normalizeSlotValue(slot: keyof Slots, value: unknown): Slots[keyof Slots] | undefined {
    if (value === null || value === undefined) return undefined;

    const toNumber = (input: unknown): number | undefined => {
      if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input) : undefined;
      if (typeof input === 'string') {
        const sanitized = input.replace(/[^0-9.,-]/g, '').replace(/,/g, '.');
        if (!sanitized) return undefined;
        const parsed = Number.parseFloat(sanitized);
        if (Number.isFinite(parsed)) return Math.round(parsed);
      }
      return undefined;
    };

    switch (slot) {
      case 'monto_deseado':
      case 'ingreso_mensual':
      case 'antiguedad_laboral':
      case 'otros_creditos_cuota': {
        const numberValue = toNumber(value);
        return numberValue !== undefined && numberValue >= 0 ? numberValue : undefined;
      }
      case 'otros_creditos': {
        if (typeof value === 'boolean') return value;
        const normalized = String(value).toLowerCase();
        if (['si', 'sí', 'true', '1'].includes(normalized)) return true;
        if (['no', 'false', '0'].includes(normalized)) return false;
        return undefined;
      }
      case 'tipo_empleo': {
        if (value === 'dependiente' || value === 'independiente') return value;
        if (typeof value === 'string') {
          const normalized = value.toLowerCase();
          if (normalized.includes('depend')) return 'dependiente';
          if (normalized.includes('indepen') || normalized.includes('propia')) return 'independiente';
        }
        return undefined;
      }
      case 'relacion_banco': {
        if (value === 'cliente' || value === 'prospecto') return value;
        if (typeof value === 'string') {
          const normalized = value.toLowerCase();
          if (normalized.includes('client')) return 'cliente';
          if (normalized.includes('prosp') || normalized.includes('nuevo')) return 'prospecto';
        }
        return undefined;
      }
      default:
        return undefined;
    }
  }

  private async handleActionDecision(
    decision: ActionDecision,
    conversationId: string,
    slots: Slots,
    userInput?: string,
  ): Promise<boolean> {
    switch (decision.action) {
      case 'schedule_handoff':
        await this.scheduleHandoff(conversationId, slots, decision.reason);
        return true;
      case 'compute_offer':
        if (this.areSlotsComplete(slots)) {
          await this.generateOffer(conversationId, slots);
          return true;
        }
        return false;
      case 'clarify_slot':
        if (decision.target_slot) {
          const slot = decision.target_slot;
          const requiredSlots: Array<keyof Slots> = [
            'monto_deseado',
            'ingreso_mensual',
            'tipo_empleo',
            'antiguedad_laboral',
            'otros_creditos',
          ];
          if (requiredSlots.includes(slot)) {
            await this.askForSpecificSlot(conversationId, slot, slots, decision.reason, userInput);
            return true;
          }
        }
        return false;
      default:
        return false;
    }
  }

  private async askForSpecificSlot(
    conversationId: string,
    slot: keyof Slots,
    slots: Slots,
    reason?: string,
    userInput?: string,
  ): Promise<void> {
    const prompts = SLOT_PROMPTS[slot as keyof typeof SLOT_PROMPTS] ?? [
      '¿Podrías ayudarme con un dato adicional para continuar?',
    ];
    const fallback = prompts[0];
    const justification = SLOT_JUSTIFICATIONS[slot as keyof typeof SLOT_PROMPTS];
    const instruction = [
      `El usuario dijo: ${userInput ?? 'N/A'}.`,
      `Necesitas confirmar o capturar el dato "${SLOT_LABELS[slot as keyof typeof SLOT_PROMPTS] ?? slot}".`,
      `Contexto de slots: ${this.formatSlotsForPrompt(slots)}.`,
      reason ? `Motivo: ${reason}.` : 'Sé específico sobre por qué lo necesitas.',
      justification ? `Recuerda explicar brevemente: ${justification}.` : undefined,
      'No ofrezcas ni preguntes nuevas condiciones (plazo, tasa, cuota); céntrate únicamente en aclarar este dato.',
      `Puedes inspirarte en estas variantes: ${prompts.join(' / ')}`,
      'Pregunta en una sola oración clara y empática.',
    ]
      .filter((line): line is string => Boolean(line))
      .join('\n');

    await this.respondWithAi(
      conversationId,
      instruction,
      fallback,
      { intent: 'clarify_slot', slot },
      { temperature: 0.55 },
    );
  }

  private async scheduleHandoff(conversationId: string, slots: Slots, reason?: string): Promise<void> {
    const fallback = 'Perfecto. Un asesor se contactará contigo pronto para continuar. Gracias por tu tiempo.';
    const instruction = [
      'Confirma que un asesor humano continuará el proceso.',
      reason ? `Menciona brevemente la razón: ${reason}.` : 'Agradece la disposición del usuario.',
      'Despídete de forma cordial y profesional.',
    ].join('\n');

    await this.respondWithAi(conversationId, instruction, fallback, { intent: 'handoff_confirmation' }, { temperature: 0.5 });
    await this.logEvent(conversationId, 'handoff_requested');
    await this.updateConversationState(conversationId, 'CLOSED', slots);
  }

  private areSlotsComplete(slots: Slots): boolean {
    return !!(
      slots.monto_deseado &&
      slots.ingreso_mensual &&
      slots.tipo_empleo &&
      slots.antiguedad_laboral !== undefined &&
      slots.otros_creditos !== undefined
    );
  }

  private async askNextSlot(conversationId: string, slots: Slots): Promise<void> {
    const slotKey = this.findNextMissingSlot(slots);

    if (slotKey) {
      const prompts = SLOT_PROMPTS[slotKey];
      const fallback = prompts[Math.floor(Math.random() * prompts.length)];
      const justification = SLOT_JUSTIFICATIONS[slotKey] ?? 'Necesito el dato para seguir con la simulación.';
      const instruction = [
        `Pide amablemente al usuario el dato "${SLOT_LABELS[slotKey]}".`,
        `Slots conocidos hasta ahora: ${this.formatSlotsForPrompt(slots)}.`,
        `Explica por qué lo necesitas: ${justification}.`,
        'No preguntes por plazos, tasas u otras condiciones; tu tarea es capturar este dato específico.',
        `Inspírate en estos ejemplos: ${prompts.join(' / ')}.`,
        'Aclara que la información ayuda a ajustar una oferta responsable. Usa una sola pregunta.',
      ].join('\n');

      await this.respondWithAi(conversationId, instruction, fallback, {
        intent: 'slot_prompt',
        slot: slotKey,
      });
    }
  }

  private findNextMissingSlot(slots: Slots): keyof typeof SLOT_PROMPTS | null {
    if (!slots.monto_deseado) return 'monto_deseado';
    if (!slots.ingreso_mensual) return 'ingreso_mensual';
    if (!slots.tipo_empleo) return 'tipo_empleo';
    if (slots.antiguedad_laboral === undefined) return 'antiguedad_laboral';
    if (slots.otros_creditos === undefined) return 'otros_creditos';
    return null;
  }

  private planNextStep(state: ConversationState, slots: Slots): PlannerDecision {
    if (state === 'SLOTS_IN_PROGRESS') {
      const nextSlot = this.findNextMissingSlot(slots);
      if (!nextSlot) return { type: 'compute_offer' };
      return { type: 'ask_slot', slot: nextSlot };
    }
    return { type: 'wait' };
  }

  private async generateOffer(conversationId: string, slots: Slots): Promise<void> {
    const consistency = await this.llm.checkConsistency(slots);

    if (!consistency.valid) {
      const issuesText = consistency.issues?.length ? consistency.issues.join('; ') : 'Necesitamos confirmar algunos datos.';
      const fallback = `Para continuar necesito confirmar algunos datos: ${issuesText}. ¿Podrías ayudarme a revisarlos?`;
      const instruction = [
        'Detectaste incoherencias en la información proporcionada por el usuario.',
        `Lista de inconsistencias: ${issuesText}.`,
        consistency.suggestion ? `Sugerencia del sistema: ${consistency.suggestion}.` : 'Pide amablemente confirmar o corregir la información.',
        'Solicita los datos faltantes o inconsistentes en una sola repregunta clara.',
      ].join('\n');

      await this.respondWithAi(
        conversationId,
        instruction,
        fallback,
        { intent: 'consistency_check', issues: consistency.issues },
        { temperature: 0.55 },
      );

      await this.logEvent(conversationId, 'recalculated', {
        reason: 'consistency_failed',
        issues: consistency.issues,
      });
      await this.updateConversationState(conversationId, 'SLOTS_IN_PROGRESS', slots);
      return;
    }

    const { offer, riskScore } = this.offerEngine.computeOffer(slots, DEFAULT_RULES);

    await this.updateConversationOffer(conversationId, offer, riskScore.score);
    const fallback = this.composeOfferFallback(offer, riskScore);
    const instructionParts = [
      'Presenta la oferta simulada en un tono claro y motivador.',
      `Slots conocidos: ${this.formatSlotsForPrompt(slots)}.`,
      `Oferta calculada: monto mínimo ${offer.monto_min} Bs, monto máximo ${offer.monto_max} Bs, plazo sugerido ${offer.plazo_sugerido} meses, tasa desde ${offer.tasa_desde}%, cuota estimada ${offer.cuota_estimada} Bs/mes.`,
      `Score de riesgo: ${riskScore.score}.`,
    ];

    if (riskScore.adjustments?.explanation) {
      instructionParts.push(`Notas de riesgo: ${riskScore.adjustments.explanation}`);
    }

    instructionParts.push(`Incluye siempre el aviso: ${offer.disclaimer}`);
    instructionParts.push('Puedes usar viñetas o emojis para facilitar la lectura, sin exceder tres oraciones.');

    await this.respondWithAi(
      conversationId,
      instructionParts.join('\n'),
      fallback,
      { intent: 'offer_presented', offer, risk_score: riskScore.score },
      { temperature: 0.55 }
    );

    await this.logEvent(conversationId, 'offer_shown', { offer, risk_score: riskScore.score });

    await this.updateConversationState(conversationId, 'OFFER_SHOWN', slots);

    await this.respondWithAi(
      conversationId,
      'Pregunta al usuario si desea hablar con un asesor humano o si prefiere recalcular la oferta con otros datos. Mantén la invitación abierta y motivadora.',
      '¿Prefieres que te contacte un asesor o quieres que probemos con otros números?',
      { intent: 'offer_followup' },
      { temperature: 0.6, max_tokens: 120 }
    );
  }

  private async ensureMemoryLoaded(conversation: Conversation): Promise<void> {
    const existing = MemoryStore.get(conversation.id);
    if (existing) {
      MemoryStore.updateState(conversation.id, conversation.state);
      MemoryStore.updateSlots(conversation.id, conversation.slots ?? {});
      if (conversation.offer) {
        MemoryStore.updateOffer(conversation.id, this.formatOfferSummary(conversation.offer), conversation.risk_score);
      }
      if (conversation.lead_id && !existing.lead) {
        const lead = await this.leadRepo.findById(conversation.lead_id);
        if (lead) {
          MemoryStore.updateLead(conversation.id, lead);
        }
      }
      return;
    }

    const messageRows = await query<MessageRow>(
      'SELECT * FROM messages WHERE conversation_id = ? ORDER BY datetime(created_at) ASC',
      [conversation.id]
    );
    const messages = messageRows.map(mapMessage);

    let lead: Lead | undefined;
    if (conversation.lead_id) {
      const leadData = await this.leadRepo.findById(conversation.lead_id);
      if (leadData) {
        lead = leadData;
      }
    }

    MemoryStore.bootstrap({
      conversationId: conversation.id,
      state: conversation.state,
      slots: conversation.slots ?? {},
      lead,
      messages: messages.map(({ role, text, created_at }) => ({ role, text, created_at })),
      lastOffer: conversation.offer
        ? {
            offerSummary: this.formatOfferSummary(conversation.offer),
            riskScore: conversation.risk_score,
          }
        : undefined,
      createdAt: conversation.created_at,
      updatedAt: messages.length ? messages[messages.length - 1].created_at : conversation.updated_at,
    });
  }

  private composeMemoryPrompt(memory: MemoryEntry): string {
    const leadBits: string[] = [];
    if (memory.lead?.name) leadBits.push(`Nombre: ${memory.lead.name}`);
    if (memory.lead?.bank_relation) leadBits.push(`Relación: ${memory.lead.bank_relation}`);
    if (memory.lead?.segment) leadBits.push(`Segmento: ${memory.lead.segment}`);
    if (memory.lead?.estimated_income) leadBits.push(`Ingreso estimado: ${memory.lead.estimated_income} Bs`);
    if (memory.lead?.activity_level) leadBits.push(`Actividad: ${memory.lead.activity_level}`);
    if (memory.lead?.profitability_level) leadBits.push(`Rentabilidad: ${memory.lead.profitability_level}`);

    const slotSummary = this.formatSlotsForPrompt(memory.slots);
    const timeline = memory.messages
      .slice(-4)
      .map((msg) => `${msg.role === 'user' ? 'Cliente' : 'Alex'}: ${msg.text}`)
      .join(' | ');

    const insights: string[] = [];
    if (memory.lastOffer) {
      insights.push(`Oferta previa: ${memory.lastOffer.offerSummary}`);
      if (memory.lastOffer.riskScore !== undefined) {
        insights.push(`Score riesgo: ${memory.lastOffer.riskScore}`);
      }
    }

    return [
      'Contexto persistente de la conversación:',
      leadBits.length ? `Lead → ${leadBits.join(' | ')}` : 'Lead → Datos no capturados aún.',
      `Estado actual: ${memory.state}`,
      `Slots capturados: ${slotSummary}`,
      'Recuerda completar: monto deseado, ingreso mensual, tipo de empleo, antigüedad laboral, otros créditos.',
      insights.length ? insights.join(' | ') : undefined,
      timeline ? `Último intercambio: ${timeline}` : undefined,
    ]
      .filter((line): line is string => Boolean(line))
      .join('\n');
  }

  private composeDefaultMemoryPrompt(): string {
    return [
      'Contexto: primera interacción con un prospecto de crédito de consumo Banco Andino.',
      `Producto: ${BANK_POLICIES.productName}.`,
      `Montos referenciales: Bs ${BANK_POLICIES.amountRange.min} - Bs ${BANK_POLICIES.amountRange.max}.`,
      `La cuota total no debe superar el ${(BANK_POLICIES.maxDebtToIncomeRatio * 100).toFixed(0)}% del ingreso.`,
      'El usuario puede mencionar montos deseados, pero tú defines la oferta final según políticas; justifícalo con amabilidad.',
      'Datos obligatorios antes de calcular oferta: monto deseado, ingreso mensual, tipo de empleo, antigüedad laboral, otros créditos/cuota.',
      'Si falta alguno de esos datos, solicítalo con una sola pregunta concreta; no preguntes por plazos ni tasas.',
    ].join('\n');
  }

  private formatOfferSummary(offer: Offer): string {
    return `Monto ${offer.monto_min.toLocaleString()}-${offer.monto_max.toLocaleString()} Bs | Plazo ${offer.plazo_sugerido} meses | Cuota ${offer.cuota_estimada.toLocaleString()} Bs/mes | Tasa desde ${offer.tasa_desde}%`;
  }

  private async updateConversationState(conversationId: string, state: ConversationState, slots: Slots): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      `UPDATE conversations
       SET state = ?, slots = ?, updated_at = ?
       WHERE id = ?`,
      [state, JSON.stringify(slots ?? {}), now, conversationId]
    );

    MemoryStore.updateState(conversationId, state);
    MemoryStore.updateSlots(conversationId, slots ?? {});
  }

  private async updateConversationSlots(conversationId: string, slots: Slots): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      `UPDATE conversations
       SET slots = ?, updated_at = ?
       WHERE id = ?`,
      [JSON.stringify(slots ?? {}), now, conversationId]
    );

    MemoryStore.updateSlots(conversationId, slots ?? {});
  }

  private async updateConversationOffer(conversationId: string, offer: Offer, riskScore: number): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      `UPDATE conversations
       SET offer = ?, risk_score = ?, updated_at = ?
       WHERE id = ?`,
      [JSON.stringify(offer), riskScore, now, conversationId]
    );

    const offerSummary = this.formatOfferSummary(offer);
    MemoryStore.updateOffer(conversationId, offerSummary, riskScore);
  }

  private async logEvent(conversationId: string, eventType: EventType, metadata?: Record<string, unknown>): Promise<void> {
    const id = generateId();
    const createdAt = new Date().toISOString();
    await execute(
      `INSERT INTO events (id, conversation_id, event_type, metadata, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [id, conversationId, eventType, metadata ? JSON.stringify(metadata) : null, createdAt]
    );
  }
}
