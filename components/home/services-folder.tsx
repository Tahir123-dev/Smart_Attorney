"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type SVGProps } from "react";

type Layout = {
  W: number;
  H: number;
  compact: boolean;
  g: number;
  vp: number;
  cy: number;
  fw: number;
  fh: number;
  closed: { x: number; y: number };
  pw: number;
  ph: number;
  gap: number;
  cards: Array<{ x: number; y: number; r: number }>;
  n: number;
  bcW: number;
  jaw: { x: number; y: number };
  rest: { x: number; y: number; r: number };
  via: { x: number; y: number };
};

type FolderState = {
  cover: number;
  vc: number;
  clip: number;
  vk: number;
  prints: number[];
  vp: number[];
};

type MotionState = {
  L: Layout | null;
  S: FolderState;
  open: boolean;
  raf: number;
  last: number;
  reduced: boolean;
  mx: number;
  my: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  hover: number;
  lift: number;
  vl: number;
};

type Service = { code: string; title: string; detail: string; icon: string };

const ALL: Service[] = [
  { code: "Service 01", title: "Family Law", detail: "Divorce · Khula · Custody", icon: "heart" },
  { code: "Service 02", title: "Criminal Defense", detail: "Bail · FIR · Trial", icon: "gavel" },
  { code: "Service 03", title: "Corporate & Startups", detail: "SECP · Contracts · Mergers", icon: "build" },
  { code: "Service 04", title: "Property & Tenancy", detail: "Transfers · Disputes · Rent", icon: "house" },
  { code: "Service 05", title: "Labour & Employment", detail: "Contracts · Wages · Dismissal", icon: "user" },
  { code: "Service 06", title: "Tax & Revenue", detail: "FBR · Returns · Appeals", icon: "receipt" },
  { code: "Service 07", title: "Cyber & Data", detail: "PECA · Fraud · Privacy", icon: "shield" },
  { code: "Service 08", title: "Intellectual Property", detail: "Trademarks · Copyright · Patents", icon: "ip" },
];

const SHEETS = ALL.slice(0, 4);
const PAGES = Math.ceil(ALL.length / 4);
/* Scroll stages: 0 = closed, 1 = open (cards 01–04), 2 = open (cards 05–08) */
const LAST_STAGE = PAGES;
const STEP_MS = 750;
const TOUCH_STEP_PX = 40;
const T = {
  title: "Services",
  subtitle: "Practice areas",
  line: "Verified lawyers · Pakistan",
  footer: "Open the file",
  mark: "Legal",
  openL: "Open the file",
  closeL: "Close the file",
};
const ASPECT = 0.75;
const SPINE = 0.07;
const HINT_H = 26;
const PR = 1.36;
const SPREAD_R = [-3, 1.6, -1.4, 2.8];
const PAPER = [
  { dx: 0.05, dy: -0.04, w: 0.9, h: 0.955, r: -1.6 },
  { dx: 0.062, dy: 0.004, w: 0.94, h: 0.93, r: 1.1 },
  { dx: 0.055, dy: 0.036, w: 0.86, h: 0.96, r: -0.5 },
];
const STACK = [
  { dx: -0.02, r: -2.2 },
  { dx: 0.025, r: 1.4 },
  { dx: -0.01, r: -0.8 },
  { dx: 0.015, r: 0.6 },
];
const NOISE =
  'url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'><filter id=\'n\'><feTurbulence type=\'fractalNoise\' baseFrequency=\'.9\' numOctaves=\'2\' stitchTiles=\'stitch\'/><feColorMatrix values=\'0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0\'/></filter><rect width=\'160\' height=\'160\' filter=\'url(%23n)\'/></svg>")';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function layoutFor(W: number, H: number, n: number): Layout {
  const compact = W < 700;
  const g = compact ? 16 : W < 1100 ? 40 : 56;
  const vp = compact ? 18 : 28;
  const cy = (H - vp - HINT_H) / 2;
  const areaH = cy * 2 - vp * 2;
  const fh = Math.max(
    120,
    Math.round(
      compact ? Math.min(areaH / 1.14, ((W - g * 2) / 1.1) / ASPECT) : Math.min(areaH / 1.12, H * 0.8, ((W / 2 - g) / 1.05) / ASPECT),
    ),
  );
  const fw = Math.round(fh * ASPECT);
  const closed = { x: W / 2 - fw / 2, y: cy - fh / 2 };
  const cols = compact ? 2 : Math.max(1, n);
  const rows = Math.ceil(Math.max(1, n) / cols);
  const gap = Math.max(12, Math.round(fw * 0.06));
  const turn = Math.sin(((compact ? 1.5 : 3) * Math.PI) / 180) * (PR / 2);
  const pw = Math.floor(
    Math.min((W - g * 2 - gap * (cols - 1)) / (cols + turn * 2), fw * 0.66, compact ? ((fh * 1.1 - gap * (rows - 1)) / rows) / PR : fw),
  );
  const ph = Math.round(pw * PR);
  const cards: Array<{ x: number; y: number; r: number }> = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, n - r * cols);
    cards.push({
      x: W / 2 + (c - (inRow - 1) / 2) * (pw + gap),
      y: cy + (r - (rows - 1) / 2) * (ph + gap),
      r: compact ? SPREAD_R[i % 4] * 0.5 : SPREAD_R[i % 4],
    });
  }
  const bcW = fw * (compact ? 0.24 : 0.27);
  const jaw = { x: closed.x + fw - (bcW * 8) / 120, y: closed.y + fh * 0.415 };
  const hintTop = H - vp - HINT_H;
  const rest = compact
    ? { x: W / 2 + fw * 0.3, y: closed.y + fh + (hintTop - closed.y - fh) * 0.52, r: -16 }
    : { x: jaw.x + fw * 0.43 + bcW * 0.92, y: closed.y + fh * 0.97, r: 18 };
  const via = compact ? { x: jaw.x + bcW * 0.55, y: jaw.y + (rest.y - jaw.y) * 0.35 } : { x: jaw.x + (rest.x - jaw.x) * 0.85, y: jaw.y };
  return { W, H, compact, g, vp, cy, fw, fh, closed, pw, ph, gap, cards, n, bcW, jaw, rest, via };
}

