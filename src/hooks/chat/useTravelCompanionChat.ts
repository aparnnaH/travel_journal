'use client';

// Chat behavior hook for the AI companion.
// It owns the message list, smart-response calls, local fallbacks, journal draft
// session state, polishing, clearing, and saving generated drafts to the journal.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompanionChatMessage, CompanionTravelContext } from '@/lib/ai/types';
import { track } from '@/lib/analytics';
import { createJournalEntry } from '@/lib/journalService';
import { generateSmartCompanionReply } from '@/lib/ai/companionChatService';
import { polishJournalDraft } from '@/lib/ai/journalPolishService';
import type { JournalEntry } from '@/types';
import {
  buildUserMessage,
  buildWelcomeMessage,
  generateCompanionReply,
  handleJournalEntryInteraction,
  type JournalDraftSession,
} from '@/services/ai/travelCompanionService';

type UseTravelCompanionChatInput = {
  context: CompanionTravelContext | null;
  userId?: string;
  onJournalEntrySaved?: (entry: JournalEntry) => void;
};

// Replaces the draft block inside an assistant response after the polish endpoint
// improves the generated text.
const applyPolishedDraftToResponse = (
  response: CompanionChatMessage,
  originalDraft: string,
  polishedDraft: string
) => {
  if (!originalDraft || !polishedDraft || originalDraft === polishedDraft) {
    return response;
  }

  if (response.content.includes(originalDraft)) {
    return {
      ...response,
      content: response.content.replace(originalDraft, polishedDraft),
    };
  }

  return {
    ...response,
    content: `${response.content}\n\nPolished version:\n\n${polishedDraft}`,
  };
};

// Required mentions help the polish route preserve user-provided travel details.
const getRequiredMentions = (session: JournalDraftSession | null) => {
  if (!session?.personalDetails) {
    return [];
  }

  const fields = [
    session.personalDetails.mood,
    session.personalDetails.highlight,
    session.personalDetails.sensory,
    session.personalDetails.reflection,
    session.personalDetails.futurePlan,
  ];

  return fields.map((value) => String(value ?? '').trim()).filter(Boolean);
};

const normalizeForCompare = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Detects user messages that should be polished as writing support.
const hasWritingSupportRequest = (message: string) => {
  const normalized = normalizeForCompare(message);

  if (!normalized) {
    return false;
  }

  return (
    /\b(?:grammar|grammer|spelling|punctuation|proofread|proof read|edit|polish|rewrite|reword|fix)\b/.test(normalized) ||
    /\b(?:write|writing|caption|draft|journal|entry|story|paragraph|sentence|summarize|summary)\b/.test(normalized) ||
    /\b(?:sound better|make better|more descriptive|make descriptive|turn into|help me say)\b/.test(normalized)
  );
};

// Optionally improves assistant writing while leaving non-writing replies alone.
const polishWritingResponse = async (
  message: string,
  responseContent: string,
  activeSession: JournalDraftSession | null
) => {
  if (!hasWritingSupportRequest(message)) {
    return responseContent;
  }

  return polishJournalDraft(responseContent, {
    lastUserInput: message,
    requiredMentions: getRequiredMentions(activeSession),
  });
};

