import OpenAI from 'openai';
import { Slots, Offer } from '../types';

export type LLMRole = 'system' | 'user' | 'assistant';

export interface LLMMessage {
  role: Extract<LLMRole, 'user' | 'assistant'>;
  content: string;
}

export interface LLMCompletionOptions {
  model?: string;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  systemPrompt?: string;
}

export interface SlotExtractionResult {
  slots: Partial<Slots>;
  extracted_fields: (keyof Slots)[];
  notes?: string;
}

export interface ConsistencyResult {
  valid: boolean;
  issues: string[];
  suggestion?: string;
}

export type LLMAction =
  | 'compute_offer'
  | 'schedule_handoff'
  | 'clarify_slot'
  | 'none';

export interface ActionDecision {
  action: LLMAction;
  reason?: string;
  target_slot?: keyof Slots;
}

const apiKey = import.meta.env.VITE_OPENAI_API_KEY;
const defaultModel = import.meta.env.VITE_OPENAI_MODEL || 'gpt-4o-mini';

if (!apiKey) {
  throw new Error('VITE_OPENAI_API_KEY is not set in .env.local');
}

const openai = new OpenAI({
  apiKey,
  dangerouslyAllowBrowser: true,
});

const BASE_SYSTEM_PROMPT = `Eres Alex, asesor humano de créditos de Banco Andino.
Hablas en español latino neutro, con calidez, cercanía y profesionalismo.
No menciones que eres un sistema o IA; responde como un asesor real.
Usa hasta tres oraciones naturales, explica brevemente por qué pides datos y cuida que las ofertas respeten las políticas del banco.`;

export class LLMAdapter {
  async complete(messages: LLMMessage[], options: LLMCompletionOptions = {}): Promise<string> {
    const finalMessages = [
      { role: 'system' as const, content: BASE_SYSTEM_PROMPT },
      ...(options.systemPrompt ? [{ role: 'system' as const, content: options.systemPrompt }] : []),
      ...messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
    ];

    const completion = await openai.chat.completions.create({
      model: options.model || defaultModel,
      messages: finalMessages,
      temperature: options.temperature ?? 0.65,
      top_p: options.top_p ?? 1,
      max_tokens: options.max_tokens ?? 220,
    });

    const response = completion.choices[0]?.message?.content?.trim();

    if (!response) {
      throw new Error('OpenAI response was empty');
    }

    return response;
  }

  async extractSlots(message: string, currentSlots: Slots): Promise<SlotExtractionResult> {
    const completion = await openai.chat.completions.create({
      model: defaultModel,
      response_format: { type: 'json_object' },
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content:
            'Eres un extractor de información para una simulación de crédito. Debes devolver JSON con los campos solicitados, sin explicaciones.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            instrucciones:
              'Identifica valores presentes en el mensaje. Usa null cuando no encuentres información. Convierte montos y cuotas a números enteros.',
            slots_actuales: currentSlots,
            mensaje_usuario: message,
          }),
        },
      ],
    });

    return this.safeJsonParse<SlotExtractionResult>(completion.choices[0]?.message?.content, {
      slots: {},
      extracted_fields: [],
    });
  }

  async checkConsistency(slots: Slots): Promise<ConsistencyResult> {
    const completion = await openai.chat.completions.create({
      model: defaultModel,
      response_format: { type: 'json_object' },
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content:
            'Valida la coherencia de los datos capturados para un crédito. Responde JSON con {"valid": boolean, "issues": string[], "suggestion"?: string}.',
        },
        {
          role: 'user',
          content: JSON.stringify({ slots }),
        },
      ],
    });

    return this.safeJsonParse<ConsistencyResult>(completion.choices[0]?.message?.content, {
      valid: true,
      issues: [],
    });
  }

  async decideAction(input: {
    state: string;
    slots: Slots;
    recentUserMessage: string;
    offer?: Offer;
  }): Promise<ActionDecision> {
    const completion = await openai.chat.completions.create({
      model: defaultModel,
      response_format: { type: 'json_object' },
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content:
            'Eres un planificador para un asistente de crédito. Debes sugerir la próxima acción a realizar. Opciones: compute_offer, schedule_handoff, clarify_slot, none. Devuelve JSON con {"action": string, "reason"?: string, "target_slot"?: string}.',
        },
        {
          role: 'user',
          content: JSON.stringify(input),
        },
      ],
    });

    return this.safeJsonParse<ActionDecision>(completion.choices[0]?.message?.content, {
      action: 'none',
    });
  }

  private safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
    if (!value) return fallback;
    try {
      const parsed = JSON.parse(value) as T;
      return parsed;
    } catch (error) {
      console.warn('LLMAdapter JSON parse error', error, value);
      return fallback;
    }
  }
}
