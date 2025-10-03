import { describe, expect, beforeEach, it } from 'vitest';
import { MemoryStore, MemoryEntry } from '../services/MemoryStore';
import { Slots } from '../types';

const baseEntry: MemoryEntry = {
  conversationId: 'conv-1',
  state: 'NEW',
  slots: {},
  messages: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe('MemoryStore', () => {
  beforeEach(() => {
    MemoryStore.clearAll();
  });

  it('bootstrap and retrieve memory entry', () => {
    MemoryStore.bootstrap(baseEntry);
    const entry = MemoryStore.get('conv-1');
    expect(entry).toBeDefined();
    expect(entry?.state).toBe('NEW');
  });

  it('updates state and slots', () => {
    MemoryStore.bootstrap(baseEntry);
    const slots: Slots = { monto_deseado: 10000 };

    MemoryStore.updateState('conv-1', 'ENGAGED');
    MemoryStore.updateSlots('conv-1', slots);

    const entry = MemoryStore.get('conv-1');
    expect(entry?.state).toBe('ENGAGED');
    expect(entry?.slots.monto_deseado).toBe(10000);
  });

  it('adds messages and tracks last update', () => {
    MemoryStore.bootstrap(baseEntry);

    const timestamp = new Date().toISOString();
    MemoryStore.addMessage('conv-1', {
      role: 'user',
      text: 'Hola',
      created_at: timestamp,
    });

    const entry = MemoryStore.get('conv-1');
    expect(entry?.messages).toHaveLength(1);
    expect(entry?.updatedAt).toBe(timestamp);
  });

  it('stores last offer summary', () => {
    MemoryStore.bootstrap(baseEntry);

    MemoryStore.updateOffer('conv-1', 'Monto 10000-20000 Bs | Plazo 36', 72);
    const entry = MemoryStore.get('conv-1');

    expect(entry?.lastOffer?.offerSummary).toContain('Monto 10000-20000');
    expect(entry?.lastOffer?.riskScore).toBe(72);
  });
});
