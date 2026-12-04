"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { CustomSelect } from "@/components/common/custom-select";
import { FaqList } from "./faq-list";
import { IntroReveal } from "./intro-reveal";
import { ServicesFolder } from "./services-folder";
import { WhyWheel } from "./why-wheel";
import { FALLBACK_BANNER, POSTS, contentPostUrl, postUrl, safeUrl } from "@/lib/blog-data";
import { isRecord } from "@/lib/client";
import type { ContentItem, LawyerRecord } from "@/lib/types";
import {
  AREA_OPTIONS,
  CITY_OPTIONS,
  GREETING,
  LAWYER_PAGE_SIZE,
  PRACTICE_OPTIONS,
  PRICING_PLANS,
  ROLE_OPTIONS,
  TYPE_OPTIONS,
  URGENCY_OPTIONS,
  filteredValue,
  hasRating,
  toLawyer,
  type BlogCardData,
  type ChatMessageData,
  type GuideItem,
  type InquiryState,
  type LawItem,
  type TermItem,
} from "./home-data";
import { HomeIcon } from "./home-icons";

const MotionLink = motion.create(Link);

const STATIC_POST_ALT: Record<string, string> = {
  "custody-dispute": "Your rights in a custody dispute",
  "register-company": "Registering a company",
  "buying-land": "Buying land",
};

const INITIAL_POSTS: BlogCardData[] = POSTS.slice(0, 3).map((post) => ({
  id: post.id,
  href: postUrl(post),
  src: safeUrl(post.bannerImage) || `assets/blog/${FALLBACK_BANNER[post.cat] || "custody.svg"}`,
  alt: STATIC_POST_ALT[post.id] || post.title,
  small: `${post.cat} · ${post.min} min`,
  title: post.title,
}));

const GREETING_MESSAGE: ChatMessageData = { id: 0, kind: "greeting", text: GREETING };
const HOME_DAILY_LIMIT = 10;

function readPricing(): boolean {
  try {
    return window.localStorage.getItem("orchid_pricing") !== "off";
  } catch {
    return true;
  }
}

function writePricing(enabled: boolean): void {
  try {
    window.localStorage.setItem("orchid_pricing", enabled ? "on" : "off");
  } catch {
    return;
  }
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function toContent(value: unknown): ContentItem | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.title !== "string" || !record.title) return null;
  const string = (key: string): string => (typeof record[key] === "string" ? (record[key] as string) : "");
  return {
    id: string("id"),
    slug: string("slug"),
    kind: ["guide", "law", "term", "post"].includes(string("kind")) ? (string("kind") as ContentItem["kind"]) : undefined,
    title: record.title,
    summary: string("summary"),
    category: string("category"),
    icon: string("icon"),
    bannerImage: string("bannerImage"),
    body: string("body"),
    publishedAt: string("publishedAt"),
    createdAt: string("createdAt"),
  };
}

function initialsFor(name: string): string {
  return name
    .replace(/&/g, "")
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .slice(0, 2)
    .join("");
}

