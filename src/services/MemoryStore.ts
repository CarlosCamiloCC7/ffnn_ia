import { ConversationState, Lead, Message, Slots } from '../types';

export interface MemoryEntry {
  conversationId: string;
  state: ConversationState;
  slots: Slots;
  lead?: Lead;
  messages: Array<Pick<Message, 'role' | 'text' | 'created_at'>>;
  lastOffer?: {
    offerSummary: string;
    riskScore?: number;
  };
  createdAt: string;
  updatedAt: string;
}

export class MemoryStore {
  private static store = new Map<string, MemoryEntry>();

  static bootstrap(entry: MemoryEntry) {
    MemoryStore.store.set(entry.conversationId, entry);
  }

  static get(conversationId: string): MemoryEntry | undefined {
    return MemoryStore.store.get(conversationId);
  }

  static ensure(conversationId: string, fallback: () => MemoryEntry): MemoryEntry {
    const existing = MemoryStore.get(conversationId);
    if (existing) return existing;
    const entry = fallback();
    MemoryStore.bootstrap(entry);
    return entry;
  }

  static updateState(conversationId: string, state: ConversationState) {
    const entry = MemoryStore.store.get(conversationId);
    if (!entry) return;
    entry.state = state;
    entry.updatedAt = new Date().toISOString();
  }

  static updateSlots(conversationId: string, slots: Slots) {
    const entry = MemoryStore.store.get(conversationId);
    if (!entry) return;
    entry.slots = slots;
    entry.updatedAt = new Date().toISOString();
  }

  static addMessage(conversationId: string, message: Pick<Message, 'role' | 'text' | 'created_at'>) {
    const entry = MemoryStore.store.get(conversationId);
    if (!entry) return;
    entry.messages.push(message);
    entry.updatedAt = message.created_at;
  }

  static updateLead(conversationId: string, lead?: Lead) {
    const entry = MemoryStore.store.get(conversationId);
    if (!entry) return;
    entry.lead = lead;
  }

  static updateOffer(conversationId: string, offerSummary: string, riskScore?: number) {
    const entry = MemoryStore.store.get(conversationId);
    if (!entry) return;
    entry.lastOffer = { offerSummary, riskScore };
    entry.updatedAt = new Date().toISOString();
  }

  static reset(conversationId: string) {
    MemoryStore.store.delete(conversationId);
  }

  static clearAll() {
    MemoryStore.store.clear();
  }
}
