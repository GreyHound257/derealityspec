"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Bold,
  Code2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  RemoveFormatting,
  Underline,
} from "lucide-react";
import { sanitizeHtmlClient } from "@/lib/sanitize";

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  variables?: { token: string; label?: string }[];
  allowSourceToggle?: boolean;
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder = "Write your message here...",
  minHeightClass = "min-h-[160px]",
  variables,
  allowSourceToggle = true,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [sourceMode, setSourceMode] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [focused, setFocused] = useState(false);

  // Sync external resets or initial template values without resetting active caret
  useEffect(() => {
    const el = editorRef.current;
    if (!el || sourceMode) return;
    const isEmptyReset = !value && el.innerHTML !== "";
    if ((!focused || isEmptyReset) && el.innerHTML !== value) {
      el.innerHTML = value || "";
    }
  }, [value, focused, sourceMode]);

  const emitCleaned = () => {
    const el = editorRef.current;
    if (!el) return;
    const text = (el.textContent || "").trim();
    const raw = el.innerHTML;
    if (!text && !/<img|<hr|<ul|<ol/i.test(raw)) {
      onChange("");
      return;
    }
    onChange(raw);
  };

  const execCmd = (cmd: string, cmdArg?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false, cmdArg);
    emitCleaned();
  };

  const handleOpenLink = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
    setLinkUrl("https://");
    setLinkOpen((prev) => !prev);
  };

  const handleApplyLink = () => {
    const cleanUrl = linkUrl.trim();
    if (!/^https?:\/\/|^mailto:|^tel:|^\//i.test(cleanUrl)) {
      setLinkOpen(false);
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (savedRangeRef.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
    document.execCommand("createLink", false, cleanUrl);
    setLinkOpen(false);
    savedRangeRef.current = null;
    emitCleaned();
  };

  const insertVariable = (token: string) => {
    if (sourceMode) {
      onChange(`${value || ""}${token}`);
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand("insertText", false, token);
    emitCleaned();
  };

  const handleBlur = () => {
    setFocused(false);
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeHtmlClient(el.innerHTML);
    if (sanitized !== el.innerHTML) {
      el.innerHTML = sanitized;
    }
    const plain = (el.textContent || "").trim();
    onChange(plain || /<img|<hr/i.test(sanitized) ? sanitized : "");
  };

  const isBlank =
    !value ||
    value
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .trim().length === 0;

  return (
    <div className="border border-border-light rounded-lg overflow-hidden bg-canvas focus-within:ring-2 focus-within:ring-purple-brand/25 focus-within:border-purple-brand">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1 px-2.5 py-1.5 bg-canvas-subtle border-b border-border-light">
        <div className="flex flex-wrap items-center gap-0.5">
          <ToolbarBtn
            disabled={sourceMode}
            title="Bold"
            onClick={() => execCmd("bold")}
          >
            <Bold size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            disabled={sourceMode}
            title="Italic"
            onClick={() => execCmd("italic")}
          >
            <Italic size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            disabled={sourceMode}
            title="Underline"
            onClick={() => execCmd("underline")}
          >
            <Underline size={14} />
          </ToolbarBtn>
          <span className="w-px h-4 bg-border-light mx-1" />
          <ToolbarBtn
            disabled={sourceMode}
            title="Section Heading"
            onClick={() => execCmd("formatBlock", "<h3>")}
          >
            <Heading3 size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            disabled={sourceMode}
            title="Bullet List"
            onClick={() => execCmd("insertUnorderedList")}
          >
            <List size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            disabled={sourceMode}
            title="Numbered List"
            onClick={() => execCmd("insertOrderedList")}
          >
            <ListOrdered size={14} />
          </ToolbarBtn>
          <span className="w-px h-4 bg-border-light mx-1" />
          <ToolbarBtn
            disabled={sourceMode}
            title="Insert Link"
            active={linkOpen}
            onClick={handleOpenLink}
          >
            <Link2 size={14} />
          </ToolbarBtn>
          <ToolbarBtn
            disabled={sourceMode}
            title="Clear Formatting"
            onClick={() => {
              execCmd("removeFormat");
              execCmd("formatBlock", "<p>");
            }}
          >
            <RemoveFormatting size={14} />
          </ToolbarBtn>
        </div>

        {allowSourceToggle && (
          <button
            type="button"
            onClick={() => {
              const next = !sourceMode;
              if (!next && editorRef.current) {
                editorRef.current.innerHTML = sanitizeHtmlClient(value);
              } else {
                onChange(sanitizeHtmlClient(value));
              }
              setSourceMode(next);
            }}
            title="Switch between Visual formatting and raw HTML"
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded font-medium transition ${
              sourceMode
                ? "bg-purple-brand text-white"
                : "text-charcoal-muted hover:bg-canvas hover:text-charcoal"
            }`}
          >
            <Code2 size={12} />
            {sourceMode ? "Visual View" : "HTML"}
          </button>
        )}
      </div>

      {/* Inline Link Bar */}
      {linkOpen && !sourceMode && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-canvas-subtle border-b border-border-light">
          <span className="text-[11px] font-medium text-charcoal-muted">Link URL:</span>
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleApplyLink();
              }
            }}
            placeholder="https://..."
            className="flex-1 min-w-[180px] px-2.5 py-1 text-xs border border-border-light rounded bg-canvas"
          />
          <button
            type="button"
            onClick={handleApplyLink}
            className="px-2.5 py-1 text-xs font-medium bg-purple-brand text-white rounded"
          >
            Apply Link
          </button>
          <button
            type="button"
            onClick={() => setLinkOpen(false)}
            className="px-2 py-1 text-xs text-charcoal-muted hover:text-charcoal"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Optional Template Variable Pills */}
      {variables && variables.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 bg-canvas-subtle/60 border-b border-border-faint">
          <span className="text-[11px] text-charcoal-faint mr-1">Insert field:</span>
          {variables.map((v) => (
            <button
              key={v.token}
              type="button"
              onClick={() => insertVariable(v.token)}
              className="px-2 py-0.5 text-[11px] font-mono rounded bg-canvas border border-border-light text-purple-brand hover:border-purple-brand transition"
            >
              {v.label || v.token}
            </button>
          ))}
        </div>
      )}

      {/* Editor Surface */}
      {sourceMode ? (
        <textarea
          rows={7}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="<p>Optional HTML view...</p>"
          className="w-full p-3 text-xs font-mono bg-canvas text-charcoal focus:outline-none"
        />
      ) : (
        <div className="relative">
          {isBlank && !focused && (
            <div className="pointer-events-none absolute top-3 left-3.5 text-sm text-charcoal-faint">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onFocus={() => setFocused(true)}
            onBlur={handleBlur}
            onInput={emitCleaned}
            className={`${minHeightClass} max-h-96 overflow-y-auto px-3.5 py-3 text-sm text-charcoal leading-relaxed focus:outline-none [&_h3]:text-base [&_h3]:font-semibold [&_h3]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-1.5 [&_a]:text-purple-brand [&_a]:underline [&_p]:my-1`}
          />
        </div>
      )}
    </div>
  );
}

function ToolbarBtn({
  children,
  onClick,
  title,
  disabled,
  active,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onMouseDown={(e) => {
        e.preventDefault();
        if (!disabled) onClick();
      }}
      className={`p-1.5 rounded transition ${
        active
          ? "bg-purple-brand/15 text-purple-brand"
          : "text-charcoal-muted hover:bg-canvas hover:text-charcoal"
      } disabled:opacity-40`}
    >
      {children}
    </button>
  );
}
