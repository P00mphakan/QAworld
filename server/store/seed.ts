import crypto from 'node:crypto';
import {
  DEFAULT_DECK_SETTINGS,
  DEFAULT_MC_SETTINGS,
  DEFAULT_SLIDE_RUNTIME_STATE,
  DEFAULT_WORDCLOUD_SETTINGS,
} from '../../shared/constants.js';
import { generateRoomCode } from '../../shared/roomCode.js';
import type { Deck, MultipleChoiceSlide, WordCloudSlide } from '../../shared/types.js';

export function buildStarterDeck(existingCodes?: ReadonlySet<string>): Deck {
  const now = Date.now();
  const deckId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const slide1Id = crypto.randomUUID();
  const slide2Id = crypto.randomUUID();
  const roomCode = generateRoomCode(existingCodes);

  const slide1: WordCloudSlide = {
    id: slide1Id,
    type: 'wordcloud',
    question: 'รู้สึกอย่างไรที่ได้เข้าร่วมกิจกรรม DENT CMU OPEN HOUSE บอกกันหน่อยนะ :)',
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    settings: {
      ...DEFAULT_WORDCLOUD_SETTINGS,
      wordsPerSubmission: 3,
      allowMultipleSubmissions: true,
    },
    createdAt: now,
    updatedAt: now,
  };

  const slide2: MultipleChoiceSlide = {
    id: slide2Id,
    type: 'multiple_choice',
    question: 'กิจกรรมไหนที่คุณประทับใจมากที่สุด?',
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    options: [
      { id: crypto.randomUUID().slice(0, 8), label: 'Workshop ทันตกรรม' },
      { id: crypto.randomUUID().slice(0, 8), label: 'เยี่ยมชมห้องปฏิบัติการ' },
      { id: crypto.randomUUID().slice(0, 8), label: 'พูดคุยกับรุ่นพี่' },
      { id: crypto.randomUUID().slice(0, 8), label: 'นิทรรศการและเกม' },
    ],
    settings: { ...DEFAULT_MC_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };

  return {
    id: deckId,
    title: 'DENT CMU OPEN HOUSE',
    roomCode,
    slides: [slide1, slide2],
    settings: { ...DEFAULT_DECK_SETTINGS },
    live: {
      isLive: true,
      activeSlideId: slide1Id,
      stateVersion: 1,
      startedAt: now,
      slideActivatedAt: now,
    },
    activeSessionId: sessionId,
    sessions: [
      {
        id: sessionId,
        label: 'Session 1',
        createdAt: now,
        archivedAt: null,
      },
    ],
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}
