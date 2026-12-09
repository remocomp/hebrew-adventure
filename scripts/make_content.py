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


def prereqs_for(text):
    """Letters and vowels a word or sentence uses, so it is shown only once those are taught."""
    need = set()
    cl = clusters(text)
    for i, c in enumerate(cl):
        base, marks = c[0], c[1:]
        vowel_marks = [m for m in marks if m in VOWEL_SKILL]
        if base == "ו" and ("ֹ" in marks or (marks == "ּ" and i > 0)):
            need.add("D_CV_O" if "ֹ" in marks else "D_CV_U")
            continue
        silent_end = base in "הא" and not vowel_marks and i == len(cl) - 1
        mater = base == "י" and not vowel_marks and i > 0
        if not silent_end and not mater:
            need.add(LETTER_SKILL[base])
        for m in vowel_marks:
            need.add(VOWEL_SKILL[m])
        if base in SET2:
            need.add("D_CV_SET2")
        if base == "ם":
            need.add("L_MEM_FINAL")
        if base == "ן":
            need.add("L_NUN_FINAL")
    return sorted(need)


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
         sound=("k" if letter in ("L_KAF", "L_QOF") else letter))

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

(ROOT / "content/skills.json").write_text(json.dumps(
    {"version": 2, "sequence": sequence, "core": CORE, "skills": skills}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
(ROOT / "content/items.json").write_text(json.dumps(
    {"version": 2, "items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("with stage 2:", len(skills), "skills,", len(items), "items")
