import { createContext, useContext } from 'react';
import { MemoryEntry } from '../services/MemoryStore';

export interface ConversationMemoryContextValue {
  memory?: MemoryEntry;
}

export const ConversationMemoryContext = createContext<ConversationMemoryContextValue>({});

export const useConversationMemory = () => useContext(ConversationMemoryContext);
