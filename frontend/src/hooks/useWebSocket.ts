import { useEffect } from "react";
import { WS_URL } from "@/api/client";
import { useAuthStore } from "@/store/authStore";
import { useLiveStore } from "@/store/liveStore";
import type { PortSyncEvent } from "@/types";

/**
 * Native browser WebSocket connection to /ws/portsync?token=<JWT>.
 *
 * - Reconnects with exponential backoff (1s → 30s).
 * - Sends a "ping" every 25 seconds; the backend replies "pong".
 * - Updates the Zustand live store on every event, so the dashboard and map
 *   change without a page refresh.
 * - A 4401 close (invalid/expired token) ends the session instead of looping.
 */
export function useWebSocket() {
  const token = useAuthStore((state) => state.token);
  const setConnection = useLiveStore((state) => state.setConnection);
  const applyEvent = useLiveStore((state) => state.applyEvent);

  useEffect(() => {
    if (!token) {
      setConnection("offline");
      return;
    }

    let socket: WebSocket | null = null;
    let closedByUs = false;
    let retry = 0;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const url = `${WS_URL}?token=${encodeURIComponent(token)}`;

    const clearPing = () => {
      if (pingTimer) {
        window.clearInterval(pingTimer);
        pingTimer = undefined;
      }
    };

    const connect = () => {
      setConnection(retry === 0 ? "connecting" : "reconnecting");
      socket = new WebSocket(url);

      socket.onopen = () => {
        retry = 0;
        setConnection("connected");
        clearPing();
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send("ping");
          }
        }, 25_000);
      };

      socket.onmessage = (message: MessageEvent<string>) => {
        try {
          const event = JSON.parse(message.data) as PortSyncEvent;
          if (
            event.event === "connected" ||
            event.event === "pong" ||
            event.event === "echo"
          ) {
            return;
          }
          applyEvent(event);
        } catch {
          // Ignore malformed frames; the REST API remains authoritative.
        }
      };

      socket.onclose = (event) => {
        clearPing();
        if (closedByUs) return;
        if (event.code === 4401) {
          setConnection("offline");
          useAuthStore.getState().logout();
          return;
        }
        setConnection("reconnecting");
        const delay = Math.min(30_000, 1_000 * 2 ** retry);
        retry += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      closedByUs = true;
      clearPing();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
      setConnection("offline");
    };
  }, [token, setConnection, applyEvent]);
}
