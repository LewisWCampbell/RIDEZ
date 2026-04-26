import styles from './index.module.css';

export type HeroNumberSize = 'md' | 'lg' | 'xl';

export type HeroNumberProps = {
  value: React.ReactNode;
  unit: string;
  label: string;
  size?: HeroNumberSize;
};

export function HeroNumber({ value, unit, label, size = 'lg' }: HeroNumberProps) {
  return (
    <div className={styles.wrap} data-size={size}>
      {label && <div className={`lbl ${styles.label}`}>{label}</div>}
      <div className={styles.value}>{value}</div>
      {unit && <div className={`lbl ${styles.unit}`}>{unit}</div>}
    </div>
  );
}