function restState(n: number, open: boolean): FolderState {
  const value = open ? 1 : 0;
  return {
    cover: value,
    vc: 0,
    clip: value,
    vk: 0,
    prints: Array.from({ length: n }, () => value),
    vp: Array.from({ length: n }, () => 0),
  };
}

function step(S: FolderState, open: boolean, ms: number): boolean {
  const n = S.prints.length;
  let left = Math.min(ms, 100) / 1000;
  while (left > 1e-6) {
    const dt = Math.min(left, 0.008);
    left -= dt;
    const clipTo = open || S.cover > 0.02 ? 1 : 0;
    S.vk += (clipTo - S.clip) * 110 * dt - S.vk * 19 * dt;
    S.clip += S.vk * dt;
    let home = true;
    for (let i = 0; i < n; i++) if (S.prints[i] > 0.06) home = false;
    const coverTo = open ? (S.clip > 0.4 || S.cover > 0.001 ? 1.07 : -0.07) : home ? -0.07 : 1.07;
    S.vc += (coverTo - S.cover) * 22 * dt - S.vc * 5.4 * dt;
    S.cover += S.vc * dt;
    if (S.cover > 1) {
      S.cover = 1;
      S.vc = S.vc > 0.3 ? -S.vc * 0.3 : 0;
    } else if (S.cover < 0) {
      S.cover = 0;
      S.vc = S.vc < -0.3 ? -S.vc * 0.24 : 0;
    }
    for (let j = 0; j < n; j++) {
      const p = S.prints[j];
      const to = open
        ? (S.cover > 0.56 && (j === n - 1 || S.prints[j + 1] > 0.2)) || p > 0.02
          ? 1
          : 0
        : j === 0 || S.prints[j - 1] < 0.8 || p < 0.98
          ? 0
          : 1;
      S.vp[j] += (to - p) * 90 * dt - S.vp[j] * 15.5 * dt;
      S.prints[j] = p + S.vp[j] * dt;
    }
  }
  const goal = open ? 1 : 0;
  let still = Math.abs(S.clip - goal) < 0.002 && Math.abs(S.vk) < 0.02 && S.cover === goal && S.vc === 0;
  for (let k = 0; k < n; k++) if (Math.abs(S.prints[k] - goal) > 0.002 || Math.abs(S.vp[k]) > 0.02) still = false;
  if (still) {
    S.clip = goal;
    S.vk = 0;
    for (let q = 0; q < n; q++) {
      S.prints[q] = goal;
      S.vp[q] = 0;
    }
  }
  return still;
}

function pose(L: Layout, S: FolderState, lift: number) {
  const angle = clamp(S.cover, 0, 1) * 180;
  const cos = Math.cos((angle * Math.PI) / 180);
  const leftEdge = L.compact ? 0 : Math.min(0, SPINE * L.fw + (1 - SPINE) * L.fw * cos);
  const bx = L.W / 2 - (leftEdge + L.fw) / 2;
  const by = L.closed.y;
  const prints: Array<{ x: number; y: number; r: number; p: number }> = [];
  for (let i = 0; i < L.n; i++) {
    const k = STACK[i % 4];
    const p = S.prints[i];
    const pc = clamp(p, 0, 1);
    const hx = bx + L.fw * (0.535 + k.dx);
    const hy = by + L.fh * (0.04 + i * 0.012) + L.ph / 2 - lift * (1 - clamp(S.cover * 6, 0, 1)) * (0.06 + 0.012 * i) * L.fh;
    const c = L.cards[i];
    const swing = Math.max(-5, Math.min(5, S.vp[i] * 1.5)) * (c.x < hx ? 1 : -1);
    prints.push({
      x: hx + (c.x - hx) * p,
      y: hy + (c.y - hy) * p,
      r: k.r + (c.r - k.r) * p + swing * Math.sin(pc * Math.PI),
      p,
    });
  }
  const u = Math.max(0, Math.min(1.02, S.clip));
  const a = (1 - u) * (1 - u);
  const b = 2 * (1 - u) * u;
  const d = u * u;
  return {
    bx,
    by,
    angle,
    front: angle < 90,
    flash: Math.sin((angle * Math.PI) / 180) * 0.2,
    clip: {
      x: a * L.jaw.x + b * L.via.x + d * L.rest.x,
      y: a * L.jaw.y + b * L.via.y + d * L.rest.y,
      r: L.rest.r * u,
    },
    prints,
  };
}

