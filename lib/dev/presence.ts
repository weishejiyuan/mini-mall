const PRESENCE_STALE_MS = 15_000;
const PRESENCE_CHECK_MS = 3_000;

type PresenceState = {
  clients: Map<string, number>;
  timer: ReturnType<typeof setInterval> | null;
};

const globalState = globalThis as typeof globalThis & {
  __miniMallDevPresence?: PresenceState;
};

function getState(): PresenceState {
  if (!globalState.__miniMallDevPresence) {
    globalState.__miniMallDevPresence = { clients: new Map(), timer: null };
  }
  return globalState.__miniMallDevPresence;
}

/**
 * 仅在由 start-buyer.bat / start-admin.bat 启动（MINI_MALL_AUTOSTOP=1）的开发服务器上生效：
 * 记录每个打开的页面心跳；所有页面关闭超过 15 秒后自动停止开发服务器。
 */
export function touchDevPresence(clientId: string): void {
  if (process.env.NODE_ENV !== 'development') return;
  if (process.env.MINI_MALL_AUTOSTOP !== '1') return;

  const id = clientId.slice(0, 80);
  if (!id) return;

  const state = getState();
  state.clients.set(id, Date.now());
  if (state.timer) return;

  state.timer = setInterval(() => {
    const now = Date.now();
    for (const [key, seenAt] of state.clients) {
      if (now - seenAt > PRESENCE_STALE_MS) state.clients.delete(key);
    }
    if (state.clients.size === 0) {
      if (state.timer) {
        clearInterval(state.timer);
        state.timer = null;
      }
      console.log('[dev-presence] 所有页面已关闭，开发服务器自动停止');
      setTimeout(() => process.exit(0), 300);
    }
  }, PRESENCE_CHECK_MS);
  state.timer.unref?.();
}
