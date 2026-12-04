import type { Metadata } from "next";
import Link from "next/link";
import { messages } from "@playgrounds/shared";

import { PullUpGame } from "./PullUpGame";
import styles from "./game.module.css";

export const metadata: Metadata = {
  title: messages["game.title"],
  description: messages["game.description"],
};

/** Страница /game: заголовок, правила и сама игра. Статическая, данных не загружает. */
export default function GamePage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{messages["game.title"]}</h1>
          <Link href="/" className={styles.backLink}>
            {messages["app.mapLink"]}
          </Link>
        </div>
        <p className={styles.howTo}>{messages["game.howToPlay"]}</p>
      </header>
      <PullUpGame />
    </main>
  );
}
