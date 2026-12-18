"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { fetchJson } from "./client";
import { Card } from "./ui";
import type { ChatAttachment, ChatMessage, ChatPeer, Conversation, SessionUser } from "./types";
import { firstName, initials } from "./types";

type ChatKind = "ai" | "p2p";
type VoiceNote = { id: string; recordedAt: string; name?: string };
type Props = { kind: ChatKind; user: SessionUser | null; initialPeerId?: string };

function startingRole(): string {
  if (typeof window !== "undefined" && window.location.pathname.includes("lawyer-dashboard")) return "lawyer";
  return "client";
}

function errorMessage(error: unknown, fallback = ""): string {
  return error instanceof Error ? error.message : fallback;
}

function nextClientMessageId(): string {
  return `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function formatBytes(size?: number): string {
  if (!Number.isFinite(size) || !size || size <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = size as number;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

function fileKind(name?: string, type?: string) {
  const lower = String(name || "").toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() || "" : "";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return { cls: "zip", ext: ext || "zip", label: "Archive" };
  if (["xlsx", "xls", "ods", "numbers"].includes(ext)) return { cls: "sheet", ext: ext.slice(0, 4), label: "Spreadsheet" };
  if (ext === "csv") return { cls: "csv", ext: "csv", label: "Spreadsheet" };
  if (ext === "pdf") return { cls: "pdf", ext: "pdf", label: "Document" };
  if (["doc", "docx", "rtf", "txt", "md"].includes(ext)) return { cls: "doc", ext: ext.slice(0, 4), label: "Document" };
  if (String(type || "").includes("video")) return { cls: "generic", ext: "vid", label: "Video" };
  if (String(type || "").includes("audio")) return { cls: "generic", ext: "aud", label: "Audio" };
  return { cls: "generic", ext: ext.slice(0, 4) || "file", label: "File" };
}

function dayLabel(value?: string): string {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

function timeLabel(value?: string): string {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function statusLabel(message: ChatMessage): string {
  if (!message.mine) return "";
  if (message.status === "read") return "✓✓";
  if (message.status === "failed") return "!";
  if (message.status === "sending") return "…";
  return "✓";
}

function messageTime(message: ChatMessage): number {
  const value = new Date(String(message.sentAt || "")).getTime();
  return Number.isFinite(value) ? value : 0;
}

function isOldMessage(message: ChatMessage): boolean {
  const value = messageTime(message);
  return Boolean(value && Date.now() - value > 10 * 24 * 60 * 60 * 1000);
}

function mergeMessages(...groups: ChatMessage[][]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  groups.flat().forEach((message, index) => {
    const key = String(message.id || `local-${messageTime(message)}-${index}`);
    if (!byId.has(key)) byId.set(key, message);
  });
  return [...byId.values()].sort((left, right) => messageTime(left) - messageTime(right));
}

function attachmentUrl(attachment: ChatAttachment, role: string): string {
  return `${attachment.url || ""}?role=${encodeURIComponent(role)}`;
}

function fallbackText(): string {
  return "General guidance: the rules depend on your jurisdiction and your contract. I can outline the usual steps, then match you with a verified lawyer if you want advice for your case.";
}

function PlayIcon() { return <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>; }
function PauseIcon() { return <svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm6 0h4v14h-4z" /></svg>; }
function MuteIcon() { return <svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9H3zm12.5 3a4.5 4.5 0 00-2.3-3.94v7.88A4.5 4.5 0 0015.5 12z" /></svg>; }
function VolumeIcon() { return <svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9H3zm14.5 3a4.5 4.5 0 00-2.3-3.94v7.88A4.5 4.5 0 0017.5 12zm-2.3-7.9v2.06a6 6 0 010 11.68v2.06a8 8 0 000-15.8z" /></svg>; }
function TrashIcon() { return <svg viewBox="0 0 24 24"><path d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9z" /></svg>; }
function AttachIcon() { return <svg viewBox="0 0 24 24"><path d="M20.5 11.5 12 20a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.7 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.8" /></svg>; }
function VoiceIcon() { return <svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6" /></svg>; }
function StopIcon() { return <svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" /></svg>; }
function LatestIcon() { return <svg viewBox="0 0 24 24"><path d="M6 5l7 7-7 7M13 5l7 7-7 7" /></svg>; }

function useChatStyles() {
  useEffect(() => {
    if (document.getElementById("chat-runtime-style")) return;
    const style = document.createElement("style");
    style.id = "chat-runtime-style";
    style.textContent = `
.chat-tools{display:inline-flex;gap:6px;align-items:center}
.chat-tool{display:inline-flex;align-items:center;justify-content:center;width:34px;min-width:34px;height:34px;padding:0;overflow:hidden;border-radius:999px;border:1px solid var(--line);background:var(--bg2);color:var(--ac2);font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;transition:width .2s ease,min-width .2s ease,padding .2s ease,border-color .2s ease,color .2s ease}
.chat-tool:hover,.chat-tool:focus-visible{width:auto;min-width:auto;padding:0 11px;gap:7px;border-color:var(--ac);color:#fff}
.chat-tool svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.chat-tool-label{display:inline-block;max-width:0;opacity:0;overflow:hidden;white-space:nowrap;transition:max-width .2s ease,opacity .2s ease}
.chat-tool:hover .chat-tool-label,.chat-tool:focus-visible .chat-tool-label{max-width:72px;opacity:1}
.chat-tool.recording{border-color:#ff8b8b;color:#ffb4b4}
.chat-status{margin-top:7px;min-height:18px;font-size:12px;color:var(--mut);text-align:right}
.card.chat{position:relative}
.chat-jump{position:absolute;right:18px;bottom:86px;z-index:2;display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border:1px solid #ffffff33;border-radius:999px;background:linear-gradient(135deg,#c9d0ff,#8b8cff);color:#07080d;box-shadow:0 12px 28px #0008;cursor:pointer}
.chat-jump:hover{transform:translateY(-1px);box-shadow:0 16px 32px #000a}
.chat-jump svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.chat-older{position:absolute;left:50%;top:9px;z-index:2;transform:translateX(-50%);padding:4px 10px;border:1px solid var(--line);border-radius:999px;background:var(--bg2);color:var(--mut);font-size:11px;cursor:pointer}
.chat-older:hover{color:var(--ac2);border-color:var(--ac)}
.ask{align-items:center;flex-wrap:wrap}
.ask input{flex:1;min-width:180px}
.m{position:relative;width:max-content;max-width:min(78%,560px);min-width:0;overflow-wrap:anywhere}
.m .att{display:block;margin-top:9px;color:inherit;text-decoration:underline;font-size:13px;word-break:break-all}
.m .att-list{display:flex;flex-direction:column;gap:9px;width:100%;margin-top:9px}
.m img.att-img{display:block;width:100%;max-width:380px;max-height:280px;border-radius:14px;object-fit:cover}
.m .att-video{position:relative;width:min(380px,100%);overflow:hidden;border-radius:14px;border:1px solid #ffffff24;background:#05070c}
.m .att-video video{display:block;width:100%;max-height:280px;object-fit:cover;background:#05070c}
.m .video-play{position:absolute;inset:0;margin:auto;width:54px;height:54px;border:0;border-radius:50%;display:grid;place-items:center;background:#07080dc9;color:#fff;box-shadow:0 8px 24px #0008;cursor:pointer}
.m .video-play svg{width:24px;height:24px;fill:currentColor}
.m .video-play[hidden]{display:none}
.m .media-controls{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#07080de8;color:#fff}
.m .media-btn{width:26px;height:26px;border:0;border-radius:50%;display:grid;place-items:center;background:#ffffff1f;color:inherit;cursor:pointer;flex:none}
.m .media-btn:hover{background:#ffffff33}
.m .media-btn svg{width:14px;height:14px;fill:currentColor}
.m .media-btn.off{opacity:.55}
.m .media-track{display:flex;align-items:center;flex:1;min-width:60px;height:18px;cursor:pointer}
.m .media-track input{width:100%;height:4px;accent-color:var(--ac);cursor:pointer}
.m .media-time{font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap;color:#d7d9e8}
.m audio:not([controls]){display:none}
.m .att-voice{display:flex;align-items:center;gap:10px;width:min(320px,100%);min-width:230px;padding:9px 10px;border-radius:14px;border:1px solid currentColor;background:#00000012}
.m.u .att-voice{background:#07080d12}
.m .att-voice .media-btn{background:currentColor;color:var(--bg)}
.m.u .att-voice .media-btn{color:#07080d;background:#07080d}
.m.u .att-voice .media-btn svg{fill:#fff}
.m.u .att-voice .media-track input{accent-color:#07080d}
.m .att-file{display:flex;align-items:center;gap:12px;width:min(320px,100%);padding:10px;border-radius:14px;border:1px solid currentColor;background:#0000000f;color:inherit;text-decoration:none}
.m .file-thumb{width:44px;height:44px;border-radius:12px;display:grid;place-items:center;flex:none;background:var(--file-bg,#5d6380);color:#fff;font:700 10px/1 var(--f1);letter-spacing:.03em;text-transform:uppercase}
.m .file-thumb.zip{--file-bg:linear-gradient(135deg,#a78bfa,#6d28d9)}
.m .file-thumb.sheet{--file-bg:linear-gradient(135deg,#34d399,#047857)}
.m .file-thumb.csv{--file-bg:linear-gradient(135deg,#60a5fa,#1d4ed8)}
.m .file-thumb.pdf{--file-bg:linear-gradient(135deg,#fb7185,#be123c)}
.m .file-thumb.doc{--file-bg:linear-gradient(135deg,#93c5fd,#1e40af)}
.m .file-thumb.generic{--file-bg:linear-gradient(135deg,#c9d0ff,#8b8cff);color:#07080d}
.m .file-info{min-width:0;flex:1}
.m .file-name{display:block;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.m .file-desc{display:block;font-size:11px;opacity:.72}
.m .file-dl{font-size:11px;text-decoration:underline;opacity:.8;white-space:nowrap}
.m .att-defer{width:min(320px,100%);max-width:380px}
.m .att-banner{display:flex;align-items:center;gap:12px;width:100%;min-height:64px;padding:10px;border-radius:14px;border:1px solid #ffffff24;background:linear-gradient(135deg,#ffffff14,#ffffff08);color:inherit;text-decoration:none}
.m.u .att-banner{border-color:#07080d24;background:linear-gradient(135deg,#07080d14,#07080d08)}
.m .att-banner .file-thumb{--file-bg:linear-gradient(135deg,#c9d0ff,#8b8cff);color:#07080d}
.m-meta{display:flex;justify-content:flex-end;gap:8px;margin-top:7px;font-size:11px;opacity:.68}
.m-meta>span:first-child{margin-right:auto}
.m-status{font-size:11px;white-space:nowrap}
.m-del{border:0;background:none;color:inherit;padding:0;display:inline-grid;place-items:center;cursor:pointer;opacity:.72}
.m-del:hover{opacity:1}
.m-del svg{width:13px;height:13px;fill:currentColor}
.day-sep{align-self:center;color:var(--mut);font-size:11px;letter-spacing:.08em;text-transform:uppercase;margin:4px 0}
.m.sys{align-self:center;max-width:92%;background:transparent;border:1px dashed var(--line);color:var(--mut);font-size:12px;text-align:center}
.card .row.on{background:#8b8cff22;box-shadow:inset 3px 0 0 var(--ac)}
.av img{display:block;width:100%;height:100%;border-radius:50%;object-fit:cover}
.chat-contacts{padding:12px!important;overflow-y:auto}
.chat-contact-list .row{border-top:0;padding:10px 0;border-radius:14px}
.chat-contact-list .row:hover{background:#ffffff0d}
.chat-contact-list .row .av{width:48px;height:48px;font-size:15px}
.chat-contact-list .row p{font-size:16px}
.chat-peer-badge{display:flex;justify-content:center;padding:10px 0 2px;flex:none}
.chat-peer-badge .av{width:46px;height:46px}
.chip:disabled,.chat-tool:disabled{opacity:.55;cursor:default;transform:none}
@media(max-width:760px){.m{max-width:min(92%,560px)}.m .att-voice{min-width:200px}}
`;
    document.head.appendChild(style);
  }, []);
}

function MediaControls({ mediaRef, showMute, className }: { mediaRef: RefObject<HTMLMediaElement | null>; showMute: boolean; className: string }) {
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    let active = true;
    const sync = () => {
      if (!active) return;
      setDuration(Number.isFinite(media.duration) ? media.duration : 0);
      setPosition(media.currentTime || 0);
      setPlaying(!media.paused);
      setMuted(media.muted);
    };
    media.addEventListener("timeupdate", sync);
    media.addEventListener("loadedmetadata", sync);
    media.addEventListener("durationchange", sync);
    media.addEventListener("play", sync);
    media.addEventListener("pause", sync);
    media.addEventListener("ended", sync);
    void Promise.resolve().then(sync);
    return () => {
      active = false;
      media.removeEventListener("timeupdate", sync);
      media.removeEventListener("loadedmetadata", sync);
      media.removeEventListener("durationchange", sync);
      media.removeEventListener("play", sync);
      media.removeEventListener("pause", sync);
      media.removeEventListener("ended", sync);
    };
  }, [mediaRef]);

  const toggle = () => {
    const media = mediaRef.current;
    if (!media) return;
    if (media.paused) void media.play().catch(() => {});
    else media.pause();
  };

  return (
    <div className={className}>
      <button type="button" className="media-btn" aria-label={playing ? "Pause" : "Play"} onClick={toggle}>{playing ? <PauseIcon /> : <PlayIcon />}</button>
      <label className="media-track">
        <input
          type="range"
          min="0"
          max="100"
          step="0.1"
          value={duration ? (position / duration) * 100 : 0}
          aria-label="Media position"
          onChange={(event) => {
            const media = mediaRef.current;
            if (!media || !Number.isFinite(media.duration) || !media.duration) return;
            media.currentTime = (Number(event.target.value) / 100) * media.duration;
          }}
        />
      </label>
      <span className="media-time">{formatTime(position)} / {formatTime(duration)}</span>
      {showMute ? (
        <button
          type="button"
          className={`media-btn${muted ? " off" : ""}`}
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={() => {
            const media = mediaRef.current;
            if (!media) return;
            media.muted = !media.muted;
            setMuted(media.muted);
          }}
        >
          {muted ? <MuteIcon /> : <VolumeIcon />}
        </button>
      ) : null}
    </div>
  );
}

function VideoAttachment({ att, role, mediaKey }: { att: ChatAttachment; role: string; mediaKey: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [overlay, setOverlay] = useState(true);
  const url = attachmentUrl(att, role);
  const src = `${url}${url.includes("#") ? "" : "#t=0.1"}`;
  const toggle = () => {
    const media = ref.current;
    if (!media) return;
    if (media.paused) void media.play().catch(() => {});
    else media.pause();
  };
  return (
    <div className="att-video">
      <video
        ref={ref}
        src={src}
        preload="metadata"
        playsInline
        controls={false}
        data-media-key={mediaKey}
        aria-label={att.name}
        onClick={toggle}
        onPlay={() => setOverlay(false)}
        onPause={() => setOverlay((ref.current?.currentTime || 0) <= 0)}
        onEnded={() => setOverlay(true)}
      />
      <button type="button" className="video-play" hidden={!overlay} aria-label="Play video" onClick={toggle}><PlayIcon /></button>
      <MediaControls mediaRef={ref} showMute className="media-controls" />
    </div>
  );
}

function AudioAttachment({ att, role, mediaKey }: { att: ChatAttachment; role: string; mediaKey: string }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  return (
    <>
      <MediaControls mediaRef={ref} showMute={false} className="att-voice" />
      <audio ref={ref} preload="metadata" src={attachmentUrl(att, role)} data-media-key={mediaKey} aria-label={att.name || "Voice note"} />
    </>
  );
}

function FileAttachment({ att, role }: { att: ChatAttachment; role: string }) {
  const url = attachmentUrl(att, role);
  const kind = fileKind(att.name, att.type);
  const size = formatBytes(att.size);
  return (
    <a className="att-file" href={url} target="_blank" rel="noopener" download={att.name || ""}>
      <span className={`file-thumb ${kind.cls}`}>{kind.ext}</span>
      <span className="file-info">
        <span className="file-name">{att.name || "Attachment"}</span>
        <span className="file-desc">{size ? `${kind.label} · ${size}` : kind.label}</span>
      </span>
      <span className="file-dl">Open</span>
    </a>
  );
}

function AttachmentBanner({ att }: { att: ChatAttachment }) {
  const kind = fileKind(att.name, att.type);
  const size = formatBytes(att.size);
  return (
    <div className="att-banner">
      <span className={`file-thumb ${kind.cls}`}>{kind.ext}</span>
      <span className="file-info">
        <span className="file-name">{att.name || "Attachment"}</span>
        <span className="file-desc">{size ? `${kind.label} · ${size}` : kind.label}</span>
      </span>
    </div>
  );
}

function DeferredAttachment({ att, children }: { att: ChatAttachment; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (active) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setActive(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setActive(true);
        observer.disconnect();
      }
    }, { rootMargin: "320px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [active]);
  return <div ref={ref} className="att-defer">{active ? children : <AttachmentBanner att={att} />}</div>;
}

function AttachmentView({ att, role, mediaKey, deferred = false }: { att: ChatAttachment; role: string; mediaKey: string; deferred?: boolean }) {
  const type = String(att.type || "");
  let view: ReactNode;
  if (type.startsWith("image/")) view = <img className="att-img" src={attachmentUrl(att, role)} alt={att.name || "Image"} loading="lazy" decoding="async" />;
  else if (type.startsWith("video/")) view = <VideoAttachment att={att} role={role} mediaKey={mediaKey} />;
  else if (type.startsWith("audio/")) view = <AudioAttachment att={att} role={role} mediaKey={mediaKey} />;
  else view = <FileAttachment att={att} role={role} />;
  return deferred ? <DeferredAttachment att={att}>{view}</DeferredAttachment> : view;
}

type RenderItem =
  | { type: "day"; key: string; label: string }
  | { type: "msg"; key: string; id: string; message: ChatMessage };

function MessagesView({ messages, role, greeting, emptyText, onDelete }: { messages: ChatMessage[]; role: string; greeting: ReactNode; emptyText: string; onDelete: (id: string) => void }) {
  if (!messages.length) {
    if (greeting) return <div className="m">{greeting}</div>;
    return emptyText ? <div className="empty">{emptyText}</div> : null;
  }
  const items: RenderItem[] = [];
  let previousDay = "";
  messages.forEach((message, index) => {
    const day = dayLabel(message.sentAt);
    if (day && day !== previousDay) {
      items.push({ type: "day", key: `day-${day}-${index}`, label: day });
      previousDay = day;
    }
    const id = message.id || `local-${message.sentAt || ""}`;
    items.push({ type: "msg", key: id || `msg-${index}`, id, message });
  });
  return (
    <>
      {items.map((item) => item.type === "day" ? (
        <div key={item.key} className="day-sep">{item.label}</div>
      ) : (
        <div key={item.key} className={`m${item.message.mine ? " u" : ""}${item.message.senderRole === "system" ? " sys" : ""}`} data-id={item.id}>
          {item.message.senderRole === "ai" ? (
            <div className="eyebrow" style={{ fontSize: 10, marginBottom: 4 }}>
              {String(item.message.senderName || "Legal AI")}
            </div>
          ) : null}
          <div>{item.message.text || (item.message.attachments?.length ? "Attachment" : "")}</div>
          {item.message.attachments?.length ? (
            <div className="att-list">
              {item.message.attachments.map((attachment, index) => (
                <AttachmentView key={`${item.id}-attachment-${index}`} att={attachment} role={role} mediaKey={`${item.id}-${attachment.id || index}`} deferred={isOldMessage(item.message)} />
              ))}
            </div>
          ) : null}
          <div className="m-meta">
            <span>{timeLabel(item.message.sentAt)}</span>
            <span className="m-status">{statusLabel(item.message)}</span>
            {item.message.mine && item.message.id && !String(item.message.id).startsWith("local-") ? (
              <button
                type="button"
                className="m-del"
                data-del-id={String(item.message.id)}
                title="Delete message"
                aria-label="Delete message"
                onClick={() => onDelete(String(item.message.id))}
              >
                <TrashIcon />
              </button>
            ) : null}
          </div>
        </div>
      ))}
    </>
  );
}

export function ChatPanel({ kind, user, initialPeerId }: Props) {
  useChatStyles();

  const [role, setRole] = useState(startingRole);
  const roleRef = useRef(role);
  const profileRef = useRef<SessionUser | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const conversationIdsRef = useRef<{ ai: string | null; p2p: string | null }>({ ai: null, p2p: null });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState({ ai: false, p2p: false });
  const [peers, setPeers] = useState<ChatPeer[]>([]);
  const [peersLoading, setPeersLoading] = useState(true);
  const [peer, setPeer] = useState<ChatPeer | null>(null);
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [recording, setRecording] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);

  const msgsRef = useRef<HTMLDivElement | null>(null);
  const hasOlderRef = useRef(false);
  const olderLoadingRef = useRef(false);
  const olderIdsRef = useRef<Set<string>>(new Set());
  const prependAnchorRef = useRef<{ scrollTop: number; scrollHeight: number } | null>(null);
  const loadOlderRef = useRef<() => void>(() => {});
  const loadedConversationRef = useRef<string | null>(null);
  const stickToBottomRef = useRef(true);
  const forceScrollRef = useRef(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const pollRef = useRef<number | null>(null);
  const activeConversationRef = useRef<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const filesRef = useRef<{ ai: ChatAttachment[]; p2p: ChatAttachment[] }>({ ai: [], p2p: [] });
  const voiceRef = useRef<{ ai: VoiceNote | null; p2p: VoiceNote | null }>({ ai: null, p2p: null });
  const bootstrapKeyRef = useRef("");
  const initialPeerIdRef = useRef(initialPeerId);
  const fallbackTimerRef = useRef<number | null>(null);

  const request = useCallback(async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const url = `${path}${path.includes("?") ? "&" : "?"}role=${encodeURIComponent(roleRef.current)}`;
    try {
      return await fetchJson<T>(url, { ...init, credentials: "same-origin" });
    } catch (error) {
      const statusCode = (error as Error & { status?: number }).status;
      if (statusCode === 401) window.location.replace("/login");
      throw error;
    }
  }, []);

  const api = useCallback(<T,>(path: string, init?: RequestInit): Promise<T> => request<T>(path, {
    ...init,
    headers: { "Content-Type": "application/json", "x-chat-role": roleRef.current, ...(init?.headers || {}) },
  }), [request]);

  const upload = useCallback(<T,>(path: string, body: FormData): Promise<T> => request<T>(path, {
    method: "POST",
    body,
    headers: { "x-chat-role": roleRef.current },
  }), [request]);

  const setOlderAvailability = useCallback((value: boolean) => {
    hasOlderRef.current = value;
    setHasOlder(value);
  }, []);

  const syncScrollState = useCallback(() => {
    const container = msgsRef.current;
    if (!container) return;
    const distance = Math.max(0, container.scrollHeight - container.scrollTop - container.clientHeight);
    const scrollable = container.scrollHeight - container.clientHeight > 160;
    stickToBottomRef.current = distance <= 80;
    setShowLatest(scrollable && distance > 160);
    if (hasOlderRef.current && !olderLoadingRef.current && container.scrollTop <= 64) loadOlderRef.current();
  }, []);

  const scrollToLatest = useCallback(() => {
    const container = msgsRef.current;
    if (!container) return;
    stickToBottomRef.current = true;
    forceScrollRef.current = false;
    container.scrollTop = container.scrollHeight;
    setShowLatest(false);
  }, []);

  const prepareOutgoingScroll = useCallback(() => {
    stickToBottomRef.current = true;
    forceScrollRef.current = true;
    setShowLatest(false);
  }, []);

  const ensureConversation = useCallback(async (targetPeer?: ChatPeer | null) => {
    const cached = conversationIdsRef.current[kind];
    if (cached) return cached;
    const chosen = targetPeer ?? peer;
    if (kind === "p2p" && !chosen?.id) throw new Error("Choose a contact first");
    const listed = await api<{ conversations?: Conversation[] }>("/api/chat/conversations");
    const conversations = listed.conversations || [];
    const match = conversations.find((conversation) => kind === "ai" ? conversation.kind === "ai" : conversation.peerId === chosen?.id);
    if (match?.id) {
      conversationIdsRef.current[kind] = match.id;
      setConversationId(match.id);
      return match.id;
    }
    const payload = kind === "ai" ? { kind: "ai" } : { kind: "p2p", peerId: chosen?.id };
    const created = await api<{ conversation: Conversation }>("/api/chat/conversations", { method: "POST", body: JSON.stringify(payload) });
    const id = created.conversation.id;
    conversationIdsRef.current[kind] = id;
    setConversationId(id);
    return id;
  }, [api, kind, peer]);

  const loadMessages = useCallback(async (conversation: string, silent = false, fresh = false) => {
    try {
      if (loadedConversationRef.current !== conversation) {
        loadedConversationRef.current = conversation;
        olderIdsRef.current = new Set();
        olderLoadingRef.current = false;
        prependAnchorRef.current = null;
        setOlderAvailability(false);
      }
      const data = await api<{ messages?: ChatMessage[]; hasMore?: boolean }>(`/api/chat/messages?conversationId=${encodeURIComponent(conversation)}${fresh ? "&fresh=1" : ""}`);
      if (loadedConversationRef.current !== conversation) return;
      const incoming = data.messages || [];
      setMessages((previous) => {
        const retained = previous.filter((item) => item.id && olderIdsRef.current.has(String(item.id)));
        return mergeMessages(retained, incoming);
      });
      setOlderAvailability(Boolean(data.hasMore ?? incoming.length >= 300));
      setLoaded((previous) => ({ ...previous, [kind]: true }));
      if (!silent) setStatus("Connected");
    } catch (error) {
      if (!silent) setStatus(errorMessage(error));
    }
  }, [api, kind, setOlderAvailability]);

  const loadOlderMessages = useCallback(async () => {
    if (olderLoadingRef.current || !hasOlderRef.current || !conversationId) return;
    const oldestTime = messageTime(messages[0]);
    if (!oldestTime) return;
    const container = msgsRef.current;
    if (container) prependAnchorRef.current = { scrollTop: container.scrollTop, scrollHeight: container.scrollHeight };
    olderLoadingRef.current = true;
    stickToBottomRef.current = false;
    forceScrollRef.current = false;
    try {
      const data = await api<{ messages?: ChatMessage[]; hasMore?: boolean }>(
        `/api/chat/messages?conversationId=${encodeURIComponent(conversationId)}&before=${encodeURIComponent(new Date(oldestTime).toISOString())}&limit=100`
      );
      const incoming = (data.messages || []).filter((item) => item.id && !olderIdsRef.current.has(String(item.id)));
      if (incoming.length) {
        incoming.forEach((item) => olderIdsRef.current.add(String(item.id)));
        setMessages((previous) => mergeMessages(incoming, previous));
      }
      setOlderAvailability(Boolean(data.hasMore ?? incoming.length >= 100));
    } catch {
      setOlderAvailability(true);
    } finally {
      olderLoadingRef.current = false;
    }
  }, [api, conversationId, messages, setOlderAvailability]);

  useEffect(() => {
    loadOlderRef.current = () => { void loadOlderMessages(); };
  }, [loadOlderMessages]);

  const resetOlderState = useCallback(() => {
    olderIdsRef.current = new Set();
    olderLoadingRef.current = false;
    prependAnchorRef.current = null;
    setOlderAvailability(false);
  }, [setOlderAvailability]);

  const appendMessage = useCallback((message: ChatMessage) => {
    setMessages((previous) => {
      const index = previous.findIndex((item) => item.id === message.id);
      if (index >= 0) {
        const next = previous.slice();
        next[index] = message;
        return next;
      }
      return previous.concat(message);
    });
  }, []);

  const appendNote = useCallback((note: string) => {
    appendMessage({
      id: `note-${Date.now()}-${Math.random()}`,
      text: note,
      mine: false,
      status: "sent",
      senderRole: "system",
      sentAt: new Date().toISOString(),
      attachments: [],
    });
  }, [appendMessage]);

  const resetFileInput = useCallback(() => {
    if (fileRef.current) fileRef.current.value = "";
  }, []);

  const selectPeer = useCallback(async (chosen: ChatPeer) => {
    setPeer(chosen);
    stickToBottomRef.current = true;
    setShowLatest(false);
    resetOlderState();
    conversationIdsRef.current.p2p = null;
    setConversationId(null);
    setMessages([]);
    try {
      const conversation = await ensureConversation(chosen);
      await loadMessages(conversation);
    } catch (error) {
      setStatus(errorMessage(error));
    }
  }, [ensureConversation, loadMessages, resetOlderState]);

  const uploadFiles = useCallback(async (files: File[], purpose: "attachment" | "audio") => {
    const selected = files.filter((file) => file && file.size > 0);
    if (!selected.length) return [] as ChatAttachment[];
    try {
      const conversation = await ensureConversation();
      setStatus("Uploading…");
      const form = new FormData();
      form.append("conversationId", conversation);
      form.append("purpose", purpose);
      selected.forEach((file) => form.append("files", file, file.name));
      const data = await upload<{ files?: ChatAttachment[]; error?: string }>("/api/chat/upload", form);
      const uploaded = data.files || [];
      filesRef.current[kind] = filesRef.current[kind].concat(uploaded);
      setStatus(`${uploaded.length} file ready`);
      resetFileInput();
      return uploaded;
    } catch (error) {
      setStatus(errorMessage(error));
      return [] as ChatAttachment[];
    }
  }, [ensureConversation, upload, kind, resetFileInput]);

  const localFallback = useCallback((value: string) => {
    appendMessage({
      id: `local-${Date.now()}`,
      text: value || "Attachment",
      mine: true,
      status: "sent",
      senderRole: "client",
      sentAt: new Date().toISOString(),
      attachments: [],
    });
    if (fallbackTimerRef.current !== null) window.clearTimeout(fallbackTimerRef.current);
    fallbackTimerRef.current = window.setTimeout(() => appendNote(fallbackText()), 600);
    setStatus("Backend unavailable; showing local guidance");
  }, [appendMessage, appendNote]);

  const sendAi = useCallback(async (value: string) => {
    const valueText = String(value || "").trim();
    const attachmentIds = filesRef.current.ai.map((file) => file.id).filter((id): id is string => Boolean(id));
    const voiceFile = voiceRef.current.ai;
    const voiceFileId = voiceFile?.id || null;
    if (voiceFileId && !attachmentIds.includes(voiceFileId)) attachmentIds.push(voiceFileId);
    if (!valueText && !attachmentIds.length) return;
    prepareOutgoingScroll();
    setStatus("Sending…");
    try {
      const conversation = await ensureConversation();
      await api<ChatMessage>("/api/chat/messages/send", {
        method: "POST",
        body: JSON.stringify({
          conversationId: conversation,
          text: valueText,
          attachmentIds,
          clientMessageId: nextClientMessageId(),
          messageType: voiceFileId ? "audio" : attachmentIds.length ? "file" : "text",
          recordedAt: voiceFile?.recordedAt || null,
          source: "ai-chat",
        }),
      }).then((message) => appendMessage(message));
      filesRef.current.ai = [];
      voiceRef.current.ai = null;
      resetFileInput();
      setStatus("Thinking…");
      const result = await api<{ replyMessage?: ChatMessage; reply?: string; transcribedText?: string; usedAI?: boolean; error?: string; notices?: string[] }>("/api/chat/ai", {
        method: "POST",
        body: JSON.stringify({ conversationId: conversation, text: valueText, attachmentIds, voiceFileId }),
      });
      if (result.replyMessage) appendMessage(result.replyMessage);
      if (result.transcribedText) appendNote(`Voice note: ${result.transcribedText}`);
      if (result.notices?.length) appendNote(`Not processed: ${result.notices.join(" ")}`);
      setStatus(result.usedAI ? "Answered with AI" : result.error ? "AI unavailable" : "AI response saved");
    } catch {
      localFallback(valueText);
    }
  }, [ensureConversation, api, appendMessage, appendNote, resetFileInput, localFallback, prepareOutgoingScroll]);

  const sendP2P = useCallback(async (value: string) => {
    const valueText = String(value || "").trim();
    const attachmentIds = filesRef.current.p2p.map((file) => file.id).filter((id): id is string => Boolean(id));
    const voiceFile = voiceRef.current.p2p;
    if (voiceFile && !attachmentIds.includes(voiceFile.id)) attachmentIds.push(voiceFile.id);
    if (!valueText && !attachmentIds.length) return;
    prepareOutgoingScroll();
    setStatus("Sending…");
    try {
      const conversation = await ensureConversation();
      const messageType = voiceFile && !valueText ? "audio" : attachmentIds.length ? "file" : "text";
      const message = await api<ChatMessage & { aiReplyMessage?: ChatMessage }>("/api/chat/messages/send", {
        method: "POST",
        body: JSON.stringify({
          conversationId: conversation,
          text: valueText,
          attachmentIds,
          clientMessageId: nextClientMessageId(),
          messageType,
          recordedAt: voiceFile?.recordedAt || null,
          source: "dashboard-messages",
        }),
      });
      appendMessage(message);
      if (message.aiReplyMessage) appendMessage(message.aiReplyMessage);
      filesRef.current.p2p = [];
      voiceRef.current.p2p = null;
      resetFileInput();
      setStatus("Delivered");
    } catch (error) {
      setStatus(errorMessage(error, "Message not sent"));
    }
  }, [ensureConversation, api, appendMessage, resetFileInput, prepareOutgoingScroll]);

  const toggleRecording = useCallback(async () => {
    const active = recRef.current;
    if (active && active.state !== "inactive") {
      active.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setStatus("Voice recording is not supported in this browser");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recRef.current = recorder;
      chunksRef.current = [];
      setRecording(true);
      setStatus("Recording…");
      recorder.ondataavailable = (event) => { if (event.data && event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        void (async () => {
          stream.getTracks().forEach((track) => track.stop());
          setRecording(false);
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
          chunksRef.current = [];
          if (!blob.size) {
            setStatus("No voice note captured");
            return;
          }
          const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type || "audio/webm" });
          const transfer = new DataTransfer();
          transfer.items.add(file);
          const uploaded = await uploadFiles(Array.from(transfer.files), "audio");
          if (!uploaded.length) return;
          voiceRef.current[kind] = { id: uploaded[0].id || "", recordedAt: new Date().toISOString(), name: uploaded[0].name };
          setStatus(kind === "ai" ? "Voice note ready. Press Send." : "Sending voice note…");
          if (kind === "p2p") await sendP2P("");
        })();
      };
      recorder.start();
    } catch {
      setStatus("Microphone access was denied");
    }
  }, [kind, uploadFiles, sendP2P]);

  const onDelete = useCallback(async (id: string) => {
    const conversation = kind === "ai" ? conversationIdsRef.current.ai : conversationIdsRef.current.p2p;
    if (!conversation || !id) return;
    if (!window.confirm("Delete this message?")) return;
    setStatus("Deleting…");
    try {
      await api(`/api/chat/messages/${encodeURIComponent(id)}?conversationId=${encodeURIComponent(conversation)}`, { method: "DELETE" });
      setMessages((previous) => previous.filter((message) => message.id !== id));
      setStatus("Message deleted");
    } catch (error) {
      setStatus(errorMessage(error));
    }
  }, [api, kind]);

  const onSend = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text;
    setText("");
    if (kind === "ai") void sendAi(value);
    else void sendP2P(value);
  }, [text, kind, sendAi, sendP2P]);

  const onFileChange = useCallback((files: FileList | null) => {
    void uploadFiles(Array.from(files || []), "attachment");
  }, [uploadFiles]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const data = await api<{ profile?: SessionUser }>("/api/chat/context");
        if (!active) return;
        const profile = data.profile || null;
        profileRef.current = profile;
        const role = profile?.role;
        if (typeof role === "string" && role) {
          roleRef.current = role;
          setRole(role);
        }
      } catch (error) {
        if (active) setStatus(errorMessage(error));
      } finally {
        if (active) setProfileReady(true);
      }
    })();
    return () => { active = false; };
  }, [api]);

  useEffect(() => {
    initialPeerIdRef.current = initialPeerId;
  }, [initialPeerId]);

  useLayoutEffect(() => {
    const container = msgsRef.current;
    const anchor = prependAnchorRef.current;
    if (!container || !anchor) return;
    const delta = container.scrollHeight - anchor.scrollHeight;
    container.scrollTop = Math.max(0, anchor.scrollTop + delta);
    prependAnchorRef.current = null;
    syncScrollState();
  }, [messages, syncScrollState]);

  useEffect(() => {
    const container = msgsRef.current;
    if (!container) return;
    if (stickToBottomRef.current || forceScrollRef.current) {
      container.scrollTop = container.scrollHeight;
      stickToBottomRef.current = true;
      forceScrollRef.current = false;
      setShowLatest(false);
      return;
    }
    syncScrollState();
  }, [messages, syncScrollState]);

  useEffect(() => {
    if (!conversationId) return;
    eventSourceRef.current?.close();
    if (pollRef.current !== null) window.clearInterval(pollRef.current);
    activeConversationRef.current = conversationId;
    const source = new EventSource(`/api/chat/stream?conversationId=${encodeURIComponent(conversationId)}&role=${encodeURIComponent(roleRef.current)}`);
    eventSourceRef.current = source;
    const expectedRoute = kind === "ai" ? "chat" : "messages";
    pollRef.current = window.setInterval(() => {
      const route = window.location.hash.slice(1) || "dashboard";
      if (activeConversationRef.current !== conversationId || route !== expectedRoute) return;
      void loadMessages(conversationId, true);
    }, 5000);

    source.addEventListener("refresh", () => {
      if (activeConversationRef.current === conversationId) void loadMessages(conversationId, true, true);
    });
    source.addEventListener("message_new", (event) => {
      try {
        const parsed: unknown = JSON.parse((event as MessageEvent).data);
        const message = parsed as ChatMessage;
        if (message.conversationId !== conversationId) return;
        appendMessage({ ...message, mine: message.senderId === profileRef.current?.id });
      } catch {}
    });
    source.addEventListener("message_read", () => {
      setMessages((previous) => previous.map((message) => message.mine ? { ...message, status: "read" } : message));
    });
    source.addEventListener("messages_deleted", (event) => {
      try {
        const parsed: unknown = JSON.parse((event as MessageEvent).data);
        const ids = (parsed as { ids?: string[] }).ids || [];
        setMessages((previous) => previous.filter((message) => !ids.includes(String(message.id || ""))));
      } catch {}
    });
    source.addEventListener("chat_cleared", (event) => {
      try {
        const parsed: unknown = JSON.parse((event as MessageEvent).data);
        const payload = parsed as { profileId?: string };
        if (payload.profileId === profileRef.current?.id) return;
        setMessages([]);
      } catch {}
    });
    source.addEventListener("notification", (event) => {
      try {
        const parsed: unknown = JSON.parse((event as MessageEvent).data);
        const payload = parsed as { body?: string };
        const badge = document.querySelector("#side a.nv[href='#messages'] .bd");
        if (badge) badge.textContent = String(Number(badge.textContent || 0) + 1);
        if (payload.body) appendNote(`New: ${payload.body}`);
      } catch {}
    });

    return () => {
      source.close();
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      if (activeConversationRef.current === conversationId) activeConversationRef.current = null;
      if (eventSourceRef.current === source) eventSourceRef.current = null;
    };
  }, [conversationId, kind, loadMessages, appendMessage, appendNote]);

  useEffect(() => {
    if (!profileReady) {
      bootstrapKeyRef.current = "";
      return;
    }
    if (bootstrapKeyRef.current === kind) return;
    bootstrapKeyRef.current = kind;
    void (async () => {
      try {
        if (kind === "ai") {
          const conversation = await ensureConversation();
          await loadMessages(conversation);
          return;
        }
        const data = await api<{ peers?: ChatPeer[] }>("/api/chat/peers");
        const list = data.peers || [];
        setPeers(list);
        setPeersLoading(false);
        const requested = initialPeerIdRef.current || new URLSearchParams(window.location.search).get("peer") || "";
        const chosen = list.find((item) => item.id === requested) || list[0] || null;
        if (!chosen) {
          setStatus("No contacts available yet");
          return;
        }
        await selectPeer(chosen);
      } catch (error) {
        setStatus(errorMessage(error));
      }
    })();
  }, [profileReady, kind, api, ensureConversation, loadMessages, selectPeer]);

  useEffect(() => () => {
    if (fallbackTimerRef.current !== null) window.clearTimeout(fallbackTimerRef.current);
  }, []);

  const greetingName = firstName(user?.name, user?.email);
  const greeting = kind === "ai" ? (
    <>Hi <span data-user-first>{greetingName}</span>, describe your situation and I&apos;ll explain your options and, if you&apos;d like, match you with a verified lawyer.</>
  ) : null;
  const emptyText = loaded[kind] ? (kind === "ai" ? "Ask a question to start your AI conversation." : "No messages yet. Send the first message.") : "";
  const messageView = (
    <MessagesView
      messages={messages}
      role={role}
      greeting={kind === "ai" && !loaded.ai ? greeting : null}
      emptyText={emptyText}
      onDelete={(id) => void onDelete(id)}
    />
  );
  const tools = (
    <span className="chat-tools">
      <label className="chat-tool" title="Attach files" aria-label="Attach files">
        <AttachIcon />
        <span className="chat-tool-label">Attach</span>
        <input ref={fileRef} type="file" multiple hidden onChange={(event) => onFileChange(event.target.files)} />
      </label>
      <button
        type="button"
        className={`chat-tool mic${recording ? " recording" : ""}`}
        title={recording ? "Stop recording" : "Record voice note"}
        aria-label={recording ? "Stop recording" : "Record voice note"}
        onClick={() => void toggleRecording()}
      >
        {recording ? <StopIcon /> : <VoiceIcon />}
        <span className="chat-tool-label">{recording ? "Stop" : "Voice"}</span>
      </button>
    </span>
  );
  const jumpToLatest = showLatest ? (
    <button type="button" className="chat-jump" title="Jump to latest message" aria-label="Jump to latest message" onClick={scrollToLatest}>
      <LatestIcon />
    </button>
  ) : null;

  if (kind === "p2p") {
    return (
      <div className="grid g2" style={{ gridTemplateColumns: "300px 1fr" }}>
        <Card className="chat-contacts">
          <div id="chat-rows" className="chat-contact-list">
            {peersLoading ? (
              <div className="row"><div className="g"><p>Loading contacts…</p></div></div>
            ) : peers.length ? peers.map((item) => {
              const image = item.image || item.avatarUrl;
              return (
                <div
                  key={item.id}
                  className={`row${peer?.id === item.id ? " on" : ""}`}
                  data-chat-peer={item.id}
                  style={{ cursor: "pointer" }}
                  role="button"
                  tabIndex={0}
                  onClick={() => void selectPeer(item)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      void selectPeer(item);
                    }
                  }}
                >
                  <span className="av">{image ? <img src={image} alt="" /> : initials(item.name)}</span>
                  <div className="g"><p>{item.name}</p></div>
                </div>
              );
            }) : (
              <div className="row"><div className="g"><p>No contacts available yet.</p></div></div>
            )}
          </div>
        </Card>
        <div className="card chat" style={{ height: "auto", minHeight: 380 }}>
          {peer ? <div className="chat-peer-badge"><span className="av">{peer.image || peer.avatarUrl ? <img src={peer.image || peer.avatarUrl} alt="" /> : initials(peer.name)}</span></div> : null}
          <div className="msgs" ref={msgsRef} onScroll={syncScrollState}>{messageView}</div>
          {hasOlder ? <button type="button" className="chat-older" onClick={() => loadOlderRef.current()}>Earlier</button> : null}
          {jumpToLatest}
          <form className="ask" onSubmit={onSend}>
            {tools}
            <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Write a message or type @ai to summon Legal AI…" aria-label="Message" />
            <button className="btn p">Send</button>
          </form>
          <div className="chat-status">{status}</div>
        </div>
      </div>
    );
  }

  return (
    <Card className="chat">
      <div className="msgs" id="msgs" ref={msgsRef} onScroll={syncScrollState}>{messageView}</div>
      {hasOlder ? <button type="button" className="chat-older" onClick={() => loadOlderRef.current()}>Earlier</button> : null}
      {jumpToLatest}
      <div className="chips">
        {["Can my landlord raise rent mid-lease?", "What documents do I need for custody?", "How do I register a company?"].map((suggestion) => (
          <button key={suggestion} type="button" className="chip" onClick={() => void sendAi(suggestion)}>{suggestion}</button>
        ))}
      </div>
      <form className="ask" onSubmit={onSend}>
        {tools}
        <input id="q" value={text} onChange={(event) => setText(event.target.value)} placeholder="Ask any legal question…" aria-label="Ask" />
        <button className="btn p">Send</button>
      </form>
      <div className="chat-status">{status}</div>
    </Card>
  );
}
