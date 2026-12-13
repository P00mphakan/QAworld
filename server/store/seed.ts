import crypto from 'node:crypto';
import {
  DEFAULT_DECK_SETTINGS,
  DEFAULT_LEADERBOARD_SETTINGS,
  DEFAULT_MC_SETTINGS,
  DEFAULT_OPEN_ENDED_SETTINGS,
  DEFAULT_PIN_ON_IMAGE_SETTINGS,
  DEFAULT_QA_SETTINGS,
  DEFAULT_SELECT_ANSWER_SETTINGS,
  DEFAULT_SLIDE_RUNTIME_STATE,
  DEFAULT_TYPE_ANSWER_SETTINGS,
  DEFAULT_WORDCLOUD_SETTINGS,
} from '../../shared/constants.js';
import { generateRoomCode } from '../../shared/roomCode.js';
import type { TemplateId } from '../../shared/templates.js';
import type {
  Deck,
  LeaderboardSlide,
  MultipleChoiceSlide,
  OpenEndedSlide,
  PinOnImageSlide,
  QaSlide,
  SelectAnswerSlide,
  Slide,
  TypeAnswerSlide,
  UserId,
  WordCloudSlide,
} from '../../shared/types.js';

function makeWordCloud(question: string, now: number): WordCloudSlide {
  return {
    id: crypto.randomUUID(),
    type: 'wordcloud',
    question,
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    settings: {
      ...DEFAULT_WORDCLOUD_SETTINGS,
      wordsPerSubmission: 3,
      allowMultipleSubmissions: true,
    },
    createdAt: now,
    updatedAt: now,
  };
}

