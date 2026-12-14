import type { LucideIcon } from 'lucide-react';
import {
  IdCard,
  FileText,
  Users,
  Puzzle,
  Briefcase,
  Code2,
  MessageCircleQuestion,
  Settings,
  PawPrint,
  Home,
  Square,
  Database,
  Lock,
  ShieldCheck,
  Cloud,
  Box,
  Rocket,
  Sparkles,
  Zap,
  CheckCircle2,
  HelpCircle,
  Star,
  Trophy,
  Target,
  Lightbulb,
  Palette,
  FlaskConical,
  BookOpen,
  Folder,
  Calendar,
  Clock,
  Globe,
  Wrench,
  Dumbbell,
  Bike,
  Trees,
  Salad,
  HeartPulse,
  Footprints,
  Timer,
  Key,
  Award,
  Layers,
  LayoutGrid,
  Shield,
  ShoppingBag,
  Sliders,
  Video,
  Wind,
} from 'lucide-react';

/**
 * Маппинг emoji → Lucide иконки.
 * Контент-менеджер в Payload вводит привычное emoji (📝/💼/⚙️),
 * на фронте — современный icon pack.
 *
 * Расширяется по мере появления новых emoji в контенте.
 * Если emoji не в маппинге — fallback на сам emoji (graceful degradation).
 */
export const ICON_MAP: Record<string, LucideIcon> = {
  // Project types / категории
  '🪪': IdCard,
  '📝': FileText,
  '👥': Users,
  '🧩': Puzzle,

  // FAQ группы
  '💼': Briefcase,
  '🧑‍💻': Code2,
  '⚙️': Settings,
  '💬': MessageCircleQuestion,

  // Цветные квадраты (project type chips)
  '🟦': Square,
  '🟩': Square,
  '🟨': Square,
  '🟪': Square,
  '🟧': Square,

  // Domain (veo55 наследие, но generic)
  '🐾': PawPrint,
  '🏡': Home,

  // Инфра / безопасность
  '🗄️': Database,
  '🔒': Lock,
  '🔑': Key,
  '🛡️': ShieldCheck,
  '☁️': Cloud,
  '📦': Box,

  // Действия / отметки
  '🚀': Rocket,
  '✨': Sparkles,
  '⚡': Zap,
  '✅': CheckCircle2,
  '❓': HelpCircle,
  '⭐': Star,
  '🏆': Trophy,
  '🎯': Target,
  '💡': Lightbulb,

  // Контент / ресурсы
  '🎨': Palette,
  '🧪': FlaskConical,
  '📚': BookOpen,
  '📁': Folder,
  '📅': Calendar,
  '🕒': Clock,
  '🌐': Globe,
  '🔧': Wrench,
  // Спорт, тренировки, здоровье
  '🏋️': Dumbbell,
  '🚴': Bike,
  '🌳': Trees,
  '🥗': Salad,
  '❤️': HeartPulse,
  '👟': Footprints,
  '⏱️': Timer,
  // Имена Lucide (camelCase / PascalCase / kebab-case) — если редактор ввёл имя иконки текстом
  award: Award,
  bike: Bike,
  bookopen: BookOpen,
  box: Box,
  briefcase: Briefcase,
  calendar: Calendar,
  checkcircle2: CheckCircle2,
  clock: Clock,
  cloud: Cloud,
  code2: Code2,
  database: Database,
  dumbbell: Dumbbell,
  filetext: FileText,
  flaskconical: FlaskConical,
  folder: Folder,
  footprints: Footprints,
  globe: Globe,
  heartpulse: HeartPulse,
  helpcircle: HelpCircle,
  home: Home,
  idcard: IdCard,
  key: Key,
  layers: Layers,
  layoutgrid: LayoutGrid,
  lightbulb: Lightbulb,
  lock: Lock,
  messagecirclequestion: MessageCircleQuestion,
  palette: Palette,
  pawprint: PawPrint,
  puzzle: Puzzle,
  rocket: Rocket,
  salad: Salad,
  settings: Settings,
  shield: Shield,
  shieldcheck: ShieldCheck,
  shoppingbag: ShoppingBag,
  sliders: Sliders,
  sparkles: Sparkles,
  square: Square,
  star: Star,
  target: Target,
  timer: Timer,
  trees: Trees,
  trophy: Trophy,
  users: Users,
  video: Video,
  wind: Wind,
  wrench: Wrench,
  zap: Zap,
};

/**
 * Подобрать Lucide-иконку по emoji или строковому имени (без учёта регистра и разделителей).
 */
export function resolveIconComponent(raw: string): LucideIcon | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return ICON_MAP[trimmed] ?? ICON_MAP[trimmed.toLowerCase().replace(/[-_\s]/g, '')];
}

/**
 * Цвет «акцента» для chips/тегов с цветными квадратами.
 * Маппится на CSS-токены (не hex).
 */
export const COLOR_EMOJI_TOKEN: Record<string, string> = {
  '🟦': 'text-[var(--color-info,#3b82f6)]',
  '🟩': 'text-[var(--color-success,#16a34a)]',
  '🟨': 'text-[var(--color-warning,#eab308)]',
  '🟪': 'text-[var(--color-accent)]',
  '🟧': 'text-[var(--color-warning,#f97316)]',
};
