"""Builds content/skills.json and content/items.json from the batch 1 script.

Every item here uses only text that is in the reviewed recording script, so each one
has a matching clip once it is recorded. Run: python3 scripts/make_content.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
script = json.loads((ROOT / "content/script/batch1.json").read_text(encoding="utf-8"))
lines = {l["id"]: l for f in script["files"] for l in f["lines"]}

# Letter skills: (skill id, glyph shown, clip id, Hebrew label for the parent)
LETTERS = [
    ("L_ALEF", "א", "C1", "אָלֶף"), ("L_BET", "בּ", "C2", "בֵּית"), ("L_GIMEL", "ג", "C3", "גִּימֶל"),
    ("L_DALET", "ד", "C4", "דָּלֶת"), ("L_HE", "ה", "C5", "הֵא"), ("L_VAV", "ו", "C6", "וָו"),
    ("L_ZAYIN", "ז", "C7", "זַיִן"), ("L_HET", "ח", "C8", "חֵית"), ("L_TET", "ט", "C9", "טֵית"),
    ("L_YUD", "י", "C10", "יוּד"), ("L_KAF", "כּ", "C11", "כַּף"), ("L_LAMED", "ל", "C12", "לָמֶד"),
    ("L_MEM", "מ", "C13", "מֵם"), ("L_NUN", "נ", "C14", "נוּן"), ("L_SAMEKH", "ס", "C15", "סָמֶךְ"),
    ("L_AYIN", "ע", "C16", "עַיִן"), ("L_PE", "פּ", "C17", "פֵּא"), ("L_TSADI", "צ", "C18", "צָדִי"),
    ("L_QOF", "ק", "C19", "קוֹף"), ("L_RESH", "ר", "C20", "רֵישׁ"), ("L_SHIN", "שׁ", "C21", "שִׁין"),
    ("L_TAV", "ת", "C22", "תָּו"),
]
CORE = ["L_MEM", "L_LAMED", "L_BET", "L_DALET", "L_SAMEKH"]
LETTER_OF = {"מ": "L_MEM", "ל": "L_LAMED", "ב": "L_BET", "ד": "L_DALET", "ס": "L_SAMEKH"}
VOWELS = [("D_CV_A", "a", "קָמַץ / פַּתָּח"), ("D_CV_I", "i", "חִירִיק"), ("D_CV_O", "o", "חוֹלָם"),
          ("D_CV_U", "u", "שׁוּרוּק"), ("D_CV_E", "e", "סֶגּוֹל")]

skills = []
for sid, glyph, clip, label in LETTERS:
    skills.append({"id": sid, "domain": "L", "label": f"שם האות {glyph} ({label})", "glyph": glyph,
                   "prereqs": [], "intro": "letter"})
for sid, v, label in VOWELS:
    skills.append({"id": sid, "domain": "V", "label": f"פענוח עיצור עם {label} ({v})",
                   "prereqs": ["L_MEM"], "intro": "vowel", "vowel": v})
skills += [
    {"id": "D_SIMPLE_WORD", "domain": "D", "label": "קריאת מילה מנוקדת והתאמה לתמונה",
     "prereqs": ["D_CV_A", "D_CV_U"], "intro": "word"},
    {"id": "W_BUILD_WORD", "domain": "W", "label": "בניית מילה מאריחים לפי שמיעה",
     "prereqs": ["D_CV_A", "D_CV_O"], "intro": None},
    {"id": "R_SENTENCE", "domain": "R", "label": "קריאת משפט קצר והבנה",
     "prereqs": ["D_SIMPLE_WORD"], "intro": "word"},
    {"id": "W_ARRANGE_SENTENCE", "domain": "W", "label": "סידור מילים למשפט ששמע",
     "prereqs": ["D_SIMPLE_WORD"], "intro": None},
]
other_letters = [s for s, *_ in LETTERS if s not in CORE]
sequence = CORE + [v[0] for v in VOWELS[:4]] + ["D_SIMPLE_WORD", "W_BUILD_WORD", "D_CV_E",
                                                "R_SENTENCE", "W_ARRANGE_SENTENCE"] + other_letters

items = []
def item(**kw):
    kw.setdefault("reviewStatus", "approved")
    kw.setdefault("source", "curated")
    kw.setdefault("version", 1)
    kw.setdefault("ageBands", ["5-7", "8-11"])
    kw.setdefault("oralVocabularyLevel", "common")
    assert kw["audioAssetId"] in lines, kw["audioAssetId"]
    assert lines[kw["audioAssetId"]]["text"].rstrip(".?!").replace(",", "") .strip() != ""
    items.append(kw)

for sid, glyph, clip, label in LETTERS:
    item(id=f"letter-{sid}", kind="letter", pointedText=glyph, targetSkillIds=[sid], prerequisiteSkillIds=[],
         audioAssetId=clip, templates=["findLetter"])

for line in script["files"][3]["lines"]:  # File D syllables
    text = line["text"]
    vowel = {"a": "D_CV_A", "i": "D_CV_I", "o": "D_CV_O", "u": "D_CV_U", "e": "D_CV_E"}[line["say"][-1]]
    letter = LETTER_OF[text[0]]
    item(id=f"syl-{line['say']}", kind="syllable", pointedText=text, targetSkillIds=[vowel],
         prerequisiteSkillIds=[letter], audioAssetId=line["id"], templates=["syllable"],
         consonant=letter, vowel=line["say"][-1])

WORDS = {  # clip: (prereqs, picture emoji or None)
    "E1": (["L_MEM", "D_CV_A"], None), "E2": (["L_MEM", "D_CV_I"], None),
    "E3": (["L_LAMED", "D_CV_I"], None), "E4": (["L_LAMED", "D_CV_O"], None),
    "E5": (["L_BET", "D_CV_A"], None), "E6": (["L_BET", "D_CV_O"], None),
    "E7": (["L_SAMEKH", "D_CV_U"], "🐴"), "E8": (["L_SAMEKH", "L_DALET", "D_CV_O"], None),
    "E9": (["L_DALET", "D_CV_O"], None), "E10": (["L_DALET", "D_CV_O", "D_CV_A"], None),
    "E11": (["L_ALEF", "L_BET", "D_CV_A"], "👨"), "E12": (["L_ALEF", "L_MEM", "D_CV_I", "D_CV_A"], "👩"),
    "E13": (["L_SAMEKH", "L_BET", "D_CV_A"], "👴"), "E14": (["L_SAMEKH", "L_LAMED", "D_CV_A"], "🧺"),
    "E15": (["L_BET", "D_CV_U", "D_CV_A"], "🪆"), "E16": (["L_LAMED", "L_MEM", "D_CV_A"], None),
    "E17": (["L_DALET", "L_LAMED", "D_CV_A", "D_CV_I"], "🪣"),
}
DAGESH_FORTE = {"E11", "E12", "E13", "E15", "E16", "E17"}
for clip, (pre, pic) in WORDS.items():
    l = lines[clip]
    templates = ["builder"] + (["readMatch"] if pic else [])
    targets = ["W_BUILD_WORD"] + (["D_SIMPLE_WORD"] if pic else [])
    item(id=f"word-{clip}", kind="word", pointedText=l["text"], targetSkillIds=targets,
         prerequisiteSkillIds=pre, audioAssetId=clip, templates=templates, picture=pic,
         meaning=l["meaning"], introducedPatterns=["dagesh-forte-no-sound-change"] if clip in DAGESH_FORTE else [])

SENTENCES = {
    "E18": (["L_DALET", "L_BET", "D_CV_O", "D_CV_A"], None, ["דּוֹד", "בָּא"]),
    "E19": (["L_MEM", "L_BET", "D_CV_I", "D_CV_A"], None, ["מִי", "בָּא?"]),
    "E20": (["L_ALEF", "L_BET", "D_CV_A"], "👨", ["אַבָּא", "בָּא."]),
    "E21": (["L_SAMEKH", "L_BET", "D_CV_O", "D_CV_A"], "👴", ["בּוֹא,", "סַבָּא!"]),
}
for clip, (pre, pic, words) in SENTENCES.items():
    l = lines[clip]
    templates = ["arrange"] + (["sentencePick"] if pic else [])
    targets = ["W_ARRANGE_SENTENCE"] + (["R_SENTENCE"] if pic else [])
    item(id=f"sent-{clip}", kind="sentence", pointedText=l["text"], targetSkillIds=targets,
         prerequisiteSkillIds=pre + ["D_SIMPLE_WORD"], audioAssetId=clip, templates=templates,
         picture=pic, meaning=l["meaning"], words=words)

(ROOT / "content/skills.json").write_text(json.dumps(
    {"version": 1, "sequence": sequence, "core": CORE, "skills": skills}, ensure_ascii=False, indent=1) + "\n",
    encoding="utf-8")
(ROOT / "content/items.json").write_text(json.dumps(
    {"version": 1, "items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(len(skills), "skills,", len(items), "items")

# ======================= stage 2 =======================
b2 = json.loads((ROOT / "content/script/batch2.json").read_text(encoding="utf-8"))
lines2 = {l["id"]: l for f in b2["files"] for l in f["lines"]}
lines.update(lines2)

LETTER_SKILL = {"א": "L_ALEF", "ב": "L_BET", "ג": "L_GIMEL", "ד": "L_DALET", "ה": "L_HE", "ו": "L_VAV", "ז": "L_ZAYIN",
                "ח": "L_HET", "ט": "L_TET", "י": "L_YUD", "כ": "L_KAF", "ך": "L_KAF", "ל": "L_LAMED", "מ": "L_MEM", "ם": "L_MEM",
                "נ": "L_NUN", "ן": "L_NUN", "ס": "L_SAMEKH", "ע": "L_AYIN", "פ": "L_PE", "ף": "L_PE", "צ": "L_TSADI", "ץ": "L_TSADI",
                "ק": "L_QOF", "ר": "L_RESH", "ש": "L_SHIN", "ת": "L_TAV"}
SET2 = {"ת", "ר", "נ", "ן", "ג", "ש", "כ", "ק"}
VOWEL_SKILL = {"ָ": "D_CV_A", "ַ": "D_CV_A", "ִ": "D_CV_I", "ֹ": "D_CV_O", "ֺ": "D_CV_O",
               "ֻ": "D_CV_U", "ֶ": "D_CV_E", "ֵ": "D_CV_E"}
MARKS = set(chr(c) for c in range(0x0591, 0x05C8))


def clusters(text):
    out = []
    for ch in text:
        if ch in MARKS and out:
            out[-1] += ch
        elif "א" <= ch <= "ת":
            out.append(ch)
    return out


DAGESH = "\u05BC"
SET3 = {"ח", "ט", "ז", "צ", "ץ", "ך", "ף"}


def prereqs_for(text):
    """Letters and vowels a word or sentence uses, so it is shown only once those are taught."""
    need = set()
    cl = clusters(text)
    for i, c in enumerate(cl):
        base, marks = c[0], c[1:]
        vowel_marks = [m for m in marks if m in VOWEL_SKILL]
        if base == "ו" and ("\u05B9" in marks or (marks == DAGESH and i > 0)):
            need.add("D_CV_O" if "\u05B9" in marks else "D_CV_U")
            continue
        silent_end = base in "הא" and not vowel_marks and i == len(cl) - 1
        mater = base == "י" and not vowel_marks and i > 0
        hard = DAGESH in marks
        if base == "ב":
            need.add("L_BET" if hard else "L_VET")
            if not hard: need.add("D_CV_SET3")
        elif base == "כ":
            need.add("L_KAF" if hard else "L_CHAF")
            need.add("D_CV_SET2" if hard else "D_CV_SET3")
        elif base == "פ":
            need.add("L_PE" if hard else "L_FE")
            need.add("D_CV_SET3")
        elif base == "ך":
            need.update(["L_KAF_FINAL", "D_CV_SET3"])
        elif base == "ף":
            need.update(["L_PE_FINAL", "D_CV_SET3"])
        elif base == "ץ":
            need.update(["L_TSADI_FINAL", "D_CV_SET3"])
        elif not silent_end and not mater:
            need.add(LETTER_SKILL[base])
        for m in vowel_marks:
            need.add(VOWEL_SKILL[m])
        if base in SET2 and base != "כ":
            need.add("D_CV_SET2")
        if base in SET3:
            need.add("D_CV_SET3")
        if base == "ם":
            need.add("L_MEM_FINAL")
        if base == "ן":
            need.add("L_NUN_FINAL")
    return sorted(need)


SOUNDS = {"L_KAF": "k", "L_QOF": "k", "L_TAV": "t", "L_TET": "t", "L_CHAF": "x", "L_HET": "x", "L_VET": "v", "L_VAV": "v"}


skills += [
    {"id": "D_CV_SET2", "domain": "V", "stage": 2, "label": "פענוח הברות עם ת ר נ ג שׁ כּ ק", "prereqs": ["D_CV_A", "D_CV_I"], "intro": "vowel"},
    {"id": "L_MEM_FINAL", "domain": "L", "stage": 2, "label": "מם סופית ם", "glyph": "ם", "prereqs": ["L_MEM"], "intro": "letter"},
    {"id": "L_NUN_FINAL", "domain": "L", "stage": 2, "label": "נון סופית ן", "glyph": "ן", "prereqs": ["L_NUN"], "intro": "letter"},
    {"id": "D_WORD_2", "domain": "D", "stage": 2, "label": "קריאת מילים קשות יותר והתאמה לתמונה", "prereqs": ["D_CV_SET2"], "intro": "word"},
    {"id": "W_BUILD_2", "domain": "W", "stage": 2, "label": "איות מילים קשות יותר", "prereqs": ["D_CV_SET2"], "intro": None},
    {"id": "R_SENTENCE_2", "domain": "R", "stage": 2, "label": "קריאת משפט שלם והבנה (תמונות דומות)", "prereqs": ["D_WORD_2"], "intro": None},
    {"id": "W_ARRANGE_2", "domain": "W", "stage": 2, "label": "בניית משפט ארוך יותר", "prereqs": ["D_WORD_2"], "intro": None},
]
for s_ in skills:
    s_.setdefault("stage", 1)
sequence += ["D_CV_SET2", "L_MEM_FINAL", "L_NUN_FINAL", "D_WORD_2", "W_BUILD_2", "R_SENTENCE_2", "W_ARRANGE_2"]

CONS = {"ת": "L_TAV", "ר": "L_RESH", "נ": "L_NUN", "ג": "L_GIMEL", "ש": "L_SHIN", "כ": "L_KAF", "ק": "L_QOF"}
for line in b2["files"][0]["lines"]:
    letter = CONS[line["text"][0]]
    item(id=f"syl2-{line['say']}-{letter[2:].lower()}", kind="syllable", pointedText=line["text"], targetSkillIds=["D_CV_SET2"],
         prerequisiteSkillIds=[letter], audioAssetId=line["id"], templates=["syllable"], consonant=letter, vowel=line["say"][-1],
         sound=SOUNDS.get(letter, letter))

item(id="letter-L_MEM_FINAL", kind="letter", pointedText="ם", targetSkillIds=["L_MEM_FINAL"], prerequisiteSkillIds=["L_MEM"],
     audioAssetId="G1", templates=["findLetter"])
item(id="letter-L_NUN_FINAL", kind="letter", pointedText="ן", targetSkillIds=["L_NUN_FINAL"], prerequisiteSkillIds=["L_NUN"],
     audioAssetId="G2", templates=["findLetter"])

PICS = {"G4": "⚽", "G5": "🥅", "G6": "🦵", "G8": "🌈", "G9": "🌉", "G10": "☀️", "G11": "🕯️", "G12": "🐟", "G13": "🍓",
        "G14": "🍌", "G15": "🐅", "G16": "🐫", "G17": "⛵", "G18": "🥤", "G19": "🪑", "G20": "🎂", "G21": "💡", "G22": "👋",
        "G24": "🍲", "G25": "🍋", "G26": "🎈", "G27": "🎵", "G28": "🎻", "G29": "🧄"}
for i in range(3, 31):
    cid = f"G{i}"
    l = lines2[cid]
    pic = PICS.get(cid)
    item(id=f"word2-{cid}", kind="word", pointedText=l["text"], targetSkillIds=["W_BUILD_2"] + (["D_WORD_2"] if pic else []),
         prerequisiteSkillIds=prereqs_for(l["text"]), audioAssetId=cid, templates=["builder"] + (["readMatch"] if pic else []),
         picture=pic, meaning=l["meaning"], stage=2)

SCENE = {"H1": "🐟|in|🧺", "H2": "🐟|in|⛵", "H3": "🐫|in|⛵", "H4": "🐫|on|🌉", "H5": "🐟|on|🌉", "H6": "⚽|in|🥅",
         "H7": "🎈|on|🪑", "H8": "🍓|on|🎂"}
for i in range(1, 13):
    cid = f"H{i}"
    l = lines2[cid]
    pic = SCENE.get(cid)
    item(id=f"sent2-{cid}", kind="sentence", pointedText=l["text"], targetSkillIds=["W_ARRANGE_2"] + (["R_SENTENCE_2"] if pic else []),
         prerequisiteSkillIds=prereqs_for(l["text"]) + ["D_WORD_2"], audioAssetId=cid,
         templates=["arrange"] + (["sentencePick"] if pic else []), picture=pic, meaning=l["meaning"], words=l["text"].split(" "), stage=2)

# ======================= stage 3 =======================
b3 = json.loads((ROOT / "content/script/batch3.json").read_text(encoding="utf-8"))
lines3 = {l["id"]: l for f in b3["files"] for l in f["lines"]}
lines.update(lines3)
skills += [
    {"id": "D_CV_SET3", "domain": "V", "stage": 3, "label": "פענוח הברות: ב כ פ רכות, פּ, ח ט ז צ", "prereqs": ["D_CV_SET2"], "intro": "vowel"},
    {"id": "L_VET", "domain": "L", "stage": 3, "label": "וית ב (בלי דגש)", "glyph": "ב", "prereqs": ["L_BET"], "intro": "letter"},
    {"id": "L_CHAF", "domain": "L", "stage": 3, "label": "כף כ (בלי דגש)", "glyph": "כ", "prereqs": ["L_KAF"], "intro": "letter"},
    {"id": "L_FE", "domain": "L", "stage": 3, "label": "פא פ (בלי דגש)", "glyph": "פ", "prereqs": ["L_PE"], "intro": "letter"},
    {"id": "L_KAF_FINAL", "domain": "L", "stage": 3, "label": "כף סופית ך", "glyph": "ך", "prereqs": ["L_CHAF"], "intro": "letter"},
    {"id": "L_PE_FINAL", "domain": "L", "stage": 3, "label": "פא סופית ף", "glyph": "ף", "prereqs": ["L_FE"], "intro": "letter"},
    {"id": "L_TSADI_FINAL", "domain": "L", "stage": 3, "label": "צדי סופית ץ", "glyph": "ץ", "prereqs": ["L_TSADI"], "intro": "letter"},
    {"id": "D_WORD_3", "domain": "D", "stage": 3, "label": "מילים עם שווא ואותיות רכות", "prereqs": ["D_CV_SET3"], "intro": "word"},
    {"id": "W_BUILD_3", "domain": "W", "stage": 3, "label": "איות מילים ארוכות", "prereqs": ["D_CV_SET3"], "intro": None},
    {"id": "R_SENTENCE_3", "domain": "R", "stage": 3, "label": "קריאת משפט והבנה (שלב 3)", "prereqs": ["D_WORD_3"], "intro": None},
    {"id": "W_ARRANGE_3", "domain": "W", "stage": 3, "label": "בניית משפט ארוך", "prereqs": ["D_WORD_3"], "intro": None},
    {"id": "R_PASSAGE_3", "domain": "R", "stage": 3, "label": "קריאת סיפור קצר והבנה", "prereqs": ["R_SENTENCE_3"], "intro": None},
]
for s_ in skills:
    s_.setdefault("stage", 1)
sequence += ["D_CV_SET3", "L_VET", "L_CHAF", "L_FE", "L_KAF_FINAL", "L_PE_FINAL", "L_TSADI_FINAL",
             "D_WORD_3", "W_BUILD_3", "R_SENTENCE_3", "W_ARRANGE_3", "R_PASSAGE_3"]

CONS3 = {"ב": "L_VET", "כ": "L_CHAF", "פ": "L_FE", "ח": "L_HET", "ט": "L_TET", "ז": "L_ZAYIN", "צ": "L_TSADI"}
for line in b3["files"][0]["lines"]:
    t = line["text"]
    letter = "L_PE" if (t[0] == "פ" and DAGESH in t) else CONS3[t[0]]
    item(id=f"syl3-{line['say']}-{letter[2:].lower()}", kind="syllable", pointedText=t, targetSkillIds=["D_CV_SET3"],
         prerequisiteSkillIds=[letter], audioAssetId=line["id"], templates=["syllable"], consonant=letter, vowel=line["say"][-1],
         sound=SOUNDS.get(letter, letter), stage=3)

for cid, sid, pre in [("P1", "L_VET", "L_BET"), ("P2", "L_CHAF", "L_KAF"), ("P3", "L_FE", "L_PE"),
                      ("P4", "L_KAF_FINAL", "L_CHAF"), ("P5", "L_PE_FINAL", "L_FE"), ("P6", "L_TSADI_FINAL", "L_TSADI")]:
    item(id=f"letter-{sid}", kind="letter", pointedText=lines3[cid]["show"], targetSkillIds=[sid], prerequisiteSkillIds=[pre],
         audioAssetId=cid, templates=["findLetter"], stage=3)

PICS3 = {"P7": "🐕", "P8": "🐻", "P9": "🐺", "P10": "🐘", "P11": "🌸", "P12": "🐈", "P13": "🐢", "P14": "🐦", "P15": "🚀",
         "P16": "✈️", "P17": "🚌", "P18": "👵", "P19": "🏠", "P20": "🪟", "P21": "🎩", "P22": "🥄", "P23": "🌳", "P24": "👑",
         "P25": "☝️", "P26": "🦓", "P27": "🍕", "P28": "🍦", "P29": "🍎", "P30": "🧤", "P31": "🏆", "P32": "🤸", "P33": "🛞",
         "P35": "⭐", "P36": "🌙"}
for i in range(7, 39):
    cid = f"P{i}"
    l = lines3[cid]
    pic = PICS3.get(cid)
    item(id=f"word3-{cid}", kind="word", pointedText=l["text"], targetSkillIds=["W_BUILD_3"] + (["D_WORD_3"] if pic else []),
         prerequisiteSkillIds=prereqs_for(l["text"]), audioAssetId=cid, templates=["builder"] + (["readMatch"] if pic else []),
         picture=pic, meaning=l["meaning"], stage=3)

SCENE3 = {"Q1": "🐈|on|🪑", "Q2": "🐕|in|🏠", "Q3": "🐦|on|🌳", "Q4": "🐦|in|🏠", "Q5": "🐈|on|🌳", "Q6": "🎩|on|🐘",
          "Q7": "🌸|in|🥤", "Q8": "🐺|in|✈️", "Q9": "🐘|in|🚌", "Q10": "🐻|on|🌉"}
for i in range(1, 16):
    cid = f"Q{i}"
    l = lines3[cid]
    pic = SCENE3.get(cid)
    item(id=f"sent3-{cid}", kind="sentence", pointedText=l["text"], targetSkillIds=["W_ARRANGE_3"] + (["R_SENTENCE_3"] if pic else []),
         prerequisiteSkillIds=prereqs_for(l["text"]) + ["D_WORD_3"], audioAssetId=cid,
         templates=["arrange"] + (["sentencePick"] if pic else []), picture=pic, meaning=l["meaning"], words=l["text"].split(" "), stage=3)

STORIES = {
    "U1": ("מָה דָּן תָּפַס?", "pictures", ["⚽", "🍕", "🎩"]),
    "U2": ("אֵיפֹה הֶחָתוּל?", "scenes", ["🐈|on|🌳", "🐈|in|🏠", "🐈|on|🪑"]),
    "U3": ("מָה יֵשׁ עַל הָעוּגָה?", "pictures", ["🍓", "🍋", "🍌"]),
    "U4": ("עַל מָה תָּמָר עוֹלָה?", "words", ["קוֹרָה", "עֵץ", "אוֹטוֹבּוּס"]),
}
for cid, (q, kind, opts) in STORIES.items():
    l = lines3[cid]
    item(id=f"story3-{cid}", kind="passage", pointedText=l["text"], question=q, answerKind=kind, answerSet=[opts[0]],
         distractors=opts[1:], targetSkillIds=["R_PASSAGE_3"],
         prerequisiteSkillIds=sorted(set(prereqs_for(l["text"] + " " + q + " " + " ".join(o for o in opts if kind == "words")) + ["D_WORD_3"])),
         audioAssetId=cid, templates=["story"], meaning=l["meaning"], stage=3)


# ======================= stage 4 =======================
import re as _re
b4 = json.loads((ROOT / "content/script/batch4.json").read_text(encoding="utf-8"))
lines4 = {l["id"]: l for f in b4["files"] for l in f["lines"]}
lines.update(lines4)
# Without niqqud Hebrew is written in full spelling (an added י or ו), so plain stripping is not enough.
FULL = {"מספרים": "מספריים", "אופנים": "אופניים", "פינגוין": "פינגווין", "צפור": "ציפור", "הצפור": "הציפור",
        "הכסא": "הכיסא", "בגנה": "בגינה", "מטריה": "מטרייה"}
def plain(t):  # the same text without niqqud, the way Israeli kids read most of the time
    out = _re.sub("[\u0591-\u05C7]", "", t)
    return " ".join(FULL.get(w.strip(".,!?"), w.strip(".,!?")) + w[len(w.rstrip(".,!?")):] for w in out.split(" "))
skills += [
    {"id": "D_WORD_4", "domain": "D", "stage": 4, "label": "קריאת מילים בלי ניקוד", "prereqs": ["D_WORD_3"], "intro": None},
    {"id": "R_SENTENCE_4", "domain": "R", "stage": 4, "label": "משפטים ארוכים והבנה", "prereqs": ["R_SENTENCE_3"], "intro": None},
    {"id": "W_ARRANGE_4", "domain": "W", "stage": 4, "label": "בניית משפט ארוך (שלב 4)", "prereqs": ["W_ARRANGE_3"], "intro": None},
    {"id": "R_COMMAND_4", "domain": "R", "stage": 4, "label": "פנדלים: קריאת פקודה וביצוע", "prereqs": ["R_SENTENCE_3"], "intro": None},
    {"id": "R_DO_4", "domain": "R", "stage": 4, "label": "עשה מה שכתוב: קריאת הוראה וגרירה", "prereqs": ["R_SENTENCE_3"], "intro": None},
    {"id": "R_PLAIN_SENT_4", "domain": "R", "stage": 4, "label": "משפטים בלי ניקוד", "prereqs": ["D_WORD_4"], "intro": None},
    {"id": "R_PASSAGE_4", "domain": "R", "stage": 4, "label": "סיפורים ארוכים והבנה", "prereqs": ["R_PASSAGE_3"], "intro": None},
    {"id": "R_PLAIN_PASSAGE_4", "domain": "R", "stage": 4, "label": "סיפור בלי ניקוד", "prereqs": ["R_PLAIN_SENT_4", "R_PASSAGE_4"], "intro": None},
]
for s_ in skills:
    s_.setdefault("stage", 1)
sequence += ["D_WORD_4", "R_COMMAND_4", "R_SENTENCE_4", "W_ARRANGE_4", "R_DO_4", "R_PLAIN_SENT_4", "R_PASSAGE_4", "R_PLAIN_PASSAGE_4"]

# words without niqqud: the new ones, and words already recorded (their clip is reused)
PICS4 = {"T1": "📖", "T2": "🚗", "T3": "🚂", "T4": "👟", "T5": "⏰", "T6": "🔑", "T7": "☂️", "T8": "📱", "T9": "🦁", "T10": "🐍",
         "T11": "☁️", "T12": "🌧️", "T13": "❤️", "T14": "🎁", "T15": "🎈", "T16": "💻", "T17": "✂️", "T18": "🚲", "T19": "🐓",
         "T20": "🐸", "T21": "🦉", "T22": "🐊", "T23": "🦖", "T24": "🐧"}
OLD = {"P7": "🐕", "P12": "🐈", "P19": "🏠", "G10": "☀️", "P36": "🌙", "G4": "⚽", "P29": "🍎", "G14": "🍌", "P28": "🍦", "P27": "🍕",
       "G20": "🎂", "P17": "🚌", "P16": "✈️", "G12": "🐟", "P14": "🐦", "P11": "🌸", "P23": "🌳", "P21": "🎩", "C19": "🐒", "P10": "🐘", "P35": "⭐"}
for cid, pic in list(PICS4.items()) + list(OLD.items()):
    t = lines[cid]["text"]
    item(id=f"plain4-{cid}", kind="word", pointedText=plain(t), voweled=t, unpointed=True, targetSkillIds=["D_WORD_4"],
         prerequisiteSkillIds=sorted(set(prereqs_for(t) + ["D_WORD_3"])), audioAssetId=cid, templates=["readMatch"],
         picture=pic, meaning=lines[cid].get("meaning", ""), stage=4)

SCENE4 = {"L1": "🐘|on|🪑", "L2": "🐒|on|🌳", "L3": "🐟|in|🎩", "L4": "🐈|on|🚗", "L5": "🦁|in|🚌", "L6": "🐕|in|👟", "L7": "🐦|on|⏰",
          "L8": "🐍|on|🎂", "L11": "🐈|in|🏠", "L12": "⚽|on|🪑", "L13": "🐘|in|🚗", "L14": "🐒|on|🐘", "L15": "🐕|in|✈️", "L16": "🐦|on|🎩"}
for i in range(1, 17):
    cid = f"L{i}"
    l = lines4[cid]
    unp = i >= 11
    text = plain(l["text"]) if unp else l["text"]
    pic = SCENE4.get(cid)
    targets = (["R_PLAIN_SENT_4"] if unp else ["W_ARRANGE_4"] + (["R_SENTENCE_4"] if pic else []))
    item(id=f"sent4-{cid}", kind="sentence", pointedText=text, voweled=l["text"], unpointed=unp, targetSkillIds=targets,
         prerequisiteSkillIds=sorted(set(prereqs_for(l["text"]) + ["D_WORD_3"] + (["D_WORD_4"] if unp else []))), audioAssetId=cid,
         templates=(["sentencePick"] if unp else ["arrange"] + (["sentencePick"] if pic else [])), picture=pic, meaning=l["meaning"],
         words=text.split(" "), stage=4)

# penalties: read the command, kick at the right target. Positions: TL TR C BL BR (as the child sees the goal).
FILL = ["🍕", "🎩", "🐈", "⏰", "⭐", "🎈", "🍦", "👟", "🔑"]
PEN = {
    "K101": (["🎩"], ["🍕", "🐈", "⏰", "⭐"]), "K102": (["🍕"], ["🎩", "🐈", "⏰", "⭐"]), "K103": (["⏰"], ["🐈", "🍕", "🎩", "⭐"]),
    "K104": (["⭐"], ["🎈", "🍕", "🎩", "🐈"]), "K105": (["🎈:s"], ["🎈:b", "🍕", "🎩", "⏰"]), "K106": (["🎈:b"], ["🎈:s", "🍕", "🎩", "⏰"]),
    "K107": ("C", None), "K108": ("TR", None), "K109": ("BL", None), "K110": ("TL", None), "K111": ("BR", None),
    "K112": (["🐈"], ["🍕", "🎩", "⏰", "⭐"]), "K113": (["🍦"], ["🍕", "🎩", "⏰", "⭐"]),
    "K114": (["🍕"], ["🎩", "⏰", "👟", "🔑"]), "K115": (["🐦"], ["🍕", "🎩", "👟", "🔑"]), "K116": (["⏰"], ["🍕", "🎩", "👟", "🔑"]),
}
for cid, (ans, others) in PEN.items():
    t = lines4[cid]["text"]
    if isinstance(ans, str):   # a direction: any targets, the place is what counts
        spec = {"answerPos": ans, "targets": FILL[:5]}
    else:
        spec = {"answer": ans[0], "targets": ans + others}
    item(id=f"pen4-{cid}", kind="command", pointedText=t, targetSkillIds=["R_COMMAND_4"],
         prerequisiteSkillIds=sorted(set(prereqs_for(t) + ["R_SENTENCE_3"])), audioAssetId=cid, templates=["penalty"], stage=4, **spec)

# do what it says: drag things to places. Places: hat box bucket chair tree head.
DO = {
    "L101": [("🐟", "hat")], "L102": [("🐈", "tree")], "L103": [("🎂", "head")], "L104": [("🐸", "box")], "L105": [("🐘", "chair")],
    "L106": [("🐍", "bucket")], "L107": [("⚽", "hat")], "L108": [("🍦", "chair")], "L109": [("🐒", "head")], "L110": [("⏰", "bucket")],
    "L111": [("🐟", "bucket"), ("🐈", "tree")], "L112": [("🍕", "box"), ("🎩", "head")], "L113": [("🐍", "box")],
    "L114": [("🍕", "head")], "L115": [("🍦", "box")], "L116": [("🐘", "bucket")],
}
OBJ_FILL = ["🐟", "🐈", "🎂", "🐸", "🐘", "🐍", "⚽", "🍦", "🐒", "⏰", "🍕"]
PLACE_ALL = ["hat", "box", "bucket", "chair", "tree", "head"]
for n, (cid, moves) in enumerate(DO.items()):
    t = lines4[cid]["text"]
    objs = [m[0] for m in moves]
    extra = [o for o in OBJ_FILL if o not in objs]
    objs = objs + [extra[(n * 3 + k) % len(extra)] for k in range(2)]
    places = [m[1] for m in moves]
    if "הַכּוֹבַע" in t and "hat" not in places and "🎩" not in objs: places.append("hat")   # a place the sentence names stays on the board
    rest = [p_ for p_ in PLACE_ALL if p_ not in places and not (p_ == "hat" and "🎩" in objs)]
    rot = n % len(rest)
    places = (places + rest[rot:] + rest[:rot])[:4]
    item(id=f"do4-{cid}", kind="command", pointedText=t, targetSkillIds=["R_DO_4"],
         prerequisiteSkillIds=sorted(set(prereqs_for(t) + ["R_SENTENCE_3"])), audioAssetId=cid, templates=["command"],
         moves=[list(m) for m in moves], objects=objs, places=places, ordered=cid == "L111", stage=4)

# stories: two questions each, the same recording
STORIES4 = {
    "Z1": [("לְאָן עָף הַכַּדּוּר?", "words", ["לַגַּג", "לַיָּם", "לָעֵץ"]), ("מִי הִבְקִיעַ אֶת הַגּוֹל?", "pictures", ["🐈", "🐕", "🐦"])],
    "Z2": [("מָה מָאיָה עוֹשָׂה בָּאִימוּן?", "words", ["גַּלְגַּל", "שִׁיר", "צִיּוּר"]), ("מָה מָאיָה אָכְלָה בַּסּוֹף?", "pictures", ["🍪", "🍎", "🍕"])],
    "Z3": [("לְמָה הַקּוֹסֵם רָצָה לַהֲפוֹךְ אֶת הַצְּפַרְדֵּעַ?", "words", ["לְנָסִיךְ", "לְכֶלֶב", "לְעוּגָה"]), ("מָה יֵשׁ לַצְּפַרְדֵּעַ בַּסּוֹף?", "pictures", ["👑", "🎩", "🧤"])],
    "Z4": [("מָה בַּלָּגָן גָּנַב?", "pictures", ["🍦", "🍕", "🍎"]), ("לְאָן בַּלָּגָן הִתְגַּלְגֵּל?", "words", ["לַיָּם", "לַמְּעָרָה", "לַמִּגְדָּל"])],
    "Z5": [("אֵיפֹה הַכֶּלֶב מִתְחַבֵּא?", "words", ["מִתַּחַת לַמִּטָּה", "עַל הַגַּג", "בַּמְּכוֹנִית"]), ("מָה גָּרַם לַכֶּלֶב לָרוּץ?", "pictures", ["🌭", "⚽", "🐈"])],
    "Z6": [("מִמָּה דָּנִי בָּנָה אֶת הַחֲלָלִית?", "words", ["קַרְטוֹן", "עֵץ", "בַּרְזֶל"]), ("לְאָן דָּנִי רָצָה לָטוּס?", "pictures", ["🌙", "☀️", "⭐"])],
    "Z7": [("מה הכלב אוהב?", "pictures", ["⚽", "🍕", "🐈"]), ("איפה הם משחקים?", "words", ["בגינה", "בים", "בבית"])],
    "Z8": [("מה סבתא אפתה?", "pictures", ["🎂", "🍕", "🍦"]), ("מי אכל חצי עוגה?", "pictures", ["🐕", "🐈", "🐦"])],
}
for cid, qs in STORIES4.items():
    l = lines4[cid]
    unp = cid in ("Z7", "Z8")
    text = plain(l["text"]) if unp else l["text"]
    for k, (q, kind, opts) in enumerate(qs):
        item(id=f"story4-{cid}-{k + 1}", kind="passage", pointedText=text, voweled=l["text"], unpointed=unp, question=q, answerKind=kind,
             answerSet=[opts[0]], distractors=opts[1:], targetSkillIds=["R_PLAIN_PASSAGE_4" if unp else "R_PASSAGE_4"],
             prerequisiteSkillIds=sorted(set(prereqs_for(l["text"]) + ["R_SENTENCE_3"] + (["D_WORD_4"] if unp else []))),
             audioAssetId=cid, templates=["story"], meaning=l["meaning"], stage=4)

(ROOT / "content/skills.json").write_text(json.dumps(
    {"version": 3, "sequence": sequence, "core": CORE, "skills": skills}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
(ROOT / "content/items.json").write_text(json.dumps(
    {"version": 3, "items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("with stages 2 to 4:", len(skills), "skills,", len(items), "items")
