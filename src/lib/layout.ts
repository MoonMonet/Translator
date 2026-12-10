const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,./`" + 'QWERTYUIOP{}ASDFGHJKL:"ZXCVBNM<>?~' + '@#$^&';
const RU = "йцукенгшщзхъфывапролджэячсмитьбю.ё" + "ЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,Ё" + '"№;:?';

const EN_TO_RU = new Map<string, string>();
const RU_TO_EN = new Map<string, string>();
for (let i = 0; i < EN.length; i++) {
  EN_TO_RU.set(EN[i], RU[i]);
  if (!RU_TO_EN.has(RU[i])) RU_TO_EN.set(RU[i], EN[i]);
}

type Script = "latin" | "cyrillic";

const EN_ALPHA = "abcdefghijklmnopqrstuvwxyz";
const RU_ALPHA = "абвгдежзийклмнопрстуфхцчшщъыьэюя";

const EN_TABLE =
  "ggfghhhhhkjhgiifmhfghjjonmzohghililiokfheoipfgejjlmklfeinleoqnempemnfpwfilfoowkwjesjqftsegwhhroerpglggstsiqfflnjemklenrilkgnthjnhmlxjqdhkhgjkkmkpngifkinefhkkljloefooqefqpesqfpoepvgmifvqvithfmqnenihfsrgkhgpufkmgsnxisdemooemppespjkkeothnihqlxgrfgjfgiiiplplgiegioifgkiqnqiidrpleppofmprpneornmndprrnrkfkmndlnieplhkihlujhkipjshueelljelmoetlfllfltpljhlopgrfdhnpenrpeusmhkfguolphqpvivefmggekfmfnklmjgmolhfilmqknejihhkkhmipkggeigoeghgjikmmifoopeosefrpgomfhxfihhsovjthirprnrrrkrrrrrprnppparprrrjejiieljkeqkkiifjqiihhlmuhpfgnhpfnpgfrkjikhhmofehplzjrdfnkqempgdsrjmmfozfkihsmwhnfhihiikipiomffekirfegpmrmonkevrpcsqrdvsnvogrvmnrjpvslvjdjmjelngerlilheluiilmsmukqgfmgsgmqjdsskmogfoslfijnigqehkhjinjnjrpghhihrhhhlqmlpnbeloncqpkfqojmnfoqomnkonthhg";
const RU_TABLE =
  "jhfihmkgiuhjhffegfihkkmkkoyyympnytjhihmjgmmigifpihgdnnkljllxxxqnkffqjplennfukfjheuejmgumqomkkhmunlkcqmqlfrjgwjhnheljilkwrsnmppfnwukletmtmjttftlfngdteqrhtrtmttttttttienimmemmfviilfelgimgsnnlmvphkvnliojhjgnjhlkifiekhffglolkijlxxxxrleelsofdosdsilofksmsqissspssssmsssicigigiklgulhhfguhsmiuuqnsulhnsoljmkejjflhnhhiiglkhgdomlihmlxxxuoiiusuupuusuujnmipusiluorpmnruusuuuadvkvpltpfvngtidvfkigvtmrqvvvvvtvfennmmemoevjlpkepvnmhsrvlqtvievigkekrnsdsnfukimhejmkuhpuumuougousjgfuqolfppexkssfexokihosmltptejxoijrgfigkjiljhghhlhfegmnknikmxxxsqlfgvvvvfvvgvlgvkdodnlhtvsnrqvjmvtlmdmkkkekmewkmkiemokjhqmolmnwilwmhiimjnmipuixghiiggljdjolnlnrpkluqdlgphpogrrgxkknigohlojuqsnpqribvpkilhihglhinnhhgiqgggeroioghjvvvpkmheppppeppdpphlkepgnjhippppppjpppniesfnsmssfspfigdshmkhsssppspsssssgdrirrdrrdrkrnnirrrrlrrprrrrjrrrreetmttdttdthkoeltltjhttttnttthtttlesissessdsgglfjkosiissspsssskspsjerorrcrrcrrrrimrjrrirrrrrrrrlrrrlmmmmmbmmmmmmmmmmmmmmmmmmmmmmmmjcmvkekjmlkobijjkvjihhoskokinvvvvvpiwnuqqktnwwlungqswdnwuwqnnnwwwwolbnnnhinnjnndfgingggfngknnnnnnnnnnkmeljgqiiqmhjjiqmhihqnhlfkeqqqqqqevmkjipkiqmkmlhvlljepvnnlokvvvvopb";

const MODELS = {
  latin: { alpha: EN_ALPHA, table: EN_TABLE, vowels: new Set("aeiouy") },
  cyrillic: { alpha: RU_ALPHA, table: RU_TABLE, vowels: new Set("аеиоуыэюя") },
};

const SHORT_WORDS = {
  latin: new Set(
    (
      "a i an am as at be by do go he hi if in is it me my no of oh ok on or so to up us we ya yo " +
      "all and any are bad big boy but bye can did dog don eat end far few for fun get god got had has " +
      "her hey him his how its let lol lot man may new nor not now off old omg one our out own pls put " +
      "ran red run saw say see set she sir six sun ten the thx too top try two use was way who why " +
      "wow wtf yep yes yet you idk btw brb ask car cat day fly job key kid law lay leg lie map mom " +
      "pay per pet pop pro raw sea sky son tea tip toy war win won"
    ).split(" ")
  ),
  cyrillic: new Set(
    (
      "а в и к о с у я до же за из ли мы на не ни но ну об он от по со то ты уж да вы её ее им их " +
      "мне мой моя нам нас нет они оно она под при про раз сам так там тут уже чем что это эта эти " +
      "все всё вот где кто как ещё еще иди бы был быв для его без вам вас ваш наш чё че ща щас ага " +
      "угу ок лол вау ой ах эх ух ох эй фу нах хуй хер бля год дом сын мир час два три сто тот той " +
      "том кот лес нос рот сок чай сыр мяч бег шаг люд имя ему ей ней ним них"
    ).split(" ")
  ),
};

const TRAILING_PUNCT = ".,!?:;)\"'»";
const LEADING_PUNCT = "(\"'«";

function transitionCost(table: string, alpha: string, from: number, to: number): number {
  const width = alpha.length + 1;
  return (table.charCodeAt(from * width + to) - 97) / 1.5;
}

function cost(word: string, script: Script): { cost: number; letters: number } | null {
  const { alpha, table, vowels } = MODELS[script];
  let w = word.toLowerCase();
  if (script === "cyrillic") w = w.replace(/ё/g, "е");

  const idx: number[] = [];
  for (const ch of w) {
    const i = alpha.indexOf(ch);
    if (i >= 0) idx.push(i);
  }
  if (idx.length < 2) return null;

  let total = transitionCost(table, alpha, 0, idx[0]);
  for (let i = 1; i < idx.length; i++) total += transitionCost(table, alpha, idx[i - 1] + 1, idx[i]);
  total += transitionCost(table, alpha, idx[idx.length - 1] + 1, alpha.length);
  let c = total / (idx.length + 1);

  let core = word.toLowerCase();
  while (core && LEADING_PUNCT.includes(core[0])) core = core.slice(1);
  while (core && TRAILING_PUNCT.includes(core[core.length - 1])) core = core.slice(0, -1);
  let bad = 0;
  for (const ch of core) {
    if (!/\p{L}/u.test(ch) && !"-'’".includes(ch)) bad++;
  }
  c += 3 * bad;

  if (idx.length >= 3 && !idx.some((i) => vowels.has(alpha[i]))) c += 1;
  return { cost: c, letters: idx.length };
}

function scriptOf(word: string): Script | null {
  const hasLatin = /[A-Za-z]/.test(word);
  const hasCyr = /[А-Яа-яЁё]/.test(word);
  if (hasLatin && !hasCyr) return "latin";
  if (hasCyr && !hasLatin) return "cyrillic";
  return null;
}

function convert(word: string, to: Script): string {
  const map = to === "cyrillic" ? EN_TO_RU : RU_TO_EN;
  let out = "";
  for (const ch of word) out += map.get(ch) ?? ch;
  return out;
}

function isProtected(word: string): boolean {
  return /\d|@.*\.|:\/\/|^www\.|[_=$\\|]/.test(word) || /^[A-Z0-9]{2,}$/.test(word);
}

interface WordInfo {
  start: number;
  end: number;
  text: string;
  wrong: boolean;
  neutral?: boolean;
  to?: Script;
  converted?: string;
}

function analyze(text: string, start: number, end: number): WordInfo {
  const word = text.slice(start, end);
  const info: WordInfo = { start, end, text: word, wrong: false };
  if (isProtected(word)) return info;

  const script = scriptOf(word);
  if (!script) return info;
  const to: Script = script === "latin" ? "cyrillic" : "latin";
  const converted = convert(word, to);
  if (scriptOf(converted) !== to) return info;

  const letters = word.replace(/[^\p{L}]/gu, "").toLowerCase();
  const convertedLetters = converted.replace(/[^\p{L}]/gu, "").toLowerCase();
  if (letters.length <= 3) {
    if (SHORT_WORDS[script].has(letters)) return info;
    if (SHORT_WORDS[to].has(convertedLetters)) {
      if (letters.length < 2) info.neutral = true;
      else info.wrong = true;
      info.to = to;
      info.converted = converted;
      return info;
    }
    if (letters.length < 2) return info;
  }

  const own = cost(word, script);
  const other = cost(converted, to);
  if (!own || !other) return info;
  const margin = 0.75 + (Math.max(own.letters, other.letters) <= 3 ? 1 : 0);
  if (own.cost - other.cost >= margin && other.cost <= 7 && own.cost >= 3.5) {
    info.wrong = true;
    info.to = to;
    info.converted = converted;
  } else if (own.letters <= 3 && other.cost <= 7 && other.cost <= own.cost + 0.5) {
    info.neutral = true;
    info.to = to;
    info.converted = converted;
  }
  return info;
}

export interface LayoutFix {
  text: string;
  to: "en" | "ru";
  changes: { from: string; to: string }[];
}

export async function switchSystemLayout(to: "en" | "ru"): Promise<void> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("switch_keyboard_layout", { target: to });
  } catch (e) {
    console.warn("Could not switch the system keyboard layout:", e);
  }
}

export function fixKeyboardLayout(
  text: string,
  opts: { minRun?: number; onlyCompleteWords?: boolean } = {}
): LayoutFix | null {
  const minRun = opts.minRun ?? 2;
  const words: WordInfo[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    words.push(analyze(text, m.index, m.index + m[0].length));
  }
  if (opts.onlyCompleteWords && words.length && !/\s$/.test(text)) {
    words.pop();
  }

  const toConvert: WordInfo[] = [];
  let run: WordInfo[] = [];
  const flush = () => {
    while (run.length && run[run.length - 1].neutral) run.pop();
    if (run.some((w) => !w.neutral) && run.length >= minRun) toConvert.push(...run);
    run = [];
  };
  const pending: WordInfo[] = [];
  for (const w of words) {
    if (w.neutral && !run.length) {
      pending.push(w);
      continue;
    }
    if (w.wrong && !run.length && pending.length && pending.every((p) => p.to === w.to)) {
      run.push(...pending);
    }
    if (!w.neutral) pending.length = 0;
    const dir = run.find((r) => !r.neutral)?.to;
    if (w.wrong && (!dir || dir === w.to)) {
      run.push(w);
    } else if (w.neutral && dir && dir === w.to) {
      run.push(w);
    } else {
      flush();
      if (w.wrong) run.push(w);
    }
  }
  flush();
  if (!toConvert.length) return null;

  let out = "";
  let pos = 0;
  for (const w of toConvert) {
    out += text.slice(pos, w.start) + w.converted;
    pos = w.end;
  }
  out += text.slice(pos);

  const changes: { from: string; to: string }[] = [];
  let groupStart = -1;
  let groupEnd = -1;
  for (const w of toConvert) {
    if (groupStart >= 0 && /^\s+$/.test(text.slice(groupEnd, w.start))) {
      groupEnd = w.end;
    } else {
      if (groupStart >= 0) changes.push({ from: text.slice(groupStart, groupEnd), to: out.slice(groupStart, groupEnd) });
      groupStart = w.start;
      groupEnd = w.end;
    }
  }
  if (groupStart >= 0) changes.push({ from: text.slice(groupStart, groupEnd), to: out.slice(groupStart, groupEnd) });

  const lastTo = toConvert[toConvert.length - 1].to === "cyrillic" ? "ru" : "en";
  return { text: out, changes, to: lastTo };
}
