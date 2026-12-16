"use client";

import { useEffect, useRef, useState } from "react";
import { BACKEND_ORIGIN } from "./api";

/**
 * Connect to authenticated /api/v1/ws/plots stream for real-time plot updates across tabs.
 * Gracefully degrades if WebSocket upgrades are unavailable through a serverless proxy.
 */
export function usePlotLiveSync(onPlotEvent: (payload: { estate_id?: string | null; plot_id?: string | null; status?: string | null; event?: string }) => void) {
  const [connected, setConnected] = useState(false);
  const cbRef = useRef(onPlotEvent);
  cbRef.current = onPlotEvent;

  useEffect(() => {
    if (typeof window === "undefined") return;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByUser = false;
    let attempt = 0;

    const buildWsUrl = () => {
      if (BACKEND_ORIGIN && BACKEND_ORIGIN.startsWith("http")) {
        return BACKEND_ORIGIN.replace(/^http/, "ws") + "/api/v1/ws/plots";
      }
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      return `${proto}//${window.location.host}/api/v1/ws/plots`;
    };

    const connect = () => {
      if (closedByUser) return;
      try {
        ws = new WebSocket(buildWsUrl());
        ws.onopen = () => {
          attempt = 0;
          setConnected(true);
        };
        ws.onmessage = (evt) => {
          try {
            const data = JSON.parse(evt.data);
            cbRef.current(data);
          } catch {
            // ignore non-JSON ping
          }
        };
        ws.onclose = () => {
          setConnected(false);
          if (!closedByUser && attempt < 4) {
            attempt += 1;
            retryTimer = setTimeout(connect, Math.min(30000, 2000 * attempt));
          }
        };
        ws.onerror = () => {
          setConnected(false);
        };
      } catch {
        setConnected(false);
      }
    };

    connect();

    return () => {
      closedByUser = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return connected;
}