export default function HomePage() {
  const reduceMotion = useReducedMotion();
  const [heroQuestion, setHeroQuestion] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessageData[]>([GREETING_MESSAGE]);
  const [chatRemaining, setChatRemaining] = useState(HOME_DAILY_LIMIT);
  const [chatSending, setChatSending] = useState(false);
  const [marketQuery, setMarketQuery] = useState("");
  const [area, setArea] = useState(AREA_OPTIONS[0]);
  const [city, setCity] = useState(CITY_OPTIONS[0]);
  const [type, setType] = useState(TYPE_OPTIONS[0]);
  const [lawyers, setLawyers] = useState<LawyerRecord[]>([]);
  const [lawyerStatus, setLawyerStatus] = useState<"loading" | "ready" | "error">("loading");
  const [lawyerPage, setLawyerPage] = useState(0);
  const [activeGuide, setActiveGuide] = useState(3);
  const [guides, setGuides] = useState<GuideItem[]>([]);
  const [laws, setLaws] = useState<LawItem[]>([]);
  const [terms, setTerms] = useState<TermItem[]>([]);
  const [termQuery, setTermQuery] = useState("");
  const [yearly, setYearly] = useState(false);
  const [pricingVisible, setPricingVisible] = useState(true);
  const [posts, setPosts] = useState<BlogCardData[]>(INITIAL_POSTS);
  const [inquiry, setInquiry] = useState<InquiryState>({ kind: "idle" });
  const [subscribed, setSubscribed] = useState(false);

  const heroRef = useRef<HTMLElement>(null);
  const heroInRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const carRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const wheelLockRef = useRef(0);
  const pointerStartRef = useRef(0);
  const dragRef = useRef(false);
  const messageIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    let active = true;
    const apply = (enabled: boolean) => {
      if (!active) return;
      setPricingVisible(enabled);
      writePricing(enabled);
      document.querySelectorAll<HTMLElement>('.page-home a[href="#pricing"], .page-home a[href="/#pricing"]').forEach((link) => {
        const box = (link.closest("li") as HTMLElement | null) ?? link;
        box.style.display = enabled ? "" : "none";
      });
    };
    const local = readPricing();
    apply(local);
    fetch("/api/settings/pricing", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Pricing setting unavailable");
        const data: unknown = await response.json().catch(() => ({}));
        return isRecord(data) ? data.enabled !== false : true;
      })
      .then(apply)
      .catch(() => apply(local));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/lawyers", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load lawyers");
        const data: unknown = await response.json().catch(() => ({}));
        if (!isRecord(data) || !Array.isArray(data.lawyers)) return [];
        return data.lawyers.map(toLawyer).filter((item): item is LawyerRecord => item !== null);
      })
      .then((items) => {
        if (!active) return;
        setLawyers(items);
        setLawyerStatus("ready");
        setLawyerPage(0);
      })
      .catch(() => {
        if (!active) return;
        setLawyers([]);
        setLawyerStatus("error");
        setLawyerPage(0);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/content", { credentials: "same-origin" })
      .then(async (response) => {
        const data: unknown = await response.json().catch(() => ({}));
        return isRecord(data) && Array.isArray(data.items)
          ? data.items.map(toContent).filter((item): item is ContentItem => item !== null)
          : [];
      })
      .then((items) => {
        if (!active) return;
        const nextGuides: GuideItem[] = items
          .filter((item) => item.kind === "guide")
          .map((item) => ({
            title: item.title,
            category: (item.category || "GUIDE").toUpperCase(),
            icon: item.icon || "scale",
            href: contentPostUrl(item, "guide"),
          }));
        setGuides(nextGuides);
        setActiveGuide((current) => Math.min(current, Math.max(0, nextGuides.length - 1)));
        const nextLaws: LawItem[] = items
          .filter((item) => item.kind === "law")
          .map((item, index) => ({
            title: item.title,
            summary: item.summary || "",
            icon: item.icon || "",
            className: index === 0 ? "w t" : index === 3 ? "w" : "",
            href: contentPostUrl(item, "law"),
          }));
        setLaws(nextLaws);
        const nextTerms: TermItem[] = items
          .filter((item) => item.kind === "term")
          .map((item) => ({ title: item.title, definition: item.summary || "", href: contentPostUrl(item, "term") }));
        setTerms(nextTerms);
        const nextPosts: BlogCardData[] = items
          .filter((item) => item.kind === "post")
          .slice(0, 3)
          .map((item) => {
            const id = item.slug || item.id || "";
            const src = safeUrl(item.bannerImage) || `assets/blog/${FALLBACK_BANNER[item.category || ""] || "custody.svg"}`;
            return {
              id,
              href: postUrl({ id }),
              src,
              alt: "",
              small: `${item.category || "General"}${item.summary ? ` · ${item.summary}` : ""}`,
              title: item.title,
            };
          });
        if (nextPosts.length) setPosts(nextPosts);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const ids = ["area", "city", "type"];
    document.querySelectorAll<HTMLElement>(".page-home .filters .dd").forEach((node, index) => {
      if (ids[index]) node.id = ids[index];
    });
  }, []);

  useEffect(() => {
    const car = carRef.current;
    if (!car) return;
    const onWheel = (event: WheelEvent) => {
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (!delta) return;
      const next = activeGuide + (delta > 0 ? 1 : -1);
      if (next < 0 || next >= guides.length) return;
      event.preventDefault();
      const now = Date.now();
      if (now - wheelLockRef.current < 320) return;
      wheelLockRef.current = now;
      setActiveGuide(next);
    };
    const onKey = (event: KeyboardEvent) => {
      const rect = car.getBoundingClientRect();
      if (rect.top >= window.innerHeight || rect.bottom <= 0) return;
      if (event.key === "ArrowRight") setActiveGuide((current) => Math.min(current + 1, guides.length - 1));
      if (event.key === "ArrowLeft") setActiveGuide((current) => Math.max(current - 1, 0));
    };
    car.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("keydown", onKey);
    return () => {
      car.removeEventListener("wheel", onWheel);
      document.removeEventListener("keydown", onKey);
    };
  }, [activeGuide, guides.length]);

  useEffect(() => {
    if (reducedMotion()) return;
    const animations: Animation[] = [];
    document.querySelectorAll<HTMLElement>(".page-home .hero .in > *").forEach((node, index) => {
      animations.push(
        node.animate(
          [
            { opacity: 0, transform: "translateY(40px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 800, delay: 200 + index * 120, easing: "cubic-bezier(0,0,0.2,1)", fill: "both" },
        ),
      );
    });
    document.querySelectorAll<HTMLElement>(".page-home .orb").forEach((node) => {
      animations.push(
        node.animate(
          [
            { transform: "translate(0px,0px)" },
            { transform: "translate(30px,-30px)" },
            { transform: "translate(0px,0px)" },
          ],
          { duration: 9000, iterations: Infinity, easing: "ease-in-out" },
        ),
      );
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, []);

  useEffect(() => {
    if (reducedMotion()) return;
    const animations = Array.from(document.querySelectorAll<SVGElement>(".page-home .slide svg")).map((node, index) =>
      node.animate(
        [
          { transform: "translateY(0px) rotate(-2deg)" },
          { transform: "translateY(-10px) rotate(2deg)" },
          { transform: "translateY(0px) rotate(-2deg)" },
        ],
        { duration: 4000, delay: index * 300, iterations: Infinity, easing: "ease-in-out" },
      ),
    );
    return () => animations.forEach((animation) => animation.cancel());
  }, [guides]);

  useEffect(() => {
    if (reducedMotion()) return;
    const active = new Map<HTMLElement, Animation>();
    const cleanups: Array<() => void> = [];
    document.querySelectorAll<HTMLElement>(".page-home .btn.p").forEach((button) => {
      const scale = (to: number) => {
        active.get(button)?.cancel();
        const animation = button.animate(
          [{ transform: "scale(1)" }, { transform: `scale(${to})` }],
          { duration: 260, easing: "cubic-bezier(0.2,0.9,0.3,1.3)", fill: "forwards" },
        );
        active.set(button, animation);
      };
      const enter = () => scale(1.06);
      const leave = () => scale(1);
      button.addEventListener("mouseenter", enter);
      button.addEventListener("mouseleave", leave);
      cleanups.push(() => {
        button.removeEventListener("mouseenter", enter);
        button.removeEventListener("mouseleave", leave);
      });
    });
    return () => {
      cleanups.forEach((cleanup) => cleanup());
      active.forEach((animation) => animation.cancel());
    };
  }, []);

  useEffect(() => {
    if (reducedMotion()) return;
    const selector =
      ".page-home section:not(.hero) .eyebrow, .page-home section:not(.hero) h2, .page-home section:not(.hero) .sub, .page-home .ffl-stage, .page-home .filters, .page-home #list .card, .page-home .bento div, .page-home .dict, .page-home .tog, .page-home #plans .card, .page-home .post, .page-home .form, .page-home .news form, .page-home .fc > div";
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
    nodes.forEach((node) => {
      node.style.opacity = "0";
    });
    const animations: Animation[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const node = entry.target as HTMLElement;
          observer.unobserve(node);
          animations.push(
            node.animate(
              [
                { opacity: 0, transform: "translateY(50px)" },
                { opacity: 1, transform: "translateY(0)" },
              ],
              { duration: 700, easing: "cubic-bezier(0,0,0.2,1)", fill: "forwards" },
            ),
          );
        });
      },
      { threshold: 0.2 },
    );
    nodes.forEach((node) => observer.observe(node));
    const car = document.querySelector<HTMLElement>(".page-home .car");
    let carObserver: IntersectionObserver | undefined;
    if (car) {
      car.style.opacity = "0";
      carObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting || !carObserver) return;
            carObserver.unobserve(car);
            animations.push(
              car.animate(
                [
                  { opacity: 0, transform: "scale(0.85)" },
                  { opacity: 1, transform: "scale(1)" },
                ],
                { duration: 900, fill: "forwards" },
              ),
            );
          });
        },
        { threshold: 0.2 },
      );
      carObserver.observe(car);
    }
    return () => {
      observer.disconnect();
      carObserver?.disconnect();
      animations.forEach((animation) => animation.cancel());
      nodes.forEach((node) => {
        node.style.opacity = "";
        node.style.transform = "";
      });
      if (car) {
        car.style.opacity = "";
        car.style.transform = "";
      }
    };
  }, [lawyers, lawyerStatus, yearly, pricingVisible, posts, guides, laws, terms, inquiry.kind, subscribed]);

  useEffect(() => {
    if (reducedMotion()) return;
    const frames = new Map<HTMLElement, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const node = entry.target as HTMLElement;
          observer.unobserve(node);
          const target = Number(node.dataset.n || "0");
          const suffix = node.dataset.s || "";
          const start = performance.now();
          const step = (now: number) => {
            const progress = Math.min(1, (now - start) / 2000);
            const eased = 1 - Math.pow(1 - progress, 3);
            node.textContent = `${Math.round(target * eased).toLocaleString()}${suffix}`;
            if (progress < 1) frames.set(node, window.requestAnimationFrame(step));
          };
          frames.set(node, window.requestAnimationFrame(step));
        });
      },
      { threshold: 0.1 },
    );
    document.querySelectorAll<HTMLElement>(".page-home .stats b[data-n]").forEach((node) => observer.observe(node));
    return () => {
      observer.disconnect();
      frames.forEach((frame) => window.cancelAnimationFrame(frame));
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const hero = heroRef.current;
    const heroIn = heroInRef.current;
    document.querySelector<HTMLElement>(".page-home .news")?.style.setProperty("--pz", "url(/assets/lawyer-1.jpg)");
    if (video) video.pause();
    const update = () => {
      const height = hero?.offsetHeight || window.innerHeight;
      const progress = Math.min(1, Math.max(0, window.scrollY / height));
      if (video) {
        video.style.transform = `scale(${1 + progress * 0.18})`;
        video.style.opacity = `${1 - progress * 0.75}`;
      }
      if (heroIn) {
        heroIn.style.transform = `translateY(${-progress * 90}px)`;
        heroIn.style.opacity = `${1 - progress}`;
      }
    };
    window.addEventListener("scroll", update, { passive: true });
    update();
    let observer: IntersectionObserver | undefined;
    if (video && hero) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          if (entry.isIntersecting) {
            if (video.paused) video.play().catch(() => undefined);
          } else if (!video.paused) video.pause();
        },
        { threshold: 0.05 },
      );
      observer.observe(hero);
    }
    return () => {
      window.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (reducedMotion()) return;
    const word = document.querySelector<HTMLElement>(".page-home .word");
    if (!word) return;
    const animation = word.animate(
      [{ backgroundPosition: "0px 0px" }, { backgroundPosition: "14px 14px" }],
      { duration: 2500, iterations: Infinity, easing: "linear" },
    );
    animation.pause();
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting) animation.play();
        else animation.pause();
      },
      { threshold: 0.05 },
    );
    observer.observe(word);
    return () => {
      observer.disconnect();
      animation.cancel();
    };
  }, []);

  useEffect(() => {
    if (inquiry.kind !== "success" || reducedMotion()) return;
    const animations: Animation[] = [];
    const circle = document.querySelector<SVGCircleElement>(".page-home .done .c1");
    const check = document.querySelector<SVGPathElement>(".page-home .done .c2");
    if (circle) {
      animations.push(
        circle.animate([{ strokeDasharray: "0 1" }, { strokeDasharray: "1 1" }], { duration: 700, fill: "forwards" }),
      );
    }
    if (check) {
      animations.push(
        check.animate([{ strokeDasharray: "0 1" }, { strokeDasharray: "1 1" }], { duration: 500, delay: 600, fill: "forwards" }),
      );
    }
    document.querySelectorAll<HTMLElement>(".page-home .done h3, .page-home .done p").forEach((node, index) => {
      animations.push(
        node.animate(
          [
            { opacity: 0, transform: "translateY(16px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 500, delay: 900 + index * 150, fill: "forwards" },
        ),
      );
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, [inquiry.kind]);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, chatOpen]);

  useEffect(() => {
    if (!chatOpen) return;
    const root = document.documentElement;
    root.classList.add("chat-scroll-lock");
    return () => root.classList.remove("chat-scroll-lock");
  }, [chatOpen]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/home/ai", { credentials: "same-origin", cache: "no-store" })
      .then((response) => response.json().catch(() => ({})))
      .then((data: unknown) => {
        if (!active || !isRecord(data) || !Array.isArray(data.messages)) return;
        const restored = data.messages
          .filter((row): row is { role: string; text?: unknown } => isRecord(row) && (row.role === "user" || row.role === "assistant"))
          .map((row) => ({
            id: messageIdRef.current++,
            kind: row.role === "user" ? ("user" as const) : ("answer" as const),
            text: typeof row.text === "string" ? row.text : "",
          }))
          .filter((row) => row.text);
        if (restored.length) setMessages([GREETING_MESSAGE, ...restored]);
        const remaining = Number(data.remaining);
        if (Number.isFinite(remaining)) setChatRemaining(Math.max(0, remaining));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const ask = useCallback(async (question: string) => {
    const value = String(question || "").trim();
    if (!value || chatSending || chatRemaining <= 0) return;
    setChatOpen(true);
    setChatSending(true);
    setMessages((current) => [...current, { id: messageIdRef.current++, kind: "user", text: value }]);
    try {
      const response = await fetch("/api/home/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: value }),
      });
      const data: unknown = await response.json().catch(() => ({}));
      const reply = isRecord(data) && typeof data.reply === "string" && data.reply.trim()
        ? data.reply
        : "I could not reach the assistant. Please try again shortly.";
      const usedAI = isRecord(data) && data.usedAI === true;
      if (isRecord(data) && Number.isFinite(Number(data.remaining))) {
        setChatRemaining(Math.max(0, Number(data.remaining)));
      }
      setMessages((current) => [
        ...current,
        { id: messageIdRef.current++, kind: usedAI ? "answer" : "plain", text: reply },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        { id: messageIdRef.current++, kind: "plain", text: "I could not reach the assistant. Please try again shortly." },
      ]);
    } finally {
      setChatSending(false);
    }
  }, [chatRemaining, chatSending]);

  const resetLawyerPage = () => setLawyerPage(0);

  const updateMarketQuery = (value: string) => {
    setMarketQuery(value);
    resetLawyerPage();
  };

  const updateArea = (value: string) => {
    setArea(value);
    resetLawyerPage();
  };

  const updateCity = (value: string) => {
    setCity(value);
    resetLawyerPage();
  };

  const updateType = (value: string) => {
    setType(value);
    resetLawyerPage();
  };

  const selectMatchingArea = (category: string) => {
    const option = AREA_OPTIONS.find((item) => item.toLowerCase() === category.toLowerCase()) || AREA_OPTIONS[0];
    updateArea(option);
    setChatOpen(false);
  };

  const submitHero = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = heroQuestion.trim();
    if (question) {
      ask(question);
      setHeroQuestion("");
    } else {
      setChatOpen(true);
    }
  };

  const submitChat = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = chatInput.trim();
    if (!question) return;
    ask(question);
    setChatInput("");
  };

  const submitInquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInquiry({ kind: "sending" });
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") || "").trim();
    const email = String(data.get("email") || "").trim();
    const role = String(data.get("role") || "");
    const practiceArea = String(data.get("area") || "");
    const urgency = String(data.get("urgency") || "");
    const message = String(data.get("msg") || "").trim();
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          subject: `New inquiry — ${role}`,
          message: [`Role: ${role}`, `Practice area: ${practiceArea}`, `Urgency: ${urgency}`, "", message].join("\n"),
        }),
      });
      const body: unknown = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(isRecord(body) && typeof body.error === "string" ? body.error : "Unable to send inquiry");
      }
      const first = name.split(" ")[0] || "there";
      setInquiry({ kind: "success", firstName: first.replace(/[<>&]/g, "") });
    } catch (error) {
      setInquiry({ kind: "error", error: error instanceof Error ? error.message : "Unable to send inquiry" });
    }
  };

  const submitNewsletter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubscribed(true);
  };

  const onCarPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = event.clientX;
    dragRef.current = false;
  };

  const onCarPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const delta = event.clientX - pointerStartRef.current;
    if (Math.abs(delta) <= 40) return;
    dragRef.current = true;
    setActiveGuide((current) => {
      const next = current + (delta < 0 ? 1 : -1);
      return Math.min(Math.max(next, 0), guides.length - 1);
    });
    window.setTimeout(() => {
      dragRef.current = false;
    }, 50);
  };

  const onCarClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (dragRef.current) {
      event.preventDefault();
      return;
    }
    if (!(target instanceof Element)) return;
    const slide = target.closest(".slide");
    if (!slide) return;
    const index = Number(slide.getAttribute("data-i"));
    if (Number.isFinite(index)) setActiveGuide(index);
  };

  const filteredLawyers = useMemo(() => {
    const query = marketQuery.trim().toLowerCase();
    const practice = filteredValue(area);
    const location = filteredValue(city);
    const kind = filteredValue(type);
    return lawyers.filter(
      (lawyer) =>
        (!query || lawyer.name.toLowerCase().includes(query) || lawyer.area.toLowerCase().includes(query)) &&
        (!practice || lawyer.area === practice) &&
        (!location || lawyer.city === location) &&
        (!kind || lawyer.type === kind),
    );
  }, [lawyers, marketQuery, area, city, type]);

  const lawyerPageCount = Math.ceil(filteredLawyers.length / LAWYER_PAGE_SIZE);
  const visibleLawyers = filteredLawyers.slice(lawyerPage * LAWYER_PAGE_SIZE, (lawyerPage + 1) * LAWYER_PAGE_SIZE);
  const filteredTerms = terms.filter((term) => term.title.toLowerCase().includes(termQuery.toLowerCase()));

  return (
    <>
      <IntroReveal />
      <section className="hero" id="top" ref={heroRef}>
        <video
          autoPlay
          id="hv"
          loop
          muted
          playsInline
          poster="/assets/lawyer-1.jpg"
          preload="auto"
          ref={videoRef}
        >
          <source src="/assets/hero-video.mp4" type="video/mp4" />
        </video>
        <div className="shade" />
        <div className="orb" style={{ width: 320, height: 320, right: "8%", top: "12%" }} />
        <div className="orb" style={{ width: 240, height: 240, right: "30%", bottom: "8%", background: "#5a7bff" }} />
        <div className="in" ref={heroInRef}>
          <span className="eyebrow">Legal marketplace · AI-guided</span>
          <h1>Legal help, precisely matched.</h1>
          <p>
            Describe your legal issue to our specially trained AI, get clear information instantly, then connect with the verified lawyer or law firm who fits — only when you&apos;re ready.
          </p>
          <form className="ask" id="heroAsk" onSubmit={submitHero}>
            <svg className="sp" viewBox="0 0 24 24">
              <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
            </svg>
            <input
              aria-label="Ask the legal AI"
              id="heroQ"
              placeholder={chatRemaining <= 0 ? "Daily AI limit reached" : "Ask any legal question…"}
              value={heroQuestion}
              disabled={chatRemaining <= 0}
              onChange={(event) => setHeroQuestion(event.target.value)}
            />
            <button className="btn p" disabled={chatRemaining <= 0}>Ask AI</button>
          </form>
          <div className="chips">
            <span className="chip" onClick={() => ask("Divorce & custody")}>Divorce &amp; custody</span>
            <span className="chip" onClick={() => ask("Property dispute")}>Property dispute</span>
            <span className="chip" onClick={() => ask("Start a company")}>Start a company</span>
            <span className="chip" onClick={() => ask("Criminal defense")}>Criminal defense</span>
          </div>
          <div className="stats">
            <div>
              <b data-n="2400" data-s="+">2,400+</b>
              Verified lawyers
            </div>
            <div>
              <b data-n="180" data-s="">180</b>
              Law firms
            </div>
            <div>
              <b>24/7</b>
              AI guidance
            </div>
          </div>
        </div>
      </section>

      <div id="chat" role="dialog" aria-label="Legal AI" className={chatOpen ? "on" : undefined}>
        <header>
          <span>
            <span className="lg" style={{ width: 20, height: 20, display: "inline-block", verticalAlign: -4, marginRight: 6 }} />
            Smart Attorney Legal AI
            <small style={{ display: "block", fontWeight: 400, opacity: 0.7 }}>
              {chatRemaining} of {HOME_DAILY_LIMIT} messages left today
            </small>
          </span>
          <button className="btn" style={{ padding: "2px 10px" }} onClick={() => setChatOpen(false)}>
            ✕
          </button>
        </header>
        <div id="log" ref={logRef}>
          {messages.map((message) => {
            if (message.kind === "user") {
              return (
                <div className="m u" key={message.id}>
                  {message.text}
                </div>
              );
            }
            if (message.kind === "greeting" || message.kind === "plain") {
              return (
                <div className="m b" key={message.id}>
                  {message.text}
                </div>
              );
            }
            if (message.kind === "answer") {
              return (
                <div className="m b" key={message.id}>
                  {message.text}
                  <br />
                  <br />
                  <small>General information, not legal advice.</small>
                </div>
              );
            }
            return (
              <div className="m b" key={message.id}>
                Want to talk to a {message.category.toLowerCase()} lawyer?{" "}
                <Link
                  href="#market"
                  style={{ color: "var(--ac)", textDecoration: "underline" }}
                  onClick={() => selectMatchingArea(message.category)}
                >
                  See matching lawyers
                </Link>
              </div>
            );
          })}
        </div>
        {chatRemaining <= 0 ? (
          <div className="m b">You have reached today&apos;s {HOME_DAILY_LIMIT}-message limit. Sending will be available again tomorrow.</div>
        ) : null}
        <form id="cf" onSubmit={submitChat}>
          <input
            id="ci"
            placeholder={chatRemaining <= 0 ? "Daily message limit reached" : "Type your question…"}
            value={chatInput}
            disabled={chatRemaining <= 0 || chatSending}
            onChange={(event) => setChatInput(event.target.value)}
          />
          <button className="btn p" disabled={chatRemaining <= 0 || chatSending}>
            {chatSending ? "Sending…" : "Send"}
          </button>
        </form>
      </div>

      <section id="market">
        <span className="eyebrow">Marketplace</span>
        <h2>Search lawyers &amp; firms</h2>
        <p className="sub">
          Compare fixed-price services from independent lawyers and established firms, like a freelance marketplace built for legal work.
        </p>
        <div className="filters">
          <div className="fld">
            <input id="q" placeholder=" " autoComplete="off" value={marketQuery} onChange={(event) => updateMarketQuery(event.target.value)} />
            <label htmlFor="q">Search name or service</label>
          </div>
          <CustomSelect id="area" label="Practice area" options={AREA_OPTIONS} value={area} onChange={updateArea} name="area" />
          <CustomSelect id="city" label="City" options={CITY_OPTIONS} value={city} onChange={updateCity} name="city" />
          <CustomSelect id="type" label="Lawyer or firm" options={TYPE_OPTIONS} value={type} onChange={updateType} name="type" />
        </div>
        <p className="rc">
          <b id="rc">{filteredLawyers.length}</b> verified professionals match your search
        </p>
        <div className="grid" id="list" aria-busy={lawyerStatus === "loading" ? true : undefined}>
          {lawyerStatus === "error" ? (
            <p className="msg" style={{ color: "#ff8b8b" }}>Unable to load lawyers</p>
          ) : null}
          {visibleLawyers.map((lawyer, index) => {
            const image =
              lawyer.image && /^(https?:\/\/|\/|data:image\/)/.test(lawyer.image) ? lawyer.image : "";
            return (
              <div className="card" key={lawyer.id || `${lawyer.name}-${index}`}>
                {image ? (
                  <div className="av">
                    <img src={image} alt={lawyer.name} loading="lazy" />
                    <i className="vf" title="Verified" />
                  </div>
                ) : (
                  <div className="av fm">{initialsFor(lawyer.name)}</div>
                )}
                <h3>{lawyer.name}</h3>
                <div style={{ margin: "8px 0" }}>
                  {lawyer.area ? <span className="tag">{lawyer.area}</span> : null}
                  {lawyer.city ? <span className="tag">{lawyer.city}</span> : null}
                  <span className="tag">{lawyer.type}</span>
                </div>
                <div className="meta">
                  {hasRating(lawyer.rating) ? <span>★ {String(lawyer.rating)}</span> : null}
                  <span>
                    from <b>{String(lawyer.price)}</b>
                  </span>
                </div>
                <Link href="#inquiry" className="btn" style={{ width: "100%", textAlign: "center", marginTop: 16 }}>
                  Contact
                </Link>
              </div>
            );
          })}
        </div>
        <p id="empty" style={{ display: lawyerStatus === "loading" || filteredLawyers.length > 0 ? "none" : "block" }}>
          No matches. Try the AI assistant to describe your case.
        </p>
        {lawyerPageCount > 1 ? (
          <div className="ctl">
            <button className="btn" onClick={() => setLawyerPage((current) => Math.max(0, current - 1))}>
              ←
            </button>
            <button className="btn" onClick={() => setLawyerPage((current) => Math.min(lawyerPageCount - 1, current + 1))}>
              →
            </button>
          </div>
        ) : null}
      </section>

      <ServicesFolder />

      <section id="guides">
        <span className="eyebrow">Legal guides hub</span>
        <h2>Plain-language guides</h2>
        <p className="sub">Step-by-step explainers written by practising lawyers.</p>
        <div className="car" id="car" ref={carRef} onPointerDown={onCarPointerDown} onPointerUp={onCarPointerUp} onClick={onCarClick}>
          {guides.map((guide, index) => {
            const distance = index - activeGuide;
            const abs = Math.abs(distance);
            const x = distance * 150;
            const y = distance * 40;
            const rotate = distance * 8;
            const scale = Math.max(0.55, 1 - abs * 0.14);
            const opacity = abs > 3 ? 0 : 1 - abs * 0.18;
            return (
              <MotionLink
                className="slide"
                data-i={index}
                href={guide.href}
                key={`${guide.title}-${index}`}
                initial={false}
                animate={{ x, y, rotate, scale, opacity }}
                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 110, damping: 18 }}
                style={{ zIndex: 10 - abs }}
              >
                <HomeIcon name={guide.icon} />
                <div>
                  <small>{guide.category}</small>
                  <h3>{guide.title}</h3>
                </div>
              </MotionLink>
            );
          })}
        </div>
        <p className="hint" style={{ margin: "0 0 10px" }}>
          Scroll, drag or use arrows — both directions
        </p>
        <div className="ctl">
          <button className="btn" id="prev" onClick={() => setActiveGuide((current) => Math.max(0, current - 1))}>
            ←
          </button>
          <button className="btn" id="next" onClick={() => setActiveGuide((current) => Math.min(guides.length - 1, current + 1))}>
            →
          </button>
        </div>
      </section>

      <section id="laws">
        <span className="eyebrow">Laws &amp; dictionary</span>
        <h2>Know the law before you act</h2>
        <div className="bento" id="law-list">
          {laws.map((law, index) => (
            <Link className={law.className || undefined} href={law.href} key={`${law.title}-${index}`}>
              <HomeIcon name={law.icon} />
              <b>{law.title}</b>
              <span>{law.summary}</span>
            </Link>
          ))}
        </div>
        <div className="dict" id="dictionary">
          <input
            id="dq"
            placeholder="Search the legal dictionary (e.g. affidavit, bail, injunction)…"
            value={termQuery}
            onChange={(event) => setTermQuery(event.target.value)}
          />
          <div id="terms">
            {filteredTerms.length ? (
              filteredTerms.map((term, index) => (
                <Link className="tm" href={term.href} key={`${term.title}-${index}`}>
                  <b>{term.title}</b>
                  <span>{term.definition}</span>
                </Link>
              ))
            ) : (
              <div className="tm none">No term found.</div>
            )}
          </div>
        </div>
      </section>

      <WhyWheel />

      <section id="pricing" style={{ display: pricingVisible ? undefined : "none" }}>
        <span className="eyebrow">Pricing</span>
        <h2>Simple plans for every lawyer</h2>
        <div className="tog">
          <button className={yearly ? undefined : "on"} data-m="0" onClick={() => setYearly(false)}>
            Monthly
          </button>
          <button className={yearly ? "on" : undefined} data-m="1" onClick={() => setYearly(true)}>
            Yearly −20%
          </button>
        </div>
        <div className="grid" id="plans">
          {PRICING_PLANS.map((plan, index) => {
            const price = plan.monthly ? `$${yearly ? Math.round(plan.monthly * 0.8) : plan.monthly}` : "Free";
            return (
              <div className={`card${index === 1 ? " pop" : ""}`} key={plan.name}>
                <h3>{plan.name}</h3>
                <div className="price">
                  {price}
                  <small>{plan.monthly ? "/mo" : ""}</small>
                </div>
                <ul>
                  {plan.features.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                <Link href="/register?role=lawyer" className={`btn${index === 1 ? " p" : ""}`}>
                  Get started
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      <FaqList />

      <section id="blog">
        <span className="eyebrow">Blog</span>
        <h2>Latest from the legal desk</h2>
        <div className="grid" id="post-list" style={{ marginTop: 30 }}>
          {posts.map((post) => (
            <Link className={`card bp post ${post.src ? "has-img" : "no-img"}`} href={post.href} key={post.id || post.title}>
              <div className={`cov ${post.src ? "has-img" : "no-img"}`}>
                {post.src ? (
                  <img className="cov-img" src={post.src} alt={post.alt} loading="lazy" />
                ) : (
                  <span className="no-img">no img</span>
                )}
              </div>
              <div className="bt">
                <small>{post.small}</small>
                <h3>{post.title}</h3>
              </div>
            </Link>
          ))}
        </div>
        <div className="more" style={{ textAlign: "center", marginTop: 28 }}>
          <Link className="btn" href="/blog">
            View all articles →
          </Link>
        </div>
      </section>

      <section id="inquiry">
        <div className="iw">
          <div className="il">
            <span className="eyebrow">Inquiry</span>
            <h2>Tell us about your matter</h2>
            <p className="sub">
              Share your issue and we&apos;ll match you with the right lawyer or firm. Lawyers and firms can register here too.
            </p>
            <ul className="trust">
              <li>
                <i>
                  <svg viewBox="0 0 24 24">
                    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
                    <path d="M8.5 12l2.5 2.5 4.5-5" />
                  </svg>
                </i>
                <div>
                  <b>Confidential</b>
                  <span>Your details are shared only with the lawyers you choose.</span>
                </div>
              </li>
              <li>
                <i>
                  <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                </i>
                <div>
                  <b>Reply within 24 hours</b>
                  <span>Matched lawyers respond with next steps and a quote.</span>
                </div>
              </li>
              <li>
                <i>
                  <svg viewBox="0 0 24 24">
                    <path d="M12 3l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.4l6-.9z" />
                  </svg>
                </i>
                <div>
                  <b>Verified professionals</b>
                  <span>Every lawyer and firm is checked before listing.</span>
                </div>
              </li>
            </ul>
          </div>
          <form className="form" id="inq" autoComplete="off" onSubmit={submitInquiry}>
            {inquiry.kind === "success" ? (
              <div className="done">
                <svg viewBox="0 0 96 96">
                  <circle className="c1" cx="48" cy="48" r="40" pathLength={1} />
                  <path className="c2" d="M30 50l13 13 24-28" pathLength={1} />
                </svg>
                <h3>Thank you, {inquiry.firstName}!</h3>
                <p>Your inquiry is in. Matching lawyers will contact you within 24 hours.</p>
              </div>
            ) : (
              <>
                <div className="fld">
                  <input required id="f1" name="name" placeholder=" " />
                  <label htmlFor="f1">Full name</label>
                </div>
                <div className="fld">
                  <input required type="email" id="f2" name="email" placeholder=" " />
                  <label htmlFor="f2">Email address</label>
                </div>
                <CustomSelect label="I am a" options={ROLE_OPTIONS} name="role" />
                <CustomSelect label="Practice area" options={PRACTICE_OPTIONS} name="area" />
                <CustomSelect label="How urgent is it?" options={URGENCY_OPTIONS} name="urgency" className="f" />
                <div className="fld f">
                  <textarea required id="f3" name="msg" rows={4} placeholder=" " />
                  <label htmlFor="f3">Briefly describe your issue</label>
                </div>
                <button className="go f" type="submit">
                  <span>{inquiry.kind === "sending" ? "Sending…" : "Send inquiry"}</span>
                  <svg viewBox="0 0 24 24">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
                <p className="fine f">
                  <span className="seal">
                    <svg viewBox="0 0 48 48">
                      <defs>
                        <linearGradient id="lg1" x1="0" x2="1" y1="0" y2="1">
                          <stop offset="0" stopColor="#e2e6ff" />
                          <stop offset="1" stopColor="#7d83ff" />
                        </linearGradient>
                        <linearGradient id="lg2" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="0" stopColor="#2a2f5c" />
                          <stop offset="1" stopColor="#10131c" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M24 3l17 6.5v12.5c0 11-7.200 18.500-17 22.500C14.200 40.500 7 33 7 22V9.500z"
                        fill="url(#lg2)"
                        stroke="url(#lg1)"
                        strokeLinejoin="round"
                        strokeWidth="1.800"
                      />
                      <rect fill="url(#lg1)" height="12.500" rx="3" width="17" x="15.500" y="22" />
                      <path d="M19 22v-3.500a5 5 0 0110 0V22" fill="none" stroke="url(#lg1)" strokeLinecap="round" strokeWidth="2.400" />
                      <circle cx="24" cy="28" fill="#10131c" r="2" />
                      <path d="M24 29v2.500" stroke="#10131c" strokeLinecap="round" strokeWidth="1.800" />
                    </svg>
                  </span>
                  <span>
                    Encrypted &amp; confidential <i>·</i> AI guidance is not legal advice
                  </span>
                </p>
                {inquiry.kind === "error" ? (
                  <p className="msg" style={{ color: "#ff8b8b", marginTop: 10 }}>
                    {inquiry.error}
                  </p>
                ) : null}
              </>
            )}
          </form>
        </div>
      </section>

      <section className="news" id="newsletter">
        <span className="eyebrow">Newsletter</span>
        <h2>Legal updates, monthly</h2>
        <p className="sub" style={{ margin: "auto" }}>
          New laws, guides and lawyer tips. No spam.
        </p>
        {subscribed ? (
          <p className="sub" style={{ margin: "auto" }}>
            You&apos;re subscribed. ✓
          </p>
        ) : (
          <form id="nf" onSubmit={submitNewsletter}>
            <input required type="email" placeholder="you@email.com" />
            <button className="btn p">Subscribe</button>
          </form>
        )}
      </section>

    </>
  );
}
