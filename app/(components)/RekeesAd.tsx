import styles from "./RekeesAd.module.css";

export default function RekeesAd() {
  return (
    <aside className={styles.slot} aria-label="Sponsored: Rekees" data-ad="rekees">
      <div className={styles.card}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.mascot}
          src="/rekees-mascot.svg"
          alt=""
          width={124}
          height={136}
        />
        <div className={styles.copy}>
          <div className={styles.meta}>
            <span className={styles.sponsored}>Sponsored</span>
            <span className={styles.brand}>REKEES</span>
          </div>
          <h2 className={styles.title}>Play Run Rekees Run</h2>
          <p className={styles.description}>
            Jump, duck and grab coins in a pixel-art endless runner starring
            Rekees, the Seeker backwards. Play it in your browser.
          </p>
        </div>
        <div className={styles.actions}>
          <div className={styles.buttons}>
            <a
              className={styles.primary}
              href="https://run.rks.fun"
              target="_blank"
              rel="noopener noreferrer sponsored"
            >
              Play now <span aria-hidden="true">↗</span>
            </a>
            <a
              className={styles.secondary}
              href="https://rks.fun"
              target="_blank"
              rel="noopener noreferrer sponsored"
            >
              Visit rks.fun
            </a>
          </div>
        </div>
      </div>
    </aside>
  );
}
