"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

interface DatePickerProps {
  id?: string;
  label?: string;
  value: string; // ISO YYYY-MM-DD
  onChange: (isoDate: string) => void;
  timezone?: string;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  required?: boolean;
}

const THAI_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

export function getTodayIsoInTimezone(timezone = "Asia/Bangkok"): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

export function parseAndValidateDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (slashMatch) {
    day = Number(slashMatch[1]);
    month = Number(slashMatch[2]);
    year = Number(slashMatch[3]);
  } else {
    return null;
  }

  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function DatePicker({
  id,
  label,
  value,
  onChange,
  timezone = "Asia/Bangkok",
  error,
  helperText,
  disabled = false,
  required = false,
}: DatePickerProps) {
  const [inputText, setInputText] = useState(value);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const initialDate = useMemo(() => {
    const valid = parseAndValidateDate(value) ?? getTodayIsoInTimezone(timezone);
    const [y, m] = valid.split("-").map(Number);
    return { year: y, month: m - 1 };
  }, [value, timezone]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setInputText(value);
    const valid = parseAndValidateDate(value);
    if (valid) {
      const [y, m] = valid.split("-").map(Number);
      setViewYear(y);
      setViewMonth(m - 1);
      setLocalError(null);
    }
  }, [value]);

  useEffect(() => {
    if (!isOpen) return;
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const totalDays = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: (number | null)[] = [];

    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const todayIso = useMemo(() => getTodayIsoInTimezone(timezone), [timezone]);

  function handleTextChange(nextText: string) {
    setInputText(nextText);
    if (!nextText.trim()) {
      setLocalError(required ? "กรุณาระบุวันที่" : null);
      return;
    }
    const normalized = parseAndValidateDate(nextText);
    if (normalized) {
      setLocalError(null);
      onChange(normalized);
      const [y, m] = normalized.split("-").map(Number);
      setViewYear(y);
      setViewMonth(m - 1);
    }
  }

  function handleBlur() {
    if (!inputText.trim()) {
      setLocalError(required ? "กรุณาระบุวันที่ในรูปแบบ YYYY-MM-DD หรือ DD/MM/YYYY" : null);
      return;
    }
    const normalized = parseAndValidateDate(inputText);
    if (!normalized) {
      setLocalError("รูปแบบวันที่ไม่ถูกต้อง (ใช้ YYYY-MM-DD หรือ DD/MM/YYYY เช่น 2026-12-26)");
    } else {
      setLocalError(null);
      setInputText(normalized);
      onChange(normalized);
    }
  }

  function handleSelectDay(day: number) {
    const mm = String(viewMonth + 1).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    const iso = `${viewYear}-${mm}-${dd}`;
    setInputText(iso);
    setLocalError(null);
    onChange(iso);
    setIsOpen(false);
  }

  function shiftMonth(delta: number) {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setViewMonth(nextMonth);
    setViewYear(nextYear);
  }

  const displayError = error ?? localError;

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      {label ? (
        <label htmlFor={id} className="block text-sm font-medium text-ink-primary">
          {label}
          {required ? <span className="ml-1 text-crimson-loss">*</span> : null}
        </label>
      ) : null}

      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          placeholder="YYYY-MM-DD หรือ DD/MM/YYYY"
          value={inputText}
          disabled={disabled}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={handleBlur}
          aria-invalid={Boolean(displayError)}
          className={`w-full rounded-xl border bg-obsidian/80 py-2.5 pr-11 pl-3.5 text-sm text-ink-primary tabular-nums placeholder:text-ink-muted focus:outline-none focus:ring-2 ${
            displayError
              ? "border-crimson-loss/60 focus:ring-crimson-loss/40"
              : "border-gold/20 focus:border-gold/60 focus:ring-gold/25"
          } disabled:cursor-not-allowed disabled:opacity-50`}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label="เปิดปฏิทินเลือกวันที่"
          aria-expanded={isOpen}
          className="absolute right-2 rounded-lg p-1.5 text-ink-secondary transition-colors hover:bg-slate-elevated hover:text-gold disabled:opacity-50"
        >
          <Calendar className="h-4 w-4" />
        </button>
      </div>

      {displayError ? (
        <p className="text-xs text-crimson-loss">{displayError}</p>
      ) : helperText ? (
        <p className="text-xs text-ink-muted">{helperText}</p>
      ) : null}

      {isOpen ? (
        <div
          role="dialog"
          aria-label="เลือกวันที่จากปฏิทิน"
          className="surface-card animate-scale-in absolute left-0 z-40 mt-1.5 w-72 rounded-2xl p-3.5 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="เดือนก่อนหน้า"
              className="rounded-lg p-1.5 text-ink-secondary hover:bg-slate-elevated hover:text-ink-primary"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-ink-primary">
              {THAI_MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="เดือนถัดไป"
              className="rounded-lg p-1.5 text-ink-secondary hover:bg-slate-elevated hover:text-ink-primary"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-ink-muted">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarDays.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} />;
              }
              const mm = String(viewMonth + 1).padStart(2, "0");
              const dd = String(day).padStart(2, "0");
              const cellIso = `${viewYear}-${mm}-${dd}`;
              const isSelected = cellIso === value;
              const isToday = cellIso === todayIso;

              return (
                <button
                  key={cellIso}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`h-8 w-8 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                    isSelected
                      ? "bg-gold text-obsidian font-semibold"
                      : isToday
                        ? "border border-gold/50 text-gold-soft hover:bg-slate-elevated"
                        : "text-ink-primary hover:bg-slate-elevated"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-gold/10 pt-2.5">
            <span className="text-[11px] text-ink-muted">{timezone}</span>
            <button
              type="button"
              onClick={() => {
                setInputText(todayIso);
                setLocalError(null);
                onChange(todayIso);
                setIsOpen(false);
              }}
              className="rounded-md px-2 py-1 text-xs font-medium text-gold-soft hover:bg-gold/10"
            >
              เลือกวันนี้
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
