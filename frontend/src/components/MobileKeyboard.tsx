import { useEffect, useState } from "react";
import { useI18n } from "../lib/i18n";

/**
 * Built-in on-screen full keyboard for phones/tablets, modelled on the
 * 84-key 75% layouts from the user's ubuntu-on-android VncActivity:
 * landscape = 6 rows x 16 units, portrait = 7 rows x 15 units, key height =
 * column width x 2/3. Modifiers are sticky (tap, then tap a key), Caps is a
 * lock, and symbols sit on the Shift layer of the number/punctuation keys.
 * No Chinese IME lives here — the "中" key opens the host-IME text panel.
 */

export const LAYOUT_LANDSCAPE = [
  "ESC F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 PRTSC INS DEL",
  "` 1 2 3 4 5 6 7 8 9 0 - = BKSP*2 HOME",
  "TAB*2 q w e r t y u i o p [ ] \\ PGUP",
  "CAPS*2 a s d f g h j k l ; ' ENTER*2 PGDN",
  "SHIFT*2 z x c v b n m , . / SHIFT*2 UP END",
  "CTRL*1.5 ALT*1.5 IME SYM SPACE*5 ALT*1.5 CTRL*1.5 LEFT DOWN RIGHT",
];

export const LAYOUT_PORTRAIT = [
  "ESC F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 PRTSC INS",
  "` 1 2 3 4 5 6 7 8 9 0 - = BKSP*2",
  "TAB*2 q w e r t y u i o p [ ] \\",
  "CAPS*2 a s d f g h j k l ; ' ENTER*2",
  "SHIFT*2 z x c v b n m , . / SHIFT*2 GAP",
  "CTRL*1.5 ALT*1.5 IME SYM SPACE*5 ALT*1.5 CTRL*1.5 UP GAP",
  "HOME PGUP PGDN END DEL GAP*7 LEFT DOWN RIGHT",
];

export interface KeyCell {
  token: string;
  /** Width in layout column units (1 = a normal letter key). */
  units: number;
  gap: boolean;
}

export function parseLayout(rows: string[]): KeyCell[][] {
  return rows.map((row) =>
    row
      .trim()
      .split(/\s+/)
      .map((part) => {
        // A trailing *N is the width multiplier; "\" or "*" alone stay characters.
        const m = /^(.+)\*([0-9]+(?:\.[0-9]+)?)$/.exec(part);
        const token = (m && m[1]) || part;
        const units = m && m[2] ? parseFloat(m[2]) : 1;
        return { token, units, gap: token === "GAP" };
      }),
  );
}

const NAMED_KEYSYMS: Record<string, number> = {
  ESC: 0xff1b,
  TAB: 0xff09,
  BKSP: 0xff08,
  ENTER: 0xff0d,
  SPACE: 0x20,
  DEL: 0xffff,
  INS: 0xff63,
  PRTSC: 0xff61,
  HOME: 0xff50,
  END: 0xff57,
  PGUP: 0xff55,
  PGDN: 0xff56,
  LEFT: 0xff51,
  UP: 0xff52,
  RIGHT: 0xff53,
  DOWN: 0xff54,
};

const NAMED_CODES: Record<string, string> = {
  ESC: "Escape",
  TAB: "Tab",
  BKSP: "Backspace",
  ENTER: "Enter",
  SPACE: "Space",
  DEL: "Delete",
  INS: "Insert",
  PRTSC: "PrintScreen",
  HOME: "Home",
  END: "End",
  PGUP: "PageUp",
  PGDN: "PageDown",
  LEFT: "ArrowLeft",
  UP: "ArrowUp",
  RIGHT: "ArrowRight",
  DOWN: "ArrowDown",
};

const NAMED_LABELS: Record<string, string> = {
  ESC: "Esc",
  TAB: "Tab",
  BKSP: "⌫",
  ENTER: "↵",
  DEL: "Del",
  INS: "Ins",
  PRTSC: "PrtSc",
  HOME: "Home",
  END: "End",
  PGUP: "PgUp",
  PGDN: "PgDn",
  LEFT: "←",
  UP: "↑",
  RIGHT: "→",
  DOWN: "↓",
  SPACE: "",
  CTRL: "Ctrl",
  ALT: "Alt",
  SHIFT: "Shift",
  CAPS: "Caps",
  IME: "中",
  SYM: "符号",
};

