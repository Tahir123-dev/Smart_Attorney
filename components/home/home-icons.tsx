import type { ReactNode } from "react";

const ICONS: Record<string, ReactNode> = {
  scale: <path d="M32 8v44M18 52h28M10 20h44M10 20l-6 16a8 8 0 0012 0zM54 20l-6 16a8 8 0 0012 0z" />,
  gavel: <path d="M34 10l14 14-8 8-14-14zM30 30L10 50M8 54h24" />,
  house: <path d="M8 30L32 10l24 20M14 26v28h36V26M26 54V38h12v16" />,
  build: <path d="M14 54V14h28v40M42 26h10v28M22 22h4M30 22h4M22 32h4M30 32h4M22 42h4M30 42h4M8 54h48" />,
  key: (
    <>
      <circle cx="22" cy="32" r="10" />
      <path d="M32 32h24M48 32v8M56 32v6" />
    </>
  ),
  shield: (
    <>
      <path d="M32 8l20 8v14c0 14-9 22-20 26C21 52 12 44 12 30V16z" />
      <path d="M23 32l7 7 12-14" />
    </>
  ),
  scroll: <path d="M18 10h30v38a6 6 0 006 6H20a6 6 0 01-6-6V16a6 6 0 016-6zM24 22h18M24 30h18M24 38h12" />,
};

export function HomeIcon({ name }: { name: string }) {
  const content = ICONS[name];
  if (!content) return null;
  return <svg viewBox="0 0 64 64">{content}</svg>;
}