const splitDraftHeadingAndBody = (draft: string) => {
  const lines = draft.split('\n');
  const headingIndex = lines.findIndex((line) => /^###\s+/i.test(line.trim()));

  if (headingIndex === -1) {
    return {
      heading: '',
      body: draft.trim(),
    };
  }

  return {
    heading: lines[headingIndex].trim(),
    body: lines.slice(headingIndex + 1).join('\n').trim(),
  };
};

const toJournalMood = (value: string) => {
  const normalized = value.toLowerCase().trim();
  if (normalized.includes('excite')) {
    return 'excited';
  }
  if (normalized.includes('peace')) {
    return 'peaceful';
  }
  if (normalized.includes('nostalg')) {
    return 'nostalgic';
  }
  if (normalized.includes('happy') || normalized.includes('fun')) {
    return 'happy';
  }

  return 'reflective';
};

const buildAssistantMessage = (content: string): CompanionChatMessage => ({
  id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  role: 'assistant',
  content,
  createdAt: new Date().toISOString(),
  intent: 'journal-entry',
});

const extractJournalDraftFromReply = (reply: string) => {
  const lines = reply.split('\n');
  const headingIndex = lines.findIndex((line) => /^###\s+.+?\s+Journal Draft\s*$/i.test(line.trim()));

  if (headingIndex === -1) {
    return null;
  }

  const endIndex = lines.findIndex((line, index) => {
    if (index <= headingIndex + 1) {
      return false;
    }

    return /^(?:next step|follow-up|if you want|want me|i used|archive signals|you can)\b/i.test(line.trim());
  });

  return lines.slice(headingIndex, endIndex === -1 ? lines.length : endIndex).join('\n').trim();
};

const buildJournalSessionFromSmartReply = (
  reply: string,
  activeSession: JournalDraftSession | null
): JournalDraftSession | null => {
  const draft = extractJournalDraftFromReply(reply);

  if (!draft) {
    return activeSession;
  }

  const countryName = draft.match(/^###\s+(.+?)\s+Journal Draft\s*$/im)?.[1]?.trim();

  return {
    countryName: countryName || activeSession?.countryName || 'Travel',
    places: activeSession?.places ?? [],
    personalDetails: activeSession?.personalDetails ?? {},
    lastDraft: draft,
  };
};

// Public hook consumed by TravelCompanionPage.
export function useTravelCompanionChat({ context, userId, onJournalEntrySaved }: UseTravelCompanionChatInput) {
  const [messages, setMessages] = useState<CompanionChatMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [isSavingJournalDraft, setIsSavingJournalDraft] = useState(false);
  const [journalSession, setJournalSession] = useState<JournalDraftSession | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!context || initializedRef.current) {
      return;
    }

    initializedRef.current = true;
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content: buildWelcomeMessage(context),
        createdAt: new Date().toISOString(),
        intent: 'general',
      },
    ]);
  }, [context]);

  // Sends a user message through smart AI, journal-specific local handling, and
  // fallback response generation in that order.
  const sendMessage = useCallback(
    async (rawMessage: string) => {
      if (!context) {
        return;
      }

      const cleanMessage = rawMessage.trim();

      if (!cleanMessage || isThinking) {
        return;
      }

      const userMessage = buildUserMessage(cleanMessage);
      const nextHistory = [...messages, userMessage];

      if (!messages.some((message) => message.role === 'user')) {
        track('ai_chat_started');
      }

      setMessages(nextHistory);
      setIsThinking(true);

      await new Promise((resolve) => setTimeout(resolve, 320));

      const fallbackResponse = generateCompanionReply(cleanMessage, context);
      const smartReply = await generateSmartCompanionReply({
        message: cleanMessage,
        context,
        history: nextHistory,
        activeJournalDraft: journalSession
          ? {
              countryName: journalSession.countryName,
              places: journalSession.places,
              draft: journalSession.lastDraft,
            }
          : null,
      });

      track('ai_message_sent', { reply_source: smartReply ? 'ai' : 'local' });

      if (smartReply) {
        const polishedSmartReply = await polishWritingResponse(cleanMessage, smartReply, journalSession);

        setMessages((current) => [
          ...current,
          {
            ...fallbackResponse,
            content: polishedSmartReply,
          },
        ]);
        const nextSession = buildJournalSessionFromSmartReply(polishedSmartReply, journalSession);
        if (nextSession && nextSession.lastDraft !== journalSession?.lastDraft) {
          track('ai_draft_generated', { source: 'ai' });
        }
        setJournalSession(nextSession);
        setIsThinking(false);
        return;
      }

      const journalInteraction = handleJournalEntryInteraction(cleanMessage, context, journalSession);
      if (journalInteraction.handled && journalInteraction.response) {
        const journalResponse = journalInteraction.response;
        const journalDraft = journalInteraction.nextSession?.lastDraft ?? '';
        const polishedDraft = journalDraft
          ? await polishJournalDraft(journalDraft, {
              lastUserInput: cleanMessage,
              requiredMentions: getRequiredMentions(journalInteraction.nextSession ?? null),
            })
          : journalDraft;
        if (journalDraft && polishedDraft !== journalSession?.lastDraft) {
          track('ai_draft_generated', { source: 'local' });
        }
        const nextResponse = applyPolishedDraftToResponse(journalResponse, journalDraft, polishedDraft);

        setMessages((current) => [...current, nextResponse]);
        setJournalSession(
          journalInteraction.nextSession
            ? {
                ...journalInteraction.nextSession,
                lastDraft: polishedDraft || journalInteraction.nextSession.lastDraft,
              }
            : null
        );
        setIsThinking(false);
        return;
      }

      const polishedFallbackContent = await polishWritingResponse(cleanMessage, fallbackResponse.content, journalSession);
      setMessages((current) => [
        ...current,
        {
          ...fallbackResponse,
          content: polishedFallbackContent,
        },
      ]);
      setIsThinking(false);
    },
    [context, isThinking, journalSession, messages]
  );

  const sendPrompt = useCallback(
    (prompt: string) => {
      void sendMessage(prompt);
    },
    [sendMessage]
  );

  const clearChat = useCallback(() => {
    setMessages([]);
    setJournalSession(null);
    initializedRef.current = true;
  }, []);

  // Persists the active AI-generated journal draft as a normal journal entry.
  const saveJournalDraft = useCallback(async () => {
    if (!context || !userId || !journalSession?.lastDraft) {
      setMessages((current) => [
        ...current,
        buildAssistantMessage('I could not save that yet. Generate a journal draft first, then tap save.'),
      ]);
      return;
    }

    const { heading, body } = splitDraftHeadingAndBody(journalSession.lastDraft);
    if (!body) {
      setMessages((current) => [
        ...current,
        buildAssistantMessage('I could not find journal content to save. Try generating the draft again.'),
      ]);
      return;
    }

    const countryIndex = context.visitedCountryNames.findIndex(
      (name) => normalizeForCompare(name) === normalizeForCompare(journalSession.countryName)
    );
    const countryId = countryIndex >= 0 ? context.visitedCountryIds[countryIndex] : journalSession.countryName;
    const title = heading
      ? heading.replace(/^###\s*/i, '').replace(/\s+Journal Draft\s*$/i, ' Journal Entry').trim()
      : `${journalSession.countryName} Journal Entry`;
    const mood = toJournalMood(journalSession.personalDetails?.mood || context.topMoods[0] || 'reflective');
    const tags = Array.from(
      new Set(
        [journalSession.countryName, ...journalSession.places.slice(0, 4), 'ai-companion']
          .map((item) => item.toLowerCase().trim())
          .filter(Boolean)
      )
    );

    setIsSavingJournalDraft(true);

    try {
      const result = await createJournalEntry({
        countryId,
        title,
        content: body,
        mood,
        tags,
      });

      if (!result.success) {
        setMessages((current) => [
          ...current,
          buildAssistantMessage(`I could not save this entry yet: ${result.error || 'Unknown error.'}`),
        ]);
        return;
      }

      track('journal_entry_created', { source: 'companion', has_photos: false, has_canva_pages: false });
      const savedEntry = result.data;

      if (savedEntry) {
        onJournalEntrySaved?.(savedEntry);
      }

      setMessages((current) => [
        ...current,
        buildAssistantMessage(
          savedEntry
            ? `Saved. "${title}" is now in your journal entries. Open it from /journal/entries?entryId=${savedEntry.id}`
            : `Saved. "${title}" is now in your journal entries.`
        ),
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        buildAssistantMessage('I hit a save issue. Please try again in a moment.'),
      ]);
    } finally {
      setIsSavingJournalDraft(false);
    }
  }, [context, journalSession, onJournalEntrySaved, userId]);

  return {
    messages,
    isThinking,
    isSavingJournalDraft,
    canSaveJournalDraft: Boolean(journalSession?.lastDraft && userId),
    sendMessage,
    sendPrompt,
    clearChat,
    saveJournalDraft,
  };
}