const SHIFT_MAP: Record<string, string> = {
  "`": "~",
  "1": "!",
  "2": "@",
  "3": "#",
  "4": "$",
  "5": "%",
  "6": "^",
  "7": "&",
  "8": "*",
  "9": "(",
  "0": ")",
  "-": "_",
  "=": "+",
  "[": "{",
  "]": "}",
  "\\": "|",
  ";": ":",
  "'": '"',
  ",": "<",
  ".": ">",
  "/": "?",
};

const SYMBOL_CODES: Record<string, string> = {
  "`": "Backquote",
  "~": "Backquote",
  "-": "Minus",
  "_": "Minus",
  "=": "Equal",
  "+": "Equal",
  "[": "BracketLeft",
  "{": "BracketLeft",
  "]": "BracketRight",
  "}": "BracketRight",
  "\\": "Backslash",
  "|": "Backslash",
  ";": "Semicolon",
  ":": "Semicolon",
  "'": "Quote",
  '"': "Quote",
  ",": "Comma",
  "<": "Comma",
  ".": "Period",
  ">": "Period",
  "/": "Slash",
  "?": "Slash",
  "!": "Digit1",
  "@": "Digit2",
  "#": "Digit3",
  "$": "Digit4",
  "%": "Digit5",
  "^": "Digit6",
  "&": "Digit7",
  "*": "Digit8",
  "(": "Digit9",
  ")": "Digit0",
};

function shiftedChar(ch: string): string {
  if (ch >= "a" && ch <= "z") return ch.toUpperCase();
  return SHIFT_MAP[ch] ?? ch;
}

function codeForChar(ch: string): string | undefined {
  if (ch >= "a" && ch <= "z") return `Key${ch.toUpperCase()}`;
  if (ch >= "A" && ch <= "Z") return `Key${ch}`;
  if (ch >= "0" && ch <= "9") return `Digit${ch}`;
  if (ch === " ") return "Space";
  if (ch === "*" || ch === "+") return SHIFT_MAP[ch] ? SYMBOL_CODES[ch] : "NumpadMultiply";
  return SYMBOL_CODES[ch];
}

function keysymForChar(ch: string): number {
  const code = ch.codePointAt(0) || 0;
  if (code >= 0x20 && code <= 0xff) return code;
  return 0x01000000 | code;
}

interface MobileKeyboardProps {
  /** Same signature as noVNC RFB.sendKey: keysym, DOM code (optional), down. */
  sendKey: (keysym: number, code: string, down?: boolean) => void;
  /** Called by the "中" key to open the host-IME text panel. */
  onSwitchToIme: () => void;
  onClose: () => void;
}

