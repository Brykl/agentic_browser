import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AppBar, type BrowserSummary, type PageSummary } from "./components/AppBar";
import Box from "@mui/material/Box";
import { LiveViewBrowser, type LiveViewHandle } from "./components/LiveView";
import type { AgentCursorEvent, ClientMessage, HandoffInfo, Viewport } from "./input-protocol";

type WsServerMessage =
  | { type: "viewport"; width: number; height: number }
  | ({ type: "agent-cursor" } & AgentCursorEvent)
  | { type: "handoff"; handoff: HandoffInfo | null };

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function App() {
  const wsRef = useRef<WebSocket | null>(null);
  const liveViewRef = useRef<LiveViewHandle>(null);
  const noteInputId = useId();
  const [viewport, setViewport] = useState<Viewport | undefined>();
  const [connected, setConnected] = useState(false);
  const [browsers, setBrowsers] = useState<BrowserSummary[]>([]);
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [currentBrowser, setCurrentBrowser] = useState<string | undefined>();
  const [currentPage, setCurrentPage] = useState<string | undefined>();
  const [handoff, setHandoff] = useState<HandoffInfo | null>(null);
  const [handoffNote, setHandoffNote] = useState("");
  const [resolvingHandoff, setResolvingHandoff] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const send = useCallback((msg: ClientMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  const fetchBrowsers = useCallback(async (signal?: AbortSignal) => {
    const res = await fetch("/api/v1/browsers", { cache: "no-store", signal });
    if (!res.ok) return [];
    const data: { browsers: BrowserSummary[] } = await res.json();
    setBrowsers(data.browsers);
    setCurrentBrowser((prev) =>
      prev && data.browsers.some((b) => b.id === prev)
        ? prev
        : data.browsers[0]?.id,
    );
    return data.browsers;
  }, []);

  const fetchPages = useCallback(
    async (browserId: string, signal?: AbortSignal) => {
      const res = await fetch(
        `/api/v1/browsers/pages?browserId=${encodeURIComponent(browserId)}`,
        { cache: "no-store", signal },
      );
      if (!res.ok) return [];
      const data: { browserId: string; pages: PageSummary[] } = await res.json();
      setPages(data.pages);
      return data.pages;
    },
    [],
  );

  useEffect(() => {
    if (!handoff) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [handoff]);

  useEffect(() => {
    const controller = new AbortController();

    async function init() {
      try {
        const list = await fetchBrowsers(controller.signal);
        const firstBrowser = list[0]?.id;
        if (firstBrowser) {
          setCurrentBrowser(firstBrowser);
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          console.error("Failed to load browsers:", err);
        }
      }
    }

    void init();
    return () => controller.abort();
  }, [fetchBrowsers]);

  useEffect(() => {
    if (!currentBrowser) {
      setPages([]);
      setCurrentPage(undefined);
      return;
    }

    const controller = new AbortController();

    async function load() {
      try {
        const list = await fetchPages(currentBrowser!, controller.signal);
        setCurrentPage((prev) =>
          prev && list.some((p) => p.pageId === prev) ? prev : list[0]?.pageId,
        );
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          console.error("Failed to load pages:", err);
        }
      }
    }

    void load();
    const poll = setInterval(() => {
      void fetchBrowsers();
      void load();
    }, 2000);
    return () => {
      clearInterval(poll);
      controller.abort();
    };
  }, [currentBrowser, fetchBrowsers, fetchPages]);

  useEffect(() => {
    if (!currentBrowser || !currentPage) {
      setConnected(false);
      setHandoff(null);
      setHandoffNote("");
      liveViewRef.current?.clear();
      setViewport(undefined);
      return;
    }

    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/api/v1/ws`;
    const query = new URLSearchParams({
      browserId: currentBrowser,
      pageId: currentPage,
    }).toString();

    setConnected(false);
    setHandoff(null);
    setHandoffNote("");
    liveViewRef.current?.clear();
    setViewport(undefined);

    const connect = () => {
      if (disposed) return;
      ws = new WebSocket(`${wsUrl}?${query}`);
      ws.binaryType = "blob";
      wsRef.current = ws;

      ws.onopen = () => {
        if (!disposed) setConnected(true);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        if (typeof event.data === "string") {
          const data: WsServerMessage = JSON.parse(event.data);
          if (data.type === "viewport") {
            setViewport({ width: data.width, height: data.height });
          } else if (data.type === "agent-cursor") {
            liveViewRef.current?.updateAgentCursor(data);
          } else if (data.type === "handoff") {
            setHandoff(data.handoff);
            setNow(Date.now());
            if (!data.handoff) {
              setHandoffNote("");
              setResolvingHandoff(false);
            }
          }
          return;
        }
        if (event.data instanceof Blob) {
          liveViewRef.current?.drawFrame(event.data);
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        if (wsRef.current === ws) wsRef.current = null;
        setConnected(false);
        reconnectTimer = setTimeout(connect, 1000);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current === ws) wsRef.current = null;
      ws?.close();
    };
  }, [currentBrowser, currentPage]);

  const handleResolveHandoff = async (outcome: "resolved" | "cancelled") => {
    if (!handoff || resolvingHandoff) return;
    setResolvingHandoff(true);
    try {
      const trimmedNote = handoffNote.trim();
      const res = await fetch(
        `/api/v1/browsers/pages/${encodeURIComponent(handoff.pageId)}/handoff/resolve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            browserId: handoff.browserId,
            outcome,
            ...(trimmedNote ? { note: trimmedNote } : {}),
          }),
        },
      );
      if (res.ok) {
        setHandoff(null);
        setHandoffNote("");
        if (currentBrowser) {
          void fetchPages(currentBrowser);
        }
      }
    } catch (err) {
      console.error("Failed to resolve handoff:", err);
    } finally {
      setResolvingHandoff(false);
    }
  };

  const handleCreateBrowser = async () => {
    try {
      const res = await fetch("/api/v1/browsers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerId: "ui", headless: true }),
      });
      if (!res.ok) return;
      const { browserId }: { browserId: string } = await res.json();
      await fetchBrowsers();
      setCurrentBrowser(browserId);
      setCurrentPage(undefined);
    } catch (err) {
      console.error("Failed to create browser:", err);
    }
  };

  const handleCreatePage = async () => {
    if (!currentBrowser) return;
    try {
      const res = await fetch("/api/v1/browsers/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          browserId: currentBrowser,
          pageUrl: "https://google.com",
        }),
      });

      let createdPageId: string | undefined;
      if (res.ok) {
        try {
          const data: { pageId?: string } = await res.json();
          createdPageId = data.pageId;
        } catch {
          // Fallback if backend hasn't been restarted and returns plain text
        }
      }

      const updatedPages = await fetchPages(currentBrowser);
      void fetchBrowsers();
      const targetPageId = createdPageId ?? updatedPages.at(-1)?.pageId;
      if (targetPageId) {
        setCurrentPage(targetPageId);
      }
    } catch (err) {
      console.error("Failed to create page:", err);
    }
  };

  const handleClosePage = async (pageId: string) => {
    if (!currentBrowser) return;
    try {
      const res = await fetch(
        `/api/v1/browsers/pages/${encodeURIComponent(pageId)}?browserId=${encodeURIComponent(currentBrowser)}`,
        { method: "DELETE" },
      );
      if (!res.ok) return;
      setPages((prev) => {
        const remaining = prev.filter((p) => p.pageId !== pageId);
        if (currentPage === pageId) {
          setCurrentPage(remaining[0]?.pageId);
        }
        return remaining;
      });
    } catch (err) {
      console.error("Failed to close page:", err);
    }
  };

  const handleUpdatePageUrl = async (pageId: string, pageUrl: string) => {
    if (!currentBrowser) return;
    try {
      const res = await fetch(
        `/api/v1/browsers/pages/${encodeURIComponent(pageId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ browserId: currentBrowser, pageUrl }),
        },
      );
      if (!res.ok) return;
      const data: { pageId: string; url: string } = await res.json();
      setPages((prev) =>
        prev.map((p) => (p.pageId === pageId ? { ...p, url: data.url } : p)),
      );
    } catch (err) {
      console.error("Failed to update page URL:", err);
    }
  };

  const remainingMs = handoff
    ? handoff.createdAt + handoff.timeoutMs - now
    : 0;

  return (
    <Box sx={{ height: "100dvh", display: "flex", flexDirection: "column" }}>
      <AppBar
        browsers={browsers}
        currentBrowser={currentBrowser}
        pages={pages}
        currentPage={currentPage}
        connected={connected}
        onSelectBrowser={(id) => {
          setCurrentBrowser(id);
          setCurrentPage(undefined);
        }}
        onCreateBrowser={() => void handleCreateBrowser()}
        onSelectPage={setCurrentPage}
        onCreatePage={() => void handleCreatePage()}
        onClosePage={(id) => void handleClosePage(id)}
        onUpdatePageUrl={handleUpdatePageUrl}
      />
      {handoff && (
        <Box
          role="alert"
          className="handoff-banner"
          sx={{
            flexShrink: 0,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1.25,
            px: 1.5,
            py: 0.85,
            bgcolor: "#291d09",
            borderBottom: "1px solid #92400e",
            color: "#fef3c7",
            fontSize: "0.8125rem",
            fontFamily:
              'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
            <Box
              component="span"
              aria-hidden="true"
              sx={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                bgcolor: "#f59e0b",
                flexShrink: 0,
              }}
            />
            <Box component="span" sx={{ fontWeight: 600 }}>
              Agent needs your help ({handoff.reason})
            </Box>
            {handoff.message && (
              <Box component="span" sx={{ color: "#fde68a" }}>
                — {handoff.message}
              </Box>
            )}
            <Box
              component="span"
              sx={{
                color: "#fcd34d",
                fontVariantNumeric: "tabular-nums",
                fontSize: "0.75rem",
              }}
            >
              ({formatRemaining(remainingMs)})
            </Box>
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flexWrap: "wrap" }}>
            <label htmlFor={noteInputId} className="visually-hidden">
              Optional note for the agent
            </label>
            <Box
              id={noteInputId}
              component="input"
              type="text"
              value={handoffNote}
              placeholder="Optional note…"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setHandoffNote(e.target.value)
              }
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleResolveHandoff("resolved");
                }
              }}
              sx={{
                minBlockSize: 28,
                px: 1,
                borderRadius: "6px",
                bgcolor: "#1c1407",
                border: "1px solid #78350f",
                color: "#fef3c7",
                fontSize: "0.75rem",
                fontFamily: "inherit",
                "&::placeholder": { color: "#d97706" },
              }}
            />
            <Box
              component="button"
              type="button"
              disabled={resolvingHandoff}
              onClick={() => void handleResolveHandoff("resolved")}
              sx={{
                minBlockSize: 28,
                minInlineSize: 64,
                px: 1.5,
                borderRadius: "6px",
                border: "1px solid #fbbf24",
                bgcolor: "#f59e0b",
                color: "#1c1407",
                fontSize: "0.75rem",
                fontWeight: 700,
                fontFamily: "inherit",
                cursor: resolvingHandoff ? "default" : "pointer",
                "&:hover": { bgcolor: "#fbbf24" },
              }}
            >
              Done
            </Box>
            <Box
              component="button"
              type="button"
              disabled={resolvingHandoff}
              onClick={() => void handleResolveHandoff("cancelled")}
              sx={{
                minBlockSize: 28,
                minInlineSize: 64,
                px: 1.25,
                borderRadius: "6px",
                border: "1px solid #92400e",
                bgcolor: "transparent",
                color: "#fde68a",
                fontSize: "0.75rem",
                fontWeight: 500,
                fontFamily: "inherit",
                cursor: resolvingHandoff ? "default" : "pointer",
                "&:hover": { bgcolor: "rgba(245, 158, 11, 0.14)" },
              }}
            >
              Cancel
            </Box>
          </Box>
        </Box>
      )}
      <Box
        component="main"
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
          bgcolor: "#13131b",
        }}
      >
        <LiveViewBrowser
          ref={liveViewRef}
          viewport={viewport}
          highlightBox={handoff?.box}
          connected={connected}
          send={send}
        />
      </Box>
    </Box>
  );
}

export default App;
