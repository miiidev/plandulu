"use client";

// 1.6: the Android back gesture / iOS swipe-back should close an open sheet
// or modal instead of navigating the page behind it — or leaving the
// installed (standalone) PWA. While a modal is open we keep one extra
// history entry of our own: popping it (back gesture) closes the modal, and a
// button close consumes that entry again so no dead entries pile up.

import { useEffect, useRef } from "react";

interface ModalHistoryState {
  __modal?: boolean;
  /** Identifies the exact entry we pushed (several modals may stack). */
  __modalId?: number;
}

/** Monotonic id so a hook instance only ever consumes its OWN entry. */
let nextEntryId = 0;

function readState(): ModalHistoryState | null {
  return (window.history.state ?? null) as ModalHistoryState | null;
}

/**
 * Closes `active` overlays on the browser back gesture. The caller passes
 * its existing open state plus the same close function its close button
 * uses; nothing else changes.
 */
export function useModalDismiss(active: boolean, onClose: () => void): void {
  // Keep the newest close callback without re-running the effect on every
  // render (callers usually pass a fresh arrow function).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!active) return;

    const entryId = ++nextEntryId;
    window.history.pushState({ __modal: true, __modalId: entryId }, "");

    const onPopState = () => {
      // Only react when OUR entry was the one popped. After our own pop the
      // state on top belongs to someone else (page/Next or a stacked modal
      // that stays open); if a stacked modal's entry got consumed instead,
      // the remaining top id is not ours and we stay open.
      if (readState()?.__modalId !== entryId) {
        onCloseRef.current();
      }
    };
    window.addEventListener("popstate", onPopState);

    return () => {
      window.removeEventListener("popstate", onPopState);
      // Consume our entry only if it is still the one on top. Checked in a
      // microtask so a modal opened in the same commit (Steps → Step sheet)
      // pushes its own entry first: then the top entry is not ours and the
      // new sheet keeps its history entry. Closed BY the back gesture the
      // entry is already gone, and after a route change history.state is
      // Next's — both cases leave nothing to consume.
      queueMicrotask(() => {
        const state = readState();
        if (state?.__modal === true && state.__modalId === entryId) {
          window.history.back();
        }
      });
    };
  }, [active]);
}
