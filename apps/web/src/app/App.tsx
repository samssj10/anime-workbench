import styles from "./App.module.css";

/** Blank application shell. Modes, panels and the canvas arrive in Phase 2. */
export function App() {
  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <h1 className={styles.title}>Anime Character Asset Workbench</h1>
      </header>
      <main className={styles.main} aria-label="Workspace" />
    </div>
  );
}
