"use client";

import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { sanitizeHtml } from "./sanitize";

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
};

function Tool({ label, title, onMouseDown, onClick }: { label: string; title: string; onMouseDown: () => void; onClick: () => void }) {
  return (
    <button className="rte-tool" type="button" title={title} aria-label={title} onMouseDown={onMouseDown} onClick={onClick}>
      {label}
    </button>
  );
}

export function RichTextEditor({ value, onChange, placeholder, ariaLabel }: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && editor.innerHTML !== value) editor.innerHTML = value;
  }, [value]);

  const emit = () => {
    const editor = editorRef.current;
    if (!editor) return;
    onChange(sanitizeHtml(editor.innerHTML));
    if (editor.scrollHeight > editor.offsetHeight) editor.style.height = `${editor.scrollHeight}px`;
  };

  const run = (command: string, argument?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, argument);
    emit();
  };

  const keepSelection = () => { if (editorRef.current) editorRef.current.focus(); };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const html = event.clipboardData.getData("text/html");
    if (!html) return;
    event.preventDefault();
    document.execCommand("insertHTML", false, sanitizeHtml(html));
    emit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    const key = event.key.toLowerCase();
    if (key === "b") { event.preventDefault(); run("bold"); }
    else if (key === "i") { event.preventDefault(); run("italic"); }
    else if (key === "u") { event.preventDefault(); run("underline"); }
    else if (key === "s") { event.preventDefault(); run("strikeThrough"); }
    else if (key === "k") {
      event.preventDefault();
      const url = window.prompt("Link URL");
      if (url) run("createLink", url);
    } else if (key === "z") { event.preventDefault(); run(event.shiftKey ? "redo" : "undo"); }
    else if (key === "y") { event.preventDefault(); run("redo"); }
  };

  return (
    <div className="rte-wrap">
      <div className="rte-tools" role="toolbar" aria-label="Text formatting">
        <Tool label="B" title="Bold (Ctrl+B)" onMouseDown={keepSelection} onClick={() => run("bold")} />
        <Tool label="I" title="Italic (Ctrl+I)" onMouseDown={keepSelection} onClick={() => run("italic")} />
        <Tool label="U" title="Underline (Ctrl+U)" onMouseDown={keepSelection} onClick={() => run("underline")} />
        <Tool label="S" title="Strikethrough (Ctrl+S)" onMouseDown={keepSelection} onClick={() => run("strikeThrough")} />
        <Tool label="•" title="Bullet list" onMouseDown={keepSelection} onClick={() => run("insertUnorderedList")} />
        <Tool label="1." title="Numbered list" onMouseDown={keepSelection} onClick={() => run("insertOrderedList")} />
        <Tool label="↗" title="Insert link (Ctrl+K)" onMouseDown={keepSelection} onClick={() => { const url = window.prompt("Link URL"); if (url) run("createLink", url); }} />
        <Tool label="⌫" title="Clear formatting" onMouseDown={keepSelection} onClick={() => run("removeFormat")} />
        <Tool label="↶" title="Undo (Ctrl+Z)" onMouseDown={keepSelection} onClick={() => run("undo")} />
        <Tool label="↷" title="Redo (Ctrl+Y)" onMouseDown={keepSelection} onClick={() => run("redo")} />
      </div>
      <div
        ref={editorRef}
        className="rte-editor"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder || ""}
        onInput={emit}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
        onBlur={emit}
      />
    </div>
  );
}
