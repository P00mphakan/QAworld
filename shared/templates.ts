import type { SlideType } from './types.js';

export type TemplateId =
  | 'icebreaker'
  | 'quiz_competition'
  | 'townhall_qa'
  | 'visual_feedback'
  | 'all_in_one';

export interface ProjectTemplateMeta {
  id: TemplateId;
  title: string;
  subtitle: string;
  category: string;
  accentBg: string;
  accentText: string;
  slideTypes: SlideType[];
}

export const SLIDE_TYPE_LABELS: Record<SlideType, string> = {
  wordcloud: 'Word Cloud',
  multiple_choice: 'Multiple Choice',
  open_ended: 'Open Ended',
  qa: 'Q&A',
  pin_on_image: 'Pin on Image',
  select_answer: 'Select Answer',
  type_answer: 'Type Answer',
  leaderboard: 'Leaderboard',
};

export const PROJECT_TEMPLATES: readonly ProjectTemplateMeta[] = [
  {
    id: 'icebreaker',
    title: 'Icebreaker & Check-in',
    subtitle: 'เปิดบรรยากาศการประชุมหรือเวิร์กชอปด้วย Word Cloud และโหวตสั้นๆ',
    category: 'ประชุม · เวิร์กชอป',
    accentBg: 'bg-[#EEF2FF]',
    accentText: 'text-[#4353D6]',
    slideTypes: ['wordcloud', 'multiple_choice'],
  },
  {
    id: 'quiz_competition',
    title: 'Live Quiz Competition',
    subtitle: 'แข่งขันตอบคำถามจับเวลา ทั้งแบบเลือกตอบ พิมพ์ตอบ และเวทีจัดอันดับ Top 5',
    category: 'แข่งขัน · การสอน',
    accentBg: 'bg-[#FEF3C7]',
    accentText: 'text-[#B45309]',
    slideTypes: ['select_answer', 'type_answer', 'leaderboard'],
  },
  {
    id: 'townhall_qa',
    title: 'Town Hall & Q&A',
    subtitle: 'รับคำถามสดจากผู้ฟัง กดโหวตคำถามยอดนิยม พร้อมรับข้อเสนอแนะแบบเปิด',
    category: 'สัมมนา · ถาม-ตอบ',
    accentBg: 'bg-[#ECFDF5]',
    accentText: 'text-[#047857]',
    slideTypes: ['qa', 'open_ended'],
  },
  {
    id: 'visual_feedback',
    title: 'Visual Pin & Feedback',
    subtitle: 'ให้ผู้เข้าร่วมปักหมุดแสดงตำแหน่งบนภาพ พร้อมโหวตสรุปความคิดเห็น',
    category: 'ออกแบบ · ประเมินผล',
    accentBg: 'bg-[#FCE7F3]',
    accentText: 'text-[#BE185D]',
    slideTypes: ['pin_on_image', 'multiple_choice'],
  },
  {
    id: 'all_in_one',
    title: 'All-in-One Showcase (ครบทั้ง 8 รูปแบบ)',
    subtitle: 'รวมทุกประเภทสไลด์ที่มีในระบบไว้ครบในโปรเจกต์เดียว พร้อมทดลองใช้งานทันที',
    category: 'ครบทุกฟีเจอร์',
    accentBg: 'bg-[#F3E8FF]',
    accentText: 'text-[#7E22CE]',
    slideTypes: [
      'wordcloud',
      'multiple_choice',
      'open_ended',
      'qa',
      'pin_on_image',
      'select_answer',
      'type_answer',
      'leaderboard',
    ],
  },
] as const;

export function isTemplateId(v: unknown): v is TemplateId {
  return typeof v === 'string' && PROJECT_TEMPLATES.some((t) => t.id === v);
}

export function getTemplateMeta(id: TemplateId): ProjectTemplateMeta | undefined {
  return PROJECT_TEMPLATES.find((t) => t.id === id);
}
