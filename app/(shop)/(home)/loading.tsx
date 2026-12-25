import { LoadingOverlay } from '@/components/ui/loading-overlay';

export default function HomeLoading() {
  return (
    <div className="page-main" style={{ minHeight: '60vh', position: 'relative' }}>
      <LoadingOverlay />
    </div>
  );
}
