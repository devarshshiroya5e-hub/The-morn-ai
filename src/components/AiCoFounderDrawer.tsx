import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, doc, getDocs, limit, orderBy, query, setDoc } from 'firebase/firestore';
import { Startup, User } from '../types';
import { db } from '../lib/firebase';
import { AiMessageContent } from './AiMessageContent';
import { postMornAI } from '../lib/mornaiAi';
import {
  ArrowUp, Bot, BrainCircuit, Clock3, Menu, MessageSquare, Plus, Sparkles, UserRound, X,
} from 'lucide-react';

interface AiCoFounderDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeStartup: Startup | null;
  currentUser: User;
  allStartups: Startup[];
  onSelectStartup: (startup: Startup) => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  createdAt: number;
}

interface ChatThread {
  id: string;
  title: string;
  updatedAt: number;
  startupId?: string;
}

const suggestions = {
  founder: [
    'Review my startup strategy and identify the biggest risk.',
    'Create a practical 7-day execution plan.',
    'Which role should I hire next, and why?',
    'Challenge my business model and assumptions.',
  ],
  contributor: [
    'Help me position my skills for startup roles.',
    'Write a strong introduction to a startup founder.',
    'Build a 30-day plan to get my next opportunity.',
    'How can I demonstrate my experience with proof?',
  ],
};

const shortTitle = (value: string) => value.trim().replace(/\s+/g, ' ').slice(0, 48) || 'New conversation';

