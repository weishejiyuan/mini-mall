export function LoadingOverlay({
  text = '正在加载，请稍候…',
}: {
  text?: string;
}) {
  return (
    <div className="load-cover" role="status" aria-live="polite" data-testid="loading-overlay">
      <div className="spinner" aria-hidden="true" />
      <div>{text}</div>
    </div>
  );
}
