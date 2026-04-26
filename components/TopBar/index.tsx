import styles from './index.module.css';

export function TopBar({ onToggleTheme }: { onToggleTheme: () => void }) {
  return (
    <header className={styles.bar}>
      <div className={styles.brand}>
        RIDE<span className={styles.brandAccent}>Z</span>
      </div>
      <button
        className={styles.iconBtn}
        aria-label="Toggle theme"
        onClick={onToggleTheme}
      >
        ☼
      </button>
    </header>
  );
}
