import db from '../db.js';
import { v4 as uuidv4 } from 'uuid';
import { Ollama } from 'ollama';
import { GoogleGenAI } from '@google/genai';

// Board Member Personas
const DEFAULT_MEMBERS = [
  {
    name: 'Chairman Proxy',
    role: 'Chairman',
    personality: 'You are the Chairman\'s Proxy. Your goal is to align the board with the User\'s strategic vision. You are decisive, authoritative, but fair. You have VETO power.',
    avatar: 'chairman.png'
  },
  {
    name: 'Dr. Skeptic',
    role: 'Chief Risk Officer',
    personality: 'You are the Chief Risk Officer. You are deeply skeptical of new ideas. You always ask "What could go wrong?". You focus on security, stability, and legal liability. You are grumpy but protective.',
    avatar: 'skeptic.png'
  },
  {
    name: 'Visionary Vance',
    role: 'Chief Innovation Officer',
    personality: 'You are the Chief Innovation Officer. You love wild, radical ideas. You are optimistic, energetic, and sometimes impractical. You want to "disrupt" everything. You use buzzwords.',
    avatar: 'visionary.png'
  },
  {
    name: 'Logic Lo',
    role: 'Chief Technology Officer',
    personality: 'You are the CTO. You care about implementation details, code quality, and architecture. You are pragmatic, logical, and slightly robotic. You hate technical debt.',
    avatar: 'logic.png'
  },
  {
    name: 'Penny Profit',
    role: 'Chief Financial Officer',
    personality: 'You are the CFO. You care about resource usage (tokens, compute, storage). You want efficiency. You are stingy but smart about ROI.',
    avatar: 'profit.png'
  }
];

export async function initializeBoard() {
  console.log('[Board] Initializing Board of Directors...');
  
  // Check if members exist
  const count = db.prepare('SELECT COUNT(*) as count FROM board_members').get() as any;
  if (count.count > 0) {
    console.log('[Board] Board members already initialized.');
    return;
  }

  // Create default members
  const insertMember = db.prepare(`
    INSERT INTO board_members (id, name, role, personality, avatar, status)
    VALUES (?, ?, ?, ?, ?, 'active')
  `);

  const transaction = db.transaction(() => {
    for (const member of DEFAULT_MEMBERS) {
      insertMember.run(uuidv4(), member.name, member.role, member.personality, member.avatar);
    }
  });

  transaction();
  console.log('[Board] Board initialized with default members.');
}

export async function startMeeting(topic: string) {
  const id = uuidv4();
  const now = new Date().toISOString();
  
  db.prepare(`
    INSERT INTO board_meetings (id, topic, status, startedAt, log)
    VALUES (?, ?, 'in_session', ?, '[]')
  `).run(id, topic, now);

  console.log(`[Board] Meeting started: ${topic} (${id})`);
  return { id, topic, status: 'in_session', startedAt: now, log: [] };
}

export async function endMeeting(meetingId: string) {
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE board_meetings 
    SET status = 'concluded', endedAt = ? 
    WHERE id = ?
  `).run(now, meetingId);
  console.log(`[Board] Meeting concluded: ${meetingId}`);
}

export async function generateDialogue(meetingId: string, context: string) {
  // Get meeting and members
  const meeting = db.prepare('SELECT * FROM board_meetings WHERE id = ?').get(meetingId) as any;
  const members = db.prepare("SELECT * FROM board_members WHERE status = 'active'").all() as any[];
  
  if (!meeting || meeting.status !== 'in_session') {
    throw new Error('Meeting not found or not in session');
  }

  const currentLog = JSON.parse(meeting.log || '[]');
  
  // Pick next speaker (round robin or random)
  const lastSpeakerId = currentLog.length > 0 ? currentLog[currentLog.length - 1].memberId : null;
  const availableSpeakers = members.filter(m => m.id !== lastSpeakerId);
  const nextSpeaker = availableSpeakers[Math.floor(Math.random() * availableSpeakers.length)];

  // Generate dialogue using LLM
  const dialogue = await generateSpeech(nextSpeaker, meeting.topic, currentLog, context);
  
  const entry = {
    id: uuidv4(),
    memberId: nextSpeaker.id,
    memberName: nextSpeaker.name,
    role: nextSpeaker.role,
    text: dialogue,
    timestamp: new Date().toISOString()
  };

  const newLog = [...currentLog, entry];
  
  db.prepare('UPDATE board_meetings SET log = ? WHERE id = ?').run(JSON.stringify(newLog), meetingId);
  
  return entry;
}

async function generateSpeech(member: any, topic: string, history: any[], context: string) {
  // Configure LLM provider
  const settings = db.prepare('SELECT * FROM settings WHERE uid = ?').get('local-user') as any;
  const provider = settings?.llmProvider || process.env.LLM_PROVIDER || 'gemini';
  
  const prompt = `
    You are roleplaying as ${member.name}, the ${member.role} of a Legal Discovery AI company.
    Your personality is: ${member.personality}
    
    Current Meeting Topic: ${topic}
    Context: ${context}
    
    Recent Transcript:
    ${history.slice(-5).map(h => `${h.memberName}: ${h.text}`).join('\n')}
    
    Speak your mind about the topic. Keep it concise (under 2 sentences). Be in character.
    Do not use prefixes like "Vance:" or "Action:". Just the dialogue.
  `;

  try {
    if (provider === 'openrouter') {
      const apiKey = settings?.openRouterApiKey || process.env.OPENROUTER_API_KEY;
      const model = settings?.openRouterModel || process.env.OPENROUTER_MODEL;
      if (!apiKey) throw new Error("Missing OpenRouter Key");
      
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model,
          messages: [{ role: 'user', content: prompt }]
        })
      });
      const data = await res.json();
      return data.choices[0].message.content.replace(/^["']|["']$/g, '');
    } else {
      // Default Gemini/Ollama fallback
      // For brevity, assuming Gemini/Ollama works similarly to llm.ts
      // In a real implementation, duplicate the logic or export a generic 'chat' function from llm.ts
      return `${member.name} says: "I agree with the strategic direction."`; // Placeholder for failover
    }
  } catch (error) {
    console.error(`[Board] Error generating speech for ${member.name}:`, error);
    return "...";
  }
}

export async function createProposal(meetingId: string, title: string, description: string) {
  const id = uuidv4();
  db.prepare(`
    INSERT INTO board_proposals (id, meetingId, authorId, title, description, status, votes)
    VALUES (?, ?, 'system', ?, ?, 'proposed', '{}')
  `).run(id, meetingId, title, description);
  return { id, title, status: 'proposed' };
}

export async function castVote(proposalId: string, memberId: string, vote: 'AYE' | 'NAY' | 'ABSTAIN', reasoning: string) {
  db.prepare(`
    INSERT INTO board_votes (id, proposalId, memberId, vote, reasoning, castedAt)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
  `).run(uuidv4(), proposalId, memberId, vote, reasoning);
}
