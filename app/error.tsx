'use client';

import { useEffect } from 'react';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('页面加载异常（digest）:', error.digest);
  }, [error]);

  return (
    <main className="page-main">
      <div className="error-card" role="alert" data-testid="error-card">
        <div className="error-icon" aria-hidden="true">!</div>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: '0 0 8px', fontSize: 22, color: '#b91c1c' }}>页面加载出了点问题</h1>
          <p style={{ margin: '0 0 8px', color: '#7f1d1d' }}>
            抱歉，页面数据暂时加载失败，请稍后点击「重新加载」重试；若多次失败可稍后再来逛逛。
          </p>
          {error.digest ? (
            <p style={{ margin: '0 0 16px', fontSize: 12, color: '#9a3412' }}>
              错误编号：{error.digest}
            </p>
          ) : (
            <div style={{ marginBottom: 16 }} />
          )}
          <button type="button" className="btn btn-primary" onClick={() => reset()}>
            重新加载
          </button>
        </div>
      </div>
    </main>
  );
}
