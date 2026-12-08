'use client';

import { useEffect, useRef, useState } from 'react';
import { getSession, refreshTokens } from './api';

/**
 * Satu koneksi Server-Sent Events per tab ke /api/v1/stream, dipakai bersama oleh semua komponen.
 * Memakai fetch streaming (bukan EventSource) agar token dapat dikirim lewat header Authorization.
 * Event hanya berupa sinyal; komponen mengambil ulang datanya lewat API biasa.
 */
const listeners = new Set();
const statusListeners = new Set();
let running = false;
let controller = null;
let connected = false;
let everConnected = false;

const setConnected = (v) => {
  connected = v;
  statusListeners.forEach((fn) => fn(v));
};

const dispatch = (event) => listeners.forEach((fn) => { try { fn(event); } catch (e) { console.error(e); } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  if (running) return;
  running = true;
  let delay = 1000;
  while (listeners.size) {
    const session = getSession();
    if (!session?.access_token) break;
    controller = new AbortController();
    try {
      const res = await fetch('/api/v1/stream', {
        headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'text/event-stream' },
        signal: controller.signal,
        cache: 'no-store',
      });
      if (res.status === 401) {
        if (await refreshTokens()) continue;
        break;
      }
      if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
          if (!data) continue;
          let event;
          try { event = JSON.parse(data); } catch { continue; }
          if (event.type === 'ready') {
            delay = 1000;
            setConnected(true);
            // Setelah sambung ulang, komponen memuat ulang data untuk menutup event yang terlewat.
            event = { type: 'ready', reconnected: everConnected };
            everConnected = true;
          }
          dispatch(event);
        }
      }
    } catch {
      // koneksi terputus / dibatalkan; ditangani di bawah
    }
    setConnected(false);
    if (!listeners.size) break;
    await sleep(delay);
    delay = Math.min(delay * 2, 30000);
  }
  controller = null;
  running = false;
}

export function subscribe(fn) {
  listeners.add(fn);
  run();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) controller?.abort();
  };
}

/** Panggil handler untuk setiap event real-time. */
export function useRealtime(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe((e) => ref.current(e)), []);
}

/**
 * Muat ulang data (dengan jeda singkat untuk menggabungkan event beruntun) ketika ada event yang cocok,
 * dan setelah koneksi tersambung ulang.
 */
export function useLiveRefresh(refresh, match = () => true, delay = 350) {
  const ref = useRef({ refresh, match });
  ref.current = { refresh, match };
  useEffect(() => {
    let t;
    const off = subscribe((event) => {
      const hit = event.type === 'ready' ? event.reconnected : ref.current.match(event);
      if (!hit) return;
      clearTimeout(t);
      t = setTimeout(() => ref.current.refresh(event), delay);
    });
    return () => { clearTimeout(t); off(); };
  }, [delay]);
}

/** Status koneksi real-time (untuk indikator "Langsung"). */
export function useRealtimeStatus() {
  const [on, setOn] = useState(connected);
  useEffect(() => {
    statusListeners.add(setOn);
    setOn(connected);
    return () => statusListeners.delete(setOn);
  }, []);
  return on;
}

/** Event yang menyangkut laporan tertentu. */
export const isReportEvent = (id) => (e) => e.report_id === id && ['report', 'comment', 'objection'].includes(e.type);
/** Event yang mengubah daftar laporan (status, penyaluran, laporan baru/hapus). */
export const isReportListEvent = (e) => e.type === 'report' || e.type === 'objection';
