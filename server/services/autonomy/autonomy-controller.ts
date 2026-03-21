import * as board from './board.js';

export async function startAutonomyEngine() {
  console.log('[Autonomy] Starting Autonomy Engine...');
  await board.initializeBoard();
  console.log('[Autonomy] Board initialized.');
}

// Controller functions to be called by routes
export const boardController = {
  startMeeting: async (topic: string) => {
    return await board.startMeeting(topic);
  },
  
  endMeeting: async (meetingId: string) => {
    await board.endMeeting(meetingId);
    return { success: true };
  },
  
  generateDialogue: async (meetingId: string, context: string) => {
    return await board.generateDialogue(meetingId, context);
  },
  
  createProposal: async (meetingId: string, title: string, description: string) => {
    return await board.createProposal(meetingId, title, description);
  },
  
  castVote: async (proposalId: string, memberId: string, vote: 'AYE' | 'NAY' | 'ABSTAIN', reasoning: string) => {
    await board.castVote(proposalId, memberId, vote, reasoning);
    return { success: true };
  }
};
