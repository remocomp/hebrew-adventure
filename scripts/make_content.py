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
