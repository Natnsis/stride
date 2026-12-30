import { ArrowLeft, ArrowRight, Bell, Camera, ChartBar, Check, CheckCircle, Copy, DownloadSimple, Eye, EyeSlash, FileX, Image, ListBullets, Lock, PencilSimple, Plus, TelegramLogo, Trash, UsersThree, X } from '@phosphor-icons/react';

const icons = {
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  bell: Bell,
  camera: Camera,
  chart: ChartBar,
  check: Check,
  'check-circle': CheckCircle,
  copy: Copy,
  download: DownloadSimple,
  eye: Eye,
  'eye-slash': EyeSlash,
  'file-x': FileX,
  image: Image,
  list: ListBullets,
  lock: Lock,
  pencil: PencilSimple,
  plus: Plus,
  telegram: TelegramLogo,
  trash: Trash,
  users: UsersThree,
  x: X,
};

/** Phosphor icon, sized by the text size and hidden from screen readers. */
export default function Icon({ name, className = '' }: { name: keyof typeof icons; className?: string }) {
  const Glyph = icons[name];
  return <Glyph size="1em" weight="bold" aria-hidden="true" className={`shrink-0 ${className}`} />;
}