function makeMultipleChoice(question: string, labels: string[], now: number): MultipleChoiceSlide {
  return {
    id: crypto.randomUUID(),
    type: 'multiple_choice',
    question,
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    options: labels.map((label) => ({
      id: crypto.randomUUID().slice(0, 8),
      label,
    })),
    settings: { ...DEFAULT_MC_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}

function makeOpenEnded(question: string, now: number): OpenEndedSlide {
  return {
    id: crypto.randomUUID(),
    type: 'open_ended',
    question,
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    settings: { ...DEFAULT_OPEN_ENDED_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}

function makeQa(question: string, now: number): QaSlide {
  return {
    id: crypto.randomUUID(),
    type: 'qa',
    question,
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    settings: { ...DEFAULT_QA_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}

function makePinOnImage(question: string, now: number): PinOnImageSlide {
  return {
    id: crypto.randomUUID(),
    type: 'pin_on_image',
    question,
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    settings: { ...DEFAULT_PIN_ON_IMAGE_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}

function makeSelectAnswer(
  question: string,
  options: Array<{ label: string; isCorrect?: boolean }>,
  timerSeconds: number,
  now: number,
): SelectAnswerSlide {
  return {
    id: crypto.randomUUID(),
    type: 'select_answer',
    question,
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    options: options.map((opt) => ({
      id: crypto.randomUUID().slice(0, 8),
      label: opt.label,
      isCorrect: Boolean(opt.isCorrect),
    })),
    settings: {
      ...DEFAULT_SELECT_ANSWER_SETTINGS,
      timerSeconds,
    },
    createdAt: now,
    updatedAt: now,
  };
}

function makeTypeAnswer(
  question: string,
  acceptedAnswers: string[],
  timerSeconds: number,
  now: number,
): TypeAnswerSlide {
  return {
    id: crypto.randomUUID(),
    type: 'type_answer',
    question,
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    settings: {
      ...DEFAULT_TYPE_ANSWER_SETTINGS,
      acceptedAnswers,
      timerSeconds,
    },
    createdAt: now,
    updatedAt: now,
  };
}

function makeLeaderboard(question: string, now: number): LeaderboardSlide {
  return {
    id: crypto.randomUUID(),
    type: 'leaderboard',
    question,
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    settings: { ...DEFAULT_LEADERBOARD_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}

export function buildTemplateSlides(templateId: TemplateId, now = Date.now()): Slide[] {
  switch (templateId) {
    case 'icebreaker':
      return [
        makeWordCloud('วันนี้คุณรู้สึกอย่างไรบ้าง? บอกเราด้วยคำสั้นๆ 1–3 คำ', now),
        makeMultipleChoice(
          'หัวข้อไหนที่คุณอยากโฟกัสมากที่สุดในวันนี้?',
          ['ภาพรวมและเป้าหมายหลัก', 'กรณีศึกษาและตัวอย่างจริง', 'เวิร์กชอปลงมือทำ', 'ช่วงถาม-ตอบและแลกเปลี่ยน'],
          now + 1,
        ),
      ];

    case 'quiz_competition':
      return [
        makeSelectAnswer(
          'ข้อใดคือแนวทางที่ช่วยให้งานนำเสนอแบบมีส่วนร่วมได้ผลดีที่สุด?',
          [
            { label: 'บรรยายฝ่ายเดียวโดยไม่เปิดรับคำถาม', isCorrect: false },
            { label: 'ตั้งคำถามสั้นๆ ให้ผู้ฟังร่วมโหวตและแสดงความเห็นเป็นระยะ', isCorrect: true },
            { label: 'ใส่ข้อความจำนวนมากในสไลด์เดียว', isCorrect: false },
            { label: 'ข้ามช่วงสรุปประเด็นสำคัญ', isCorrect: false },
          ],
          20,
          now,
        ),
        makeTypeAnswer(
          'พิมพ์คำตอบสั้นๆ: คุณสามารถเข้าห้องร่วมตอบคำถามผ่านอุปกรณ์ใดได้บ้าง? (เช่น มือถือ)',
          ['มือถือ', 'โทรศัพท์', 'สมาร์ทโฟน', 'mobile', 'phone', 'smartphone'],
          25,
          now + 1,
        ),
        makeLeaderboard('สรุปอันดับคะแนนผู้ชนะ · Leaderboard', now + 2),
      ];

    case 'townhall_qa':
      return [
        makeQa('มีคำถามอะไรอยากถามวิทยากรหรือทีมงานไหม? (กด 👍 โหวตคำถามที่อยากฟังได้)', now),
        makeOpenEnded('ข้อเสนอแนะหรือไอเดียที่คุณอยากฝากไว้สำหรับครั้งถัดไป', now + 1),
      ];

    case 'visual_feedback':
      return [
        makePinOnImage('ปักหมุดลงบนตำแหน่งที่คุณสนใจมากที่สุดบนภาพนี้ (อัปโหลดภาพของคุณได้ทางด้านขวา)', now),
        makeMultipleChoice(
          'ภาพรวมของไอเดียหรือดีไซน์นี้เป็นอย่างไร?',
          ['ดีมาก พร้อมใช้งานเลย', 'ดี แต่อยากปรับรายละเอียดเล็กน้อย', 'ควรปรับโครงสร้างใหม่บางส่วน', 'อยากดูตัวเลือกเพิ่มเติม'],
          now + 1,
        ),
      ];

    case 'all_in_one':
      return [
        makeWordCloud('1. Word Cloud — วันนี้คุณคาดหวังอะไรจากเซสชันนี้?', now),
        makeMultipleChoice(
          '2. Multiple Choice — รูปแบบกิจกรรมที่คุณชอบมากที่สุด?',
          ['โหวตสดแบบเรียลไทม์', 'แข่งขัน Quiz จับเวลา', 'ถาม-ตอบ Q&A', 'ระดมไอเดียร่วมกัน'],
          now + 1,
        ),
        makeOpenEnded('3. Open Ended — แชร์ไอเดียหรือประสบการณ์สั้นๆ ของคุณ', now + 2),
        makeQa('4. Q&A — ส่งคำถามสดและกดโหวตคำถามที่คุณสนใจ', now + 3),
        makePinOnImage('5. Pin on Image — ปักหมุดเลือกตำแหน่งบนภาพ (เพิ่มรูปภาพได้ที่แถบตั้งค่า)', now + 4),
        makeSelectAnswer(
          '6. Select Answer Quiz — ข้อใดถูกต้องเกี่ยวกับการตอบเร็วในโหมด Quiz?',
          [
            { label: 'ตอบถูกและเร็วกว่าจะได้คะแนนสูงกว่า', isCorrect: true },
            { label: 'ตอบผิดแต่เร็วจะได้คะแนนเต็ม', isCorrect: false },
            { label: 'ไม่จำกัดเวลาในการตอบ', isCorrect: false },
            { label: 'ไม่สามารถดูอันดับคะแนนได้', isCorrect: false },
          ],
          20,
          now + 5,
        ),
        makeTypeAnswer(
          '7. Type Answer Quiz — พิมพ์คำว่า "พร้อม" เพื่อทดสอบระบบตรวจคำตอบอัตโนมัติ',
          ['พร้อม', 'ready', 'ok'],
          20,
          now + 6,
        ),
        makeLeaderboard('8. Leaderboard — ประกาศผลผู้ชนะ Top 5', now + 7),
      ];
  }
}

export function buildStarterSlides(now = Date.now()): [WordCloudSlide, MultipleChoiceSlide] {
  const [s1, s2] = buildTemplateSlides('icebreaker', now) as [WordCloudSlide, MultipleChoiceSlide];
  return [s1, s2];
}

export function buildStarterDeck(params: {
  ownerId: UserId;
  ownerName: string;
  title?: string;
  existingCodes?: ReadonlySet<string>;
}): Deck {
  const now = Date.now();
  const deckId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const [slide1, slide2] = buildStarterSlides(now);
  const roomCode = generateRoomCode(params.existingCodes);

  return {
    id: deckId,
    title: params.title || 'My First Presentation',
    roomCode,
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    collaborators: [],
    slides: [slide1, slide2],
    settings: { ...DEFAULT_DECK_SETTINGS },
    live: {
      isLive: false,
      activeSlideId: slide1.id,
      stateVersion: 1,
      startedAt: null,
      slideActivatedAt: null,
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
