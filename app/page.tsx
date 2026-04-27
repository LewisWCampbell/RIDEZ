'use client';
import { useRouter } from 'next/navigation';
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
    <RideChoice
      onStart={(mode) => {
        if (mode === 'basic' || mode === 'rally') router.push('/drive/basic');
      }}
      onToggleTheme={toggleTheme}
    />
  );
}