export const AiCoFounderDrawer: React.FC<AiCoFounderDrawerProps> = ({
  isOpen,
  onClose,
  activeStartup,
  currentUser,
  allStartups,
  onSelectStartup,
}) => {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [animatingMessageId, setAnimatingMessageId] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isFounder = currentUser.role === 'founder';
  const chatCollection = useMemo(() => collection(db, 'users', currentUser.id, 'aiChats'), [currentUser.id]);

  const loadChat = useCallback(async (chatId: string) => {
    setAnimatingMessageId(null);
    setLoadingHistory(true);
    setActiveChatId(chatId);
    setSaveError('');
    try {
      const messageQuery = query(
        collection(db, 'users', currentUser.id, 'aiChats', chatId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(100),
      );
      const result = await getDocs(messageQuery);
      setMessages(result.docs.reverse().map((item) => ({ id: item.id, ...(item.data() as Omit<ChatMessage, 'id'>) })));
    } catch (error) {
      console.error('Unable to load MornAI chat history:', error);
      setMessages([]);
      setSaveError('Chat history could not be loaded. Check your Firestore rules and connection.');
    } finally {
      setLoadingHistory(false);
      setSidebarOpen(false);
    }
  }, [currentUser.id]);

  const loadThreads = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const result = await getDocs(query(chatCollection, orderBy('updatedAt', 'desc'), limit(40)));
      const saved = result.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<ChatThread, 'id'>) }));
      setThreads(saved);
      if (saved[0]) {
        await loadChat(saved[0].id);
      } else {
        setActiveChatId(null);
        setMessages([]);
        setLoadingHistory(false);
      }
    } catch (error) {
      console.error('Unable to load MornAI conversations:', error);
      setThreads([]);
      setMessages([]);
      setSaveError('Your saved conversations are temporarily unavailable.');
      setLoadingHistory(false);
    }
  }, [chatCollection, loadChat]);

  useEffect(() => {
    if (isOpen) void loadThreads();
    else setAnimatingMessageId(null);
  }, [isOpen, loadThreads]);

  useEffect(() => {
    const parent = scrollRef.current;
    if (parent) parent.scrollTo({ top: parent.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const startNewChat = () => {
    setAnimatingMessageId(null);
    setActiveChatId(null);
    setMessages([]);
    setInput('');
    setSaveError('');
    setSidebarOpen(false);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const sendMessage = async (text?: string) => {
    const prompt = (text || input).trim();
    if (!prompt || loading) return;

    setLoading(true);
    setSaveError('');
    setInput('');

    const chatId = activeChatId || doc(chatCollection).id;
    const timestamp = Date.now();
    const userMessage: ChatMessage = {
      id: doc(collection(db, 'users', currentUser.id, 'aiChats', chatId, 'messages')).id,
      sender: 'user',
      text: prompt,
      createdAt: timestamp,
    };
    const history = [...messages, userMessage];
    setActiveChatId(chatId);
    setMessages(history);

    try {
      const chatRef = doc(db, 'users', currentUser.id, 'aiChats', chatId);
      const messageRef = doc(db, 'users', currentUser.id, 'aiChats', chatId, 'messages', userMessage.id);
      const existingTitle = threads.find((thread) => thread.id === chatId)?.title;
      await Promise.all([
        setDoc(chatRef, {
          title: existingTitle || shortTitle(prompt),
          ownerId: currentUser.id,
          role: currentUser.role,
          startupId: isFounder ? activeStartup?.id || null : null,
          updatedAt: timestamp,
          createdAt: threads.find((thread) => thread.id === chatId)?.updatedAt || timestamp,
        }, { merge: true }),
        setDoc(messageRef, userMessage),
      ]);
      setThreads((previous) => [
        { id: chatId, title: existingTitle || shortTitle(prompt), updatedAt: timestamp, startupId: isFounder ? activeStartup?.id : undefined },
        ...previous.filter((thread) => thread.id !== chatId),
      ]);
    } catch (error) {
      console.error('Unable to save MornAI user message:', error);
      setSaveError('This reply may not be saved. Check your connection and Firestore rules.');
    }

    let reply: string;
    try {
      const result = await postMornAI<{ reply?: string }>('co-founder-chat', {
        startup: isFounder ? activeStartup : null,
        message: prompt,
        userPrompt: prompt,
        userRole: currentUser.role,
        userProfile: currentUser,
        chatHistory: history.slice(-10).map(({ sender, text: messageText }) => ({ sender, text: messageText })),
      });
      reply = result.reply || 'Let us turn this into one clear, measurable next step.';
    } catch (error) {
      console.warn('MornAI chat request failed:', error);
      reply = isFounder
        ? 'I could not reach the AI service just now. Keep the decision narrow: identify the biggest constraint, validate it with evidence, and define one action you can complete today.'
        : 'I could not reach the AI service just now. Focus on one target role, one relevant skill proof, and one thoughtful founder conversation. Please try again shortly.';
    }

    const aiMessage: ChatMessage = {
      id: doc(collection(db, 'users', currentUser.id, 'aiChats', chatId, 'messages')).id,
      sender: 'ai',
      text: reply,
      createdAt: Date.now(),
    };
    setMessages((previous) => [...previous, aiMessage]);
    setAnimatingMessageId(aiMessage.id);
    try {
      await Promise.all([
        setDoc(doc(db, 'users', currentUser.id, 'aiChats', chatId, 'messages', aiMessage.id), aiMessage),
        setDoc(doc(db, 'users', currentUser.id, 'aiChats', chatId), { updatedAt: aiMessage.createdAt }, { merge: true }),
      ]);
      setThreads((previous) => previous.map((thread) => thread.id === chatId ? { ...thread, updatedAt: aiMessage.createdAt } : thread).sort((a, b) => b.updatedAt - a.updatedAt));
    } catch (error) {
      console.error('Unable to save MornAI reply:', error);
      setSaveError('The AI replied, but saving this reply failed. Refresh after checking your connection.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className="mornai-ai-workspace fixed inset-0 z-[110] flex h-[100dvh] min-h-0 overflow-hidden bg-[#faf9ff] text-slate-900">
      {sidebarOpen && <button type="button" aria-label="Close conversation list" onClick={() => setSidebarOpen(false)} className="fixed inset-0 z-20 bg-slate-950/35 md:hidden" />}
      <aside className={(sidebarOpen ? 'translate-x-0' : '-translate-x-full') + ' absolute inset-y-0 left-0 z-30 flex w-[min(86vw,290px)] shrink-0 flex-col border-r border-white/10 bg-[#17132b] text-white transition-transform duration-200 md:relative md:translate-x-0 md:w-[270px]'}>
        <div className="flex h-[68px] shrink-0 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 shadow-lg shadow-violet-950/40"><BrainCircuit className="h-5 w-5" /></span>
            <div><b className="block text-sm tracking-wide">MornAI</b><span className="text-[9px] font-bold uppercase tracking-[.18em] text-violet-300">AI workspace</span></div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close MornAI" className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white md:hidden"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-3">
          <button type="button" onClick={startNewChat} disabled={loading || loadingHistory} className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-300/25 bg-violet-500/15 px-3 py-3 text-xs font-extrabold text-violet-100 transition hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-4 w-4" /> New chat</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <div className="mb-2 flex items-center gap-2 px-2 pt-3 text-[9px] font-black uppercase tracking-[.2em] text-slate-500"><Clock3 className="h-3 w-3" /> Recent conversations</div>
          {threads.map((thread) => (
            <button key={thread.id} type="button" disabled={loading || loadingHistory} onClick={() => void loadChat(thread.id)} className={'mb-1 flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ' + (activeChatId === thread.id ? 'bg-white/12 text-white' : 'text-slate-300 hover:bg-white/7 hover:text-white')}>
              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-violet-300" /><span className="min-w-0 flex-1 truncate">{thread.title}</span>
            </button>
          ))}
          {!loadingHistory && threads.length === 0 && <p className="px-3 py-3 text-[11px] leading-5 text-slate-500">Your conversations will appear here and stay private to your account.</p>}
        </div>
        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-2.5 rounded-xl bg-white/5 p-3">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-violet-500/20 text-xs font-black text-violet-200">{(currentUser.name || 'M').slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0"><b className="block truncate text-[11px]">{currentUser.name}</b><span className="text-[9px] uppercase tracking-wider text-slate-500">{isFounder ? 'Founder' : 'Contributor'}</span></div>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[68px] shrink-0 items-center justify-between gap-3 border-b border-violet-100/80 bg-white/75 px-3 backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setSidebarOpen(true)} aria-label="Open conversation list" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-violet-200 hover:text-violet-700 md:hidden"><Menu className="h-4 w-4" /></button>
            <div className="min-w-0"><p className="truncate text-[9px] font-black uppercase tracking-[.2em] text-violet-600">MornAI intelligence</p><h1 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">{isFounder ? 'AI Co-Founder' : 'AI Career Coach'}</h1></div>
          </div>
          <div className="flex items-center gap-2">
            {isFounder && allStartups.length > 0 && <select aria-label="Choose startup context" value={activeStartup?.id || ''} onChange={(event) => { const startup = allStartups.find((item) => item.id === event.target.value); if (startup) onSelectStartup(startup); }} className="max-w-[145px] rounded-xl border border-violet-100 bg-white px-2.5 py-2 text-[10px] font-bold text-slate-700 outline-none focus:border-violet-300 sm:max-w-[220px] sm:px-3 sm:text-xs">{allStartups.map((startup) => <option key={startup.id} value={startup.id}>{startup.name}</option>)}</select>}
            <button type="button" onClick={onClose} aria-label="Close MornAI" className="hidden h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 md:inline-flex"><X className="h-3.5 w-3.5" /> Close</button>
          </div>
        </header>

        <section ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-7 sm:px-8 sm:py-10">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
            {loadingHistory ? <div className="py-16 text-center text-xs font-semibold text-slate-400">Loading your private conversations…</div> : null}
            {!loadingHistory && messages.length === 0 && (
              <div className="mx-auto flex w-full max-w-2xl flex-col items-center py-10 text-center sm:py-16">
                <div className="grid h-14 w-14 place-items-center rounded-[20px] bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-xl shadow-violet-200"><Sparkles className="h-7 w-7" /></div>
                <h2 className="mt-6 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">{isFounder ? 'What are we building today?' : 'What would you like to work on?'}</h2>
                <p className="mt-3 max-w-lg text-xs leading-6 text-slate-500 sm:text-sm">{isFounder ? 'Think through strategy, hiring, product decisions and execution. MornAI uses your startup context to make the conversation more relevant.' : 'Plan your next career move, strengthen your pitch, and find a practical path into a startup team.'}</p>
                <div className="mt-8 grid w-full gap-2 sm:grid-cols-2">
                  {(isFounder ? suggestions.founder : suggestions.contributor).map((item) => <button type="button" key={item} onClick={() => void sendMessage(item)} className="rounded-2xl border border-violet-100 bg-white/85 p-4 text-left text-[11px] font-semibold leading-5 text-slate-600 shadow-sm transition hover:-translate-y-0.5 hover:border-violet-300 hover:text-violet-700 hover:shadow-md">{item}</button>)}
                </div>
              </div>
            )}
            {messages.map((message) => (
              <article key={message.id} className={'flex items-start gap-3 ' + (message.sender === 'user' ? 'justify-end' : 'justify-start')}>
                {message.sender === 'ai' && <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-200"><Bot className="h-4 w-4" /></span>}
                <div className={(message.sender === 'user' ? 'max-w-[88%] rounded-[22px] rounded-br-md bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-200/50' : 'max-w-[92%] rounded-[22px] rounded-bl-md border border-violet-100 bg-white text-slate-800 shadow-sm') + ' px-4 py-3.5 sm:px-5 sm:py-4'}>
                  <div className="break-words text-[13px] leading-7 sm:text-sm">{message.sender === 'ai' ? <AiMessageContent text={message.text} animate={message.id === animatingMessageId} /> : <span className="whitespace-pre-wrap">{message.text}</span>}</div>
                </div>
                {message.sender === 'user' && <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-violet-100 bg-white text-violet-600"><UserRound className="h-4 w-4" /></span>}
              </article>
            ))}
            {loading && <div className="flex items-center gap-3 text-xs text-slate-500"><span className="grid h-8 w-8 place-items-center rounded-xl bg-violet-100 text-violet-700"><Bot className="h-4 w-4" /></span><span className="animate-pulse">MornAI is thinking…</span></div>}
            {saveError && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">{saveError}</p>}
          </div>
        </section>

        <footer className="shrink-0 border-t border-violet-100 bg-white/85 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 backdrop-blur-xl sm:px-8 sm:pt-5">
          <form onSubmit={(event) => { event.preventDefault(); void sendMessage(); }} className="mx-auto flex w-full max-w-3xl items-end gap-2 rounded-[24px] border border-violet-200 bg-white p-2 shadow-[0_12px_40px_rgba(91,33,182,.09)] focus-within:border-violet-400 focus-within:shadow-[0_12px_45px_rgba(124,58,237,.14)]">
            <textarea ref={inputRef} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} rows={1} disabled={loading || loadingHistory} placeholder={isFounder ? 'Message MornAI about your startup…' : 'Message MornAI about your career…'} className="max-h-36 min-h-11 min-w-0 flex-1 resize-y bg-transparent px-3 py-3 text-sm leading-6 text-slate-800 outline-none placeholder:text-slate-400 disabled:opacity-50" />
            <button type="submit" disabled={loading || loadingHistory || !input.trim()} aria-label="Send message" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-200 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-40"><ArrowUp className="h-5 w-5" /></button>
          </form>
          <p className="mx-auto mt-2 max-w-3xl text-center text-[9px] text-slate-400">MornAI can make mistakes. Verify important decisions. Enter to send · Shift + Enter for a new line</p>
        </footer>
      </main>
    </div>,
    document.body,
  );
};
