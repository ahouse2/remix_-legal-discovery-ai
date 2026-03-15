import { useState, useRef, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bot, Send, User, Loader2, Scale, GitGraph, BrainCircuit, Landmark } from 'lucide-react';
import Markdown from 'react-markdown';
import JurisdictionResources from '@/components/CourtResources';
import { useAuth } from '@/context/AuthContext';
import { useCases } from '@/context/CasesContext';

interface Message {
  id: string;
  role: 'user' | 'agent';
  content: string;
  agentName?: string;
  status?: 'thinking' | 'streaming' | 'complete' | 'error';
}

export default function Agents() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const { activeCase } = useCases();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || !user) return;

    const userMsgId = Date.now().toString();
    const userMessage: Message = { id: userMsgId, role: 'user', content: input };
    
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsTyping(true);

    try {
      const idToken = await user.getIdToken();
      const response = await fetch('/api/agents/chat', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ message: input, caseId: activeCase?.id })
      });

      if (!response.body) throw new Error('No response body');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n\n');
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              
              setMessages(prev => {
                const newMessages = [...prev];
                
                // Find if we already have a message for this agent in this turn
                const existingAgentMsgIndex = newMessages.findIndex(
                  m => m.role === 'agent' && m.agentName === data.agent && m.id.startsWith(userMsgId)
                );

                if (existingAgentMsgIndex >= 0) {
                  const msg = { ...newMessages[existingAgentMsgIndex] };
                  msg.status = data.status;
                  if (data.status === 'streaming' && data.data) {
                    msg.content += data.data;
                  } else if (data.status === 'complete' && data.data) {
                    msg.content = data.data;
                  } else if (data.status === 'error') {
                    msg.content = data.data || 'An error occurred.';
                  } else if (data.status === 'thinking' && data.data) {
                    msg.content = data.data;
                  }
                  newMessages[existingAgentMsgIndex] = msg;
                } else {
                  // Create new message for this agent
                  newMessages.push({
                    id: `${userMsgId}-${data.agent}`,
                    role: 'agent',
                    agentName: data.agent,
                    content: data.data || '',
                    status: data.status
                  });
                }
                return newMessages;
              });
            } catch (e) {
              // Ignore parse errors for incomplete chunks
            }
          }
        }
      }
    } catch (error) {
      console.error('Chat error:', error);
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'agent',
        agentName: 'System',
        content: 'Failed to connect to the multi-agent system.',
        status: 'error'
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  const getAgentIcon = (name?: string) => {
    switch (name) {
      case 'Discovery Agent': return <GitGraph className="h-5 w-5 text-emerald-400" />;
      case 'Legal Research Agent': return <Scale className="h-5 w-5 text-blue-400" />;
      case 'Jurisdiction Specialist': return <Landmark className="h-5 w-5 text-orange-400" />;
      case 'Case Strategist': return <BrainCircuit className="h-5 w-5 text-indigo-400" />;
      default: return <Bot className="h-5 w-5 text-zinc-400" />;
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 h-[calc(100vh-8rem)] flex flex-col">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">AI Case Strategy Team</h1>
          <p className="text-zinc-400 mt-2 max-w-2xl">
            Consult with your multi-agent AI team. The Discovery Agent searches your indexed files, the Legal Research Agent checks statutes, the Jurisdiction Specialist finds local court rules, and the Case Strategist synthesizes a plan.
          </p>
        </div>
      </div>

      <div className="flex-1 flex gap-6 overflow-hidden">
        <Card className="flex-1 flex flex-col border-zinc-800 bg-zinc-900/50 backdrop-blur-md overflow-hidden">
          <CardContent className="flex-1 p-6 overflow-y-auto space-y-6">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-4 opacity-50">
                <div className="flex gap-4">
                  <div className="p-4 rounded-full bg-emerald-500/10"><GitGraph className="h-8 w-8 text-emerald-400" /></div>
                  <div className="p-4 rounded-full bg-blue-500/10"><Scale className="h-8 w-8 text-blue-400" /></div>
                  <div className="p-4 rounded-full bg-orange-500/10"><Landmark className="h-8 w-8 text-orange-400" /></div>
                  <div className="p-4 rounded-full bg-indigo-500/10"><BrainCircuit className="h-8 w-8 text-indigo-400" /></div>
                </div>
                <p className="text-lg text-zinc-300">Ask your AI team a question about the case.</p>
                <p className="text-sm text-zinc-500 max-w-md">Try asking: "What assets are mentioned in the discovery documents, and how does California community property law apply to them?"</p>
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.role === 'agent' && (
                    <div className="flex-shrink-0 mt-1">
                      <div className="h-10 w-10 rounded-full bg-zinc-800 flex items-center justify-center border border-zinc-700">
                        {getAgentIcon(msg.agentName)}
                      </div>
                    </div>
                  )}
                  
                  <div className={`max-w-[80%] rounded-2xl p-4 ${
                    msg.role === 'user' 
                      ? 'bg-indigo-600 text-white rounded-tr-sm' 
                      : 'bg-zinc-800/80 text-zinc-200 border border-zinc-700/50 rounded-tl-sm'
                  }`}>
                    {msg.role === 'agent' && (
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-semibold text-sm text-zinc-300">{msg.agentName}</span>
                        {msg.status === 'thinking' && <Loader2 className="h-3 w-3 animate-spin text-zinc-500" />}
                        {msg.status === 'complete' && <span className="text-xs text-emerald-500/70">Complete</span>}
                      </div>
                    )}
                    
                    {msg.status === 'thinking' ? (
                      <p className="text-zinc-500 italic text-sm">{msg.content}</p>
                    ) : (
                      <div className="prose prose-invert prose-sm max-w-none">
                        <Markdown>{msg.content}</Markdown>
                      </div>
                    )}
                  </div>

                  {msg.role === 'user' && (
                    <div className="flex-shrink-0 mt-1">
                      <div className="h-10 w-10 rounded-full bg-indigo-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
                        <User className="h-5 w-5 text-white" />
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </CardContent>
          
          <div className="p-4 border-t border-zinc-800 bg-zinc-950/50">
            <form 
              onSubmit={(e) => { e.preventDefault(); handleSend(); }}
              className="flex gap-4"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={user ? "Ask the strategy team..." : "Please log in to ask the strategy team..."}
                className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all disabled:opacity-50"
                disabled={isTyping || !user}
              />
              <Button 
                type="submit" 
                disabled={!input.trim() || isTyping || !user}
                className="bg-indigo-600 hover:bg-indigo-700 text-white h-auto px-6 rounded-xl shadow-lg shadow-indigo-500/20 disabled:opacity-50"
              >
                {isTyping ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              </Button>
            </form>
          </div>
        </Card>

        <div className="w-80 hidden lg:block">
          <JurisdictionResources />
        </div>
      </div>
    </div>
  );
}
