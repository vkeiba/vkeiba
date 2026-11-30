'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Send, MessageSquare } from 'lucide-react';
import type { ChatMessage, User } from '@/lib/types';

interface PaddockChatProps {
  user: User | null;
}

export default function PaddockChat({ user }: PaddockChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isInitialLoad = useRef(true);

  useEffect(() => {
    let cancelled = false;

    const loadMessages = async () => {
      try {
        const res = await fetch('/api/chat');
        const data = await res.json();
        if (!cancelled && data.messages) {
          setMessages(data.messages);
        }
      } catch (err) {
        console.error('Chat fetch error:', err);
      }
    };

    void loadMessages();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadMessages();
    }, 4000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void loadMessages();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user?.id]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      if (isInitialLoad.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        isInitialLoad.current = false;
      } else {
        const isNearBottom =
          scrollRef.current.scrollHeight - scrollRef.current.scrollTop - scrollRef.current.clientHeight < 120;
        if (isNearBottom) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      }
    }
  }, [messages]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!inputText.trim() || sending || !user) return;

    const toSend = inputText.trim();
    setInputText('');
    setSendError(null);
    setSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: toSend }),
      });

      const data = await res.json();
      if (!res.ok) {
        setInputText(toSend);
        setSendError(data.error || 'Failed to send message');
        return;
      }

      if (data.message) {
        setMessages(prev => [...prev, data.message]);
        if (scrollRef.current) {
          setTimeout(() => {
            if (scrollRef.current) {
              scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
            }
          }, 50);
        }
      }
    } catch (err) {
      console.error('Send message error:', err);
      setInputText(toSend);
      setSendError('Network error sending message');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[520px]">
      {/* Header */}
      <div className="flex items-center justify-between p-3.5 border-b border-zinc-800 bg-zinc-950/70">
        <div className="flex items-center space-x-2">
          <MessageSquare className="w-4 h-4 text-emerald-400" />
          <span className="font-bold text-white text-xs uppercase tracking-wider">Paddock Live Chat</span>
        </div>
        <div className="flex items-center space-x-1.5 text-[10px] text-zinc-400">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Live Paddock</span>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-xs font-sans">
        {messages.map(msg => {
          if (msg.is_system) {
            return (
              <div
                key={msg.id}
                className="p-2.5 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border-l-2 border-amber-400 rounded-r-lg text-amber-200 text-[11px] leading-relaxed shadow-sm font-medium"
              >
                {msg.message}
              </div>
            );
          }

          const isMe = Boolean(msg.is_mine);

          return (
            <div
              key={msg.id}
              className={`flex flex-col space-y-1 ${isMe ? 'items-end' : 'items-start'}`}
            >
              {/* Sender Tag */}
              <div className="flex items-center space-x-1.5 text-[10px] text-zinc-400">
                <span className="font-semibold text-zinc-300">
                  {msg.display_name || 'Neigha'}
                  {isMe && <span className="text-emerald-400 ml-1">(You)</span>}
                </span>
              </div>

              {/* Message Bubble */}
              <div
                className={`px-3 py-2 rounded-2xl max-w-[85%] break-words leading-relaxed text-xs ${
                  isMe
                    ? 'bg-emerald-600 text-white rounded-tr-sm shadow-md'
                    : 'bg-zinc-800 text-zinc-100 rounded-tl-sm border border-zinc-700/60 shadow-sm'
                }`}
              >
                {msg.message}
              </div>
            </div>
          );
        })}
      </div>

      {/* Input Bar */}
      {sendError && (
        <div className="px-3 py-1.5 bg-red-950/60 border-t border-red-500/30 text-[11px] text-red-300">
          {sendError}
        </div>
      )}
      <form onSubmit={handleSendMessage} className="p-2.5 border-t border-zinc-800 bg-zinc-950/80 flex items-center space-x-2">
        <input
          type="text"
          maxLength={280}
          value={inputText}
          onChange={e => setInputText(e.target.value)}
          placeholder="Chat anonymously as Neigha..."
          className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-xl text-white text-xs placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
        />
        <button
          type="submit"
          disabled={!inputText.trim() || sending}
          className="p-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          title="Send message"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
