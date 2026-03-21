import { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Play, Square, MessageSquare, Gavel } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface BoardMember {
  id: string;
  name: string;
  role: string;
  avatar: string;
  personality: string;
}

interface DialogueEntry {
  id: string;
  memberId: string;
  memberName: string;
  text: string;
  timestamp: string;
}

export default function BoardRoom() {
  const [members, setMembers] = useState<BoardMember[]>([]);
  const [meeting, setMeeting] = useState<any>(null);
  const [topic, setTopic] = useState('');
  const [isMeetingActive, setIsMeetingActive] = useState(false);
  const [dialogue, setDialogue] = useState<DialogueEntry[]>([]);
  const [autoPlay, setAutoPlay] = useState(false);
  
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchMembers();
    checkActiveMeeting();
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [dialogue]);

  useEffect(() => {
    let interval: any;
    if (isMeetingActive && autoPlay) {
      interval = setInterval(() => {
        nextTurn();
      }, 4000); // New dialogue every 4 seconds
    }
    return () => clearInterval(interval);
  }, [isMeetingActive, autoPlay, meeting]);

  const fetchMembers = async () => {
    const res = await fetch('/api/autonomy/board/members');
    const data = await res.json();
    setMembers(data);
  };

  const checkActiveMeeting = async () => {
    const res = await fetch('/api/autonomy/board/meeting/active');
    const data = await res.json();
    if (data) {
      setMeeting(data);
      setIsMeetingActive(true);
      setDialogue(JSON.parse(data.log || '[]'));
    }
  };

  const startMeeting = async () => {
    if (!topic) return;
    const res = await fetch('/api/autonomy/board/meeting/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic })
    });
    const data = await res.json();
    setMeeting(data);
    setIsMeetingActive(true);
    setDialogue([]);
  };

  const nextTurn = async () => {
    if (!meeting) return;
    const res = await fetch('/api/autonomy/board/meeting/next-turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meetingId: meeting.id, context: '' }) // Can add dynamic context later
    });
    const entry = await res.json();
    setDialogue(prev => [...prev, entry]);
  };

  const endMeeting = async () => {
    if (!meeting) return;
    await fetch('/api/autonomy/board/meeting/end', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meetingId: meeting.id })
    });
    setIsMeetingActive(false);
    setMeeting(null);
    setAutoPlay(false);
  };

  return (
    <div className="space-y-8 min-h-screen pb-20 p-8 bg-zinc-950 font-mono text-zinc-300">
      <div className="flex justify-between items-center border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-green-500 uppercase glitch-text">Board Room</h1>
          <p className="text-zinc-500 mt-1">Autonomous Governance System</p>
        </div>
        <div className="flex gap-2">
          {!isMeetingActive ? (
            <div className="flex gap-2">
              <Input 
                placeholder="Meeting Topic..." 
                value={topic} 
                onChange={e => setTopic(e.target.value)}
                className="bg-zinc-900 border-zinc-700"
              />
              <Button onClick={startMeeting} className="bg-green-600 hover:bg-green-700 text-black font-bold">
                <Gavel className="h-4 w-4 mr-2" /> Call to Order
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button 
                onClick={() => setAutoPlay(!autoPlay)} 
                variant="outline"
                className={`border-zinc-700 ${autoPlay ? 'bg-yellow-900/20 text-yellow-500' : 'bg-zinc-900'}`}
              >
                {autoPlay ? 'Pause' : 'Auto-Play'}
              </Button>
              <Button onClick={nextTurn} variant="outline" className="border-zinc-700 bg-zinc-900">
                <Play className="h-4 w-4 mr-2" /> Next Turn
              </Button>
              <Button onClick={endMeeting} variant="destructive" className="bg-red-900/50 hover:bg-red-900 text-red-200">
                <Square className="h-4 w-4 mr-2" /> Adjourn
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Retro Table Layout */}
      <div className="relative h-[400px] w-full bg-zinc-900/50 rounded-xl border border-zinc-800 flex items-center justify-center overflow-hidden">
        {/* The Table */}
        <div className="w-[60%] h-[120px] bg-zinc-800 rounded-lg border-4 border-zinc-700 shadow-2xl flex items-center justify-center">
          <span className="text-zinc-600 font-bold opacity-20 text-4xl">REM.IX</span>
        </div>

        {/* Board Members */}
        {members.map((member, i) => {
          // Position logic (circle)
          const angle = (i / members.length) * 2 * Math.PI - Math.PI / 2;
          const radius = 160; // px
          const x = Math.cos(angle) * 250; // Ellipse width
          const y = Math.sin(angle) * 140; // Ellipse height

          const isSpeaking = dialogue.length > 0 && dialogue[dialogue.length - 1].memberId === member.id;

          return (
            <motion.div
              key={member.id}
              className="absolute flex flex-col items-center gap-2 w-32"
              initial={{ x: 0, y: 0, opacity: 0 }}
              animate={{ 
                x, 
                y, 
                opacity: 1,
                scale: isSpeaking ? 1.1 : 1,
                zIndex: y > 0 ? 20 : 10
              }}
              transition={{ type: 'spring', stiffness: 100 }}
            >
              <div className={`
                relative w-16 h-16 rounded-none border-2 overflow-hidden bg-zinc-950
                ${isSpeaking ? 'border-green-500 shadow-[0_0_15px_rgba(34,197,94,0.5)]' : 'border-zinc-600'}
              `}>
                {/* Pixel Art Placeholder */}
                <div className="w-full h-full flex items-center justify-center text-xs text-center p-1 leading-tight">
                  [IMG: {member.avatar}]
                </div>
              </div>
              <div className={`
                text-xs font-bold px-2 py-1 rounded bg-zinc-900 border
                ${isSpeaking ? 'text-green-400 border-green-900' : 'text-zinc-500 border-zinc-800'}
              `}>
                {member.role}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Dialogue Log */}
      <Card className="border-zinc-800 bg-zinc-900/80">
        <CardHeader>
          <CardTitle className="text-zinc-400 text-sm uppercase tracking-wider flex items-center gap-2">
            <MessageSquare className="h-4 w-4" /> Meeting Transcript
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div 
            ref={scrollRef}
            className="h-[300px] overflow-y-auto space-y-4 pr-2 font-mono text-sm"
          >
            {dialogue.length === 0 ? (
              <div className="text-zinc-600 italic text-center py-10">Meeting waiting to start...</div>
            ) : (
              dialogue.map((entry) => (
                <div key={entry.id} className="flex gap-4">
                  <div className="w-32 shrink-0 text-right font-bold text-zinc-500">
                    {entry.memberName}
                  </div>
                  <div className="text-zinc-300">
                    <span className="text-green-500 mr-2">{'>'}</span>
                    {entry.text}
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
