import { useState, useEffect } from 'react';
import { Lead, Message } from './types';
import { LeadRepository } from './services/LeadRepository';
import { ConversationOrchestrator } from './services/ConversationOrchestrator';
import { LeadTable } from './components/LeadTable';
import { ChatWindow } from './components/ChatWindow';
import { ConversationMemoryContext } from './context/MemoryContext';
import { MemoryStore } from './services/MemoryStore';

function App() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);

  const leadRepo = new LeadRepository();
  const orchestrator = new ConversationOrchestrator();

  useEffect(() => {
    loadLeads();
  }, []);

  useEffect(() => {
    if (conversationId) {
      loadMessages();
      const interval = setInterval(loadMessages, 2000);
      return () => clearInterval(interval);
    }
  }, [conversationId]);

  const loadLeads = async () => {
    try {
      const data = await leadRepo.all();
      setLeads(data);
    } catch (error) {
      console.error('Error loading leads:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadMessages = async () => {
    if (!conversationId) return;
    try {
      const msgs = await orchestrator.getMessages(conversationId);
      setMessages(msgs);
    } catch (error) {
      console.error('Error loading messages:', error);
    }
  };

  const handleSelectLead = async (lead: Lead) => {
    try {
      setSelectedLead(lead);
      const conversation = await orchestrator.createConversation(lead.id);
      setConversationId(conversation.id);
      await orchestrator.startConversation(conversation.id, lead);
      await loadMessages();
    } catch (error) {
      console.error('Error starting conversation:', error);
    }
  };

  const handleStartAnonymous = async () => {
    try {
      setSelectedLead(null);
      const conversation = await orchestrator.createConversation();
      setConversationId(conversation.id);
      await orchestrator.startConversation(conversation.id);
      await loadMessages();
    } catch (error) {
      console.error('Error starting anonymous conversation:', error);
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!conversationId) return;
    try {
      await orchestrator.processUserInput(conversationId, text);
      await loadMessages();
    } catch (error) {
      console.error('Error sending message:', error);
    }
  };

  const handleBack = () => {
    setConversationId(null);
    setSelectedLead(null);
    setMessages([]);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <p className="text-gray-600">Cargando...</p>
      </div>
    );
  }

  return (
    <ConversationMemoryContext.Provider value={{ memory: conversationId ? MemoryStore.get(conversationId) : undefined }}>
      <div className="h-screen flex overflow-hidden">
        <div className={`${conversationId ? 'hidden lg:block' : 'block'} w-full lg:w-1/2 border-r border-gray-300`}>
          <LeadTable
            leads={leads}
            onSelectLead={handleSelectLead}
            onStartAnonymous={handleStartAnonymous}
          />
        </div>
        <div className={`${conversationId ? 'block' : 'hidden lg:block'} w-full lg:w-1/2`}>
          <ChatWindow
            conversationId={conversationId}
            messages={messages}
            lead={selectedLead || undefined}
            onSendMessage={handleSendMessage}
            onBack={handleBack}
          />
        </div>
      </div>
    </ConversationMemoryContext.Provider>
  );
}

export default App;
