import { useInstall } from '../install';
import Icon from './Icon';

/** Shown only when Stride can be installed and is not yet. */
export default function InstallApp() {
  const { prompt, needsSteps } = useInstall();
  if (!prompt && !needsSteps) return null;
  return (
    <section className="panel p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-sm">
      <h2 className="font-headline text-title-lg">Install Stride</h2>
      <p className="font-body text-body-sm text-on-surface-variant">
        {prompt ? 'Open it from your home screen, even without a connection.' : 'In Safari, press Share, then Add to Home Screen.'}
      </p>
      {prompt && (
        <button type="button" onClick={prompt} className="btn-primary self-start">
          <Icon name="download" className="text-body-md" />
          Install app
        </button>
      )}
    </section>
  );
}
