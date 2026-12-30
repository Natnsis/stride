import { useSession } from '../store';
import Icon from './Icon';

/** Shown on the page and inside open windows, since a window covers the page. */
export default function Problem() {
  const { problem, clearProblem } = useSession();
  if (!problem) return null;
  return (
    <div role="alert" className="flex items-center justify-between gap-gutter-sm rounded bg-primary text-on-primary pl-gutter-md">
      <p className="py-gutter-sm font-body text-body-sm font-semibold">{problem}</p>
      <button type="button" aria-label="Dismiss" onClick={clearProblem} className="tap w-11 h-11 shrink-0 inline-flex items-center justify-center">
        <Icon name="x" className="text-title-md" />
      </button>
    </div>
  );
}