function ServiceIcon({ name }: { name: string }): ReactNode {
  const props: SVGProps<SVGSVGElement> = { viewBox: "0 0 24 24", "aria-hidden": true };
  switch (name) {
    case "heart":
      return (
        <svg {...props}>
          <path className="d" d="M12 20s-7-4.3-7-9.3A3.7 3.7 0 0 1 12 8a3.7 3.7 0 0 1 7 2.7C19 15.7 12 20 12 20z" />
          <path d="M12 20s-7-4.3-7-9.3A3.7 3.7 0 0 1 12 8a3.7 3.7 0 0 1 7 2.7C19 15.7 12 20 12 20z" />
          <circle cx="9" cy="4" r="1.6" />
          <circle cx="15" cy="4" r="1.6" />
        </svg>
      );
    case "gavel":
      return (
        <svg {...props}>
          <rect className="d" x="9" y="2.5" width="9" height="5" rx="1.2" transform="rotate(45 13.5 5)" />
          <rect x="9" y="2.5" width="9" height="5" rx="1.2" transform="rotate(45 13.5 5)" />
          <path d="M11.2 9.6 4 16.8" />
          <path d="M3 21h10M5 18.5h6" />
        </svg>
      );
    case "build":
      return (
        <svg {...props}>
          <rect className="d" x="3" y="7" width="18" height="13" rx="2.2" />
          <rect x="3" y="7" width="18" height="13" rx="2.2" />
          <path d="M9 7V5.2A1.7 1.7 0 0 1 10.7 3.5h2.6A1.7 1.7 0 0 1 15 5.2V7M3 12.5h18" />
          <rect x="10.5" y="11" width="3" height="3" rx=".6" />
        </svg>
      );
    case "house":
      return (
        <svg {...props}>
          <path className="d" d="M4 10.5 12 4l8 6.5V20H4z" />
          <path d="M2.5 11.5 12 4l9.5 7.5M4 10.5V20h16v-9.5" />
          <circle cx="10" cy="14.5" r="2" />
          <path d="M12 14.5h4.5M15 14.5v2" />
        </svg>
      );
    case "user":
      return (
        <svg {...props}>
          <rect className="d" x="4" y="5" width="16" height="15" rx="2.2" />
          <rect x="4" y="5" width="16" height="15" rx="2.2" />
          <path d="M9.5 3h5v3.5h-5z" />
          <circle cx="12" cy="11.2" r="2.3" />
          <path d="M8 17c.6-2 2.1-3 4-3s3.4 1 4 3" />
        </svg>
      );
    case "receipt":
      return (
        <svg {...props}>
          <path className="d" d="M6 2.5h12v19l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z" />
          <path d="M6 2.5h12v19l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z" />
          <path d="M9 14l6-6" />
          <circle cx="9.5" cy="8.5" r="1.1" />
          <circle cx="14.5" cy="13.5" r="1.1" />
          <path d="M9 17.5h6" />
        </svg>
      );
    case "shield":
      return (
        <svg {...props}>
          <path className="d" d="M12 2.5 19.5 5.5v6c0 4.8-3.2 8.6-7.5 10-4.3-1.4-7.5-5.2-7.5-10v-6z" />
          <path d="M12 2.5 19.5 5.5v6c0 4.8-3.2 8.6-7.5 10-4.3-1.4-7.5-5.2-7.5-10v-6z" />
          <rect x="9" y="11" width="6" height="5" rx="1" />
          <path d="M10.2 11V9.6a1.8 1.8 0 0 1 3.6 0V11" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <circle className="d" cx="12" cy="9.5" r="6.5" />
          <circle cx="12" cy="9.5" r="6.5" />
          <path d="M14.2 7.6a3 3 0 1 0 0 3.8" />
          <path d="M8.5 15 7 21.5l5-2.5 5 2.5-1.5-6.5" />
        </svg>
      );
  }
}

