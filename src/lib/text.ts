/**
 * Folds text so that "Şehir", "SEHIR" and "şehir" compare equal.
 * Turkish needs its own rules: İ/I/ı all fold to "i", which toLowerCase() alone gets wrong.
 */
export function fold(input: string): string {
  return input
    .replace(/[İIı]/g, "i")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .trim();
}

export interface Token {
  /** Folded form used for matching. */
  text: string;
  /** As the person typed it, used in messages. */
  raw: string;
  /** What followed an apostrophe: "da" in "İstanbul'da". */
  suffix: string;
}

const APOSTROPHE = /['’‘`´]/;

/** Splits a question into words and numbers. "İstanbul'da" becomes "istanbul" with the suffix "da". */
export function tokenize(question: string): Token[] {
  const tokens: Token[] = [];
  // Numbers keep their separators (1.250,50) but not a trailing full stop.
  const pattern = /\d+(?:[.,]\d+)*|[\p{L}\p{M}]+(?:['’‘`´][\p{L}\p{M}]+)?|[₺$€£%]/gu;
  const matches = [...question.matchAll(pattern)];
  matches.forEach((match, index) => {
    const raw = match[0];
    const previous = matches[index - 1];
    const joinedByApostrophe =
      previous !== undefined &&
      /\d$/.test(previous[0]) &&
      match.index === previous.index + previous[0].length + 1 &&
      APOSTROPHE.test(question[match.index - 1] ?? "");
    if (joinedByApostrophe) {
      // "2025'te": the suffix belongs to the number before it.
      const last = tokens.at(-1);
      if (last) last.suffix = fold(raw);
      return;
    }
    const [head = raw, tail = ""] = raw.split(APOSTROPHE);
    tokens.push({ text: fold(head), raw, suffix: fold(tail) });
  });
  return tokens;
}

/**
 * Turkish case, plural and possessive endings, on folded text. Covers "-lere", "-lerin",
 * "-de", "-den", "-i", "-sinin", "-yla" and their vowel-harmony variants.
 */
const SUFFIXES =
  /^(?:l[ae]r)?(?:[iu]m[iu]z|[iu]n[iu]z|s[iu]|[iu])?(?:n?[iu]n|n?[dt][ae]n?|n?[ae]|y[iuae]|n[iu]|y?l[ae]|c[ae])?(?:ki)?$/;

const SOFTENED: Record<string, string> = { p: "b", t: "d", k: "g" };

/** True when `word` is `stem`, optionally carrying Turkish endings or an English plural. Both folded. */
export function matchesStem(word: string, stem: string): boolean {
  if (word === stem) return true;
  if (stem.length < 2 || word.length <= stem.length) return false;
  if (word.startsWith(stem)) {
    const rest = word.slice(stem.length);
    // Short stems ("il", "ay") would swallow unrelated words such as "ilk", so they need a clean ending.
    return SUFFIXES.test(rest) || (stem.length >= 3 && (rest === "s" || rest === "es"));
  }
  // category -> categories
  if (stem.length > 3 && stem.endsWith("y") && word === `${stem.slice(0, -1)}ies`) return true;
  // adet -> adedi, renk -> rengi
  const last = stem.at(-1) ?? "";
  const soft = SOFTENED[last];
  if (soft && stem.length >= 3) {
    const softStem = stem.slice(0, -1) + soft;
    if (word.startsWith(softStem)) return SUFFIXES.test(word.slice(softStem.length)) && word.length > softStem.length;
  }
  return false;
}
