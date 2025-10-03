import { useState, useEffect, useRef } from 'react';
import { Message, Lead } from '../types';
import { MessageBubble } from './MessageBubble';
import { Send, ArrowLeft } from 'lucide-react';
import { useConversationMemory } from '../context/MemoryContext';
import { ContextSummary } from './ContextSummary';

interface ChatWindowProps {
  conversationId: string | null;
  messages: Message[];
  lead?: Lead;
  onSendMessage: (text: string) => void;
  onBack: () => void;
}

export function ChatWindow({ conversationId, messages, lead, onSendMessage, onBack }: ChatWindowProps) {
  const [inputText, setInputText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { memory } = useConversationMemory();

  const effectiveLead = lead ?? memory?.lead;
  const effectiveSlots = memory?.slots ?? {};
  const currentState = memory?.state ?? 'NEW';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputText.trim()) {
      onSendMessage(inputText.trim());
      setInputText('');
    }
  };

  if (!conversationId) {
    return (
      <div className="flex flex-col h-full bg-gray-100 items-center justify-center">
        <p className="text-gray-500">Selecciona un lead para comenzar</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-gray-100">
      <div className="bg-white border-b border-gray-200 px-4 py-3 space-y-3">
        <div className="flex items-start gap-3">
          <button
            onClick={onBack}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-gray-600" />
          </button>
          <div className="flex-1">
            <h2 className="text-lg font-semibold text-gray-800">
              {effectiveLead?.name || 'Prospecto Anónimo'}
            </h2>
            {effectiveLead && (
              <p className="text-sm text-gray-500">
                {effectiveLead.phone} • {effectiveLead.segment}
              </p>
            )}
          </div>
        </div>

        {memory && (
          <ContextSummary
            lead={effectiveLead}
            slots={effectiveSlots}
            state={currentState}
            lastOffer={memory.lastOffer}
          />
        )}
      </div>

      <div className="flex-1 overflow-auto p-4">
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        <div ref={messagesEndRef} />
      </div>

      <div className="bg-white border-t border-gray-200 p-4">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Escribe tu mensaje..."
            className="flex-1 px-4 py-2 border border-gray-300 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={!inputText.trim()}
            className="p-2 bg-blue-600 text-white rounded-full hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
}
