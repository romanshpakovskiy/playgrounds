import { hashPassword } from "../lib/admin/password";

/**
 * Генерирует строку `ADMIN_PASSWORD_HASH=...` для `.env` (ADR 0007).
 * В TTY пароль вводится без эха; при перенаправлении читается из stdin.
 * Сам пароль никогда не выводится.
 */

const readPipedPassword = async (): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  // Одна завершающая новая строка — от `echo` или терминала, а не часть пароля.
  return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
};

const readHiddenPassword = (): Promise<string> =>
  new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;

    process.stderr.write("Пароль: ");
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    let finished = false;

    const cleanup = () => {
      if (finished) {
        return;
      }
      finished = true;
      stdin.off("data", onData);
      stdin.setRawMode(wasRaw);
      stdin.pause();
      process.stderr.write("\n");
    };

    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\u0003") {
          cleanup();
          reject(new Error("Ввод отменён"));
          return;
        }
        if (char === "\r" || char === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        // Управляющие символы (стрелки, Ctrl+*) в пароль не попадают.
        if (char >= " ") {
          value += char;
        }
      }
    };

    stdin.on("data", onData);
  });

const main = async (): Promise<void> => {
  const password = process.stdin.isTTY
    ? await readHiddenPassword()
    : await readPipedPassword();

  if (password.length === 0) {
    process.stderr.write("Пароль не может быть пустым.\n");
    process.exitCode = 1;
    return;
  }

  const encoded = await hashPassword(password);
  process.stdout.write(`ADMIN_PASSWORD_HASH=${encoded}\n`);
};

main().catch(() => {
  // Без деталей: в тексте ошибки не должно оказаться введённого пароля.
  process.stderr.write("Не удалось создать хеш пароля.\n");
  process.exitCode = 1;
});
