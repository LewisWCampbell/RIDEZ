import styles from './index.module.css';

export type TileProps = {
  label: string;
  value: React.ReactNode;
  align?: 'left' | 'right';
};

export function Tile({ label, value, align = 'left' }: TileProps) {
  return (
    <div className={styles.tile} data-align={align}>
      <span data-accent-bar className={styles.bar} />
      <div className={styles.body}>
        <div className={`lbl ${styles.label}`}>{label}</div>
        <div className={styles.value}>{value}</div>
      </div>
    </div>
  );
}
