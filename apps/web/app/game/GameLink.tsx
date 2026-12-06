import Link from "next/link";
import { messages } from "@playgrounds/shared";

import styles from "./GameLink.module.css";

type GameLinkProps = {
  /**
   * Короткая подпись «Играть» для тесных мест. Доступное имя остаётся полным —
   * и содержит видимую подпись, так что голосовое управление находит ссылку по экрану.
   */
  compact?: boolean;
};

/** Ссылка на игру-пилот /game: одна на главную страницу и на /about. */
export function GameLink({ compact = false }: GameLinkProps) {
  const fullLabel = messages["game.link.full"];

  return (
    <Link
      href="/game"
      className={styles.link}
      data-testid="game-link"
      aria-label={compact ? fullLabel : undefined}
    >
      {compact ? messages["game.link.play"] : fullLabel}
    </Link>
  );
}