export function ServicesFolder() {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);
  const bclipRef = useRef<SVGSVGElement>(null);
  const pclipRef = useRef<SVGSVGElement>(null);
  const tabRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLButtonElement>(null);
  const hintTextRef = useRef<HTMLSpanElement>(null);
  const pagerRef = useRef<HTMLDivElement>(null);
  const gradRef = useRef<SVGLinearGradientElement>(null);
  const lightRef = useRef<SVGFEDistantLightElement>(null);
  const glossRef = useRef<SVGRectElement>(null);
  const sheetRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const innerRefs = useRef<Array<HTMLDivElement | null>>([]);
  const timersRef = useRef<number[]>([]);
  const openRef = useRef(false);
  const pageRef = useRef(0);
  const busyRef = useRef(false);
  /* Scroll-driven sequence state — kept in refs so it survives leaving and re-entering the section */
  const stageNumRef = useRef(0);
  const lockedRef = useRef(false);
  const coolRef = useRef(0);
  const motionRef = useRef<MotionState>({
    L: null,
    S: restState(SHEETS.length, false),
    open: false,
    raf: 0,
    last: 0,
    reduced: false,
    mx: 0,
    my: 0,
    tx: 0,
    ty: 0,
    vx: 0,
    vy: 0,
    hover: 0,
    lift: 0,
    vl: 0,
  });

  const paint = useCallback(() => {
    const motion = motionRef.current;
    const L = motion.L;
    if (!L) return;
    const P = pose(L, motion.S, motion.lift);
    const amp = 10 - 7.5 * (P.angle / 180);
    const shell = shellRef.current;
    if (shell) {
      shell.style.transformOrigin = `${(L.W / 2 - P.bx).toFixed(1)}px ${(L.cy - P.by).toFixed(1)}px`;
      shell.style.transform = `translate3d(${P.bx.toFixed(2)}px,${P.by.toFixed(2)}px,0) rotateX(${(-motion.ty * amp).toFixed(3)}deg) rotateY(${(motion.tx * amp).toFixed(3)}deg)`;
      shell.style.setProperty("--ffl-lx", `${(50 + motion.tx * 40).toFixed(1)}%`);
      shell.style.setProperty("--ffl-ly", `${(38 + motion.ty * 34).toFixed(1)}%`);
      shell.style.setProperty("--ffl-fl", P.flash.toFixed(3));
    }
    if (coverRef.current) coverRef.current.style.transform = `rotateY(${(-P.angle).toFixed(2)}deg)`;
    if (faceRef.current) faceRef.current.style.opacity = P.front ? "1" : "0";
    for (let i = 0; i < P.prints.length; i++) {
      const el = sheetRefs.current[i];
      const q = P.prints[i];
      if (!el) continue;
      const deep = (1 - clamp(q.p, 0, 1)) * L.fw * 0.007 * (1 + i * 0.2);
      el.style.transform = `translate3d(${(q.x - L.pw / 2 - P.bx - motion.tx * deep).toFixed(2)}px,${(q.y - L.ph / 2 - P.by - motion.ty * deep).toFixed(2)}px,0) rotate(${q.r.toFixed(3)}deg)`;
      el.style.zIndex = P.front ? "2" : "6";
    }
    if (bclipRef.current) {
      bclipRef.current.style.transform = `translate3d(${(P.clip.x - L.jaw.x - (P.bx - L.closed.x)).toFixed(2)}px,${(P.clip.y - L.jaw.y).toFixed(2)}px,0) rotate(${P.clip.r.toFixed(2)}deg)`;
    }
    if (gradRef.current) gradRef.current.setAttribute("gradientTransform", `rotate(${(18 + motion.tx * 50 + motion.ty * 24).toFixed(1)} .5 .5)`);
    if (lightRef.current) lightRef.current.setAttribute("azimuth", (235 + motion.tx * 70).toFixed(1));
    if (glossRef.current) glossRef.current.setAttribute("x", (86 + motion.tx * 9).toFixed(1));
    pagerRef.current?.classList.toggle("on", motion.open);
  }, []);

  const kick = useCallback(() => {
    const motion = motionRef.current;
    if (motion.raf) return;
    motion.last = 0;
    const tick = () => {
      const now = performance.now();
      const dt = motion.last ? Math.min(100, now - motion.last) : 16;
      motion.last = now;
      let still = true;
      if (motion.reduced) {
        motion.S = restState(SHEETS.length, motion.open);
        motion.tx = motion.ty = motion.vx = motion.vy = motion.lift = motion.vl = 0;
      } else {
        still = step(motion.S, motion.open, dt);
        let left = dt / 1000;
        while (left > 1e-6) {
          const h = Math.min(left, 0.008);
          left -= h;
          motion.vx += ((motion.mx - motion.tx) * 70 - motion.vx * 11.5) * h;
          motion.tx += motion.vx * h;
          motion.vy += ((motion.my - motion.ty) * 70 - motion.vy * 11.5) * h;
          motion.ty += motion.vy * h;
          motion.vl += ((motion.hover - motion.lift) * 150 - motion.vl * 14) * h;
          motion.lift += motion.vl * h;
        }
        if (Math.abs(motion.mx - motion.tx) > 0.002 || Math.abs(motion.my - motion.ty) > 0.002 || Math.abs(motion.vx) > 0.01 || Math.abs(motion.vy) > 0.01) still = false;
        if (Math.abs(motion.hover - motion.lift) > 0.003 || Math.abs(motion.vl) > 0.01) still = false;
      }
      paint();
      motion.raf = still ? 0 : window.requestAnimationFrame(tick);
    };
    motion.raf = window.requestAnimationFrame(tick);
  }, [paint]);

  const relayout = useCallback((L: Layout) => {
    const shell = shellRef.current;
    if (!shell) return;
    const fw = L.fw;
    const fh = L.fh;
    const pw = L.pw;
    const bcW = L.bcW;
    const pcH = fh * 0.17;
    shell.style.width = `${fw}px`;
    shell.style.height = `${fh}px`;
    if (tabRef.current) tabRef.current.style.display = L.compact ? "none" : "";
    sheetRefs.current.forEach((el) => {
      if (!el) return;
      el.style.width = `${pw}px`;
      el.style.height = `${L.ph}px`;
    });
    if (bclipRef.current) {
      bclipRef.current.setAttribute("width", String(bcW));
      bclipRef.current.setAttribute("height", String((bcW * 64) / 120));
      bclipRef.current.style.marginLeft = `${fw - (bcW * 104) / 120}px`;
      bclipRef.current.style.marginTop = `${fh * 0.415 - (bcW * 32) / 120}px`;
    }
    if (pclipRef.current) {
      pclipRef.current.setAttribute("width", String((pcH * 24) / 94));
      pclipRef.current.setAttribute("height", String(pcH));
      pclipRef.current.style.top = `${-pcH * 0.13}px`;
    }
    if (hintRef.current) hintRef.current.style.bottom = `${L.vp}px`;
    const style = hostRef.current?.style;
    if (style) {
      style.setProperty("--ffl-t", `${clamp(fw * 0.05, 15, 28).toFixed(2)}px`);
      style.setProperty("--ffl-s", `${clamp(fw * 0.026, 10, 14).toFixed(2)}px`);
      style.setProperty("--ffl-c", `${clamp(pw * 0.078, 14, 18).toFixed(2)}px`);
      style.setProperty("--ffl-m", `${Math.max(10, Math.round(pw * 0.07))}px`);
    }
    if (rigRef.current) rigRef.current.style.visibility = "visible";
    paint();
  }, [paint]);

  const toggle = useCallback((next?: boolean) => {
    const motion = motionRef.current;
    const host = hostRef.current;
    const to = next === undefined ? !motion.open : next;
    if (to === motion.open || !host) return;
    motion.open = to;
    openRef.current = to;
    if (to) motion.hover = 0;
    host.classList.toggle("ffl-open", to);
    hintRef.current?.setAttribute("aria-expanded", String(to));
    if (hintTextRef.current) hintTextRef.current.textContent = to ? T.closeL : T.openL;
    sheetRefs.current.forEach((el) => {
      if (!el) return;
      el.setAttribute("aria-hidden", String(!to));
      el.tabIndex = to ? 0 : -1;
    });
    if (shellRef.current) shellRef.current.style.cursor = to ? "default" : "pointer";
    setOpen(to);
    kick();
  }, [kick]);

  const goPage = useCallback((next: number): boolean => {
    if (busyRef.current || next < 0 || next >= PAGES || next === pageRef.current) return false;
    busyRef.current = true;
    const direction = next > pageRef.current ? 1 : -1;
    pageRef.current = next;
    innerRefs.current.forEach((el, index) => {
      if (!el) return;
      window.setTimeout(() => {
        el.style.transform = `translateY(${-direction * 36}px) rotateY(${direction * -70}deg) scale(.9)`;
        el.style.opacity = "0";
      }, index * 70);
    });
    timersRef.current.push(
      window.setTimeout(() => {
        setPage(next);
        busyRef.current = false;
      }, 4 * 70 + 380),
    );
    return true;
  }, []);

  /* Close the folder and reset to the first page (used by click / Escape) */
  const closeAndReset = useCallback(() => {
    toggle(false);
    if (pageRef.current !== 0) {
      pageRef.current = 0;
      setPage(0);
    }
    stageNumRef.current = 0;
  }, [toggle]);

  /* Move one step along the sequence: 0 closed → 1 open p1 → 2 open p2 (and back) */
  const setStage = useCallback((next: number) => {
    const current = stageNumRef.current;
    if (next === current || next < 0 || next > LAST_STAGE) return;
    if (next > current) {
      if (current === 0) toggle(true);
      else if (!goPage(next - 1)) return;
    } else if (next === 0) {
      toggle(false);
    } else if (!goPage(next - 1)) {
      return;
    }
    stageNumRef.current = next;
  }, [goPage, toggle]);

  useEffect(() => {
    const resets = innerRefs.current.map((el, index) =>
      window.setTimeout(() => {
        if (!el) return;
        el.style.transition = "none";
        el.style.transform = "";
        el.style.opacity = "";
        void el.offsetWidth;
        el.style.transition = "";
      }, index * 70),
    );
    return () => resets.forEach((timer) => window.clearTimeout(timer));
  }, [page]);

  /* Folder rendering, pointer tilt and click controls */
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const motion = motionRef.current;
    host.style.setProperty("--ffl-noise", NOISE);
    motion.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      const L = layoutFor(rect.width, rect.height, SHEETS.length);
      motionRef.current.L = L;
      relayout(L);
    });
    observer.observe(host);

    const shell = shellRef.current;
    const hint = hintRef.current;
    const manualToggle = () => {
      if (openRef.current) closeAndReset();
      else {
        toggle(true);
        stageNumRef.current = 1;
      }
    };
    const onShellClick = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest(".ffl-sheet")) return;
      manualToggle();
    };
    const onSheetClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest(".ffl-sheet")) return;
      if (!openRef.current) event.preventDefault();
      else lockedRef.current = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (openRef.current && event.key === "Escape") closeAndReset();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || motion.reduced) return;
      const rect = host.getBoundingClientRect();
      motion.mx = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      motion.my = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
      kick();
    };
    const onPointerLeave = () => {
      motion.mx = motion.my = 0;
      motion.hover = 0;
      kick();
    };
    const onEnter = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || motion.reduced) return;
      motion.hover = openRef.current ? 0 : 1;
      kick();
    };
    const onLeave = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || motion.reduced) return;
      motion.hover = 0;
      kick();
    };
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMedia = (event: MediaQueryListEvent) => {
      motion.reduced = event.matches;
      kick();
    };

    shell?.addEventListener("click", onShellClick);
    hint?.addEventListener("click", manualToggle);
    host.addEventListener("click", onSheetClick);
    document.addEventListener("keydown", onKeyDown);
    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerleave", onPointerLeave);
    shell?.addEventListener("pointerenter", onEnter);
    shell?.addEventListener("pointerleave", onLeave);
    media.addEventListener("change", onMedia);

    return () => {
      observer.disconnect();
      shell?.removeEventListener("click", onShellClick);
      hint?.removeEventListener("click", manualToggle);
      host.removeEventListener("click", onSheetClick);
      document.removeEventListener("keydown", onKeyDown);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerleave", onPointerLeave);
      shell?.removeEventListener("pointerenter", onEnter);
      shell?.removeEventListener("pointerleave", onLeave);
      media.removeEventListener("change", onMedia);
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current = [];
      if (motion.raf) window.cancelAnimationFrame(motion.raf);
    };
  }, [closeAndReset, kick, relayout, toggle]);

  /* Scroll-driven sequence — only starts when the wheel/touch happens inside the hidden zone */
  useEffect(() => {
    const zone = zoneRef.current;
    const stage = stageRef.current;
    const section = sectionRef.current;
    if (!zone || !stage || !section) return;

    const inZone = (x: number, y: number) => {
      const rect = zone.getBoundingClientRect();
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    };

    const smoothTo = (top: number) => window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });

    const centerStage = () => {
      const rect = stage.getBoundingClientRect();
      smoothTo(window.scrollY + rect.top - (window.innerHeight - rect.height) / 2);
    };

    const release = (direction: number) => {
      lockedRef.current = false;
      coolRef.current = Date.now() + 900;
      const target = (direction > 0 ? section.nextElementSibling : section.previousElementSibling) as HTMLElement | null;
      if (target) smoothTo(window.scrollY + target.getBoundingClientRect().top);
    };

    /* direction: 1 = down, -1 = up. Returns true when the event was consumed. */
    const intent = (direction: number, insideZone: boolean): boolean => {
      if (document.documentElement.classList.contains("pre")) return false;
      const current = stageNumRef.current;
      const canMove = direction > 0 ? current < LAST_STAGE : current > 0;
      if (!lockedRef.current) {
        if (!insideZone || !canMove || Date.now() < coolRef.current) return false;
        lockedRef.current = true;
        centerStage();
        coolRef.current = 0;
      }
      const now = Date.now();
      if (now < coolRef.current || busyRef.current) return true;
      coolRef.current = now + STEP_MS;
      if (canMove) setStage(current + direction);
      else release(direction);
      return true;
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) < 2) return;
      if (intent(event.deltaY > 0 ? 1 : -1, inZone(event.clientX, event.clientY))) event.preventDefault();
    };

    let touchY = 0;
    let touchInZone = false;
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      touchY = touch.clientY;
      touchInZone = inZone(touch.clientX, touch.clientY);
    };
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || (!lockedRef.current && !touchInZone)) return;
      const delta = touchY - touch.clientY;
      if (Math.abs(delta) < TOUCH_STEP_PX) {
        if (lockedRef.current) event.preventDefault();
        return;
      }
      touchY = touch.clientY;
      if (intent(delta > 0 ? 1 : -1, touchInZone)) event.preventDefault();
    };

    const onKey = (event: KeyboardEvent) => {
      if (!lockedRef.current) return;
      const down = ["ArrowDown", "PageDown", " ", "Spacebar"].includes(event.key);
      const up = ["ArrowUp", "PageUp"].includes(event.key);
      if (!down && !up) return;
      event.preventDefault();
      intent(down ? 1 : -1, true);
    };

    /* Safety: if the section leaves the screen (e.g. a nav link jump), never keep the page locked */
    const visibility = new IntersectionObserver(
      (entries) => {
        if (entries[0] && !entries[0].isIntersecting) lockedRef.current = false;
      },
      { threshold: 0 },
    );
    visibility.observe(stage);

    document.addEventListener("wheel", onWheel, { passive: false, capture: true });
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("keydown", onKey);
    return () => {
      visibility.disconnect();
      document.removeEventListener("wheel", onWheel, true);
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("keydown", onKey);
      lockedRef.current = false;
    };
  }, [setStage]);

  const visible = ALL.slice(page * 4, page * 4 + 4);
  const pagerText = `${String(page * 4 + 1).padStart(2, "0")}–${String(Math.min(ALL.length, page * 4 + 4)).padStart(2, "0")}`;

  return (
    <section id="services" ref={sectionRef}>
      <span className="eyebrow">Services</span>
      <h2>Every legal need, filed and ready</h2>
      <p className="sub">Open the folder to see the practice areas our verified lawyers and firms cover. Pick a sheet to start an inquiry.</p>
      <div className="ffl-stage" ref={stageRef}>
        <div className="ffl-zone" ref={zoneRef} aria-hidden="true" />
        <div className="ffl-root" id="ffl" ref={hostRef}>
          <div className="ffl-glow" aria-hidden="true" />
          <div className="ffl-rig" ref={rigRef} style={{ visibility: "hidden" }}>
            <div className="ffl-shell" ref={shellRef} style={{ cursor: "pointer" }}>
              <div className="ffl-back" aria-hidden="true" />
              <div className="ffl-tab" ref={tabRef} aria-hidden="true" />
              {PAPER.map((item, index) => (
                <div
                  className={`ffl-paper${index === PAPER.length - 1 ? " ffl-ruled" : ""}`}
                  aria-hidden="true"
                  key={index}
                  style={{
                    left: `${((0.5 + item.dx - item.w / 2) * 100).toFixed(2)}%`,
                    top: `${((0.5 + item.dy - item.h / 2) * 100).toFixed(2)}%`,
                    width: `${(item.w * 100).toFixed(2)}%`,
                    height: `${(item.h * 100).toFixed(2)}%`,
                    transform: `rotate(${item.r}deg)`,
                  }}
                />
              ))}
              {visible.map((service, index) => (
                <Link
                  className="ffl-sheet"
                  href="/#inquiry"
                  aria-hidden={!open}
                  aria-label={`${service.code}: ${service.title} — request a lawyer`}
                  tabIndex={open ? 0 : -1}
                  key={index}
                  ref={(node) => {
                    sheetRefs.current[index] = node;
                  }}
                >
                  <div
                    className="ffl-in"
                    ref={(node) => {
                      innerRefs.current[index] = node;
                    }}
                  >
                    <div className="ffl-photo"><ServiceIcon name={service.icon} /></div>
                    <div className="ffl-cap">
                      <span className="ffl-code">{service.code}</span>
                      <span className="ffl-name">{service.title}</span>
                      <span className="ffl-det">{service.detail}</span>
                    </div>
                  </div>
                </Link>
              ))}
              <div className="ffl-cover" ref={coverRef} style={{ left: `${SPINE * 100}%`, transformOrigin: "0 50%" } as CSSProperties}>
                <div className="ffl-sheen" aria-hidden="true" />
                <div className="ffl-face" ref={faceRef}>
                  <div className="ffl-head">
                    <p className="ffl-title">{T.title}</p>
                    <p>{T.subtitle}</p>
                    <p>{T.line}</p>
                  </div>
                  <div className="ffl-foot">
                    <p>{T.footer}</p>
                    <svg className="ffl-mark" viewBox="0 0 300 84" role="img" aria-label={T.mark}>
                      <defs>
                        <linearGradient id="fflc" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#fff" />
                          <stop offset=".42" stopColor="#a9b2d6" />
                          <stop offset=".56" stopColor="#f1f3ff" />
                          <stop offset="1" stopColor="#7c82c4" />
                        </linearGradient>
                        <filter id="fflf" x="-8%" y="-30%" width="116%" height="160%" colorInterpolationFilters="sRGB">
                          <feTurbulence type="fractalNoise" baseFrequency="0.016 0.03" numOctaves="2" seed="4" result="n" />
                          <feDisplacementMap in="SourceGraphic" in2="n" scale="24" xChannelSelector="R" yChannelSelector="G" result="d" />
                          <feGaussianBlur in="d" stdDeviation="1.5" result="b" />
                          <feColorMatrix
                            in="b"
                            type="matrix"
                            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -6"
                            result="goo"
                          />
                          <feGaussianBlur in="goo" stdDeviation="1.6" result="h" />
                          <feSpecularLighting in="h" surfaceScale="4" specularConstant="1.25" specularExponent="18" lightingColor="#fff" result="s">
                            <feDistantLight ref={lightRef} id="ffll" azimuth="235" elevation="44" />
                          </feSpecularLighting>
                          <feComposite in="s" in2="goo" operator="in" result="sp" />
                          <feComposite in="goo" in2="sp" operator="arithmetic" k1="0" k2="0.78" k3="0.7" k4="0" />
                        </filter>
                      </defs>
                      <text
                        x="150"
                        y="60"
                        textAnchor="middle"
                        textLength="270"
                        lengthAdjust="spacingAndGlyphs"
                        fontFamily="'Russo One','Arial Black',Impact,system-ui,sans-serif"
                        fontWeight="900"
                        fontSize="60"
                        fill="none"
                        stroke="url(#fflc)"
                        strokeWidth="4.6"
                        strokeLinejoin="round"
                        filter="url(#fflf)"
                      >
                        {T.mark}
                      </text>
                    </svg>
                  </div>
                  <svg className="ffl-pclip" ref={pclipRef} viewBox="0 0 24 94" aria-hidden="true">
                    <defs>
                      <linearGradient id="fflp" ref={gradRef} x1="0" y1="0" x2="1" y2="0" gradientTransform="rotate(18 .5 .5)">
                        <stop offset="0" stopColor="#8f9ba6" />
                        <stop offset=".3" stopColor="#f6f8fc" />
                        <stop offset=".5" stopColor="#7c8592" />
                        <stop offset=".72" stopColor="#eef1f7" />
                        <stop offset="1" stopColor="#6d7582" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M9 26V72a4.5 4.5 0 0 0 9 0V12a8 8 0 0 0-16 0V80a10 10 0 0 0 20 0V30"
                      fill="none"
                      stroke="url(#fflp)"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>
              <div className="ffl-spine" style={{ width: `${SPINE * 100}%` }} aria-hidden="true" />
              <svg
                className="ffl-bclip"
                ref={bclipRef}
                viewBox="0 0 120 64"
                style={{ transformOrigin: "80% 50%" }}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="fflw" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#f3f5f9" />
                    <stop offset=".5" stopColor="#8b929f" />
                    <stop offset="1" stopColor="#dfe3eb" />
                  </linearGradient>
                  <linearGradient id="fflb" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#2c3034" />
                    <stop offset=".5" stopColor="#0c0d0f" />
                    <stop offset="1" stopColor="#1b1e21" />
                  </linearGradient>
                  <linearGradient id="fflg" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#fff" stopOpacity="0" />
                    <stop offset=".5" stopColor="#fff" stopOpacity=".5" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                  </linearGradient>
                  <clipPath id="fflk"><path d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z" /></clipPath>
                </defs>
                <path d="M80 15C60 19 46 27 31 23.5a9 9 0 1 0 0 17C46 37 60 45 80 49" fill="none" stroke="url(#fflw)" strokeWidth="2.6" strokeLinecap="round" />
                <path d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z" fill="url(#fflb)" />
                <g clipPath="url(#fflk)">
                  <rect ref={glossRef} id="fflgl" x="86" y="5" width="9" height="54" fill="url(#fflg)" />
                </g>
                <path d="M76 5v54" stroke="#3b4246" strokeWidth="1.4" />
              </svg>
            </div>
          </div>
          <button type="button" className="ffl-hint" ref={hintRef} aria-expanded={open} style={{ height: HINT_H, bottom: 18 }}>
            <i aria-hidden="true" />
            <span ref={hintTextRef}>{open ? T.closeL : T.openL}</span>
          </button>
          <div className="ffl-pg" ref={pagerRef}>
            <b>{pagerText}</b> / {String(ALL.length).padStart(2, "0")}<span>Scroll for more</span>
          </div>
        </div>
      </div>
      <div className="ffl-note">
        <span>Fixed-price consultations</span>
        <span>Verified lawyers &amp; firms</span>
        <span>Reply within 24 hours</span>
      </div>
    </section>
  );
}
