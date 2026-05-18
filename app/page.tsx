'use client';
import { useRouter } from 'next/navigation';
import { IntroSplash } from '@/components/IntroSplash';
import { RideChoice } from '@/components/RideChoice';
import { useAppShell } from './_providers/AppShell';

export default function Home() {
  const router = useRouter();
  const shell = useAppShell();

  function toggleTheme() {
    shell.theme.override(
      document.documentElement.getAttribute('data-theme') === 'snow-day' ? 'classic-wrc' : 'snow-day',
    );
  }

  return (
    <>
      {/* Cinematic intro splash — fullscreen RIDEZ wordmark +
       *  racing stripes animation that plays for ~2 s on first
       *  load of this route before the entry tiles are visible.
       *  Session-gated so navigating away and back doesn't replay.
       *  Renders nothing after the splash dismisses; the entry
       *  screen has been mounted+ready behind it the whole time
       *  so there's no perceived load delay introduced. */}
      <IntroSplash />

      <RideChoice
        onStart={(mode) => {
          if (mode === 'basic' || mode === 'rally') router.push('/drive/basic');
        }}
        onToggleTheme={toggleTheme}
      />
    </>
  );
}
