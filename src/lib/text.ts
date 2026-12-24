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
 * Turkish plural, possessive and case endings on folded text: "-lere", "-lerin", "-de", "-inin", "-yla".
 * Which ones are possible depends on the last letter, and getting that right is what keeps "dünya"
 * (world) from reading as "dün" (yesterday) plus an ending.
 */
const CASE_AFTER_CONSONANT = "(?:[iu]n|[iu]|[ae]|[dt][ae]n?|l[ae]|c[ae])";
const CASE_AFTER_VOWEL = "(?:n[iu]n|y[iu]|y[ae]|d[ae]n?|yl[ae]|c[ae])";
const CASE_AFTER_POSSESSIVE = "(?:n[iu]n|n[iu]|n[ae]|nd[ae]n?|yl[ae]|nc[ae])";
const TAIL_AFTER_CONSONANT = `(?:[iu]${CASE_AFTER_POSSESSIVE}|[iu](?:m[iu]z|n[iu]z|m)${CASE_AFTER_CONSONANT}?|${CASE_AFTER_CONSONANT})?`;
const TAIL_AFTER_VOWEL = `(?:s[iu]${CASE_AFTER_POSSESSIVE}?|(?:m[iu]z|n[iu]z|m)${CASE_AFTER_CONSONANT}?|${CASE_AFTER_VOWEL})?`;
const AFTER_CONSONANT = new RegExp(`^(?:l[ae]r)?${TAIL_AFTER_CONSONANT}(?:ki)?$`);
const AFTER_VOWEL = new RegExp(`^(?:l[ae]r${TAIL_AFTER_CONSONANT}|${TAIL_AFTER_VOWEL})(?:ki)?$`);

const endsWell = (stem: string, rest: string) => (/[aeiou]$/.test(stem) ? AFTER_VOWEL : AFTER_CONSONANT).test(rest);

const SOFTENED: Record<string, string> = { p: "b", t: "d", k: "g" };

/** True when `word` is `stem`, optionally carrying Turkish endings or an English plural. Both folded. */
export function matchesStem(word: string, stem: string): boolean {
  if (word === stem) return true;
  // "ile" (with) is far more common than "il" (province) with an ending.
  if (stem.length < 2 || word.length <= stem.length - 1 || word === "ile") return false;
  if (word.startsWith(stem)) {
    const rest = word.slice(stem.length);
    return endsWell(stem, rest) || (stem.length >= 3 && (rest === "s" || rest === "es"));
  }
  // category -> categories
  if (stem.length > 3 && stem.endsWith("y") && word === `${stem.slice(0, -1)}ies`) return true;
  // adet -> adedi, renk -> rengi
  const soft = SOFTENED[stem.at(-1) ?? ""];
  if (soft && stem.length >= 3) {
    const softStem = stem.slice(0, -1) + soft;
    const rest = word.slice(softStem.length);
    if (word.startsWith(softStem) && /^[aeiu]/.test(rest)) return endsWell(softStem, rest);
  }
  // sehir -> sehre: the last vowel drops before an ending that starts with one.
  if (stem.length >= 4 && /[iu][rnlz]$/.test(stem)) {
    const short = stem.slice(0, -2) + stem.at(-1);
    const rest = word.slice(short.length);
    return word.startsWith(short) && /^[aeiu]/.test(rest) && endsWell(short, rest);
  }
  return false;
}
