import styles from './ModePreview.module.css';

export function BasicPreview() {
  return (
    <div className={styles.preview} data-variant="basic">
      {/* Accent stripe left */}
      <div className={styles.accentStripe} />

      {/* Header strip */}
      <div className={styles.header}>
        <span className={styles.headerLabel}>ROAD MODE</span>
        <span className={styles.headerMeta}>GPS ACTIVE · 12 SAT</span>
      </div>

      {/* Main content grid */}
      <div className={styles.basicGrid}>
        {/* Speed block */}
        <div className={styles.speedBlock}>
          <div className={styles.speedNum}>84</div>
          <div className={styles.speedUnit}>MPH</div>
        </div>

        {/* Right column: mini tiles + cam alert */}
        <div className={styles.basicRight}>
          <div className={styles.tileRow}>
            <div className={styles.miniTile}>
              <span className={styles.miniLabel}>HEADING</span>
              <span className={styles.miniValue}>N 047°</span>
            </div>
            <div className={styles.miniTile}>
              <span className={styles.miniLabel}>G-X</span>
              <span className={styles.miniValue}>0.42</span>
            </div>
            <div className={styles.miniTile}>
              <span className={styles.miniLabel}>ALT</span>
              <span className={styles.miniValue}>312 m</span>
            </div>
          </div>

          {/* Camera alert pill */}
          <div className={styles.camAlert}>
            <span className={styles.camIcon}>📷</span>
            <span className={styles.camLabel}>CAM</span>
            <span className={styles.camDist}>320 m</span>
          </div>
        </div>
      </div>

      {/* Map sketch */}
      <div className={styles.mapSketch}>
        <span className={styles.mapLabel}>ROUTE</span>
        <svg viewBox="0 0 220 80" className={styles.mapSvg} aria-hidden="true">
          {/* Road network — few paths suggesting an intersection + route */}
          {/* Main road horizontal */}
          <path d="M 10 40 Q 60 38 110 40 Q 160 42 210 40" stroke="var(--border)" strokeWidth="8" fill="none" strokeLinecap="round" />
          {/* Centre line dashes */}
          <path d="M 10 40 Q 60 38 110 40 Q 160 42 210 40" stroke="var(--fg-3)" strokeWidth="1" fill="none" strokeDasharray="8 6" strokeLinecap="round" />
          {/* Side street forking up-right */}
          <path d="M 130 40 Q 148 28 165 10" stroke="var(--border)" strokeWidth="6" fill="none" strokeLinecap="round" />
          {/* Side street forking down */}
          <path d="M 80 40 L 80 75" stroke="var(--border)" strokeWidth="5" fill="none" strokeLinecap="round" />
          {/* Highlighted active route segment */}
          <path d="M 10 40 Q 60 38 110 40" stroke="var(--accent)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          {/* Position indicator */}
          <circle cx="110" cy="40" r="5" fill="var(--accent)" />
          <circle cx="110" cy="40" r="9" fill="none" stroke="var(--accent)" strokeWidth="1.5" opacity="0.45" />
          {/* Heading arrow */}
          <path d="M 110 40 L 132 40" stroke="var(--accent)" strokeWidth="1.5" fill="none" />
          <polygon points="132,37 139,40 132,43" fill="var(--accent)" />
        </svg>
      </div>
    </div>
  );
}
