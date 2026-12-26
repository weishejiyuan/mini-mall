'use client';

import { useEffect } from 'react';

const CLIENT_ID_KEY = 'mini-mall-dev-presence-id';
const HEARTBEAT_MS = 3_000;

/**
 * 开发环境页面心跳：配合开发服务器在「所有页面都关闭」后自动停止（仅 start-buyer.bat / start-admin.bat 启动时启用）。
 * 生产构建下不会渲染（由 RootLayout 条件判断）。
 */
export function DevPresence() {
  useEffect(() => {
    let id = '';
    try {
      id = sessionStorage.getItem(CLIENT_ID_KEY) ?? '';
      if (!id) {
        id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem(CLIENT_ID_KEY, id);
      }
    } catch {
      id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }

    const ping = () => {
      fetch('/api/dev/presence', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
        cache: 'no-store',
        keepalive: true,
      }).catch(() => {});
    };

    ping();
    const timer = window.setInterval(ping, HEARTBEAT_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') ping();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return null;
}