export function MobileKeyboard({ sendKey, onSwitchToIme, onClose }: MobileKeyboardProps) {
  const { t } = useI18n();
  const [portrait, setPortrait] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.innerHeight >= window.innerWidth;
  });
  const [stickyCtrl, setStickyCtrl] = useState(false);
  const [stickyAlt, setStickyAlt] = useState(false);
  const [stickyShift, setStickyShift] = useState(false);
  const [caps, setCaps] = useState(false);

  useEffect(() => {
    const onResize = () => setPortrait(window.innerHeight >= window.innerWidth);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  const rows = parseLayout(portrait ? LAYOUT_PORTRAIT : LAYOUT_LANDSCAPE);
  const cols = portrait ? 15 : 16;

  const press = (token: string) => {
    if (token === "GAP") return;
    if (token === "CTRL") { setStickyCtrl((v) => !v); return; }
    if (token === "ALT") { setStickyAlt((v) => !v); return; }
    if (token === "SHIFT" || token === "SYM") { setStickyShift((v) => !v); return; }
    if (token === "CAPS") { setCaps((v) => !v); return; }
    if (token === "IME") { onSwitchToIme(); return; }

    let keysym = 0;
    let code: string | undefined;

    if (token in NAMED_KEYSYMS) {
      keysym = NAMED_KEYSYMS[token] ?? 0;
      code = NAMED_CODES[token];
    } else if (/^F([1-9]|1[0-2])$/.test(token)) {
      const n = parseInt(token.slice(1), 10);
      keysym = 0xffbe + n - 1;
      code = `F${n}`;
    } else if (token.length === 1) {
      let ch = token;
      if (ch >= "a" && ch <= "z") {
        if (stickyShift !== caps) ch = ch.toUpperCase();
      } else if (stickyShift) {
        ch = shiftedChar(ch);
      }
      keysym = keysymForChar(ch);
      code = codeForChar(ch);
    } else {
      return;
    }

    if (stickyCtrl) sendKey(0xffe3, "ControlLeft", true);
    if (stickyAlt) sendKey(0xffe9, "AltLeft", true);
    if (stickyShift) sendKey(0xffe1, "ShiftLeft", true);
    sendKey(keysym, code ?? "", true);
    sendKey(keysym, code ?? "", false);
    if (stickyShift) sendKey(0xffe1, "ShiftLeft", false);
    if (stickyAlt) sendKey(0xffe9, "AltLeft", false);
    if (stickyCtrl) sendKey(0xffe3, "ControlLeft", false);

    // One-shot modifiers release after the next key; Caps stays locked.
    setStickyCtrl(false);
    setStickyAlt(false);
    setStickyShift(false);
  };

  const labelOf = (token: string): string => {
    if (token in NAMED_LABELS) return NAMED_LABELS[token] ?? token;
    if (/^F([1-9]|1[0-2])$/.test(token)) return token;
    if (token.length === 1) {
      if (token >= "a" && token <= "z") {
        return stickyShift !== caps ? token.toUpperCase() : token;
      }
      return stickyShift ? shiftedChar(token) : token;
    }
    return token;
  };

  return (
    <div
      data-testid="mobile-keyboard"
      className="mobile-kb select-none border-t border-border bg-surface-2 px-1 pb-1 pt-0.5"
      style={{ ["--kb-cols" as string]: String(cols) }}
    >
      <div className="flex items-center justify-between px-1 pb-1 text-[11px] text-ink-muted">
        <span>{t("Built-in keyboard")}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="mobile-kb-ime"
            className="text-accent"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onSwitchToIme}
          >
            {t("Chinese input")}
          </button>
          <button
            type="button"
            data-testid="mobile-kb-close"
            className="text-ink-muted"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClose}
          >
            {t("Hide keyboard")}
          </button>
        </div>
      </div>
      {rows.map((row, rowIndex) => (
        <div
          key={rowIndex}
          data-testid={`mobile-kb-row-${rowIndex}`}
          className="mobile-kb-row grid gap-[2px] pb-[2px]"
          style={{ gridTemplateColumns: `repeat(${cols * 2}, minmax(0, 1fr))` }}
        >
          {row.map((cell, cellIndex) => {
            if (cell.gap) {
              return (
                <div
                  key={`gap-${cellIndex}`}
                  aria-hidden="true"
                  style={{ gridColumn: `span ${Math.round(cell.units * 2)}` }}
                />
              );
            }
            const active =
              (cell.token === "CTRL" && stickyCtrl) ||
              (cell.token === "ALT" && stickyAlt) ||
              ((cell.token === "SHIFT" || cell.token === "SYM") && stickyShift) ||
              (cell.token === "CAPS" && caps);
            return (
              <button
                key={`${cell.token}-${cellIndex}`}
                type="button"
                data-key={cell.token}
                aria-label={cell.token}
                aria-pressed={cell.token === "CTRL" || cell.token === "ALT" || cell.token === "SHIFT" || cell.token === "SYM" || cell.token === "CAPS" ? active : undefined}
                className={`mobile-kb-key touch-manipulation rounded-sm border text-center leading-none ${active ? "border-accent bg-accent text-onaccent" : "border-border bg-surface-1 text-ink"}`}
                style={{ gridColumn: `span ${Math.round(cell.units * 2)}` }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => press(cell.token)}
              >
                {labelOf(cell.token)}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
