import Link from "next/link";
import type { ReactNode } from "react";
import { messages } from "@playgrounds/shared";

type TextPageProps = {
  title: string;
  children: ReactNode;
};

/** Текстовая страница с возвратом к «О проекте»; прокручивается внутри экрана (.text-page). */
export function TextPage({ title, children }: TextPageProps) {
  return (
    <main className="text-page">
      <p style={{ marginTop: 0 }}>
        <Link href="/about">{messages["app.backLink"]}</Link>
      </p>
      <h1>{title}</h1>
      {children}
    </main>
  );
}

/** Общий подвал юридических страниц: атрибуция OpenStreetMap и ссылки на соседние страницы. */
export function LegalFooter({ except }: { except: "privacy" | "terms" }) {
  return (
    <footer>
      <a href="https://www.openstreetmap.org/copyright" rel="license">
        {messages["map.attribution"]}
      </a>
      {" — "}
      {messages["map.license"]}
      <br />
      {except === "privacy" ? null : (
        <>
          <a href="/privacy">{messages["app.privacyLink"]}</a>
          {" · "}
        </>
      )}
      <a href="/terms">{messages["app.termsLink"]}</a>
    </footer>
  );
}
