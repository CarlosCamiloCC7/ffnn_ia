import { Message } from '../types';
import { Bot, User } from 'lucide-react';

interface MessageBubbleProps {
  message: Message;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isAgent = message.role === 'agent';
  const isSystem = message.role === 'system';

  if (isSystem) {
    return (
      <div className="flex justify-center my-2">
        <div className="px-3 py-1 text-xs text-gray-500 bg-gray-100 rounded-full">
          {message.text}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex gap-2 mb-3 ${isAgent ? 'justify-start' : 'justify-end'}`}>
      {isAgent && (
        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center">
          <Bot className="w-5 h-5 text-white" />
        </div>
      )}

      <div
        className={`max-w-[70%] px-4 py-2 rounded-2xl ${
          isAgent
            ? 'bg-white border border-gray-200 text-gray-800'
            : 'bg-blue-600 text-white'
        }`}
      >
        <div className="text-sm whitespace-pre-wrap">{message.text}</div>
        <div className={`text-xs mt-1 ${isAgent ? 'text-gray-400' : 'text-blue-100'}`}>
          {new Date(message.created_at).toLocaleTimeString('es-BO', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      </div>

      {!isAgent && (
        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-600 flex items-center justify-center">
          <User className="w-5 h-5 text-white" />
        </div>
      )}
    </div>
  );
}
