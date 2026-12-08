import styles from './CompetitionTitle.module.css'

export default function CompetitionTitle({ children }: { children: string }) {
  return <span className={styles.title}>
    <span className={styles.outline} aria-hidden="true">{children}</span>
    <span className={styles.fill}>{children}</span>
  </span>
}
