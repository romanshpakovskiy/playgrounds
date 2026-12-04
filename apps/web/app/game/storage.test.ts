import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BEST_SCORE_KEY,
  getStorage,
  parseBestScore,
  readBestScore,
  writeBestScore,
} from "./storage";

/** Минимальный совместимый с Storage объект на Map. */
const createStorage = (): { storage: Storage; dump: Map<string, string> } => {
  const dump = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return dump.size;
    },
    clear: () => dump.clear(),
    getItem: (key) => dump.get(key) ?? null,
    key: (index) => [...dump.keys()][index] ?? null,
    removeItem: (key) => {
      dump.delete(key);
    },
    setItem: (key, value) => {
      dump.set(key, String(value));
    },
  };
  return { storage, dump };
};

describe("parseBestScore", () => {
  it("reads a non-negative integer", () => {
    expect(parseBestScore("0")).toBe(0);
    expect(parseBestScore("12")).toBe(12);
    expect(parseBestScore(" 7 ")).toBe(7);
    expect(parseBestScore(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("rejects everything else", () => {
    for (const raw of [
      null,
      "",
      "  ",
      "abc",
      "-3",
      "2.5",
      "1e3",
      "0x10",
      "Infinity",
      "NaN",
      "12abc",
      String(Number.MAX_SAFE_INTEGER + 1),
    ]) {
      expect(parseBestScore(raw)).toBeNull();
    }
  });
});

describe("readBestScore", () => {
  it("returns the stored record", () => {
    const { storage, dump } = createStorage();
    dump.set(BEST_SCORE_KEY, "9");

    expect(readBestScore(storage)).toBe(9);
  });

  it("returns null when there is no record or it is corrupted", () => {
    const { storage, dump } = createStorage();

    expect(readBestScore(storage)).toBeNull();

    dump.set(BEST_SCORE_KEY, "broken");
    expect(readBestScore(storage)).toBeNull();
  });

  it("survives missing and throwing storage", () => {
    expect(readBestScore(null)).toBeNull();

    const { storage } = createStorage();
    storage.getItem = () => {
      throw new Error("SecurityError: The operation is insecure.");
    };

    expect(readBestScore(storage)).toBeNull();
  });
});

describe("writeBestScore", () => {
  it("stores the record as plain digits under the project key", () => {
    const { storage, dump } = createStorage();

    expect(writeBestScore(storage, 14)).toBe(true);
    expect(dump.get(BEST_SCORE_KEY)).toBe("14");
    expect(readBestScore(storage)).toBe(14);
  });

  it("uses the playgrounds key prefix", () => {
    expect(BEST_SCORE_KEY.startsWith("playgrounds.")).toBe(true);
  });

  it("refuses scores that are not non-negative integers", () => {
    const { storage, dump } = createStorage();

    for (const score of [-1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(writeBestScore(storage, score)).toBe(false);
    }
    expect(dump.size).toBe(0);
  });

  it("survives missing and throwing storage", () => {
    expect(writeBestScore(null, 3)).toBe(false);

    const { storage, dump } = createStorage();
    storage.setItem = () => {
      throw new Error("QuotaExceededError");
    };

    expect(writeBestScore(storage, 3)).toBe(false);
    expect(dump.size).toBe(0);
  });
});

describe("getStorage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns localStorage when the browser provides it", () => {
    const { storage } = createStorage();
    vi.stubGlobal("window", { localStorage: storage });

    expect(getStorage()).toBe(storage);
  });

  it("returns null when access to localStorage throws", () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("SecurityError: The operation is insecure.");
      },
    });

    expect(getStorage()).toBeNull();
  });

  it("returns null outside the browser", () => {
    vi.stubGlobal("window", undefined);

    expect(getStorage()).toBeNull();
  });
});
